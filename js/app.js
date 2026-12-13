/* =========================================================================
   Carteles Club Avalon — editor de carteles (A2, A3, A4, A5, A6)
   Todo funciona en el navegador, sin servidor ni conexión a internet.
   Unidades: posiciones en fracción de la página (0–1), anchos en mm,
   tamaños de letra en puntos tipográficos (pt) como en un procesador de textos.
   ========================================================================= */
(function () {
  'use strict';

  // ---------- constantes ----------
  const PAGE = { portrait: { w: 210, h: 297 }, landscape: { w: 297, h: 210 } };
  // El diseño se maqueta siempre en «espacio A4» (210×297 mm) y se escala al papel elegido:
  // todos los formatos A tienen la misma proporción, así que un cartel sirve para cualquier tamaño.
  const PAPERS = { A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148] };
  const DEFAULT_PAPER = 'A3';
  const MAX_EXPORT_PX = 16e6; // límite seguro de píxeles de un canvas (Safari)
  const PT_MM = 25.4 / 72;
  const STORE_KEY = 'avalon-cartel-v1';
  const FONTS = [
    ['Splash', 'Splash (Avalon)'],
    ['Cinzel', 'Cinzel (romana)'],
    ['Cinzel Decorative', 'Cinzel Decorative'],
    ['MedievalSharp', 'MedievalSharp'],
    ['Uncial Antiqua', 'Uncial Antiqua'],
    ['Pirata One', 'Pirata One (gótica)'],
    ['Oswald', 'Oswald (moderna)'],
    ['Georgia', 'Georgia'],
    ['Arial', 'Arial']
  ];
  const MAP_URL = 'https://maps.app.goo.gl/Vxo4bGQi6XzNyhRT9'; // Club Avalon, C/ Obispo Salinas 21, Castellón
  const IG_URL = 'https://www.instagram.com/asociacionclubavalon/';
  const IG_HANDLE = '@asociacionclubavalon';
  const WEB_URL = 'https://clubavalon.es/'; // web en mantenimiento (dic 2026): el texto de la web empieza oculto
  const LOGO_SWATCHES = ['#af1b11', '#ffffff', '#111111', '#e8c675', '#5a0d08'];

  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const uid = () => Math.random().toString(36).slice(2, 10);

  // ---------- estado ----------
  let state = null;          // diseño actual (serializable)
  let assets = {};           // id -> dataURL de imágenes importadas
  let selectedId = null;
  const imgCache = new Map(); // assetId -> HTMLImageElement
  const logoCache = new Map(); // color -> HTMLImageElement
  let history = [], future = [];
  let lastSnap = '';

  function page() { return PAGE[state.orientation]; }
  // Tamaño real del papel en mm, según formato y orientación
  function paperMm() {
    const [a, b] = PAPERS[state.paper] || PAPERS[DEFAULT_PAPER];
    return state.orientation === 'landscape' ? { w: b, h: a } : { w: a, h: b };
  }
  // Factor entre el espacio de diseño (A4) y el papel real: para mostrar pt y mm reales
  function kPaper() { return (PAPERS[state.paper] || PAPERS[DEFAULT_PAPER])[0] / 210; }
  function exportDpi() {
    const P = paperMm();
    const inch2 = (P.w / 25.4) * (P.h / 25.4);
    return Math.min(300, Math.floor(Math.sqrt(MAX_EXPORT_PX / inch2)));
  }
  function findEl(id) { return state.elements.find(e => e.id === id); }
  function selected() { return selectedId ? findEl(selectedId) : null; }

  // ---------- elementos por defecto ----------
  function textEl(o) {
    return Object.assign({
      id: uid(), type: 'text', role: null, x: 0.5, y: 0.5, w: 150, rot: 0, hidden: false,
      text: 'Texto', font: 'Cinzel', size: 20, color: '#ffffff', align: 'center',
      bold: false, italic: false, upper: false, line: 1.1, spacing: 0,
      stroke: '#000000', strokeW: 0, shadow: 0.6,
      box: '#000000', boxA: 0, boxPad: 4, boxRad: 2, boxBorder: '#e8c675', boxBorderW: 0
    }, o);
  }
  function logoEl(o) {
    return Object.assign({ id: uid(), type: 'logo', role: null, x: 0.5, y: 0.2, w: 110, rot: 0, hidden: false, color: '#ffffff', op: 1, shadow: 0.6, rad: 0, border: '#ffffff', borderW: 0 }, o);
  }
  function imageEl(o) {
    return Object.assign({ id: uid(), type: 'image', role: null, x: 0.5, y: 0.5, w: 80, rot: 0, hidden: false, asset: null, op: 1, shadow: 0.4, rad: 0, border: '#ffffff', borderW: 0 }, o);
  }

  const SHAPE_PRESETS = {
    rect: { shape: 'rect', w: 120, h: 40, rad: 6, fill: '#000000', op: 0.55 },
    ellipse: { shape: 'ellipse', w: 60, h: 60, fill: '#af1b11', op: 0.9 },
    star: { shape: 'star', w: 50, h: 50, sides: 5, inner: 0.45, fill: '#e8c675', op: 1 },
    hexagon: { shape: 'polygon', w: 55, h: 55, sides: 6, fill: '#af1b11', op: 0.85 },
    triangle: { shape: 'polygon', w: 55, h: 50, sides: 3, fill: '#e8c675', op: 0.9 },
    diamond: { shape: 'polygon', w: 45, h: 60, sides: 4, fill: '#ffffff', op: 0.85 }
  };
  const SHAPE_NAMES = { rect: 'Rectángulo', ellipse: 'Círculo', star: 'Estrella', polygon: 'Polígono' };
  function shapeEl(o) {
    return Object.assign({ id: uid(), type: 'shape', role: null, x: 0.5, y: 0.5, w: 60, h: 60, rot: 0, hidden: false, shape: 'rect', sides: 6, inner: 0.45, fill: '#af1b11', noFill: false, op: 1, shadow: 0, rad: 0, border: '#e8c675', borderW: 0, feather: 0 }, o);
  }
  // Traza la forma centrada en (0,0) con ancho w y alto h (px)
  function shapePath(ctx, el, w, h, ppm) {
    if (el.shape === 'rect') { roundRectPath(ctx, -w / 2, -h / 2, w, h, (el.rad || 0) * ppm); return; }
    ctx.beginPath();
    if (el.shape === 'ellipse') { ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); return; }
    const n = Math.max(3, Math.round(el.sides || 5));
    const star = el.shape === 'star';
    const pts = star ? n * 2 : n;
    for (let i = 0; i < pts; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / pts;
      const r = star && i % 2 ? el.inner : 1;
      const x = Math.cos(a) * r * w / 2, y = Math.sin(a) * r * h / 2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  function drawShape(ctx, el, ppm) {
    const w = el.w * ppm, h = el.h * ppm;
    const feather = (el.feather || 0) * ppm;
    ctx.globalAlpha = el.op;
    if (feather > 0 && typeof ctx.filter === 'string') ctx.filter = `blur(${feather / 2}px)`;
    ctx.save();
    if (!el.noFill) {
      setShadow(ctx, el.shadow, Math.min(w, h) * 0.3);
      shapePath(ctx, el, w, h, ppm);
      ctx.fillStyle = el.fill; ctx.fill();
    }
    ctx.restore();
    if (el.borderW > 0) {
      if (el.noFill) setShadow(ctx, el.shadow, Math.min(w, h) * 0.3);
      shapePath(ctx, el, w, h, ppm);
      ctx.lineJoin = 'round';
      ctx.lineWidth = el.borderW * PT_MM * ppm; ctx.strokeStyle = el.border; ctx.stroke();
    }
    ctx.filter = 'none';
  }

  function qrEl(o) {
    return Object.assign({ id: uid(), type: 'qr', role: null, x: 0.86, y: 0.86, w: 30, rot: 0, hidden: false, url: MAP_URL, color: '#111111', bg: '#ffffff', op: 1, shadow: 0.4, rad: 1.5, border: '#e8c675', borderW: 0 }, o);
  }

  // Matriz del QR (se calcula sin internet con js/qrcode.js, licencia MIT)
  const qrCache = new Map();
  function qrMatrix(url) {
    if (qrCache.has(url)) return qrCache.get(url);
    let m = null;
    try {
      const q = window.qrcode(0, 'M');
      q.addData(unescape(encodeURIComponent(url || ' ')));
      q.make();
      const n = q.getModuleCount();
      m = { n, dark: (r, c) => q.isDark(r, c) };
    } catch (e) { m = null; }
    qrCache.set(url, m);
    return m;
  }
  function drawQr(ctx, el, w) {
    const m = qrMatrix(el.url);
    const quiet = 2; // margen blanco en módulos
    const r = (el.rad || 0) * (w / el.w);
    ctx.save();
    setShadow(ctx, el.shadow, w * 0.3);
    roundRectPath(ctx, -w / 2, -w / 2, w, w, r);
    ctx.fillStyle = el.bg; ctx.fill();
    ctx.restore();
    if (m) {
      const cell = w / (m.n + quiet * 2);
      ctx.fillStyle = el.color;
      ctx.beginPath();
      for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) {
        if (m.dark(y, x)) ctx.rect(-w / 2 + (x + quiet) * cell, -w / 2 + (y + quiet) * cell, cell + 0.5, cell + 0.5);
      }
      ctx.fill();
    }
    if (el.borderW > 0) { roundRectPath(ctx, -w / 2, -w / 2, w, w, r); ctx.lineWidth = el.borderW * PT_MM * w / el.w; ctx.strokeStyle = el.border; ctx.stroke(); }
  }

  function defaultState() {
    const s = {
      orientation: 'portrait',
      paper: DEFAULT_PAPER,
      layout: 'clasico',
      bg: { mode: 'theme', theme: 'fantasia', seed: 2, asset: null, fit: 'cover', blur: 0, dark: 0.15, vig: 0.3, tint: '#af1b11', tintA: 0, c1: '#3a0a08', c2: '#0b0b10' },
      elements: [
        logoEl({ role: 'logo' }),
        textEl({ role: 'title', text: 'JORNADAS DE\nPUERTAS ABIERTAS', font: 'Splash', size: 44, color: '#f3c969', stroke: '#3a0603', strokeW: 1.6, shadow: 0.8, line: 1.05, spacing: 0.02 }),
        textEl({ role: 'subtitle', text: 'Rol · Juegos de mesa · Wargames', font: 'Cinzel', size: 17, bold: true, color: '#ffffff', shadow: 0.9 }),
        textEl({ role: 'dates', text: 'SÁBADO 16 Y DOMINGO 17 DE ENERO\nde 10:00 a 20:00 h', font: 'Cinzel', size: 18, bold: true, color: '#ffffff', box: '#af1b11', boxA: 0.88, boxPad: 5, boxRad: 2, boxBorder: '#e8c675', boxBorderW: 1.2, shadow: 0.3, line: 1.3 }),
        textEl({ role: 'info', text: '¡Ven a probar! Entrada libre y gratuita\nClub Avalon · C/ Obispo Salinas, 21 · Castellón\nInstagram: ' + IG_HANDLE, font: 'Oswald', size: 16, color: '#ffffff', shadow: 0.9, line: 1.25 }),
        textEl({ role: 'web', hidden: true, text: 'clubavalon.es', font: 'Oswald', size: 14, bold: true, color: '#e8c675', shadow: 0.9, spacing: 0.04 })
      ]
    };
    applyLayoutTo(s, 'clasico');
    return s;
  }

  // Plantillas de colocación: [x, y, ancho mm] por rol y orientación
  const LAYOUTS = {
    clasico: {
      portrait: { logo: [0.5, 0.15, 115], title: [0.5, 0.405, 190], subtitle: [0.5, 0.525, 180], dates: [0.5, 0.655, 165], info: [0.5, 0.885, 180], web: [0.5, 0.955, 120] },
      landscape: { logo: [0.19, 0.36, 92], title: [0.655, 0.3, 168], subtitle: [0.655, 0.49, 160], dates: [0.655, 0.66, 145], info: [0.5, 0.88, 260], web: [0.5, 0.965, 150] }
    },
    inferior: {
      portrait: { logo: [0.5, 0.11, 80], title: [0.5, 0.6, 190], subtitle: [0.5, 0.715, 180], dates: [0.5, 0.8, 165], info: [0.5, 0.905, 180], web: [0.5, 0.965, 120] },
      landscape: { logo: [0.5, 0.17, 80], title: [0.5, 0.47, 270], subtitle: [0.5, 0.61, 240], dates: [0.5, 0.74, 200], info: [0.5, 0.88, 260], web: [0.5, 0.965, 150] }
    },
    banda: {
      portrait: { logo: [0.5, 0.15, 110], title: [0.5, 0.41, 190], subtitle: [0.5, 0.52, 180], dates: [0.5, 0.65, 200, true], info: [0.5, 0.885, 180], web: [0.5, 0.955, 120] },
      landscape: { logo: [0.15, 0.36, 85], title: [0.6, 0.27, 210], subtitle: [0.6, 0.44, 200], dates: [0.5, 0.64, 287, true], info: [0.5, 0.88, 260], web: [0.5, 0.965, 150] }
    }
  };
  function applyLayoutTo(s, name, oldP) {
    const L = (LAYOUTS[name] || LAYOUTS.clasico)[s.orientation];
    const P = PAGE[s.orientation];
    s.layout = name;
    s.elements.forEach(el => {
      const p = el.role && L[el.role];
      if (p) {
        el.x = p[0]; el.y = p[1]; el.w = p[2]; el.rot = 0;
        if (el.role === 'dates') el.boxRad = p[3] ? 0 : 2;
      } else {
        // los elementos libres conservan su distancia en mm al borde más cercano
        if (oldP) {
          const keep = (f, o, n) => Math.abs(f - 0.5) < 0.02 ? f : f < 0.5 ? f * o / n : 1 - (1 - f) * o / n;
          el.x = clamp(keep(el.x, oldP.w, P.w), 0, 1);
          el.y = clamp(keep(el.y, oldP.h, P.h), 0, 1);
        }
        el.w = Math.min(el.w, P.w);
      }
    });
  }

  // ---------- imágenes ----------
  function loadImage(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }
  function getAssetImg(id) {
    if (!id || !assets[id]) return null;
    let img = imgCache.get(id);
    if (!img) {
      img = new Image();
      img.onload = () => { invalidateBg(); requestRender(); };
      img.src = assets[id];
      imgCache.set(id, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }
  function getLogoImg(color) {
    color = (color || '#af1b11').toLowerCase();
    let img = logoCache.get(color);
    if (!img) {
      img = new Image();
      img.onload = () => { invalidateBg(); requestRender(); };
      const svg = window.AVALON_LOGO_SVG.split('__COLOR__').join(color);
      img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      logoCache.set(color, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }
  function imgAspect(el) {
    if (el.type === 'logo') return window.AVALON_LOGO_RATIO || 1.58;
    if (el.type === 'qr') return 1;
    const img = getAssetImg(el.asset);
    return img ? img.naturalWidth / img.naturalHeight : (el._ar || 1);
  }

  // ---------- render ----------
  function hexA(hex, a) {
    const [r, g, b] = window.Backgrounds.utils.hex2rgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  function drawBackground(ctx, W, H) {
    const bg = state.bg;
    ctx.save();
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
    const bgAsset = bg.mode === 'ai' ? bg.aiAsset : bg.asset;
    if ((bg.mode === 'image' || bg.mode === 'ai') && getAssetImg(bgAsset)) {
      const img = getAssetImg(bgAsset);
      const iw = img.naturalWidth, ih = img.naturalHeight;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (bg.fit !== 'stretch') {
        const s = bg.fit === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih);
        dw = iw * s; dh = ih * s; dx = (W - dw) / 2; dy = (H - dh) / 2;
      }
      if (bg.blur > 0 && typeof ctx.filter === 'string') {
        ctx.filter = `blur(${bg.blur * W / 1000}px)`;
        const m = bg.blur * W / 500; // evita bordes transparentes al desenfocar
        ctx.drawImage(img, dx - m, dy - m, dw + 2 * m, dh + 2 * m);
        ctx.filter = 'none';
      } else {
        ctx.drawImage(img, dx, dy, dw, dh);
      }
    } else {
      window.Backgrounds.draw(ctx, W, H, bg.theme, bg.seed, { watermark: getLogoImg('#000000'), color1: bg.c1, color2: bg.c2 });
    }
    if (bg.tintA > 0) { ctx.fillStyle = hexA(bg.tint, bg.tintA); ctx.fillRect(0, 0, W, H); }
    if (bg.dark > 0) { ctx.fillStyle = `rgba(0,0,0,${bg.dark})`; ctx.fillRect(0, 0, W, H); }
    if (bg.vig > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.58);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${bg.vig * 0.85})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function fontString(el, px) {
    return `${el.italic ? 'italic ' : ''}${el.bold ? 700 : 400} ${px}px "${el.font}", Georgia, serif`;
  }

  // Calcula líneas y medidas de un texto (en px para la escala ppm dada)
  function layoutText(ctx, el, ppm) {
    const px = el.size * PT_MM * ppm;
    ctx.font = fontString(el, px);
    if ('letterSpacing' in ctx) ctx.letterSpacing = (el.spacing * px) + 'px';
    const maxW = el.w * ppm;
    const raw = el.upper ? el.text.toUpperCase() : el.text;
    const lines = [];
    raw.split('\n').forEach(par => {
      const words = par.split(/ +/);
      let cur = '';
      words.forEach(w => {
        const t = cur ? cur + ' ' + w : w;
        if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
      });
      lines.push(cur);
    });
    const lineH = px * el.line;
    const pad = el.boxA > 0 || el.boxBorderW > 0 ? el.boxPad * ppm : 0;
    const textH = lineH * lines.length;
    return { px, lines, lineH, textH, pad, boxW: maxW + 2 * pad, boxH: textH + 2 * pad + (pad ? px * 0.1 : 0) };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function setShadow(ctx, amount, sizePx) {
    if (amount > 0) {
      ctx.shadowColor = `rgba(0,0,0,${0.35 + 0.55 * amount})`;
      ctx.shadowBlur = sizePx * 0.25 * amount;
      ctx.shadowOffsetX = sizePx * 0.04 * amount;
      ctx.shadowOffsetY = sizePx * 0.06 * amount;
    } else ctx.shadowColor = 'transparent';
  }

  function drawElement(ctx, el, W, H, ppm) {
    if (el.hidden) return;
    const P = page();
    ctx.save();
    ctx.translate(el.x * W, el.y * H);
    ctx.rotate(el.rot * Math.PI / 180);
    if (el.type === 'text') {
      const L = layoutText(ctx, el, ppm);
      el._hmm = L.boxH / ppm; el._wmm = L.boxW / ppm;
      if (L.pad) {
        roundRectPath(ctx, -L.boxW / 2, -L.boxH / 2, L.boxW, L.boxH, el.boxRad * ppm);
        if (el.boxA > 0) {
          ctx.save(); setShadow(ctx, el.shadow * 0.8, L.px); ctx.fillStyle = hexA(el.box, el.boxA); ctx.fill(); ctx.restore();
        }
        if (el.boxBorderW > 0) { ctx.lineWidth = el.boxBorderW * PT_MM * ppm; ctx.strokeStyle = el.boxBorder; ctx.stroke(); }
      }
      ctx.textBaseline = 'middle';
      ctx.textAlign = el.align;
      const ax = el.align === 'left' ? -el.w * ppm / 2 : el.align === 'right' ? el.w * ppm / 2 : 0;
      const sw = el.strokeW * PT_MM * ppm;
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      L.lines.forEach((line, i) => {
        const y = -L.textH / 2 + L.lineH * (i + 0.5) + (L.pad ? L.px * 0.05 : 0);
        // compensación del espaciado final cuando se centra
        const lx = ax + (el.align === 'center' && el.spacing ? el.spacing * L.px / 2 : 0);
        ctx.save();
        setShadow(ctx, L.pad && el.boxA > 0.5 ? el.shadow * 0.5 : el.shadow, L.px);
        if (sw > 0) {
          ctx.strokeStyle = el.stroke; ctx.lineWidth = sw * 2;
          ctx.strokeText(line, lx, y);
          ctx.shadowColor = 'transparent';
        }
        ctx.fillStyle = el.color;
        ctx.fillText(line, lx, y);
        ctx.restore();
      });
    } else if (el.type === 'shape') {
      el._wmm = el.w; el._hmm = el.h;
      drawShape(ctx, el, ppm);
    } else if (el.type === 'qr') {
      const w = el.w * ppm;
      el._hmm = el.w; el._wmm = el.w;
      ctx.globalAlpha = el.op;
      drawQr(ctx, el, w);
    } else {
      const img = el.type === 'logo' ? getLogoImg(el.color) : getAssetImg(el.asset);
      const w = el.w * ppm, ar = imgAspect(el), h = w / ar;
      el._hmm = h / ppm; el._wmm = el.w;
      if (img) {
        ctx.globalAlpha = el.op;
        const r = (el.rad || 0) * ppm;
        if (r > 0 || el.borderW > 0) {
          if (el.shadow > 0) { ctx.save(); setShadow(ctx, el.shadow, Math.min(w, h) * 0.3); roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore(); }
          ctx.save(); roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
          ctx.restore();
          if (el.borderW > 0) { roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.lineWidth = el.borderW * PT_MM * ppm; ctx.strokeStyle = el.border; ctx.stroke(); }
        } else {
          setShadow(ctx, el.shadow, Math.min(w, h) * (el.type === 'logo' ? 0.12 : 0.3));
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
        }
      }
    }
    ctx.restore();
    void P;
  }

  function renderPoster(ctx, W, H, bgCanvas) {
    const ppm = W / page().w;
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, W, H); else drawBackground(ctx, W, H);
    state.elements.forEach(el => drawElement(ctx, el, W, H, ppm));
  }

  // ---------- vista previa ----------
  const canvas = $('poster');
  const pctx = canvas.getContext('2d');
  let bgCache = null, bgKey = '';
  let cssPerMm = 1;
  let rafPending = false;

  function invalidateBg() { bgKey = ''; }
  // ---------- zoom ----------
  // zoom = 1 es «ajustado a la pantalla»; el porcentaje se muestra respecto a eso
  let zoom = 1;
  const ZMIN = 0.25, ZMAX = 6;
  const scroller = $('scroller');
  function setZoom(z, clientX, clientY) {
    z = clamp(z, ZMIN, ZMAX);
    const r0 = canvas.getBoundingClientRect();
    const sr = scroller.getBoundingClientRect();
    if (clientX === undefined) { clientX = sr.left + sr.width / 2; clientY = sr.top + sr.height / 2; }
    const fx = (clientX - r0.left) / r0.width, fy = (clientY - r0.top) / r0.height;
    zoom = z;
    fitCanvas();
    const r1 = canvas.getBoundingClientRect();
    scroller.scrollLeft += (r1.left + fx * r1.width) - clientX;
    scroller.scrollTop += (r1.top + fy * r1.height) - clientY;
  }
  const zoomStep = (dir, x, y) => setZoom(zoom * (dir > 0 ? 1.25 : 0.8), x, y);
  $('zIn').addEventListener('click', () => zoomStep(1));
  $('zOut').addEventListener('click', () => zoomStep(-1));
  $('zFit').addEventListener('click', () => setZoom(1));
  $('zPct').addEventListener('click', () => setZoom(1));
  scroller.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-clamp(e.deltaY, -100, 100) * 0.002), e.clientX, e.clientY);
  }, { passive: false });
  // desplazar con Espacio + arrastrar o con el botón central del ratón
  let spaceDown = false, pan = null;
  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); if (!spaceDown) { spaceDown = true; scroller.classList.add('pan'); } }
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; scroller.classList.remove('pan'); } });
  scroller.addEventListener('pointerdown', e => {
    if (!(spaceDown || e.button === 1)) return;
    e.preventDefault(); e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, sl: scroller.scrollLeft, st: scroller.scrollTop };
    scroller.classList.add('panning');
    scroller.setPointerCapture(e.pointerId);
  }, true);
  scroller.addEventListener('pointermove', e => {
    if (!pan) return;
    scroller.scrollLeft = pan.sl - (e.clientX - pan.x);
    scroller.scrollTop = pan.st - (e.clientY - pan.y);
  });
  scroller.addEventListener('pointerup', () => { pan = null; scroller.classList.remove('panning'); });

  function fitCanvas() {
    const P = page();
    const availW = scroller.clientWidth - 44, availH = scroller.clientHeight - 44;
    const fitW = Math.max(150, Math.min(availW, availH * P.w / P.h));
    const cssW = fitW * zoom;
    const cssH = cssW * P.h / P.w;
    $('zPct').textContent = Math.round(zoom * 100) + ' %';
    // limita los píxeles del lienzo para que el zoom alto no agote la memoria
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16e6 / (cssW * cssH)));
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; invalidateBg(); }
    cssPerMm = cssW / P.w;
    requestRender();
  }
  function requestRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; renderPreview(); });
  }
  function renderPreview() {
    if (!state) return;
    const W = canvas.width, H = canvas.height;
    const key = JSON.stringify([state.bg, W, H, state.bg.mode === 'image' ? !!getAssetImg(state.bg.asset) : state.bg.mode === 'ai' ? !!getAssetImg(state.bg.aiAsset) : !!getLogoImg('#000000')]);
    if (key !== bgKey) {
      bgCache = document.createElement('canvas');
      bgCache.width = W; bgCache.height = H;
      drawBackground(bgCache.getContext('2d'), W, H);
      bgKey = key;
    }
    pctx.clearRect(0, 0, W, H);
    renderPoster(pctx, W, H, bgCache);
    updateSelBox();
  }

  // ---------- selección e interacción ----------
  const selBox = $('selBox');
  function elBoxMm(el) {
    const P = page();
    return { cx: el.x * P.w, cy: el.y * P.h, w: el._wmm || el.w, h: el._hmm || 20 };
  }
  function updateSelBox() {
    const el = selected();
    if (!el || el.hidden) { selBox.classList.add('hidden'); return; }
    const b = elBoxMm(el);
    selBox.classList.remove('hidden');
    selBox.style.left = (b.cx - b.w / 2) * cssPerMm + 'px';
    selBox.style.top = (b.cy - b.h / 2) * cssPerMm + 'px';
    selBox.style.width = b.w * cssPerMm + 'px';
    selBox.style.height = b.h * cssPerMm + 'px';
    selBox.style.transform = `rotate(${el.rot}deg)`;
    selBox.querySelector('.h-w').style.display = el.type === 'text' || el.type === 'shape' ? '' : 'none';
    selBox.querySelector('.h-h').style.display = el.type === 'shape' ? '' : 'none';
  }
  function toMm(ev) {
    const r = canvas.getBoundingClientRect();
    const P = page();
    return { x: (ev.clientX - r.left) / r.width * P.w, y: (ev.clientY - r.top) / r.height * P.h };
  }
  function toLocal(el, p) {
    const b = elBoxMm(el);
    const a = -el.rot * Math.PI / 180;
    const dx = p.x - b.cx, dy = p.y - b.cy;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a), b };
  }
  function hitTest(p) {
    for (let i = state.elements.length - 1; i >= 0; i--) {
      const el = state.elements[i];
      if (el.hidden) continue;
      const l = toLocal(el, p);
      const m = 1.5;
      if (Math.abs(l.x) <= l.b.w / 2 + m && Math.abs(l.y) <= l.b.h / 2 + m) return el;
    }
    return null;
  }

  let drag = null;
  canvas.addEventListener('pointerdown', ev => {
    const p = toMm(ev);
    const el = hitTest(p);
    select(el ? el.id : null);
    if (el) {
      drag = { mode: 'move', el, p0: p, x0: el.x, y0: el.y };
      canvas.setPointerCapture(ev.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  });
  selBox.addEventListener('pointerdown', ev => {
    const h = ev.target.dataset.h;
    const el = selected();
    if (!h || !el) return;
    ev.stopPropagation(); ev.preventDefault();
    const p = toMm(ev);
    const b = elBoxMm(el);
    drag = { mode: h, el, p0: p, w0: el.w, h0: el.h, size0: el.size, pad0: el.boxPad, d0: Math.hypot(p.x - b.cx, p.y - b.cy) || 1, b };
    ev.target.setPointerCapture(ev.pointerId);
    ev.target.addEventListener('pointermove', onDragMove);
    ev.target.addEventListener('pointerup', onDragEnd, { once: true });
  });
  canvas.addEventListener('pointermove', ev => {
    if (drag) { onDragMove(ev); return; }
    canvas.style.cursor = hitTest(toMm(ev)) ? 'move' : 'default';
  });
  canvas.addEventListener('pointerup', onDragEnd);
  canvas.addEventListener('dblclick', ev => {
    const el = hitTest(toMm(ev));
    if (el && el.type === 'text') { select(el.id); $('tText').focus(); $('tText').select(); }
  });

  function onDragMove(ev) {
    if (!drag) return;
    const el = drag.el, P = page();
    const p = toMm(ev);
    if (drag.mode === 'move') {
      let x = drag.x0 + (p.x - drag.p0.x) / P.w;
      let y = drag.y0 + (p.y - drag.p0.y) / P.h;
      const snap = 1.5;
      const sx = Math.abs(x * P.w - P.w / 2) < snap, sy = Math.abs(y * P.h - P.h / 2) < snap;
      if (sx) x = 0.5;
      if (sy) y = 0.5;
      $('guideV').classList.toggle('hidden', !sx);
      $('guideH').classList.toggle('hidden', !sy);
      el.x = x; el.y = y;
    } else if (drag.mode === 'scale') {
      const f = Math.max(0.05, Math.hypot(p.x - drag.b.cx, p.y - drag.b.cy) / drag.d0);
      el.w = clamp(drag.w0 * f, 2, 1200);
      if (el.type === 'shape') el.h = clamp(drag.h0 * f, 2, 1200);
      if (el.type === 'text') { el.size = Math.round(clamp(drag.size0 * f, 3, 600) * 10) / 10; el.boxPad = Math.round(drag.pad0 * f * 10) / 10; }
    } else if (drag.mode === 'w') {
      const l = toLocal(el, p);
      el.w = el.type === 'shape' ? clamp(Math.abs(l.x) * 2, 2, 1200) : clamp(Math.abs(l.x) * 2 - 2 * (el.boxA > 0 || el.boxBorderW > 0 ? el.boxPad : 0), 10, 600);
    } else if (drag.mode === 'h') {
      const l = toLocal(el, p);
      el.h = clamp(Math.abs(l.y) * 2, 2, 1200);
    } else if (drag.mode === 'rot') {
      let a = Math.atan2(p.y - drag.b.cy, p.x - drag.b.cx) * 180 / Math.PI + 90;
      if (a > 180) a -= 360;
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      else for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(a - s) < 4) a = s;
      el.rot = Math.round(a);
    }
    requestRender();
    fillProps();
  }
  function onDragEnd(ev) {
    if (!drag) return;
    if (ev && ev.target && ev.target.removeEventListener) ev.target.removeEventListener('pointermove', onDragMove);
    drag = null;
    canvas.style.cursor = 'default';
    $('guideV').classList.add('hidden'); $('guideH').classList.add('hidden');
    commit();
  }

  function select(id) {
    selectedId = id;
    renderLayers();
    fillProps();
    requestRender();
  }

  // ---------- capas ----------
  function elName(el) {
    if (el.type === 'logo') return 'Logo Avalon';
    if (el.type === 'image') return 'Imagen';
    if (el.type === 'shape') return 'Forma: ' + (el.shape === 'polygon' ? ({ 3: 'Triángulo', 4: 'Rombo', 6: 'Hexágono' }[el.sides] || `Polígono de ${el.sides} lados`) : SHAPE_NAMES[el.shape]);
    if (el.type === 'qr') return el.url === MAP_URL ? 'QR Cómo llegar' : /instagram/i.test(el.url) ? 'QR Instagram' : el.url === WEB_URL ? 'QR Web' : 'Código QR';
    const t = el.text.replace(/\s+/g, ' ').trim();
    return t.length > 28 ? t.slice(0, 28) + '…' : (t || '(texto vacío)');
  }
  function renderLayers() {
    const ul = $('layers');
    ul.innerHTML = '';
    [...state.elements].reverse().forEach(el => {
      const li = document.createElement('li');
      if (el.id === selectedId) li.classList.add('on');
      if (el.hidden) li.classList.add('off');
      const ic = el.type === 'text' ? '✎' : el.type === 'logo' ? '🐉' : el.type === 'qr' ? '▦' : el.type === 'shape' ? '◆' : '🖼';
      li.innerHTML = `<span class="ic">${ic}</span><span class="nm"></span><button class="eye" title="Mostrar / ocultar">${el.hidden ? '◌' : '👁'}</button>`;
      li.querySelector('.nm').textContent = elName(el);
      li.addEventListener('click', e => {
        if (e.target.classList.contains('eye')) { el.hidden = !el.hidden; commit(); renderLayers(); requestRender(); return; }
        select(el.id);
      });
      ul.appendChild(li);
    });
    if (!state.elements.length) ul.innerHTML = '<li class="hint">No hay elementos. Añade un texto o una imagen.</li>';
  }

  // ---------- panel de propiedades ----------
  const fontSel = $('tFont');
  // ---------- fuentes propias ----------
  // nombre -> dataURL. Se guardan en el navegador y dentro del archivo .avalon.json
  const FONT_STORE = 'avalon-fuentes-v1';
  let customFonts = {};
  const folderFonts = new Set(); // fuentes que vienen de la carpeta «fuentes» del programa
  function buildFontSelect() {
    const cur = fontSel.value;
    fontSel.innerHTML = '';
    const g1 = document.createElement('optgroup'); g1.label = 'Incluidas';
    FONTS.forEach(([f, label]) => { const o = document.createElement('option'); o.value = f; o.textContent = label; o.style.fontFamily = `"${f}"`; g1.appendChild(o); });
    fontSel.appendChild(g1);
    const names = Object.keys(customFonts).sort();
    [['Carpeta fuentes', names.filter(n => folderFonts.has(n))], ['Añadidas aquí', names.filter(n => !folderFonts.has(n))]].forEach(([label, list]) => {
      if (!list.length) return;
      const g = document.createElement('optgroup'); g.label = label;
      list.forEach(f => { const o = document.createElement('option'); o.value = f; o.textContent = f; o.style.fontFamily = `"${f}"`; g.appendChild(o); });
      fontSel.appendChild(g);
    });
    // una fuente usada por un texto pero que no está disponible
    const el = selected();
    if (el && el.type === 'text' && ![...fontSel.options].some(o => o.value === el.font)) {
      const o = document.createElement('option'); o.value = el.font; o.textContent = el.font + ' (no disponible)'; fontSel.appendChild(o);
    }
    if (cur) fontSel.value = cur;
  }
  async function registerFont(name, dataUrl) {
    if (customFonts[name] === dataUrl && [...document.fonts].some(f => f.family.replace(/"/g, '') === name)) return;
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    const face = new FontFace(name, buf);
    await face.load();
    document.fonts.add(face);
    customFonts[name] = dataUrl;
    invalidateBg(); requestRender();
  }
  function saveFontStore() {
    const own = {};
    Object.keys(customFonts).forEach(n => { if (!folderFonts.has(n)) own[n] = customFonts[n]; });
    try { localStorage.setItem(FONT_STORE, JSON.stringify(own)); }
    catch (e) { toast('No cabe la fuente en la memoria del navegador: usa «Guardar» para conservarla en el archivo del cartel'); }
  }
  async function loadFonts(map) {
    for (const [n, d] of Object.entries(map || {})) {
      try { await registerFont(n, d); } catch (e) { console.warn('Fuente no válida', n, e); }
    }
    buildFontSelect(); fillProps();
  }
  function usedFonts() {
    const out = {};
    state.elements.forEach(e => { if (e.type === 'text' && customFonts[e.font]) out[e.font] = customFonts[e.font]; });
    return out;
  }
  $('btnAddFont').addEventListener('click', () => $('fileFont').click());
  $('fileFont').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = '';
    let last = null;
    for (const f of files) {
      let name = f.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ').replace(/["'\\]/g, '').trim() || 'Fuente';
      if (FONTS.some(([n]) => n === name)) name += ' (propia)';
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
      try { await registerFont(name, dataUrl); last = name; }
      catch (err) { toast(`«${f.name}» no es una fuente válida`); }
    }
    if (!last) return;
    saveFontStore();
    buildFontSelect();
    const el = selected();
    if (el && el.type === 'text') { el.font = last; fillProps(); requestRender(); commit(); }
    toast(`Fuente «${last}» añadida` + (el && el.type === 'text' ? ' y aplicada al texto seleccionado' : '. Elígela en «Tipografía»'));
  });
  buildFontSelect();

  const sw = $('logoSwatches');
  LOGO_SWATCHES.forEach(c => {
    const b = document.createElement('button'); b.style.background = c; b.title = c;
    b.addEventListener('click', () => { const el = selected(); if (el) { el.color = c; $('logoColor').value = c; requestRender(); commit(); } });
    sw.appendChild(b);
  });

  function setVal(id, v) { const e = $(id); if (e.type === 'checkbox') e.checked = !!v; else e.value = v; }
  // campos que se muestran en medidas reales del papel elegido (el estado guarda medidas en espacio A4)
  const SCALED = new Set(['tSize', 'tBoxPad', 'tBoxRad', 'iRad', 'iBorderW', 'eW', 'eH', 'sFeather']);
  const shown = v => Math.round(v * kPaper() * 10) / 10;
  function fillProps() {
    const el = selected();
    $('props').classList.toggle('hidden', !el);
    if (!el) return;
    const isText = el.type === 'text';
    $('pText').classList.toggle('hidden', !isText);
    $('pImage').classList.toggle('hidden', isText);
    $('pShape').classList.toggle('hidden', el.type !== 'shape');
    $('eHBox').classList.toggle('hidden', el.type !== 'shape');
    $('propsTitle').textContent = isText ? 'Texto seleccionado' : el.type === 'logo' ? 'Logo seleccionado' : el.type === 'qr' ? 'Código QR seleccionado' : el.type === 'shape' ? 'Forma seleccionada' : 'Imagen seleccionada';
    setVal('eW', Math.round(el.w * kPaper()));
    if (el.type === 'shape') setVal('eH', Math.round(el.h * kPaper()));
    setVal('eRot', el.rot); setVal('eRotR', el.rot); $('eRotV').textContent = el.rot + '°';
    if (el.type === 'shape') {
      setVal('sShape', el.shape); setVal('sSides', el.sides); setVal('sInner', el.inner); $('sInnerV').textContent = Math.round((1 - el.inner) * 100) + '%';
      setVal('sFill', el.fill); setVal('sNoFill', el.noFill);
      setVal('sFeather', shown(el.feather)); $('sFeatherV').textContent = shown(el.feather) + ' mm';
      $('sSidesBox').classList.toggle('hidden', el.shape === 'rect' || el.shape === 'ellipse');
      $('sInnerBox').classList.toggle('hidden', el.shape !== 'star');
    }
    if (isText) {
      if (document.activeElement !== $('tText')) setVal('tText', el.text);
      buildFontSelect(); setVal('tFont', el.font); setVal('tSize', shown(el.size)); setVal('tColor', el.color);
      setVal('tBold', el.bold); setVal('tItalic', el.italic); setVal('tUpper', el.upper);
      setVal('tLine', el.line); $('tLineV').textContent = el.line.toFixed(2);
      setVal('tSpacing', el.spacing); $('tSpacingV').textContent = el.spacing.toFixed(2);
      setVal('tStroke', el.stroke); setVal('tStrokeW', el.strokeW);
      setVal('tShadow', el.shadow); $('tShadowV').textContent = Math.round(el.shadow * 100) + '%';
      setVal('tBox', el.box); setVal('tBoxA', el.boxA); setVal('tBoxPad', shown(el.boxPad)); setVal('tBoxRad', shown(el.boxRad));
      setVal('tBoxBorder', el.boxBorder); setVal('tBoxBorderW', el.boxBorderW);
      document.querySelectorAll('#tAlign button').forEach(b => b.classList.toggle('on', b.dataset.a === el.align));
    } else {
      $('logoColorRow').classList.toggle('hidden', el.type !== 'logo');
      $('iRadBox').classList.toggle('hidden', el.type === 'shape' && el.shape !== 'rect');
      $('btnReplaceImg').classList.toggle('hidden', el.type !== 'image');
      if (el.type === 'logo') setVal('logoColor', el.color);
      $('qrBox').classList.toggle('hidden', el.type !== 'qr');
      if (el.type === 'qr') { if (document.activeElement !== $('qUrl')) setVal('qUrl', el.url); setVal('qColor', el.color); setVal('qBg', el.bg); }
      setVal('iOp', el.op); $('iOpV').textContent = Math.round(el.op * 100) + '%';
      setVal('iShadow', el.shadow); $('iShadowV').textContent = Math.round(el.shadow * 100) + '%';
      setVal('iRad', shown(el.rad)); setVal('iBorderW', shown(el.borderW)); setVal('iBorder', el.border);
    }
  }

  function bind(id, key, parse) {
    const e = $(id);
    const handler = () => {
      const el = selected(); if (!el) return;
      let v = e.type === 'checkbox' ? e.checked : e.value;
      if (parse) v = parse(v);
      if (typeof v === 'number' && isNaN(v)) return;
      if (SCALED.has(id)) v = v / kPaper();
      el[key] = v;
      requestRender();
      if (key === 'text') renderLayers();
      if (e.type === 'range') fillProps();
      commitSoon();
    };
    e.addEventListener('input', handler);
    e.addEventListener('change', () => { handler(); commit(); });
  }
  const num = v => parseFloat(v);
  bind('tText', 'text'); bind('tFont', 'font'); bind('tSize', 'size', num); bind('tColor', 'color');
  bind('tBold', 'bold'); bind('tItalic', 'italic'); bind('tUpper', 'upper');
  bind('tLine', 'line', num); bind('tSpacing', 'spacing', num);
  bind('tStroke', 'stroke'); bind('tStrokeW', 'strokeW', num); bind('tShadow', 'shadow', num);
  bind('tBox', 'box'); bind('tBoxA', 'boxA', num); bind('tBoxPad', 'boxPad', num); bind('tBoxRad', 'boxRad', num);
  bind('tBoxBorder', 'boxBorder'); bind('tBoxBorderW', 'boxBorderW', num);
  bind('logoColor', 'color'); bind('iOp', 'op', num); bind('iShadow', 'shadow', num);
  bind('iRad', 'rad', num); bind('iBorderW', 'borderW', num); bind('iBorder', 'border');
  bind('qUrl', 'url'); bind('qColor', 'color'); bind('qBg', 'bg');
  bind('eW', 'w', num); bind('eH', 'h', num); bind('eRot', 'rot', num); bind('eRotR', 'rot', num);
  bind('sShape', 'shape'); bind('sSides', 'sides', v => clamp(Math.round(num(v)), 3, 16)); bind('sInner', 'inner', num);
  bind('sFill', 'fill'); bind('sNoFill', 'noFill'); bind('sFeather', 'feather', num);
  $('sShape').addEventListener('change', () => { renderLayers(); fillProps(); });
  $('sSides').addEventListener('change', renderLayers);
  document.querySelectorAll('#rotBtns button').forEach(b => b.addEventListener('click', () => {
    const el = selected(); if (!el) return;
    const d = +b.dataset.r;
    let r = d === 0 ? 0 : el.rot + d;
    if (r > 180) r -= 360; if (r < -180) r += 360;
    el.rot = r; fillProps(); requestRender(); commit();
  }));
  document.querySelectorAll('#shapeBtns button').forEach(b => b.addEventListener('click', () => {
    const el = shapeEl(Object.assign({}, SHAPE_PRESETS[b.dataset.s]));
    // las formas nuevas van detrás de los textos para servir de fondo
    const firstText = state.elements.findIndex(e => e.type === 'text');
    state.elements.splice(firstText < 0 ? state.elements.length : firstText, 0, el);
    select(el.id); commit();
    toast('Forma añadida detrás de los textos. Usa «▲ Delante» para subirla.');
  }));
  document.querySelectorAll('#tAlign button').forEach(b => b.addEventListener('click', () => {
    const el = selected(); if (!el) return; el.align = b.dataset.a; fillProps(); requestRender(); commit();
  }));

  $('btnCenterH').addEventListener('click', () => { const el = selected(); if (el) { el.x = 0.5; requestRender(); commit(); } });
  $('btnDup').addEventListener('click', duplicate);
  $('btnDel').addEventListener('click', removeSelected);
  $('btnUp').addEventListener('click', () => moveLayer(1));
  $('btnDown').addEventListener('click', () => moveLayer(-1));

  function duplicate() {
    const el = selected(); if (!el) return;
    const c = JSON.parse(JSON.stringify(el));
    c.id = uid(); c.role = null; c.x = clamp(c.x + 0.03, 0, 1); c.y = clamp(c.y + 0.03, 0, 1);
    state.elements.push(c);
    select(c.id); commit();
  }
  function removeSelected() {
    const el = selected(); if (!el) return;
    state.elements = state.elements.filter(e => e !== el);
    select(null); commit();
  }
  function moveLayer(d) {
    const el = selected(); if (!el) return;
    const i = state.elements.indexOf(el), j = clamp(i + d, 0, state.elements.length - 1);
    state.elements.splice(i, 1); state.elements.splice(j, 0, el);
    renderLayers(); requestRender(); commit();
  }

  // ---------- añadir elementos ----------
  $('addText').addEventListener('click', () => {
    const el = textEl({ text: 'Nuevo texto', font: 'Cinzel', size: 22, bold: true, w: Math.min(150, page().w - 20) });
    state.elements.push(el); select(el.id); commit();
    $('tText').focus(); $('tText').select();
  });
  $('addBanner').addEventListener('click', () => {
    const el = textEl({ text: '¡ENTRADA LIBRE!', font: 'Oswald', size: 24, bold: true, color: '#ffffff', box: '#af1b11', boxA: 0.95, boxPad: 3, boxRad: 1, boxBorder: '#e8c675', boxBorderW: 0, w: 90, y: 0.75, rot: -4, shadow: 0.5, spacing: 0.05 });
    state.elements.push(el); select(el.id); commit();
  });
  // El QR del mapa va en la esquina inferior derecha y el de Instagram en la izquierda
  function addQr(url, label, msg, left) {
    const P = page();
    const q = qrEl({ url, x: left ? 24 / P.w : 1 - 24 / P.w, y: 1 - 30 / P.h, w: 30 });
    const t = textEl({ text: label, font: 'Oswald', size: 10, bold: true, color: '#ffffff', w: 44, x: q.x, y: q.y + 19.5 / P.h, shadow: 0.8 });
    state.elements.push(q, t);
    select(q.id); commit();
    toast(msg);
  }
  $('addQr').addEventListener('click', () => addQr(MAP_URL, 'Cómo llegar', 'QR con la ubicación del club añadido. Pruébalo con la cámara del móvil.'));
  $('addQrIg').addEventListener('click', () => addQr(IG_URL, IG_HANDLE, 'QR al Instagram del club añadido.', true));
  const setQrUrl = u => { const el = selected(); if (el && el.type === 'qr') { el.url = u; fillProps(); requestRender(); commit(); } };
  $('qMap').addEventListener('click', () => setQrUrl(MAP_URL));
  $('qIg').addEventListener('click', () => setQrUrl(IG_URL));
  $('qWeb').addEventListener('click', () => setQrUrl(WEB_URL));
  $('addLogo').addEventListener('click', () => {
    const el = logoEl({ w: 60, y: 0.5, color: '#af1b11' });
    state.elements.push(el); select(el.id); commit();
  });
  $('addImage').addEventListener('click', () => $('fileImg').click());
  $('fileImg').addEventListener('change', async e => {
    for (const f of e.target.files) await addImageFile(f);
    e.target.value = '';
  });
  $('btnReplaceImg').addEventListener('click', () => $('fileReplace').click());
  $('fileReplace').addEventListener('change', async e => {
    const f = e.target.files[0]; const el = selected();
    if (f && el && el.type === 'image') { el.asset = await importAsset(f); requestRender(); commit(); }
    e.target.value = '';
  });

  async function importAsset(file) {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    let data = url;
    try {
      const img = await loadImage(url);
      const max = 3500;
      if (Math.max(img.naturalWidth, img.naturalHeight) > max) {
        const s = max / Math.max(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        data = /png|gif|webp|svg/.test(file.type) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
      }
    } catch (err) { toast('No se pudo leer la imagen'); throw err; }
    const id = 'a' + uid();
    assets[id] = data;
    await loadImage(data).then(i => imgCache.set(id, i));
    return id;
  }
  async function addImageFile(file, at) {
    if (!file || !/^image\//.test(file.type)) return;
    const id = await importAsset(file);
    const img = imgCache.get(id);
    const P = page();
    const el = imageEl({ asset: id, w: Math.min(80, P.w * 0.5), _ar: img.naturalWidth / img.naturalHeight });
    if (at) { el.x = at.x / P.w; el.y = at.y / P.h; }
    state.elements.push(el);
    select(el.id); commit();
  }

  // arrastrar y soltar / pegar
  const wrap = $('posterWrap');
  ['dragenter', 'dragover'].forEach(t => wrap.addEventListener(t, e => { e.preventDefault(); wrap.classList.add('drop'); }));
  ['dragleave', 'drop'].forEach(t => wrap.addEventListener(t, () => wrap.classList.remove('drop')));
  wrap.addEventListener('drop', async e => {
    e.preventDefault();
    const files = [...e.dataTransfer.files].filter(f => /^image\//.test(f.type));
    if (!files.length) return;
    if (state.bg.mode === 'image') { await setBgImage(files[0]); return; }
    for (const f of files) await addImageFile(f, toMm(e));
  });
  document.addEventListener('paste', async e => {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const item = [...(e.clipboardData || {}).items || []].find(i => /^image\//.test(i.type));
    if (item) { e.preventDefault(); await addImageFile(item.getAsFile()); }
  });

  // ---------- fondo ----------
  function syncBgControls() {
    const bg = state.bg;
    document.querySelectorAll('#bgModeSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === bg.mode));
    $('bgThemeBox').classList.toggle('hidden', bg.mode !== 'theme');
    $('bgImageBox').classList.toggle('hidden', bg.mode !== 'image' && bg.mode !== 'ai');
    $('bgFileBox').classList.toggle('hidden', bg.mode !== 'image');
    $('bgAiBox').classList.toggle('hidden', bg.mode !== 'ai');
    if (document.activeElement !== $('aiPrompt')) setVal('aiPrompt', bg.aiPrompt || '');
    $('gradColors').classList.toggle('hidden', bg.theme !== 'degradado');
    setVal('bgFit', bg.fit); setVal('bgBlur', bg.blur); $('bgBlurV').textContent = bg.blur;
    setVal('bgDark', bg.dark); $('bgDarkV').textContent = Math.round(bg.dark * 100) + '%';
    setVal('bgVig', bg.vig); $('bgVigV').textContent = Math.round(bg.vig * 100) + '%';
    setVal('bgTint', bg.tint); setVal('bgTintA', bg.tintA);
    setVal('gc1', bg.c1); setVal('gc2', bg.c2);
    document.querySelectorAll('.thumb').forEach(t => t.classList.toggle('on', t.dataset.id === bg.theme));
    document.querySelectorAll('#orientSeg button').forEach(b => b.classList.toggle('on', b.dataset.o === state.orientation));
    setVal('layoutSel', state.layout || 'clasico');
    setVal('paperSel', state.paper);
    $('btnBgImg').textContent = state.bg.asset ? '📁 Cambiar imagen de fondo…' : '📁 Elegir imagen de fondo…';
  }
  function bgChanged(final) { syncBgControls(); requestRender(); if (final) commit(); else commitSoon(); }

  function buildThumbs() {
    const box = $('themeThumbs');
    box.innerHTML = '';
    const list = window.Backgrounds.themes;
    list.forEach((t, i) => {
      const d = document.createElement('div');
      d.className = 'thumb'; d.dataset.id = t.id; d.title = t.name;
      const c = document.createElement('canvas'); c.width = 120; c.height = 170;
      d.appendChild(c);
      const s = document.createElement('span'); s.textContent = t.name; d.appendChild(s);
      d.addEventListener('click', () => {
        if (state.bg.theme === t.id) state.bg.seed = 1 + Math.floor(Math.random() * 99999);
        state.bg.theme = t.id; state.bg.mode = 'theme'; bgChanged(true);
      });
      box.appendChild(d);
      setTimeout(() => {
        try { window.Backgrounds.draw(c.getContext('2d'), 120, 170, t.id, 2, { watermark: getLogoImg('#000000') }); } catch (e) { console.error(e); }
      }, 30 + i * 40);
    });
  }

  document.querySelectorAll('#bgModeSeg button').forEach(b => b.addEventListener('click', () => {
    state.bg.mode = b.dataset.m;
    if (b.dataset.m === 'image' && !state.bg.asset) $('fileBg').click();
    bgChanged(true);
  }));

  // ---------- fondo generado con IA (Pollinations.ai) ----------
  const AI_KEY_STORE = 'avalon-pollinations-key';
  const AI_CHIPS = [
    ['Reino de fantasía', 'epic fantasy landscape, castle on a cliff at sunset, dragon flying in the sky, dramatic clouds'],
    ['Taberna', 'cozy medieval fantasy tavern interior, warm candle light, wooden tables, adventurers, maps and dice'],
    ['Mazmorra', 'dark dungeon corridor lit by torches, ancient stone walls, treasure chest, mysterious atmosphere'],
    ['Dados de rol', 'colorful polyhedral role playing dice on a wooden table with a fantasy map, dramatic lighting, close up'],
    ['Juegos de mesa', 'top view of a wooden table full of board games, cards, meeples and dice, warm friendly light'],
    ['Wargames', 'tabletop wargame miniatures battle on a detailed terrain table, painted soldiers, smoke, dramatic lighting'],
    ['Ciencia ficción', 'science fiction space battle, starships over a planet, nebula, epic scale'],
    ['Terror', 'eerie gothic mansion in a misty forest at night, full moon, cosmic horror atmosphere']
  ];
  AI_CHIPS.forEach(([label, prompt]) => {
    const b = document.createElement('button'); b.textContent = label; b.title = prompt;
    b.addEventListener('click', () => { $('aiPrompt').value = prompt; state.bg.aiPrompt = prompt; commitSoon(); });
    $('aiChips').appendChild(b);
  });
  try { $('aiKey').value = localStorage.getItem(AI_KEY_STORE) || ''; } catch (e) { /* ignorar */ }
  $('aiKey').addEventListener('change', () => { try { localStorage.setItem(AI_KEY_STORE, $('aiKey').value.trim()); } catch (e) { /* ignorar */ } });
  $('aiPrompt').addEventListener('input', () => { state.bg.aiPrompt = $('aiPrompt').value; commitSoon(); });
  function aiStatus(msg, cls) { const e = $('aiStatus'); e.textContent = msg; e.className = 'hint' + (cls ? ' ' + cls : ''); }
  // tamaño de la imagen con la proporción del papel (múltiplos de 16)
  function aiSize() {
    const P = page();
    const long = 1440, short = Math.round(long * Math.min(P.w, P.h) / Math.max(P.w, P.h) / 16) * 16;
    return P.w < P.h ? [short, long] : [long, short];
  }
  function blobToDataUrl(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }); }
  function imgToDataUrl(url) {
    return new Promise((res, rej) => {
      const i = new Image(); i.crossOrigin = 'anonymous';
      i.onload = () => {
        try { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); res(c.toDataURL('image/jpeg', 0.92)); }
        catch (e) { rej(new Error('cors')); }
      };
      i.onerror = () => rej(new Error('red'));
      i.src = url;
    });
  }
  let aiBusy = false;
  // ----- proveedor 1: Pollinations (rápido; sin clave puede estar saturado) -----
  async function genPollinations(full, w, h, seed, key) {
    const enc = encodeURIComponent(full);
    const url = key
      ? `https://gen.pollinations.ai/image/${enc}?width=${w}&height=${h}&seed=${seed}&nologo=true&key=${encodeURIComponent(key)}`
      : `https://image.pollinations.ai/prompt/${enc}?width=${w}&height=${h}&seed=${seed}&nologo=true&model=flux`;
    let r;
    try {
      r = await fetch(url, { signal: aiCtrl.signal });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      // puede ser falta de internet o un bloqueo del navegador: probamos cargándola como imagen
      try { return await imgToDataUrl(url); }
      catch (e2) {
        throw new Error(e2.message === 'cors' ? 'El navegador no deja usar la imagen generada (bloqueo de seguridad). Prueba con AI Horde.'
          : 'No se ha podido conectar con Pollinations. Comprueba la conexión a internet.');
      }
    }
    if (!r.ok) {
      throw new Error(r.status === 401 || r.status === 403 ? 'La clave de Pollinations no es válida o no tiene saldo. Revísala o bórrala para probar sin clave.'
        : r.status === 402 || r.status === 429 ? 'Pollinations está saturado para peticiones sin clave. Prueba con «AI Horde», espera un minuto o pon una clave gratuita.'
        : `Pollinations ha respondido con un error (${r.status}). Prueba de nuevo en un rato o usa AI Horde.`);
    }
    const blob = await r.blob();
    if (!/^image\//.test(blob.type)) throw new Error('Pollinations no ha devuelto una imagen. Prueba con otra descripción.');
    return blobToDataUrl(blob);
  }

  // ----- proveedor 2: AI Horde (comunidad de voluntarios; sin registro, pero con cola) -----
  const HORDE = 'https://aihorde.net/api/v2';
  const HORDE_ANON = '0000000000';
  let hordeJob = null;
  async function hordeFetch(path, opts, key) {
    const r = await fetch(HORDE + path, Object.assign({}, opts, {
      signal: aiCtrl.signal,
      headers: Object.assign({ 'apikey': key || HORDE_ANON, 'Client-Agent': 'carteles-club-avalon:1.0:sin-contacto', 'Content-Type': 'application/json' }, (opts && opts.headers) || {})
    }));
    let j = null;
    try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) {
      const msg = (j && j.message) || '';
      throw new Error(r.status === 401 ? 'La clave de AI Horde no es válida. Revísala o bórrala para usar el modo anónimo.'
        : r.status === 429 ? 'AI Horde recibe demasiadas peticiones desde tu conexión. Espera un minuto.'
        : `AI Horde ha respondido con un error (${r.status})${msg ? ': ' + msg : ''}.`);
    }
    return j;
  }
  async function genHorde(full, w, h, seed, key, onProgress) {
    // sin clave (anónimo) la Horde solo acepta imágenes pequeñas: ~0,33 megapíxeles
    const big = !!key;
    const long = big ? 1024 : 640, short = Math.round(long * Math.min(w, h) / Math.max(w, h) / 64) * 64;
    const [hw, hh] = w < h ? [short, long] : [long, short];
    const body = {
      prompt: full + ' ### text, letters, watermark, signature, blurry, deformed',
      params: { sampler_name: 'k_euler_a', cfg_scale: 7, steps: big ? 30 : 25, width: hw, height: hh, n: 1, seed: String(seed), karras: true },
      nsfw: false, censor_nsfw: true, r2: true, shared: false
    };
    const sub = await hordeFetch('/generate/async', { method: 'POST', body: JSON.stringify(body) }, key);
    if (!sub || !sub.id) throw new Error('AI Horde no ha aceptado la petición. Prueba de nuevo.');
    hordeJob = { id: sub.id, key };
    const t0 = Date.now();
    for (;;) {
      await new Promise((res, rej) => { const t = setTimeout(res, 3000); aiCtrl.signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('cancelado', 'AbortError')); }, { once: true }); });
      const c = await hordeFetch('/generate/check/' + sub.id, {}, key);
      if (c.faulted) throw new Error('AI Horde no ha podido generar la imagen. Prueba de nuevo.');
      if (c.is_possible === false) throw new Error('Ahora mismo no hay ordenadores de la comunidad disponibles para esta petición. Prueba más tarde o usa Pollinations.');
      if (c.done) break;
      onProgress(c.processing > 0 ? `Dibujando la imagen… (unos ${Math.max(1, c.wait_time | 0)} s)`
        : `En cola: posición ${c.queue_position ?? '?'} · espera estimada ${(c.wait_time || 0) < 90 ? Math.max(5, c.wait_time | 0) + ' s' : Math.round(c.wait_time / 60) + ' min'}`);
      if (Date.now() - t0 > 15 * 60000) throw new Error('AI Horde está tardando demasiado (más de 15 minutos). Prueba más tarde.');
    }
    const st = await hordeFetch('/generate/status/' + sub.id, {}, key);
    hordeJob = null;
    const g = st && st.generations && st.generations[0];
    if (!g || !g.img) throw new Error('AI Horde no ha devuelto ninguna imagen. Prueba de nuevo.');
    if (g.censored) throw new Error('AI Horde ha descartado la imagen por su filtro de contenido. Cambia un poco la descripción.');
    if (!/^https?:/.test(g.img)) return 'data:image/webp;base64,' + g.img;
    try {
      const r = await fetch(g.img);
      if (!r.ok) throw new Error();
      return blobToDataUrl(await r.blob());
    } catch (e) {
      try { return await imgToDataUrl(g.img); }
      catch (e2) { throw new Error('No se ha podido descargar la imagen generada. Prueba de nuevo.'); }
    }
  }
  function cancelHorde() {
    if (!hordeJob) return;
    const { id, key } = hordeJob; hordeJob = null;
    fetch(HORDE + '/generate/status/' + id, { method: 'DELETE', headers: { 'apikey': key || HORDE_ANON, 'Client-Agent': 'carteles-club-avalon:1.0:sin-contacto' } }).catch(() => {});
  }

  let aiCtrl = null;
  async function aiGenerate(newSeed) {
    if (aiBusy) return;
    const prompt = ($('aiPrompt').value || '').trim();
    if (!prompt) { aiStatus('Escribe primero una descripción o pulsa una de las sugerencias.', 'err'); $('aiPrompt').focus(); return; }
    if (navigator.onLine === false) { aiStatus('No hay conexión a internet. La IA necesita internet; el resto del programa funciona sin ella.', 'err'); return; }
    if (window.claude) { aiStatus('En esta vista previa no se puede conectar con servicios externos. Usa el programa descargado.', 'err'); return; }
    state.bg.aiPrompt = prompt;
    if (newSeed || !state.bg.aiSeed) state.bg.aiSeed = 1 + Math.floor(Math.random() * 999999);
    const provider = $('aiProvider').value;
    const full = prompt + ', poster background, highly detailed, cinematic lighting' + ($('aiNoText').checked ? ', no text, no letters, no words, no watermark' : '');
    const [w, h] = aiSize();
    const key = ($(provider === 'horde' ? 'aiKeyHorde' : 'aiKey').value || '').trim();
    aiBusy = true; $('aiGen').disabled = $('aiVar').disabled = true;
    aiCtrl = new AbortController();
    const b = $('busy');
    const setBusy = msg => { b.firstElementChild.textContent = msg; aiStatus(msg); };
    $('busyCancel').classList.remove('hidden');
    b.classList.remove('hidden');
    let data = null, err = '';
    let to = null;
    try {
      if (provider === 'horde') {
        setBusy('✨ Enviando la petición a AI Horde…');
        data = await genHorde(full, w, h, state.bg.aiSeed, key, m => setBusy('✨ AI Horde · ' + m));
      } else {
        setBusy('✨ Generando fondo con Pollinations… (hasta 1 minuto)');
        to = setTimeout(() => aiCtrl.abort(), 120000);
        data = await genPollinations(full, w, h, state.bg.aiSeed, key);
      }
    } catch (e) {
      err = e.name === 'AbortError' ? (aiCtrl.cancelledByUser ? 'Generación cancelada.' : 'El servicio ha tardado demasiado. Prueba de nuevo.') : e.message;
      if (e.name === 'TypeError') err = 'No se ha podido conectar con el servicio. Comprueba la conexión a internet.';
      cancelHorde();
    }
    clearTimeout(to);
    b.classList.add('hidden'); $('busyCancel').classList.add('hidden');
    aiBusy = false; $('aiGen').disabled = $('aiVar').disabled = false;
    if (!data) { aiStatus(err, 'err'); return; }
    const id = 'a' + uid();
    assets[id] = data;
    await loadImage(data).then(i => imgCache.set(id, i));
    state.bg.aiAsset = id; state.bg.mode = 'ai';
    aiStatus('¡Listo! Si no te convence, pulsa «Otra variante» o cambia la descripción.', 'ok');
    bgChanged(true);
  }
  $('busyCancel').addEventListener('click', () => { if (aiCtrl) { aiCtrl.cancelledByUser = true; aiCtrl.abort(); } });
  const AI_PROV_STORE = 'avalon-ia-servicio', AI_HORDE_KEY_STORE = 'avalon-aihorde-key';
  function syncProvider() {
    const hz = $('aiProvider').value === 'horde';
    $('aiKeyPollBox').classList.toggle('hidden', hz);
    $('aiKeyHordeBox').classList.toggle('hidden', !hz);
    $('aiProvHint').textContent = hz
      ? 'AI Horde: gratis y sin registro, con ordenadores de voluntarios. Puede tardar varios minutos según la cola. Sin clave, las imágenes salen más pequeñas (640 px).'
      : 'Pollinations: gratis y rápido (10–60 s). Sin clave, a veces está saturado; entonces prueba AI Horde.';
  }
  try {
    $('aiProvider').value = localStorage.getItem(AI_PROV_STORE) || 'pollinations';
    $('aiKeyHorde').value = localStorage.getItem(AI_HORDE_KEY_STORE) || '';
  } catch (e) { /* ignorar */ }
  syncProvider();
  $('aiProvider').addEventListener('change', () => { syncProvider(); try { localStorage.setItem(AI_PROV_STORE, $('aiProvider').value); } catch (e) { /* ignorar */ } });
  $('aiKeyHorde').addEventListener('change', () => { try { localStorage.setItem(AI_HORDE_KEY_STORE, $('aiKeyHorde').value.trim()); } catch (e) { /* ignorar */ } });
  $('aiGen').addEventListener('click', () => aiGenerate(false));
  $('aiVar').addEventListener('click', () => aiGenerate(true));
  $('btnVariant').addEventListener('click', () => { state.bg.seed = 1 + Math.floor(Math.random() * 99999); bgChanged(true); });
  $('btnBgImg').addEventListener('click', () => $('fileBg').click());
  $('fileBg').addEventListener('change', async e => { const f = e.target.files[0]; if (f) await setBgImage(f); e.target.value = ''; });
  async function setBgImage(f) {
    state.bg.asset = await importAsset(f);
    state.bg.mode = 'image';
    bgChanged(true);
  }
  const bgBind = (id, key, parse) => {
    const e = $(id);
    e.addEventListener('input', () => { state.bg[key] = parse ? parse(e.value) : e.value; bgChanged(false); });
    e.addEventListener('change', () => commit());
  };
  bgBind('bgFit', 'fit'); bgBind('bgBlur', 'blur', num); bgBind('bgDark', 'dark', num); bgBind('bgVig', 'vig', num);
  bgBind('bgTint', 'tint'); bgBind('bgTintA', 'tintA', num); bgBind('gc1', 'c1'); bgBind('gc2', 'c2');

  // ---------- página ----------
  document.querySelectorAll('#orientSeg button').forEach(b => b.addEventListener('click', () => {
    if (state.orientation === b.dataset.o) return;
    const oldP = page();
    state.orientation = b.dataset.o;
    applyLayoutTo(state, state.layout || 'clasico', oldP);
    syncBgControls(); fitCanvas(); commit();
    toast('Página ' + (b.dataset.o === 'portrait' ? 'vertical' : 'horizontal') + ': elementos principales recolocados');
  }));
  $('paperSel').addEventListener('change', e => {
    state.paper = e.target.value;
    fillProps(); commit();
    toast(`Tamaño ${state.paper}: el diseño se escala tal cual, solo cambia el tamaño al exportar`);
  });
  $('btnApplyLayout').addEventListener('click', () => {
    applyLayoutTo(state, $('layoutSel').value);
    requestRender(); commit();
  });

  // ---------- historial ----------
  function snapshot() { return JSON.stringify(state, (k, v) => k.startsWith('_') ? undefined : v); }
  function commit() {
    clearTimeout(commitTimer);
    const s = snapshot();
    if (s === lastSnap) return;
    if (lastSnap) history.push(lastSnap);
    if (history.length > 80) history.shift();
    future = [];
    lastSnap = s;
    updateUndoButtons();
    autosave();
  }
  let commitTimer = null;
  function commitSoon() { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 500); }
  function restore(s) {
    state = JSON.parse(s);
    lastSnap = s;
    if (!findEl(selectedId)) selectedId = null;
    syncBgControls(); fitCanvas(); renderLayers(); fillProps(); requestRender();
    updateUndoButtons(); autosave();
  }
  function undo() { commit(); if (!history.length) return; future.push(lastSnap); restore(history.pop()); }
  function redo() { if (!future.length) return; history.push(lastSnap); restore(future.pop()); }
  function updateUndoButtons() { $('btnUndo').disabled = !history.length; $('btnRedo').disabled = !future.length; }
  $('btnUndo').addEventListener('click', undo);
  $('btnRedo').addEventListener('click', redo);

  // ---------- guardado ----------
  function usedAssets() {
    const ids = new Set(state.elements.filter(e => e.type === 'image').map(e => e.asset));
    if (state.bg.asset) ids.add(state.bg.asset);
    if (state.bg.aiAsset) ids.add(state.bg.aiAsset);
    const out = {};
    ids.forEach(id => { if (assets[id]) out[id] = assets[id]; });
    return out;
  }
  let warnedQuota = false;
  function autosave() {
    const data = JSON.stringify({ state: JSON.parse(snapshot()), assets: usedAssets() }); // las fuentes van aparte (FONT_STORE)
    try { localStorage.setItem(STORE_KEY, data); }
    catch (e) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ state: JSON.parse(snapshot()), assets: {} })); } catch (e2) { /* sin espacio */ }
      if (!warnedQuota) { warnedQuota = true; toast('Las imágenes son grandes: usa «Guardar» para no perderlas al cerrar'); }
    }
  }
  function slug() {
    const t = (state.elements.find(e => e.role === 'title') || state.elements.find(e => e.type === 'text') || { text: 'cartel' }).text;
    return ('cartel-avalon-' + (state.paper || 'A4').toLowerCase() + '-' + t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 60);
  }
  // Dentro de claude.ai las descargas pasan por la plataforma; abierto en local, descarga normal
  let claudeDl;
  const claudeDownloads = () => {
    if (!window.claude || typeof window.claude.use !== 'function') return Promise.resolve(null);
    if (!claudeDl) claudeDl = window.claude.use('downloads').catch(() => null);
    return claudeDl;
  };
  async function download(blob, name) {
    const dl = await claudeDownloads();
    if (dl) {
      try { await dl.save({ filename: name, data: blob }); }
      catch (e) { if (e && e.code !== 'declined') toast('No se pudo descargar el archivo aquí'); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('btnSave').addEventListener('click', () => {
    const data = { app: 'carteles-club-avalon', version: 1, state: JSON.parse(snapshot()), assets: usedAssets(), fonts: usedFonts() };
    download(new Blob([JSON.stringify(data)], { type: 'application/json' }), slug() + '.avalon.json');
    toast('Diseño guardado. Ábrelo con «Abrir» para seguir editándolo.');
  });
  $('btnOpen').addEventListener('click', () => $('fileOpen').click());
  $('fileOpen').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.state || !Array.isArray(data.state.elements)) throw new Error('formato');
      loadDesign(data);
      commit();
      toast('Diseño abierto');
    } catch (err) { toast('Ese archivo no es un diseño de carteles válido'); }
  });
  let newArmed = false;
  $('btnNew').addEventListener('click', () => {
    if (!newArmed) {
      newArmed = true; setTimeout(() => { newArmed = false; }, 4000);
      toast('Pulsa «Nuevo» otra vez para confirmar (se pierden los cambios no guardados)');
      return;
    }
    newArmed = false;
    state = defaultState();
    selectedId = null;
    syncBgControls(); fitCanvas(); renderLayers(); fillProps(); commit();
  });
  function loadDesign(data) {
    Object.assign(assets, data.assets || {});
    if (data.fonts && Object.keys(data.fonts).length) loadFonts(data.fonts).then(saveFontStore);
    const def = defaultState();
    state = Object.assign(def, data.state);
    if (!data.state.paper) state.paper = 'A4';
    state.bg = Object.assign(defaultState().bg, data.state.bg);
    state.elements = data.state.elements.map(el => el.type === 'text' ? textEl(el) : el.type === 'logo' ? logoEl(el) : el.type === 'qr' ? qrEl(el) : el.type === 'shape' ? shapeEl(el) : imageEl(el));
    selectedId = null;
    syncBgControls(); fitCanvas(); renderLayers(); fillProps();
  }

  // ---------- exportación ----------
  async function renderFull(dpi) {
    const P = paperMm();
    const W = Math.round(P.w / 25.4 * dpi), H = Math.round(P.h / 25.4 * dpi);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    renderPoster(ctx, W, H, null);
    return c;
  }
  async function withBusy(msg, fn) {
    const b = $('busy'); b.firstElementChild.textContent = msg; b.classList.remove('hidden');
    await new Promise(r => setTimeout(r, 50));
    try { await fn(); } catch (e) { console.error(e); toast('Error al exportar: ' + e.message); }
    finally { b.classList.add('hidden'); requestRender(); }
  }
  const toBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));
  $('btnPng').addEventListener('click', () => withBusy(`Generando PNG ${state.paper} a ${exportDpi()} ppp…`, async () => {
    const c = await renderFull(exportDpi());
    download(await toBlob(c, 'image/png'), slug() + '.png');
  }));
  $('btnPdf').addEventListener('click', () => withBusy(`Generando PDF ${state.paper}…`, async () => {
    const c = await renderFull(exportDpi());
    const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.93)).arrayBuffer());
    const P = paperMm();
    download(window.makePagePdf(jpg, c.width, c.height, P.w, P.h), slug() + '.pdf');
  }));
  $('btnSvg').addEventListener('click', () => withBusy('Generando SVG editable…', async () => {
    const svg = window.AvalonSvg.build({
      state, page, paperMm, drawBackground, layoutText, qrMatrix, imgAspect, assets, customFonts,
      bgDpi: Math.min(200, exportDpi())
    });
    download(new Blob([svg], { type: 'image/svg+xml' }), slug() + '.svg');
  }));
  $('btnPrint').addEventListener('click', () => withBusy('Preparando impresión…', async () => {
    const c = await renderFull(Math.min(200, exportDpi()));
    const P = paperMm();
    const url = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.92));
    const land = state.orientation === 'landscape';
    const f = $('printFrame');
    f.srcdoc = `<!DOCTYPE html><html><head><style>@page{size:${P.w}mm ${P.h}mm;margin:0}html,body{margin:0}img{display:block;width:${P.w}mm;height:${P.h}mm}</style></head><body><img src="${url}"></body></html>`;
    await new Promise(res => { f.onload = res; });
    const img = f.contentDocument.querySelector('img');
    if (!img.complete) await new Promise(res => { img.onload = res; });
    f.contentWindow.focus(); f.contentWindow.print();
  }));

  // ---------- teclado ----------
  document.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); $('btnSave').click(); return; }
    if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoomStep(1); return; }
    if (mod && (e.key === '-' || e.key === '_')) { e.preventDefault(); zoomStep(-1); return; }
    if (mod && e.key === '0') { e.preventDefault(); setZoom(1); return; }
    if (typing) return;
    const el = selected();
    if (!el) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
    if (e.key === 'Escape') { select(null); return; }
    const step = e.shiftKey ? 5 : 1, P = page();
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); el.x += mv[0] / P.w; el.y += mv[1] / P.h; requestRender(); commitSoon(); }
  });

  // ---------- avisos ----------
  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  // ---------- arranque ----------
  async function init() {
    const loads = [];
    FONTS.forEach(([f]) => { loads.push(document.fonts.load(`20px "${f}"`)); loads.push(document.fonts.load(`700 20px "${f}"`)); });
    loads.push(new Promise(res => { const i = getLogoImg('#000000') || logoCache.get('#000000'); i.complete ? res() : i.addEventListener('load', res); }));
    loads.push(new Promise(res => { getLogoImg('#ffffff'); const i = logoCache.get('#ffffff'); i.complete ? res() : i.addEventListener('load', res); }));
    await Promise.race([Promise.all(loads), new Promise(r => setTimeout(r, 3000))]);

    // 1) fuentes de la carpeta «fuentes» (fuentes/fuentes.js, generado por actualizar-fuentes)
    const fromFolder = window.AVALON_FUENTES || {};
    Object.keys(fromFolder).forEach(n => folderFonts.add(n));
    try { await loadFonts(fromFolder); } catch (e) { /* ignorar */ }
    // 2) fuentes añadidas con «＋ Fuente» y guardadas en el navegador
    try {
      const own = JSON.parse(localStorage.getItem(FONT_STORE) || '{}');
      Object.keys(own).forEach(n => { if (folderFonts.has(n)) delete own[n]; });
      await loadFonts(own);
    } catch (e) { /* ignorar */ }
    let restored = false;
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (saved) { loadDesign(JSON.parse(saved)); restored = true; }
    } catch (e) { /* ignorar */ }
    if (!restored) state = defaultState();
    lastSnap = snapshot();
    buildThumbs();
    syncBgControls(); renderLayers(); fillProps(); fitCanvas(); updateUndoButtons();
    new ResizeObserver(fitCanvas).observe($('stage'));
    if (restored) toast('Se ha recuperado tu último cartel');
    if (window.claude) $('btnPrint').classList.add('hidden'); // la impresión directa no funciona dentro de claude.ai
    window.__avalon = { get state() { return state; }, renderFull, select };
  }
  init();
})();
