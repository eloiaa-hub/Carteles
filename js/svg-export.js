/* =========================================================================
   Exportación a SVG editable (Vectorcraft, Inkscape, Illustrator…)
   · Textos como <text> reales, con su tipografía incrustada (@font-face).
   · Logo, formas y QR como vectores. Imágenes incrustadas.
   · El fondo temático se incrusta como imagen (es un dibujo generado).
   Recibe del editor las funciones que necesita (window.AvalonSvg.build).
   ========================================================================= */
(function () {
  'use strict';
  const PT_MM = 25.4 / 72;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n = v => +(+v).toFixed(3);

  function hexA(hex) { return hex; }

  window.AvalonSvg = {
    // api: { state, page, paperMm, drawBackground, layoutText, qrMatrix, customFonts, logoSvg(color), bgDpi, assets }
    build(api) {
      const P = api.page(), R = api.paperMm(), st = api.state;
      const defs = [], body = [];
      let fid = 0;
      const shadow = (amount, sizeMm) => {
        if (!(amount > 0)) return '';
        const id = 'sombra' + (fid++);
        defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feDropShadow dx="${n(sizeMm * 0.04 * amount)}" dy="${n(sizeMm * 0.06 * amount)}" stdDeviation="${n(sizeMm * 0.125 * amount)}" flood-color="#000000" flood-opacity="${n(0.35 + 0.55 * amount)}"/></filter>`);
        return ` filter="url(#${id})"`;
      };
      const blur = mm => {
        const id = 'difuminado' + (fid++);
        defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n(mm)}"/></filter>`);
        return ` filter="url(#${id})"`;
      };
      const rrect = (x, y, w, h, r, attrs) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${r > 0 ? ` rx="${n(Math.min(r, w / 2, h / 2))}"` : ''} ${attrs}/>`;
      const href = url => `href="${url}" xlink:href="${url}"`;

      // ---- fondo (imagen) ----
      const dpi = api.bgDpi;
      const bw = Math.round(R.w / 25.4 * dpi), bh = Math.round(R.h / 25.4 * dpi);
      const bc = document.createElement('canvas'); bc.width = bw; bc.height = bh;
      api.drawBackground(bc.getContext('2d'), bw, bh);
      const bgUrl = bc.toDataURL('image/jpeg', 0.9);
      body.push(`<g id="fondo" inkscape:groupmode="layer" inkscape:label="Fondo"><image x="0" y="0" width="${P.w}" height="${P.h}" preserveAspectRatio="none" ${href(bgUrl)}/></g>`);

      // ---- elementos ----
      const mctx = document.createElement('canvas').getContext('2d');
      const usedFonts = new Set();
      const items = [];
      st.elements.forEach((el, idx) => {
        if (el.hidden) return;
        const cx = el.x * P.w, cy = el.y * P.h;
        const tr = `translate(${n(cx)} ${n(cy)})${el.rot ? ` rotate(${n(el.rot)})` : ''}`;
        const label = esc((el.type === 'text' ? el.text.split('\n')[0] : el.type).slice(0, 40));
        let g = `<g id="el${idx}" inkscape:label="${label}" transform="${tr}">`;
        if (el.type === 'text') {
          const S = 10; // medimos a 10 px por mm para más precisión
          const L = api.layoutText(mctx, el, S);
          const px = L.px / S, lineH = L.lineH / S, textH = L.textH / S, pad = L.pad / S;
          const boxW = L.boxW / S, boxH = L.boxH / S;
          if (pad) {
            const attrs = [];
            if (el.boxA > 0) attrs.push(`fill="${el.box}" fill-opacity="${n(el.boxA)}"`); else attrs.push('fill="none"');
            if (el.boxBorderW > 0) attrs.push(`stroke="${el.boxBorder}" stroke-width="${n(el.boxBorderW * PT_MM)}"`);
            g += rrect(-boxW / 2, -boxH / 2, boxW, boxH, el.boxRad, attrs.join(' ') + (el.boxA > 0 ? shadow(el.shadow * 0.8, px) : ''));
          }
          // desplazamiento de la línea base «middle» (canvas) a la alfabética (SVG)
          mctx.textBaseline = 'alphabetic';
          const a1 = mctx.measureText('HÁgjy').actualBoundingBoxAscent;
          mctx.textBaseline = 'middle';
          const a2 = mctx.measureText('HÁgjy').actualBoundingBoxAscent;
          const off = (a1 - a2) / S;
          const anchor = el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'middle';
          const ax = el.align === 'left' ? -el.w / 2 : el.align === 'right' ? el.w / 2 : 0;
          const lx = ax + (el.align === 'center' && el.spacing ? el.spacing * px / 2 : 0);
          const sw = el.strokeW * PT_MM;
          const shAmount = pad && el.boxA > 0.5 ? el.shadow * 0.5 : el.shadow;
          usedFonts.add(el.font);
          let t = `<text xml:space="preserve" font-family="'${esc(el.font)}', Georgia, serif" font-size="${n(px)}" font-weight="${el.bold ? 700 : 400}" font-style="${el.italic ? 'italic' : 'normal'}" fill="${el.color}" text-anchor="${anchor}"`;
          if (el.spacing) t += ` letter-spacing="${n(el.spacing * px)}"`;
          if (sw > 0) t += ` stroke="${el.stroke}" stroke-width="${n(sw * 2)}" stroke-linejoin="round" paint-order="stroke fill" style="paint-order:stroke fill"`;
          t += shadow(shAmount, px) + '>';
          L.lines.forEach((line, i) => {
            const y = -textH / 2 + lineH * (i + 0.5) + (pad ? px * 0.05 : 0) + off;
            t += `<tspan x="${n(lx)}" y="${n(y)}">${esc(line) || ' '}</tspan>`;
          });
          g += t + '</text>';
        } else if (el.type === 'logo' && api.logoSrc && api.logoSrc(el) !== 'avalon') {
          // logo propio de la asociación: va como imagen incrustada
          const src = api.logoSrc(el);
          if (!src) return;
          const w = el.w, h = w / api.imgAspect(el);
          g += `<g opacity="${n(el.op)}"${shadow(el.shadow, Math.min(w, h) * 0.12)}><image x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none" ${href(src)}/></g>`;
        } else if (el.type === 'logo') {
          const w = el.w, h = el.w / (window.AVALON_LOGO_RATIO || 1.58);
          const doc = new DOMParser().parseFromString(window.AVALON_LOGO_SVG.split('__COLOR__').join(el.color), 'image/svg+xml');
          const root = doc.documentElement;
          g += `<g opacity="${n(el.op)}"${shadow(el.shadow, Math.min(w, h) * 0.12)}><svg x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" viewBox="${root.getAttribute('viewBox')}" preserveAspectRatio="none">${root.innerHTML}</svg></g>`;
        } else if (el.type === 'image') {
          const src = api.assets[el.asset];
          if (!src) return;
          const ar = api.imgAspect(el), w = el.w, h = w / ar, r = el.rad || 0;
          let clip = '';
          if (r > 0) { const id = 'recorte' + (fid++); defs.push(`<clipPath id="${id}">${rrect(-w / 2, -h / 2, w, h, r, '')}</clipPath>`); clip = ` clip-path="url(#${id})"`; }
          g += `<g opacity="${n(el.op)}"${shadow(el.shadow, Math.min(w, h) * 0.3)}><image x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none" ${href(src)}${clip}/>`;
          if (el.borderW > 0) g += rrect(-w / 2, -h / 2, w, h, r, `fill="none" stroke="${el.border}" stroke-width="${n(el.borderW * PT_MM)}"`);
          g += '</g>';
        } else if (el.type === 'qr') {
          const w = el.w, m = api.qrMatrix(el.url), r = el.rad || 0;
          g += `<g opacity="${n(el.op)}">` + rrect(-w / 2, -w / 2, w, w, r, `fill="${el.bg}"${shadow(el.shadow, w * 0.3)}`);
          if (m) {
            const cell = w / (m.n + 4);
            let d = '';
            for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (m.dark(y, x)) d += `M${n(-w / 2 + (x + 2) * cell)} ${n(-w / 2 + (y + 2) * cell)}h${n(cell)}v${n(cell)}h${n(-cell)}z`;
            g += `<path d="${d}" fill="${el.color}"/>`;
          }
          if (el.borderW > 0) g += rrect(-w / 2, -w / 2, w, w, r, `fill="none" stroke="${el.border}" stroke-width="${n(el.borderW * PT_MM)}"`);
          g += '</g>';
        } else if (el.type === 'shape') {
          const w = el.w, h = el.h;
          let geom;
          if (el.shape === 'rect') geom = (a) => rrect(-w / 2, -h / 2, w, h, el.rad || 0, a);
          else if (el.shape === 'ellipse') geom = (a) => `<ellipse cx="0" cy="0" rx="${n(w / 2)}" ry="${n(h / 2)}" ${a}/>`;
          else {
            const k = Math.max(3, Math.round(el.sides || 5)), star = el.shape === 'star', cnt = star ? k * 2 : k;
            const pts = [];
            for (let i = 0; i < cnt; i++) {
              const a = -Math.PI / 2 + i * Math.PI * 2 / cnt, rr = star && i % 2 ? el.inner : 1;
              pts.push(`${n(Math.cos(a) * rr * w / 2)},${n(Math.sin(a) * rr * h / 2)}`);
            }
            geom = (a) => `<polygon points="${pts.join(' ')}" ${a}/>`;
          }
          const attrs = `fill="${el.noFill ? 'none' : el.fill}"` + (el.borderW > 0 ? ` stroke="${el.border}" stroke-width="${n(el.borderW * PT_MM)}" stroke-linejoin="round"` : '');
          const f = el.feather > 0 ? blur(el.feather / 2) : shadow(el.shadow, Math.min(w, h) * 0.3);
          g += `<g opacity="${n(el.op)}"${f}>${geom(attrs)}</g>`;
        }
        items.push(g + '</g>');
      });
      body.push(`<g id="elementos" inkscape:groupmode="layer" inkscape:label="Elementos">${items.join('\n')}</g>`);

      // ---- tipografías incrustadas ----
      let css = '';
      usedFonts.forEach(f => {
        const inc = (window.AVALON_FONT_DATA || {})[f];
        const data = inc ? inc.data : api.customFonts[f];
        if (!data) return;
        css += `@font-face{font-family:'${f}';src:url(${data});${inc ? `font-weight:${inc.weight};` : ''}}\n`;
      });

      return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Cartel Club Avalon · ${R.w}×${R.h} mm · coordenadas en mm sobre base A4 -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:serif="http://www.serif.com/" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${R.w}mm" height="${R.h}mm" viewBox="0 0 ${P.w} ${P.h}">
<title>Cartel Club Avalon</title>
<defs>${css ? `<style>\n${css}</style>` : ''}
${defs.join('\n')}</defs>
${body.join('\n')}
</svg>
`;
    }
  };
  void hexA;
})();
