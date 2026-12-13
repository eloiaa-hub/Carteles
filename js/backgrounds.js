/* =========================================================================
   Fondos temáticos generados por código (sin imágenes externas).
   Cada tema dibuja en un canvas de cualquier tamaño a partir de una semilla,
   así que el mismo fondo se ve igual en la vista previa y en la exportación.
   ========================================================================= */
(function () {
  'use strict';

  // ---------- utilidades ----------
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rr = (r, a, b) => a + r() * (b - a);
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function hex2rgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgb(c, a) {
    return a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  }
  function mix(c1, c2, t) { return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]; }
  function shade(c, f) { // f>1 aclara, f<1 oscurece
    return f >= 1 ? mix(c, [255, 255, 255], clamp(f - 1, 0, 1)) : mix([0, 0, 0], c, clamp(f, 0, 1));
  }
  function ramp(stops, t) { // stops: [[pos, [r,g,b]], ...]
    t = clamp(t, 0, 1);
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const a = stops[i - 1], b = stops[i];
        return mix(a[1], b[1], (t - a[0]) / (b[0] - a[0] || 1));
      }
    }
    return stops[stops.length - 1][1];
  }

  // Ruido Perlin 2D con semilla
  function makeNoise(seed) {
    const r = rng(seed);
    const p = new Uint8Array(512);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const g = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    function n2(x, y) {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
      x -= Math.floor(x); y -= Math.floor(y);
      const u = fade(x), v = fade(y);
      const d = (h, dx, dy) => { const gg = g[h & 7]; return gg[0] * dx + gg[1] * dy; };
      const aa = p[p[X] + Y], ab = p[p[X] + Y + 1], ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
      return lerp(lerp(d(aa, x, y), d(ba, x - 1, y), u), lerp(d(ab, x, y - 1), d(bb, x - 1, y - 1), u), v);
    }
    return function fbm(x, y, oct) {
      oct = oct || 5;
      let s = 0, a = 0.5, f = 1, n = 0;
      for (let i = 0; i < oct; i++) { s += a * n2(x * f, y * f); n += a; a *= 0.5; f *= 2; }
      return s / n * 1.4 + 0.5; // ~[0,1]
    };
  }

  // Rellena el canvas evaluando una función de color por píxel a baja resolución y escalando
  function rasterField(ctx, W, H, fn) {
    const sw = Math.max(60, Math.min(1000, Math.round(W / 2.4)));
    const sh = Math.max(60, Math.round(sw * H / W));
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const cx = c.getContext('2d');
    const img = cx.createImageData(sw, sh);
    const d = img.data;
    const asp = H / W;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const col = fn(x / sw, (y / sh) * asp, y / sh);
        const i = (y * sw + x) * 4;
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, W, H);
    ctx.restore();
  }

  function vignette(ctx, W, H, strength, color) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, rgb(color || [0, 0, 0], 0));
    g.addColorStop(1, rgb(color || [0, 0, 0], strength));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function glow(ctx, x, y, r, col, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgb(col, a));
    g.addColorStop(1, rgb(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function hexPts(cx, cy, R, rot) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = rot + i * Math.PI / 3;
      pts.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
    }
    return pts;
  }

  // Cordillera por desplazamiento de punto medio
  function ridge(r, n, rough) {
    let pts = [0, 0];
    let amp = 1;
    for (let k = 0; k < n; k++) {
      const np = [];
      for (let i = 0; i < pts.length - 1; i++) {
        np.push(pts[i]);
        np.push((pts[i] + pts[i + 1]) / 2 + (r() * 2 - 1) * amp);
      }
      np.push(pts[pts.length - 1]);
      pts = np;
      amp *= rough;
    }
    return pts;
  }

  // ---------- dados ----------
  function drawDie(ctx, type, x, y, R, rot, base, r, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const L = [-0.55, -0.75];
    const faceFill = (pts, bright) => {
      poly(ctx, pts);
      ctx.fillStyle = rgb(shade(base, bright));
      ctx.fill();
    };
    const bright = pts => {
      let cx = 0, cy = 0;
      pts.forEach(p => { cx += p[0]; cy += p[1]; });
      cx /= pts.length * R; cy /= pts.length * R;
      return 0.95 + -(cx * L[0] + cy * L[1]) * 0.55;
    };
    const edge = shade(base, 1.45);
    ctx.lineJoin = 'round';
    let outline;
    const faces = [];
    let numberFace = null, numberText = '';

    if (type === 'd20') {
      const H = [], T = [];
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * Math.PI / 3; H.push([R * Math.cos(a), R * Math.sin(a)]); }
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 3; T.push([0.56 * R * Math.cos(a), 0.56 * R * Math.sin(a)]); }
      outline = H;
      faces.push([T[0], T[1], T[2]]);
      faces.push([T[0], H[1], T[1]], [T[1], H[3], T[2]], [T[2], H[5], T[0]]);
      faces.push([T[0], H[5], H[0]], [T[0], H[0], H[1]], [T[1], H[1], H[2]], [T[1], H[2], H[3]], [T[2], H[3], H[4]], [T[2], H[4], H[5]]);
      numberFace = faces[0]; numberText = opts.num || '20';
    } else if (type === 'd8') {
      const P = [[0, -R], [R * 0.82, 0], [0, R], [-R * 0.82, 0]];
      const C = [R * 0.12, -R * 0.06];
      outline = P;
      for (let i = 0; i < 4; i++) faces.push([P[i], P[(i + 1) % 4], C]);
      numberFace = faces[0]; numberText = opts.num || '8';
    } else if (type === 'd4') {
      const P = [[0, -R], [R * 0.95, R * 0.62], [-R * 0.95, R * 0.62]];
      const C = [R * 0.05, R * 0.12];
      outline = P;
      for (let i = 0; i < 3; i++) faces.push([P[i], P[(i + 1) % 3], C]);
      numberFace = faces[2]; numberText = opts.num || '4';
    } else { // d6 isométrico
      const s = R * 0.9;
      const top = [[0, -s], [s * 0.87, -s * 0.5], [0, 0], [-s * 0.87, -s * 0.5]];
      const left = [[-s * 0.87, -s * 0.5], [0, 0], [0, s], [-s * 0.87, s * 0.5]];
      const right = [[0, 0], [s * 0.87, -s * 0.5], [s * 0.87, s * 0.5], [0, s]];
      outline = [top[0], top[1], right[2], right[3], left[3], left[0]];
      faces.push(top, left, right);
    }

    // sombra
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = R * 0.35;
    ctx.shadowOffsetX = R * 0.12; ctx.shadowOffsetY = R * 0.18;
    poly(ctx, outline); ctx.fillStyle = rgb(shade(base, 0.6)); ctx.fill();
    ctx.restore();

    if (type === 'd6') {
      faceFill(faces[0], 1.25); faceFill(faces[1], 0.85); faceFill(faces[2], 0.6);
    } else {
      faces.forEach(f => faceFill(f, bright(f)));
    }
    ctx.strokeStyle = rgb(edge, 0.55);
    ctx.lineWidth = Math.max(1, R * 0.025);
    faces.forEach(f => { poly(ctx, f); ctx.stroke(); });

    // brillo
    ctx.save();
    poly(ctx, outline); ctx.clip();
    const g = ctx.createRadialGradient(-R * 0.4, -R * 0.5, 0, -R * 0.4, -R * 0.5, R * 1.1);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(-R, -R, 2 * R, 2 * R);
    ctx.restore();

    const ink = opts.ink || [250, 240, 220];
    if (type === 'd6') {
      const pipsFor = n => ({ 1: [[.5, .5]], 2: [[.25, .25], [.75, .75]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.25, .25], [.75, .25], [.25, .75], [.75, .75]], 5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]], 6: [[.25, .22], [.75, .22], [.25, .5], [.75, .5], [.25, .78], [.75, .78]] })[n];
      const nums = [opts.num || 6, 1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)];
      faces.forEach((f, k) => {
        // mapear cuadrado unidad -> cara (paralelogramo f0,f1,f3)
        const o = f[0], ux = [f[1][0] - o[0], f[1][1] - o[1]], uy = [f[3][0] - o[0], f[3][1] - o[1]];
        ctx.save();
        ctx.transform(ux[0], ux[1], uy[0], uy[1], o[0], o[1]);
        ctx.fillStyle = rgb(ink, k === 0 ? 0.95 : 0.75);
        pipsFor(nums[k]).forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 0.09, 0, Math.PI * 2); ctx.fill(); });
        ctx.restore();
      });
    } else if (numberFace) {
      let cx = 0, cy = 0;
      numberFace.forEach(p => { cx += p[0]; cy += p[1]; });
      cx /= 3; cy /= 3;
      ctx.fillStyle = rgb(ink, 0.95);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${R * (type === 'd20' ? 0.3 : 0.32)}px Cinzel, Georgia, serif`;
      ctx.fillText(numberText, cx, cy + R * 0.02);
    }
    ctx.restore();
  }

  function meeple(ctx, x, y, s, rot, col) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-0.15, -0.55);
    ctx.bezierCurveTo(-0.15, -0.78, 0.15, -0.78, 0.15, -0.55);
    ctx.bezierCurveTo(0.15, -0.45, 0.1, -0.4, 0.12, -0.35);
    ctx.bezierCurveTo(0.3, -0.33, 0.5, -0.25, 0.5, -0.15);
    ctx.bezierCurveTo(0.5, -0.05, 0.35, -0.06, 0.22, -0.05);
    ctx.lineTo(0.42, 0.42);
    ctx.bezierCurveTo(0.44, 0.48, 0.4, 0.5, 0.35, 0.5);
    ctx.lineTo(0.1, 0.5);
    ctx.lineTo(0, 0.22);
    ctx.lineTo(-0.1, 0.5);
    ctx.lineTo(-0.35, 0.5);
    ctx.bezierCurveTo(-0.4, 0.5, -0.44, 0.48, -0.42, 0.42);
    ctx.lineTo(-0.22, -0.05);
    ctx.bezierCurveTo(-0.35, -0.06, -0.5, -0.05, -0.5, -0.15);
    ctx.bezierCurveTo(-0.5, -0.25, -0.3, -0.33, -0.12, -0.35);
    ctx.bezierCurveTo(-0.1, -0.4, -0.15, -0.45, -0.15, -0.55);
    ctx.closePath();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 0.12 * 100; ctx.shadowOffsetX = 0.06; ctx.shadowOffsetY = 0.08;
    ctx.shadowBlur = s * 0.12; ctx.shadowOffsetX = s * 0.05; ctx.shadowOffsetY = s * 0.07;
    ctx.fillStyle = rgb(col); ctx.fill();
    ctx.restore();
    const g = ctx.createLinearGradient(-0.5, -0.7, 0.5, 0.5);
    g.addColorStop(0, rgb(shade(col, 1.3)));
    g.addColorStop(1, rgb(shade(col, 0.7)));
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 0.025; ctx.strokeStyle = rgb(shade(col, 0.5), 0.8); ctx.stroke();
    ctx.restore();
  }

  function dragonSilhouette(ctx, x, y, s, flip, col) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(flip ? -s : s, s);
    ctx.fillStyle = col;
    ctx.beginPath();
    // cuerpo + cuello + cabeza
    ctx.moveTo(-0.55, 0.05);
    ctx.quadraticCurveTo(-0.2, -0.08, 0.2, -0.02);
    ctx.quadraticCurveTo(0.42, -0.06, 0.52, -0.2);
    ctx.lineTo(0.68, -0.22); ctx.lineTo(0.62, -0.17); ctx.lineTo(0.72, -0.15);
    ctx.quadraticCurveTo(0.56, -0.12, 0.46, -0.0);
    ctx.quadraticCurveTo(0.3, 0.1, 0.1, 0.08);
    ctx.quadraticCurveTo(-0.2, 0.12, -0.5, 0.12);
    // cola
    ctx.quadraticCurveTo(-0.85, 0.15, -1.05, 0.32);
    ctx.lineTo(-1.12, 0.3); ctx.lineTo(-1.08, 0.38); ctx.lineTo(-1.0, 0.33);
    ctx.quadraticCurveTo(-0.85, 0.18, -0.55, 0.05);
    ctx.closePath(); ctx.fill();
    // ala trasera
    ctx.beginPath();
    ctx.moveTo(0.05, -0.02);
    ctx.quadraticCurveTo(0.0, -0.5, 0.25, -0.85);
    ctx.quadraticCurveTo(0.12, -0.55, 0.12, -0.42);
    ctx.quadraticCurveTo(0.02, -0.35, -0.05, -0.38);
    ctx.quadraticCurveTo(-0.08, -0.26, -0.18, -0.25);
    ctx.quadraticCurveTo(-0.2, -0.12, -0.3, -0.08);
    ctx.closePath(); ctx.fill();
    // ala delantera
    ctx.beginPath();
    ctx.moveTo(0.15, -0.0);
    ctx.quadraticCurveTo(0.3, -0.55, 0.7, -0.75);
    ctx.quadraticCurveTo(0.45, -0.5, 0.42, -0.38);
    ctx.quadraticCurveTo(0.33, -0.34, 0.3, -0.3);
    ctx.quadraticCurveTo(0.25, -0.18, 0.18, -0.16);
    ctx.quadraticCurveTo(0.12, -0.06, -0.05, -0.02);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function pineTree(ctx, x, baseY, h, w, r) {
    const tiers = 4 + Math.floor(r() * 3);
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    for (let i = 1; i <= tiers; i++) {
      const ty = baseY - h + (h * 0.92) * (i / tiers);
      const tw = w * (0.35 + 0.65 * i / tiers) / 2;
      ctx.lineTo(x + tw, ty);
      if (i < tiers) ctx.lineTo(x + tw * 0.45, ty - h * 0.02);
    }
    ctx.lineTo(x + w * 0.05, baseY - h * 0.08);
    ctx.lineTo(x + w * 0.05, baseY + h);
    ctx.lineTo(x - w * 0.05, baseY + h);
    ctx.lineTo(x - w * 0.05, baseY - h * 0.08);
    for (let i = tiers; i >= 1; i--) {
      const ty = baseY - h + (h * 0.92) * (i / tiers);
      const tw = w * (0.35 + 0.65 * i / tiers) / 2;
      if (i < tiers) ctx.lineTo(x - tw * 0.45, ty - h * 0.02);
      ctx.lineTo(x - tw, ty);
    }
    ctx.closePath();
    ctx.fill();
  }

  // =================== TEMAS ===================
  const themes = [];

  // 1. Reino de fantasía (rol)
  themes.push({
    id: 'fantasia', name: 'Reino de fantasía', cat: 'Rol',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const pals = [
        { sky: ['#0a0d2b', '#2b1a4d', '#7a2f52', '#e2864a'], moon: [255, 236, 200], m: [[60, 40, 90], [12, 8, 22]] },
        { sky: ['#05101f', '#0f2a48', '#2c5872', '#8fb3b8'], moon: [230, 245, 255], m: [[45, 75, 100], [6, 12, 20]] },
        { sky: ['#1a0707', '#4a1010', '#a8361c', '#f0a04a'], moon: [255, 220, 170], m: [[90, 35, 30], [18, 6, 6]] },
        { sky: ['#0b0820', '#251245', '#4b2a78', '#c07ab8'], moon: [250, 235, 255], m: [[70, 45, 100], [10, 6, 20]] }
      ];
      const P = pals[seed % pals.length];
      const sk = ctx.createLinearGradient(0, 0, 0, H * 0.75);
      sk.addColorStop(0, P.sky[0]); sk.addColorStop(0.4, P.sky[1]); sk.addColorStop(0.72, P.sky[2]); sk.addColorStop(1, P.sky[3]);
      ctx.fillStyle = sk; ctx.fillRect(0, 0, W, H);
      const u = Math.min(W, H);
      // estrellas
      const ns = Math.round(300 * (W * H) / (u * u));
      for (let i = 0; i < ns; i++) {
        const sy = Math.pow(r(), 1.6) * H * 0.6;
        ctx.fillStyle = `rgba(255,255,255,${rr(r, 0.2, 0.9) * (1 - sy / (H * 0.65))})`;
        ctx.beginPath(); ctx.arc(r() * W, sy, rr(r, 0.4, 1.6) * u / 1000, 0, Math.PI * 2); ctx.fill();
      }
      // luna
      const mx = rr(r, 0.2, 0.8) * W, my = rr(r, 0.1, 0.22) * H, mr = u * rr(r, 0.07, 0.1);
      glow(ctx, mx, my, mr * 6, P.moon, 0.25);
      glow(ctx, mx, my, mr * 2.2, P.moon, 0.35);
      ctx.fillStyle = rgb(P.moon); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 7; i++) {
        const a = r() * Math.PI * 2, d = r() * mr * 0.7;
        ctx.fillStyle = rgb(shade(P.moon, 0.88), 0.5);
        ctx.beginPath(); ctx.arc(mx + Math.cos(a) * d, my + Math.sin(a) * d, mr * rr(r, 0.06, 0.2), 0, Math.PI * 2); ctx.fill();
      }
      // nubes
      for (let i = 0; i < 9; i++) {
        const cy = rr(r, 0.15, 0.55) * H, cx = r() * W, cw = rr(r, 0.3, 0.7) * W, ch = rr(r, 0.008, 0.02) * H;
        ctx.fillStyle = rgb(hex2rgb(P.sky[2]), 0.25);
        ctx.beginPath(); ctx.ellipse(cx, cy, cw / 2, ch, 0, 0, Math.PI * 2); ctx.fill();
      }
      // dragones lejanos
      const nd = 1 + Math.floor(r() * 2);
      for (let i = 0; i < nd; i++) {
        dragonSilhouette(ctx, rr(r, 0.15, 0.85) * W, rr(r, 0.2, 0.42) * H, u * rr(r, 0.05, 0.11), r() < 0.5, rgb(P.m[1], 0.85));
      }
      // montañas
      const layers = 5;
      let castleDone = false;
      for (let l = 0; l < layers; l++) {
        const t = l / (layers - 1);
        const col = mix(mix(hex2rgb(P.sky[3]), P.m[0], 0.55), P.m[1], Math.pow(t, 0.8));
        const baseY = H * lerp(0.6, 0.86, t);
        const amp = H * lerp(0.13, 0.08, t);
        const pts = ridge(r, 7, 0.55);
        ctx.fillStyle = rgb(col);
        ctx.beginPath(); ctx.moveTo(0, H);
        let peak = { x: 0, y: H };
        pts.forEach((v, i) => {
          const x = i / (pts.length - 1) * W;
          const y = baseY - amp * (0.5 + v * 0.6) + Math.sin(i / pts.length * Math.PI * rr(r, 0, 0)) * 0;
          if (x > W * 0.15 && x < W * 0.85 && y < peak.y) peak = { x, y };
          ctx.lineTo(x, y);
        });
        ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        if (!castleDone && l === 2) {
          castleDone = true;
          drawCastle(ctx, peak.x, peak.y + u * 0.01, u * 0.12, col, r);
        }
        // niebla
        const fg = ctx.createLinearGradient(0, baseY - amp * 0.3, 0, baseY + amp);
        fg.addColorStop(0, rgb(hex2rgb(P.sky[3]), 0));
        fg.addColorStop(1, rgb(hex2rgb(P.sky[3]), 0.12 * (1 - t)));
        ctx.fillStyle = fg; ctx.fillRect(0, baseY - amp, W, H);
      }
      // árboles en primer plano
      ctx.fillStyle = rgb(shade(P.m[1], 0.6));
      const nt = Math.round(18 * W / u);
      for (let i = 0; i < nt; i++) {
        const tx = r() * W, th = u * rr(r, 0.08, 0.2);
        pineTree(ctx, tx, H * rr(r, 0.9, 1.0), th, th * 0.38, r);
      }
      ctx.fillStyle = rgb(shade(P.m[1], 0.5));
      ctx.fillRect(0, H * 0.97, W, H * 0.03);
      vignette(ctx, W, H, 0.45);
    }
  });

  function drawCastle(ctx, x, y, s, col, r) {
    ctx.save();
    ctx.fillStyle = rgb(shade(col, 0.85));
    const towers = [
      [-0.55, 0.55, 0.14], [-0.3, 0.8, 0.12], [0, 1.15, 0.16], [0.28, 0.9, 0.12], [0.52, 0.6, 0.14]
    ];
    // muralla
    ctx.fillRect(x - s * 0.6, y - s * 0.4, s * 1.2, s * 0.6);
    for (let i = 0; i < 12; i++) ctx.fillRect(x - s * 0.6 + i * s * 0.1, y - s * 0.45, s * 0.05, s * 0.06);
    towers.forEach(([tx, th, tw]) => {
      const X = x + tx * s, top = y - th * s;
      ctx.fillRect(X - tw * s / 2, top, tw * s, th * s + s * 0.2);
      ctx.beginPath();
      ctx.moveTo(X - tw * s * 0.65, top); ctx.lineTo(X, top - tw * s * 1.6); ctx.lineTo(X + tw * s * 0.65, top);
      ctx.closePath(); ctx.fill();
      // bandera
      ctx.fillRect(X - s * 0.004, top - tw * s * 2.1, s * 0.008, tw * s * 0.6);
      ctx.beginPath(); ctx.moveTo(X, top - tw * s * 2.1); ctx.lineTo(X + s * 0.07, top - tw * s * 2.0); ctx.lineTo(X, top - tw * s * 1.9); ctx.fill();
    });
    // ventanas encendidas
    ctx.fillStyle = 'rgba(255,200,110,0.9)';
    for (let i = 0; i < 9; i++) {
      const t = towers[Math.floor(r() * towers.length)];
      const X = x + t[0] * s + (r() - 0.5) * t[2] * s * 0.4, Y = y - t[1] * s * rr(r, 0.2, 0.85);
      ctx.fillRect(X, Y, s * 0.018, s * 0.035);
    }
    ctx.restore();
  }

  // 2. Dados de rol
  themes.push({
    id: 'dados', name: 'Dados de rol', cat: 'Rol',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const pals = [
        { bg: [[70, 14, 30], [8, 3, 10]], dice: [[175, 28, 17], [200, 150, 40], [40, 90, 160], [90, 40, 130], [30, 120, 90], [220, 220, 230]] },
        { bg: [[15, 40, 70], [3, 6, 14]], dice: [[60, 130, 200], [230, 180, 60], [160, 40, 60], [40, 160, 140], [120, 80, 200], [240, 240, 240]] },
        { bg: [[30, 50, 35], [4, 8, 6]], dice: [[200, 160, 50], [175, 28, 17], [60, 140, 80], [230, 230, 220], [80, 60, 40], [130, 50, 150]] },
        { bg: [[55, 35, 20], [8, 5, 3]], dice: [[175, 28, 17], [20, 20, 25], [210, 170, 80], [50, 100, 150], [240, 230, 210], [140, 70, 40]] }
      ];
      const P = pals[seed % pals.length];
      const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.6);
      g.addColorStop(0, rgb(P.bg[0])); g.addColorStop(1, rgb(P.bg[1]));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // bokeh
      for (let i = 0; i < 40; i++) {
        glow(ctx, r() * W, r() * H, u * rr(r, 0.02, 0.09), pick(r, P.dice), rr(r, 0.05, 0.18));
      }
      const hasFilter = typeof ctx.filter === 'string';
      const n = Math.round(rr(r, 16, 22) * (W * H) / (u * u * 1.41));
      const dice = [];
      for (let i = 0; i < n; i++) {
        let x, y, tries = 0;
        do {
          x = rr(r, -0.05, 1.05) * W; y = rr(r, -0.05, 1.05) * H; tries++;
        } while (tries < 20 && Math.hypot((x - W / 2) / W, (y - H / 2) / H) < 0.3 && r() < 0.8);
        dice.push({ x, y, z: r() });
      }
      dice.sort((a, b) => a.z - b.z);
      dice.forEach(d => {
        const R = u * lerp(0.035, 0.15, d.z);
        const type = pick(r, ['d20', 'd20', 'd20', 'd6', 'd8', 'd4']);
        const col = pick(r, P.dice);
        ctx.save();
        if (hasFilter && d.z < 0.35) ctx.filter = `blur(${(0.35 - d.z) * u * 0.02}px)`;
        ctx.globalAlpha = lerp(0.55, 1, d.z);
        const nums = { d20: ['20', '1', '17', '12', '19'], d8: ['8', '3', '5'], d4: ['4', '2'], d6: [6, 5, 3] };
        drawDie(ctx, type, d.x, d.y, R, rr(r, -0.6, 0.6), col, r, { num: pick(r, nums[type]), ink: col[0] + col[1] + col[2] > 600 ? [40, 30, 30] : [255, 245, 225] });
        ctx.restore();
      });
      vignette(ctx, W, H, 0.6);
    }
  });

  // 3. Juegos de mesa
  themes.push({
    id: 'tablero', name: 'Juegos de mesa', cat: 'Mesa',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const noise = makeNoise(seed * 7 + 3);
      // madera
      const woods = [[[120, 72, 38], [80, 45, 22]], [[95, 60, 35], [55, 33, 18]], [[150, 100, 60], [105, 66, 36]]];
      const wd = woods[seed % woods.length];
      rasterField(ctx, W, H, (x, y) => {
        const n = noise(x * 1.5, y * 22, 4);
        const ring = (Math.sin((y * 40 + n * 8) * 2) + 1) / 2;
        return mix(wd[0], wd[1], clamp(ring * 0.6 + n * 0.4, 0, 1));
      });
      // tablas
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = u * 0.003;
      for (let py = 0; py < H; py += u * 0.2) { ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke(); }

      // tablero de hexágonos
      const terr = [
        { c: [214, 180, 72], k: 'campo' }, { c: [58, 112, 52], k: 'bosque' }, { c: [176, 92, 52], k: 'colina' },
        { c: [128, 128, 132], k: 'montana' }, { c: [140, 186, 80], k: 'prado' }, { c: [62, 120, 176], k: 'agua' }
      ];
      const R = u * rr(r, 0.075, 0.095);
      const rot = rr(r, -0.25, 0.25);
      const cxB = W * rr(r, 0.4, 0.6), cyB = H * rr(r, 0.4, 0.6);
      ctx.save();
      ctx.translate(cxB, cyB); ctx.rotate(rot);
      const dx = R * Math.sqrt(3), dy = R * 1.5;
      const span = Math.hypot(W, H) * 0.6;
      const pieces = [];
      for (let row = -Math.ceil(span / dy); row <= Math.ceil(span / dy); row++) {
        for (let col = -Math.ceil(span / dx); col <= Math.ceil(span / dx); col++) {
          const x = col * dx + (row & 1) * dx / 2, y = row * dy;
          const m = noise(x / u * 2 + 10, y / u * 2 + 10, 3);
          if (m < 0.42) continue;
          const t = terr[((Math.floor(noise(x / u * 3 + 50, y / u * 3, 2) * 7.8 + r() * 1.5) % 6) + 6) % 6];
          const pts = hexPts(x, y, R * 0.97, Math.PI / 6);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = R * 0.15; ctx.shadowOffsetY = R * 0.06;
          poly(ctx, pts); ctx.fillStyle = rgb(shade(t.c, 0.6)); ctx.fill();
          ctx.restore();
          poly(ctx, hexPts(x, y, R * 0.9, Math.PI / 6));
          const hg = ctx.createLinearGradient(x - R, y - R, x + R, y + R);
          hg.addColorStop(0, rgb(shade(t.c, 1.15))); hg.addColorStop(1, rgb(shade(t.c, 0.85)));
          ctx.fillStyle = hg; ctx.fill();
          ctx.save(); poly(ctx, hexPts(x, y, R * 0.9, Math.PI / 6)); ctx.clip();
          terrainGlyphs(ctx, t.k, x, y, R, t.c, r);
          ctx.restore();
          if (r() < 0.12) pieces.push([x, y]);
        }
      }
      // fichas y meeples sobre el tablero
      const cols = [[200, 40, 40], [40, 90, 200], [235, 200, 40], [40, 150, 70], [240, 240, 240], [30, 30, 30]];
      pieces.forEach(([x, y]) => {
        if (r() < 0.75) meeple(ctx, x + rr(r, -0.3, 0.3) * R, y + rr(r, -0.3, 0.3) * R, R * 0.7, rr(r, -0.4, 0.4), pick(r, cols));
        else {
          const c = pick(r, cols), s = R * 0.28;
          ctx.save(); ctx.translate(x, y); ctx.rotate(r());
          ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = s * 0.4; ctx.shadowOffsetY = s * 0.2;
          ctx.fillStyle = rgb(c); ctx.fillRect(-s / 2, -s / 2, s, s);
          ctx.restore();
        }
      });
      ctx.restore();
      // cartas
      const nc = 2 + Math.floor(r() * 3);
      for (let i = 0; i < nc; i++) {
        const cw = u * 0.16, ch = cw * 1.45;
        const x = r() < 0.5 ? rr(r, -0.02, 0.15) * W : rr(r, 0.85, 1.02) * W, y = rr(r, 0.05, 0.95) * H;
        for (let k = 0; k < 3; k++) card(ctx, x + k * u * 0.01, y - k * u * 0.006, cw, ch, rr(r, -0.6, 0.6), seed + i);
      }
      // dados
      for (let i = 0; i < 3; i++) drawDie(ctx, 'd6', rr(r, 0.05, 0.95) * W, rr(r, 0.05, 0.95) * H, u * 0.045, rr(r, -0.5, 0.5), pick(r, [[240, 240, 235], [200, 40, 40], [30, 30, 30]]), r, { num: 1 + Math.floor(r() * 6), ink: [20, 20, 20] });
      vignette(ctx, W, H, 0.55);
    }
  });

  function terrainGlyphs(ctx, k, x, y, R, c, r) {
    const d = rgb(shade(c, 0.6), 0.85), l = rgb(shade(c, 1.35), 0.7);
    ctx.lineWidth = R * 0.03;
    if (k === 'bosque') {
      for (let i = 0; i < 7; i++) {
        const tx = x + rr(r, -0.6, 0.6) * R, ty = y + rr(r, -0.55, 0.55) * R, s = R * rr(r, 0.18, 0.28);
        ctx.fillStyle = rgb(shade(c, rr(r, 0.55, 0.8)));
        ctx.beginPath(); ctx.moveTo(tx, ty - s); ctx.lineTo(tx + s * 0.55, ty + s * 0.4); ctx.lineTo(tx - s * 0.55, ty + s * 0.4); ctx.fill();
      }
    } else if (k === 'campo') {
      ctx.strokeStyle = d;
      for (let i = -5; i <= 5; i++) { ctx.beginPath(); ctx.moveTo(x - R, y + i * R * 0.18 - R * 0.3); ctx.lineTo(x + R, y + i * R * 0.18 + R * 0.3); ctx.stroke(); }
    } else if (k === 'montana') {
      for (let i = 0; i < 3; i++) {
        const tx = x + (i - 1) * R * 0.45, ty = y + rr(r, -0.1, 0.25) * R, s = R * rr(r, 0.35, 0.55);
        ctx.fillStyle = rgb(shade(c, 0.7));
        ctx.beginPath(); ctx.moveTo(tx, ty - s); ctx.lineTo(tx + s * 0.8, ty + s * 0.5); ctx.lineTo(tx - s * 0.8, ty + s * 0.5); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.moveTo(tx, ty - s); ctx.lineTo(tx + s * 0.25, ty - s * 0.6); ctx.lineTo(tx - s * 0.25, ty - s * 0.6); ctx.fill();
      }
    } else if (k === 'agua') {
      ctx.strokeStyle = l;
      for (let i = 0; i < 5; i++) {
        const wy = y + (i - 2) * R * 0.3, wx = x + rr(r, -0.3, 0.3) * R;
        ctx.beginPath(); ctx.moveTo(wx - R * 0.3, wy);
        ctx.quadraticCurveTo(wx - R * 0.15, wy - R * 0.1, wx, wy); ctx.quadraticCurveTo(wx + R * 0.15, wy + R * 0.1, wx + R * 0.3, wy); ctx.stroke();
      }
    } else if (k === 'colina') {
      ctx.fillStyle = rgb(shade(c, 0.8));
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x + rr(r, -0.4, 0.4) * R, y + rr(r, -0.3, 0.4) * R, R * 0.35, R * 0.2, 0, Math.PI, 0); ctx.fill(); }
    } else {
      ctx.fillStyle = d;
      for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(x + rr(r, -0.7, 0.7) * R, y + rr(r, -0.6, 0.6) * R, R * 0.025, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  function card(ctx, x, y, w, h, rot, seed) {
    const r = rng(seed);
    const cols = [[120, 25, 30], [25, 50, 100], [30, 80, 50], [70, 40, 100]];
    const c = cols[seed % cols.length];
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const rad = w * 0.07;
    const rect = () => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, -h / 2, w, h, rad) : ctx.rect(-w / 2, -h / 2, w, h); };
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = w * 0.1; ctx.shadowOffsetY = w * 0.04;
    rect(); ctx.fillStyle = '#f3ead6'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2 + w * 0.06, -h / 2 + w * 0.06, w * 0.88, h - w * 0.12, rad * 0.6) : ctx.rect(-w / 2 + w * 0.06, -h / 2 + w * 0.06, w * 0.88, h - w * 0.12);
    ctx.fillStyle = rgb(c); ctx.fill();
    ctx.strokeStyle = 'rgba(230,200,120,0.8)'; ctx.lineWidth = w * 0.015;
    ctx.beginPath(); ctx.moveTo(0, -h * 0.3); ctx.lineTo(w * 0.3, 0); ctx.lineTo(0, h * 0.3); ctx.lineTo(-w * 0.3, 0); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, w * 0.12, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    void r;
  }

  // 4. Wargames (mapa táctico)
  themes.push({
    id: 'wargame', name: 'Wargames: mapa táctico', cat: 'Wargames',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const noise = makeNoise(seed * 13 + 1);
      const forest = makeNoise(seed * 5 + 9);
      const bands = 11;
      const hyps = [[0, [92, 120, 82]], [0.35, [128, 142, 92]], [0.55, [170, 160, 108]], [0.72, [168, 132, 90]], [0.88, [140, 112, 86]], [1, [215, 205, 190]]];
      const water = 0.3;
      rasterField(ctx, W, H, (x, y) => {
        let e = noise(x * 2.2 + 3, y * 2.2 + 3, 5);
        if (e < water) {
          const d = (water - e) / water;
          return mix([120, 150, 165], [70, 100, 125], clamp(d * 4, 0, 1));
        }
        const q = Math.floor(e * bands) / bands;
        let c = ramp(hyps, q);
        const f = forest(x * 6, y * 6, 3);
        if (f > 0.58 && e < 0.7) c = mix(c, [60, 90, 55], 0.6);
        const fr = e * bands - Math.floor(e * bands);
        if (fr < 0.09) c = shade(c, 0.72);
        if (Math.abs(e - water) < 0.006) c = [50, 70, 80];
        return c;
      });
      // río
      ctx.lineCap = 'round';
      const rx0 = rr(r, 0.1, 0.9) * W;
      ctx.beginPath(); ctx.moveTo(rx0, -10);
      ctx.bezierCurveTo(rr(r, 0, 1) * W, H * 0.3, rr(r, 0, 1) * W, H * 0.7, rr(r, 0.1, 0.9) * W, H + 10);
      ctx.strokeStyle = 'rgba(40,60,75,0.8)'; ctx.lineWidth = u * 0.016; ctx.stroke();
      ctx.strokeStyle = 'rgba(105,145,170,1)'; ctx.lineWidth = u * 0.01; ctx.stroke();
      // carretera
      ctx.beginPath(); ctx.moveTo(-10, rr(r, 0.1, 0.9) * H);
      ctx.bezierCurveTo(W * 0.3, rr(r, 0, 1) * H, W * 0.7, rr(r, 0, 1) * H, W + 10, rr(r, 0.1, 0.9) * H);
      ctx.setLineDash([u * 0.015, u * 0.01]);
      ctx.strokeStyle = 'rgba(80,45,25,0.75)'; ctx.lineWidth = u * 0.006; ctx.stroke();
      ctx.setLineDash([]);
      // rejilla hexagonal
      const R = u * 0.045, dx = R * Math.sqrt(3), dy = R * 1.5;
      ctx.strokeStyle = 'rgba(25,25,20,0.4)'; ctx.lineWidth = Math.max(1, u * 0.0015);
      ctx.fillStyle = 'rgba(25,25,20,0.45)';
      ctx.font = `${R * 0.22}px Oswald, Arial, sans-serif`; ctx.textAlign = 'center';
      let rowN = 0;
      for (let y = 0; y < H + dy; y += dy, rowN++) {
        let colN = 0;
        for (let x = (rowN & 1) * dx / 2; x < W + dx; x += dx, colN++) {
          poly(ctx, hexPts(x, y, R, Math.PI / 6)); ctx.stroke();
          ctx.fillText(String(colN + 1).padStart(2, '0') + String(rowN + 1).padStart(2, '0'), x, y - R * 0.6);
        }
      }
      // flechas tácticas
      for (let i = 0; i < 3; i++) {
        const col = i % 2 ? [40, 80, 160] : [170, 30, 30];
        const x0 = rr(r, 0.1, 0.9) * W, y0 = rr(r, 0.1, 0.9) * H;
        const ang = r() * Math.PI * 2, len = u * rr(r, 0.3, 0.5);
        const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
        const cxp = (x0 + x1) / 2 + Math.cos(ang + Math.PI / 2) * len * 0.3, cyp = (y0 + y1) / 2 + Math.sin(ang + Math.PI / 2) * len * 0.3;
        ctx.strokeStyle = rgb(col, 0.55); ctx.lineWidth = u * 0.025; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cxp, cyp, x1, y1); ctx.stroke();
        const a = Math.atan2(y1 - cyp, x1 - cxp), hs = u * 0.05;
        ctx.fillStyle = rgb(col, 0.6);
        ctx.beginPath(); ctx.moveTo(x1 + Math.cos(a) * hs, y1 + Math.sin(a) * hs);
        ctx.lineTo(x1 + Math.cos(a + 2.4) * hs, y1 + Math.sin(a + 2.4) * hs);
        ctx.lineTo(x1 + Math.cos(a - 2.4) * hs, y1 + Math.sin(a - 2.4) * hs); ctx.fill();
      }
      // fichas de unidades
      const nU = Math.round(12 * W * H / (u * u));
      for (let i = 0; i < nU; i++) {
        const blue = i % 2 === 0;
        unitCounter(ctx, rr(r, 0.04, 0.96) * W, rr(r, 0.04, 0.96) * H, u * 0.075, rr(r, -0.15, 0.15), blue ? [70, 110, 170] : [180, 70, 60], Math.floor(r() * 3), r);
      }
      vignette(ctx, W, H, 0.55, [20, 15, 5]);
    }
  });

  function unitCounter(ctx, x, y, s, rot, col, kind, r) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = s * 0.15; ctx.shadowOffsetX = s * 0.06; ctx.shadowOffsetY = s * 0.08;
    ctx.fillStyle = rgb(shade(col, 0.7)); ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = rgb(col); ctx.fillRect(-s / 2 + s * 0.04, -s / 2 + s * 0.04, s * 0.92, s * 0.92);
    const bw = s * 0.5, bh = s * 0.32, by = -s * 0.12;
    ctx.strokeStyle = '#111'; ctx.lineWidth = s * 0.035;
    ctx.fillStyle = rgb(shade(col, 1.4));
    ctx.fillRect(-bw / 2, by - bh / 2, bw, bh); ctx.strokeRect(-bw / 2, by - bh / 2, bw, bh);
    ctx.beginPath();
    if (kind === 0) { ctx.moveTo(-bw / 2, by - bh / 2); ctx.lineTo(bw / 2, by + bh / 2); ctx.moveTo(bw / 2, by - bh / 2); ctx.lineTo(-bw / 2, by + bh / 2); ctx.stroke(); }
    else if (kind === 1) { ctx.ellipse(0, by, bw * 0.35, bh * 0.3, 0, 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.fillStyle = '#111'; ctx.arc(0, by, bh * 0.15, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${s * 0.2}px Oswald, Arial, sans-serif`;
    ctx.fillText(`${1 + Math.floor(r() * 8)}-${1 + Math.floor(r() * 8)}-${3 + Math.floor(r() * 6)}`, 0, s * 0.3);
    ctx.font = `${s * 0.12}px Oswald, Arial, sans-serif`;
    ctx.fillText(['I', 'II', 'III', 'X'][Math.floor(r() * 4)], 0, -s * 0.37);
    ctx.restore();
  }

  // 5. Mapa antiguo (pergamino)
  themes.push({
    id: 'pergamino', name: 'Mapa antiguo', cat: 'Rol',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const noise = makeNoise(seed * 3 + 11);
      const stain = makeNoise(seed * 17 + 5);
      const sea = 0.47;
      const asp = H / W;
      const elev = (x, y) => noise(x * 2.4 + 7, y * 2.4 + 7, 6);
      const paper = [234, 214, 168], paperD = [196, 160, 105], seaC = [205, 190, 150], ink = [80, 50, 25];
      rasterField(ctx, W, H, (x, y, v) => {
        const e = elev(x, y);
        const s = stain(x * 4, y * 4, 4);
        let c = e < sea ? mix(seaC, [180, 170, 135], clamp((sea - e) * 4, 0, 1)) : paper;
        c = mix(c, paperD, clamp((s - 0.55) * 2.5, 0, 0.6));
        // líneas de costa
        if (Math.abs(e - sea) < 0.007) c = mix(c, ink, 0.85);
        else if (e < sea && Math.abs(e - (sea - 0.035)) < 0.003) c = mix(c, ink, 0.35);
        else if (e < sea && Math.abs(e - (sea - 0.07)) < 0.0025) c = mix(c, ink, 0.2);
        // bordes quemados
        const ex = Math.min(x, 1 - x), ey = Math.min(v, 1 - v);
        const ed = Math.min(ex, ey * asp) + (s - 0.5) * 0.03;
        if (ed < 0.06) c = mix(c, [90, 55, 25], clamp(1 - ed / 0.06, 0, 1) * 0.8);
        return c;
      });
      const toX = x => x * W, toY = y => y / asp * H;
      ctx.strokeStyle = rgb(ink, 0.8); ctx.fillStyle = rgb(ink, 0.8);
      ctx.lineWidth = Math.max(1, u * 0.0025); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // montañas y bosques
      for (let i = 0; i < 900; i++) {
        const x = r(), y = r() * asp;
        const e = elev(x, y);
        const px = toX(x), py = toY(y);
        if (e > 0.64 && r() < 0.6) {
          const s = u * rr(r, 0.02, 0.035);
          ctx.beginPath(); ctx.moveTo(px - s, py); ctx.lineTo(px - s * 0.1, py - s * 1.1); ctx.lineTo(px + s, py); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(px - s * 0.1, py - s * 1.1); ctx.lineTo(px + s * 0.1, py - s * 0.4); ctx.lineTo(px + s * 0.4, py - s * 0.1); ctx.stroke();
        } else if (e > 0.52 && e < 0.6 && r() < 0.35) {
          const s = u * 0.009;
          ctx.beginPath(); ctx.arc(px, py - s, s, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py + s * 0.9); ctx.stroke();
        }
      }
      // caminos con puntos y ciudades
      const towns = [];
      for (let i = 0; i < 400 && towns.length < 6; i++) {
        const x = rr(r, 0.12, 0.88), y = rr(r, 0.1, 0.9) * asp;
        const e = elev(x, y);
        if (e > sea + 0.02 && e < 0.62) towns.push([toX(x), toY(y)]);
      }
      ctx.setLineDash([u * 0.008, u * 0.008]);
      ctx.strokeStyle = rgb([150, 30, 20], 0.75); ctx.lineWidth = u * 0.003;
      for (let i = 1; i < towns.length; i++) {
        const a = towns[i - 1], b = towns[i];
        ctx.beginPath(); ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo((a[0] + b[0]) / 2 + rr(r, -0.1, 0.1) * u, (a[1] + b[1]) / 2 + rr(r, -0.1, 0.1) * u, b[0], b[1]); ctx.stroke();
      }
      ctx.setLineDash([]);
      towns.forEach(([x, y], i) => {
        ctx.fillStyle = rgb(ink, 0.9); ctx.strokeStyle = rgb(ink, 0.9);
        const s = u * 0.012;
        ctx.fillRect(x - s, y - s * 0.6, s * 2, s * 1.2);
        ctx.beginPath(); ctx.moveTo(x - s * 1.2, y - s * 0.6); ctx.lineTo(x, y - s * 1.6); ctx.lineTo(x + s * 1.2, y - s * 0.6); ctx.fill();
        if (i === towns.length - 1) {
          ctx.strokeStyle = 'rgba(160,25,15,0.9)'; ctx.lineWidth = u * 0.006;
          const k = u * 0.022;
          ctx.beginPath(); ctx.moveTo(x - k + s * 3, y - k); ctx.lineTo(x + k + s * 3, y + k); ctx.moveTo(x + k + s * 3, y - k); ctx.lineTo(x - k + s * 3, y + k); ctx.stroke();
        }
      });
      // rosa de los vientos
      let best = null;
      for (let i = 0; i < 300; i++) {
        const x = rr(r, 0.15, 0.85), y = rr(r, 0.12, 0.88) * asp;
        if (elev(x, y) < sea - 0.05) { best = [toX(x), toY(y)]; break; }
      }
      if (!best) best = [W * 0.8, H * 0.85];
      compass(ctx, best[0], best[1], u * 0.12, ink);
      // marco
      ctx.strokeStyle = rgb(ink, 0.7);
      ctx.lineWidth = u * 0.004; ctx.strokeRect(u * 0.035, u * 0.035, W - u * 0.07, H - u * 0.07);
      ctx.lineWidth = u * 0.0015; ctx.strokeRect(u * 0.045, u * 0.045, W - u * 0.09, H - u * 0.09);
      vignette(ctx, W, H, 0.35, [60, 30, 10]);
    }
  });

  function compass(ctx, x, y, s, ink) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = rgb(ink, 0.85); ctx.lineWidth = s * 0.015;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - Math.PI / 2, L = i % 2 ? s * 0.5 : s, w = s * 0.12;
      for (let side = 0; side < 2; side++) {
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * L, Math.sin(a) * L);
        const b = a + (side ? 1 : -1) * Math.PI / 2;
        ctx.lineTo(Math.cos(b) * w, Math.sin(b) * w); ctx.closePath();
        ctx.fillStyle = side ? rgb(ink, 0.85) : 'rgba(240,225,190,0.9)';
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.fillStyle = rgb(ink, 0.9); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.font = `700 ${s * 0.2}px Cinzel, Georgia, serif`;
    ctx.fillText('N', 0, -s * 1.02);
    ctx.restore();
  }

  // 6. Bosque encantado
  themes.push({
    id: 'bosque', name: 'Bosque encantado', cat: 'Rol',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const pals = [
        { top: [10, 35, 40], mid: [30, 80, 70], far: [90, 150, 130], light: [200, 255, 220], fly: [210, 255, 140] },
        { top: [15, 20, 45], mid: [40, 60, 110], far: [110, 140, 190], light: [210, 230, 255], fly: [160, 220, 255] },
        { top: [30, 15, 40], mid: [70, 40, 90], far: [160, 110, 170], light: [255, 220, 250], fly: [255, 200, 120] }
      ];
      const P = pals[seed % pals.length];
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, rgb(P.top)); g.addColorStop(0.5, rgb(P.mid)); g.addColorStop(1, rgb(shade(P.top, 0.5)));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      glow(ctx, W * rr(r, 0.3, 0.7), H * 0.15, u * 0.8, P.light, 0.35);
      // rayos de luz
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const x = rr(r, 0, 1) * W, w = u * rr(r, 0.03, 0.1);
        const lg = ctx.createLinearGradient(0, 0, 0, H);
        lg.addColorStop(0, rgb(P.light, 0.12)); lg.addColorStop(1, rgb(P.light, 0));
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + w, 0); ctx.lineTo(x + w * 3 + W * 0.15, H); ctx.lineTo(x + W * 0.15, H); ctx.fill();
      }
      ctx.restore();
      const layers = 6;
      for (let l = 0; l < layers; l++) {
        const t = l / (layers - 1);
        const col = mix(P.far, shade(P.top, 0.35), Math.pow(t, 0.7));
        ctx.fillStyle = rgb(col);
        const n = Math.round(lerp(26, 7, t) * W / u);
        for (let i = 0; i < n; i++) {
          const x = rr(r, -0.05, 1.05) * W;
          const h = u * lerp(0.22, 0.75, t) * rr(r, 0.7, 1.15);
          const baseY = H * lerp(0.62, 1.0, t) + rr(r, 0, 0.05) * H;
          pineTree(ctx, x, baseY, h, h * 0.3, r);
        }
        const fg = ctx.createLinearGradient(0, H * lerp(0.45, 0.85, t), 0, H);
        fg.addColorStop(0, rgb(P.far, 0));
        fg.addColorStop(1, rgb(P.far, 0.22 * (1 - t)));
        ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
      }
      // luciérnagas
      for (let i = 0; i < 70; i++) {
        const x = r() * W, y = rr(r, 0.35, 0.98) * H, s = u * rr(r, 0.003, 0.009);
        glow(ctx, x, y, s * 6, P.fly, 0.35);
        ctx.fillStyle = rgb(shade(P.fly, 1.5)); ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
      }
      vignette(ctx, W, H, 0.55);
    }
  });

  // 7. Mazmorra
  themes.push({
    id: 'mazmorra', name: 'Mazmorra', cat: 'Rol',
    draw(ctx, W, H, seed) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const stones = [[[110, 105, 100], 0.18], [[105, 95, 85], 0.2], [[90, 95, 105], 0.18]];
      const S = stones[seed % stones.length];
      ctx.fillStyle = '#16120f'; ctx.fillRect(0, 0, W, H);
      const rowH = u * rr(r, 0.07, 0.09);
      const gap = u * 0.007;
      for (let y = 0, row = 0; y < H; y += rowH, row++) {
        let x = -(row % 2) * rowH * 0.8 - r() * rowH;
        while (x < W) {
          const bw = rowH * rr(r, 1.3, 2.4);
          const c = shade(S[0], rr(r, 1 - S[1], 1 + S[1] * 0.6));
          const j = () => rr(r, -1, 1) * gap * 0.6;
          const pts = [[x + gap + j(), y + gap + j()], [x + bw - gap + j(), y + gap + j()], [x + bw - gap + j(), y + rowH - gap + j()], [x + gap + j(), y + rowH - gap + j()]];
          poly(ctx, pts);
          const sg = ctx.createLinearGradient(x, y, x + bw, y + rowH);
          sg.addColorStop(0, rgb(shade(c, 1.12))); sg.addColorStop(1, rgb(shade(c, 0.8)));
          ctx.fillStyle = sg; ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = gap * 0.5; ctx.stroke();
          // manchas
          for (let k = 0; k < 4; k++) {
            ctx.fillStyle = `rgba(0,0,0,${rr(r, 0.03, 0.1)})`;
            ctx.beginPath(); ctx.arc(x + r() * bw, y + r() * rowH, rowH * rr(r, 0.05, 0.25), 0, Math.PI * 2); ctx.fill();
          }
          if (r() < 0.12) { // grieta
            ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = gap * 0.35;
            ctx.beginPath(); let cx = x + r() * bw, cy = y + gap; ctx.moveTo(cx, cy);
            for (let k = 0; k < 4; k++) { cx += rr(r, -0.15, 0.15) * rowH; cy += rowH * 0.22; ctx.lineTo(cx, cy); }
            ctx.stroke();
          }
          x += bw;
        }
      }
      // musgo inferior / oscuridad
      const dg = ctx.createLinearGradient(0, H * 0.6, 0, H);
      dg.addColorStop(0, 'rgba(0,0,0,0)'); dg.addColorStop(1, 'rgba(0,0,0,0.75)');
      ctx.fillStyle = dg; ctx.fillRect(0, 0, W, H);
      // antorchas
      const ty = H * rr(r, 0.28, 0.4);
      [[W * 0.1, ty], [W * 0.9, ty]].forEach(([x, y]) => {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        glow(ctx, x, y, u * 0.9, [255, 120, 30], 0.28);
        glow(ctx, x, y, u * 0.3, [255, 170, 60], 0.3);
        ctx.restore();
        torch(ctx, x, y, u * 0.12);
      });
      vignette(ctx, W, H, 0.7);
    }
  });

  function torch(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#2a1d14';
    ctx.beginPath(); ctx.moveTo(-s * 0.08, 0); ctx.lineTo(s * 0.08, 0); ctx.lineTo(s * 0.04, s * 0.7); ctx.lineTo(-s * 0.04, s * 0.7); ctx.fill();
    ctx.fillStyle = '#3b3530'; ctx.fillRect(-s * 0.13, s * 0.35, s * 0.26, s * 0.06);
    ctx.fillRect(-s * 0.11, -s * 0.04, s * 0.22, s * 0.08);
    const fg = ctx.createRadialGradient(0, -s * 0.12, 0, 0, -s * 0.15, s * 0.35);
    fg.addColorStop(0, 'rgba(255,250,210,1)'); fg.addColorStop(0.35, 'rgba(255,190,60,0.95)'); fg.addColorStop(1, 'rgba(220,60,10,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(-s * 0.12, -s * 0.03);
    ctx.quadraticCurveTo(-s * 0.18, -s * 0.25, 0, -s * 0.55);
    ctx.quadraticCurveTo(s * 0.18, -s * 0.25, s * 0.12, -s * 0.03); ctx.fill();
    ctx.restore();
  }

  // 8. Colores del club (corporativo): color principal de la asociación + marca de agua del logo
  themes.push({
    id: 'avalon', name: 'Colores del club', cat: 'Club',
    draw(ctx, W, H, seed, opts) {
      const r = rng(seed);
      const u = Math.min(W, H);
      const m = (c, k) => c.map(v => Math.round(v * k));
      const c0 = hex2rgb((opts && opts.primary) || '#af1b11');
      const pals = [
        [c0, m(c0, 0.26), [255, 210, 120]],
        [[40, 40, 46], [8, 8, 10], c0],
        [m(c0, 0.69), m(c0, 0.115), [240, 200, 130]]
      ];
      const P = pals[seed % pals.length];
      const g = ctx.createRadialGradient(W * 0.5, H * 0.35, 0, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.65);
      g.addColorStop(0, rgb(P[0])); g.addColorStop(1, rgb(P[1]));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // patrón de d20
      const R = u * 0.06, dx = R * 2.2, dy = R * 1.95;
      ctx.strokeStyle = rgb(P[2], 0.11); ctx.lineWidth = u * 0.0022;
      let row = 0;
      for (let y = 0; y < H + dy; y += dy, row++) {
        for (let x = (row & 1) * dx / 2; x < W + dx; x += dx) {
          const Hh = hexPts(x, y, R, -Math.PI / 2), T = [];
          for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 3; T.push([x + 0.56 * R * Math.cos(a), y + 0.56 * R * Math.sin(a)]); }
          poly(ctx, Hh); ctx.stroke(); poly(ctx, T); ctx.stroke();
          ctx.beginPath();
          [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5], [0, 5]].forEach(([t, h]) => { ctx.moveTo(T[t][0], T[t][1]); ctx.lineTo(Hh[h][0], Hh[h][1]); });
          ctx.stroke();
        }
      }
      // marca de agua del logo
      if (opts && opts.watermark) {
        const img = opts.watermark;
        const ww = u * 1.3, wh = ww / (img.width / img.height || 1.6);
        ctx.save(); ctx.globalAlpha = 0.13;
        ctx.translate(W * 0.5, H * rr(r, 0.55, 0.7)); ctx.rotate(rr(r, -0.12, 0.12));
        ctx.drawImage(img, -ww / 2, -wh / 2, ww, wh);
        ctx.restore();
      }
      // destellos diagonales
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const x = rr(r, -0.2, 1) * W;
        const lg = ctx.createLinearGradient(x, 0, x + W * 0.25, 0);
        lg.addColorStop(0, rgb(P[2], 0)); lg.addColorStop(0.5, rgb(P[2], 0.06)); lg.addColorStop(1, rgb(P[2], 0));
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + W * 0.25, 0); ctx.lineTo(x - W * 0.2, H); ctx.lineTo(x - W * 0.45, H); ctx.fill();
      }
      ctx.restore();
      vignette(ctx, W, H, 0.55);
    }
  });

  // 9. Degradado libre
  themes.push({
    id: 'degradado', name: 'Degradado liso', cat: 'Básico',
    draw(ctx, W, H, seed, opts) {
      const c1 = (opts && opts.color1) || '#3a0a08', c2 = (opts && opts.color2) || '#0b0b10';
      const dir = seed % 3;
      const g = dir === 0 ? ctx.createLinearGradient(0, 0, 0, H)
        : dir === 1 ? ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2)
          : ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  });

  window.Backgrounds = {
    themes,
    get(id) { return themes.find(t => t.id === id) || themes[0]; },
    draw(ctx, W, H, id, seed, opts) {
      ctx.save();
      this.get(id).draw(ctx, W, H, seed, opts || {});
      ctx.restore();
    },
    utils: { rng, hex2rgb }
  };
})();
