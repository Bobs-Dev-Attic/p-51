// Paint schemes, drawn on canvases at load time (no image files). Each surface gets two
// canvases painted together: the colour map, and a roughness/metalness map (G = roughness,
// B = metalness, as three.js reads them), so the bare aluminium shines while paint stays dull.
import * as THREE from 'three';

export const LIVERIES = {
  silver: {
    name: 'NATURAL METAL',
    desc: 'Polished aluminium, a checkered nose and black-and-white stripes.',
    base: '#c9ced3', metal: true, under: null,
    antiGlare: '#1c1c1c', nose: 'checker', noseA: '#f2c21a', noseB: '#111111', spinner: '#f2c21a', spinnerTip: '#111111',
    tailBand: '#f2c21a', stripes: 'tail', insignia: 'usaaf', code: ['B7', 'H'], codeColor: '#111111', serial: '414237',
    tipColor: null, rudder: '#111111',
  },
  olive: {
    name: 'OLIVE DRAB',
    desc: 'Factory olive drab over neutral grey, with invasion stripes.',
    base: '#4d5233', metal: false, under: '#8d9093',
    antiGlare: '#4d5233', nose: 'band', noseA: '#c42020', noseB: '#c42020', spinner: '#c42020', spinnerTip: '#c42020',
    tailBand: null, stripes: 'invasion', insignia: 'usaaf', code: ['QP', 'D'], codeColor: '#e8e8e0', serial: '413363',
    tipColor: null, rudder: null,
  },
  sweden: {
    name: 'FLYGVAPNET J 26',
    desc: 'Swedish Air Force Mustang: bare metal and the three crowns.',
    base: '#bfc4c2', metal: true, under: null,
    antiGlare: '#2d332b', nose: 'none', noseA: '#bfc4c2', noseB: '#bfc4c2', spinner: '#b8bcbc', spinnerTip: '#b8bcbc',
    tailBand: null, stripes: 'none', insignia: 'crowns', code: ['16', ''], codeColor: '#1a1a1a', serial: '26007',
    tipColor: '#1a1a1a', rudder: null, tailLetter: 'C',
  },
};

/** A painter on a pair of canvases (colour, roughness/metalness). */
export function painter(w, h) {
  const map = document.createElement('canvas'); map.width = w; map.height = h;
  const mr = document.createElement('canvas'); mr.width = w; mr.height = h;
  const c = map.getContext('2d'), r = mr.getContext('2d');
  const mrColor = (rough, metal) => `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`;
  const P = {
    map, mr, c, r, w, h,
    /** Fill a path drawn by fn(ctx) on both canvases. */
    fill(fn, color, rough, metal) {
      c.fillStyle = color; c.beginPath(); fn(c); c.fill();
      r.fillStyle = mrColor(rough, metal); r.beginPath(); fn(r); r.fill();
    },
    rect(x, y, rw, rh, color, rough, metal) { P.fill((k) => k.rect(x, y, rw, rh), color, rough, metal); },
    /** Panel lines: colour only (and a touch rougher). */
    line(x0, y0, x1, y1, width = 1.2, alpha = 0.35) {
      c.strokeStyle = `rgba(30,30,30,${alpha})`; c.lineWidth = width;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      r.strokeStyle = mrColor(0.55, 0.4); r.lineWidth = width;
      r.beginPath(); r.moveTo(x0, y0); r.lineTo(x1, y1); r.stroke();
    },
    rivets(x0, y0, x1, y1, step = 10) {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      c.fillStyle = 'rgba(40,40,40,0.25)';
      for (let i = 0; i <= n; i++) c.fillRect(x0 + ((x1 - x0) * i) / n - 0.6, y0 + ((y1 - y0) * i) / n - 0.6, 1.3, 1.3);
    },
    /** Uneven polish on bare metal: faint streaks of differing shine. */
    grain(rough0, rough1, metal) {
      for (let i = 0; i < 260; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        const rr = rough0 + Math.random() * (rough1 - rough0);
        r.fillStyle = mrColor(rr, metal); r.globalAlpha = 0.25;
        r.fillRect(x, y, 10 + Math.random() * 60, 2 + Math.random() * 30);
        c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
        c.fillRect(x, y, 10 + Math.random() * 60, 2 + Math.random() * 30);
      }
      r.globalAlpha = 1;
    },
    textures() {
      const t1 = new THREE.CanvasTexture(map), t2 = new THREE.CanvasTexture(mr);
      for (const t of [t1, t2]) { t.flipY = false; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
      t1.colorSpace = THREE.SRGBColorSpace;
      return { map: t1, mr: t2 };
    },
  };
  return P;
}

const metalRough = (L) => (L.metal ? 0.2 : 0.62);
const metalness = (L) => (L.metal ? 0.92 : 0.05);
const PAINT_R = 0.55;

/**
 * Fuselage skin. u (canvas x) runs round the section from the bottom centre (0) by the left
 * side (0.25), the top (0.5) and the right side (0.75); v (canvas y) runs from the nose (0) to the
 * tail (1). zAt(v) gives the station's z for v, vAt(z) the inverse.
 */
export function paintFuselage(L, vAt) {
  const W = 1024, H = 2048;
  const P = painter(W, H);
  P.rect(0, 0, W, H, L.base, metalRough(L), metalness(L));
  if (L.metal) P.grain(0.12, 0.32, 0.92);
  // Underside colour (the lower third round the bottom).
  if (L.under) {
    P.rect(0, 0, W * 0.2, H, L.under, PAINT_R, 0.05);
    P.rect(W * 0.8, 0, W * 0.2, H, L.under, PAINT_R, 0.05);
  }
  const y = (z) => vAt(z) * H;
  // Anti-glare panel on top of the nose, ahead of the windscreen.
  P.fill((k) => { k.moveTo(W * 0.42, y(-4.3)); k.lineTo(W * 0.58, y(-4.3)); k.lineTo(W * 0.6, y(-0.7)); k.lineTo(W * 0.4, y(-0.7)); k.closePath(); }, L.antiGlare, 0.7, 0.05);
  // Nose band.
  if (L.nose === 'checker') {
    const z0 = -4.45, z1 = -3.65, rows = 4, cols = 16;
    const y0 = y(z0), y1 = y(z1), rh = (y1 - y0) / rows;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) P.rect((j * W) / cols, y0 + i * rh, W / cols + 1, rh + 1, (i + j) % 2 ? L.noseA : L.noseB, PAINT_R, 0.05);
  } else if (L.nose === 'band') {
    P.rect(0, y(-4.45), W, y(-4.05) - y(-4.45), L.noseA, PAINT_R, 0.05);
  }
  // Tail band.
  if (L.tailBand) P.rect(0, y(4.25), W, H - y(4.25), L.tailBand, PAINT_R, 0.05);
  // Invasion stripes round the rear fuselage.
  if (L.stripes === 'invasion') {
    const z0 = 2.6, sw = 0.24;
    for (let i = 0; i < 5; i++) {
      const col = i % 2 ? '#141414' : '#f2f2ec';
      // underside and lower sides only (mid-1944 style)
      P.rect(0, y(z0 + i * sw), W * 0.32, y(z0 + (i + 1) * sw) - y(z0 + i * sw) + 1, col, PAINT_R, 0.05);
      P.rect(W * 0.68, y(z0 + i * sw), W * 0.32, y(z0 + (i + 1) * sw) - y(z0 + i * sw) + 1, col, PAINT_R, 0.05);
    }
  }
  // Exhaust staining along the nose sides.
  for (const u of [0.25, 0.75]) {
    const g = P.c.createLinearGradient(0, y(-3.6), 0, y(-0.2));
    g.addColorStop(0, 'rgba(25,22,20,0.55)'); g.addColorStop(1, 'rgba(25,22,20,0)');
    P.c.fillStyle = g;
    P.c.fillRect(W * (u - 0.035), y(-3.6), W * 0.07, y(-0.2) - y(-3.6));
  }
  // Panel lines: frames round the fuselage, stringers along it.
  for (const z of [-4.1, -3.65, -3.0, -2.3, -1.6, -0.75, 1.55, 2.2, 2.9, 3.55, 4.25]) {
    P.line(0, y(z), W, y(z), 1.4, 0.4);
    P.rivets(0, y(z) + 3, W, y(z) + 3, 9);
  }
  for (const u of [0.12, 0.2, 0.33, 0.39, 0.61, 0.67, 0.8, 0.88]) P.line(W * u, y(-4.1), W * u, y(4.7), 1.1, 0.25);
  // Cowling fasteners.
  for (const u of [0.3, 0.7]) P.rivets(W * u, y(-4.0), W * u, y(-1.7), 14);
  return P.textures();
}

/**
 * Wing (and tailplane) skin: u round the airfoil (0 = trailing edge on top, 0.5 = leading
 * edge, 1 = trailing edge below), v along the span from the root (0) to the tip (1).
 */
export function paintWing(L, { span = 5.3, stripes = true, tip = true, tail = false } = {}) {
  const W = 512, H = 1024;
  const P = painter(W, H);
  P.rect(0, 0, W, H, L.base, metalRough(L), metalness(L));
  if (L.metal) P.grain(0.1, 0.3, 0.92);
  if (L.under && tail !== 'fin') P.rect(W * 0.5, 0, W * 0.5, H, L.under, PAINT_R, 0.05);
  const y = (m) => (m / span) * H;
  // Laminar-flow wings were filled and painted silver even on bare-metal aircraft (the main panels).
  if (L.metal && !tail) P.rect(0, 0, W, H, '#b9bdbe', 0.38, 0.6);
  if (L.stripes === 'invasion' && stripes && !tail) {
    const s0 = 1.4, sw = 0.45;
    for (let i = 0; i < 5; i++) P.rect(0, y(s0 + i * sw), W, y(sw) + 1, i % 2 ? '#141414' : '#f2f2ec', PAINT_R, 0.05);
  }
  if (L.stripes === 'tail' && tail === 'stab') {
    // black bands across the tailplanes
    for (const s of [0.45, 1.25]) P.rect(0, y(s), W, y(0.32), '#141414', PAINT_R, 0.05);
  }
  if (tail === 'fin' && L.tailBand) P.rect(0, y(span * 0.62), W, H, L.tailBand, PAINT_R, 0.05);
  if (tip && L.tipColor) P.rect(0, y(span - 0.35), W, H, L.tipColor, PAINT_R, 0.05);
  // Ribs and spars.
  for (let s = 0.4; s < span; s += 0.55) P.line(0, y(s), W, y(s), 1, 0.22);
  for (const u of [0.12, 0.3, 0.45, 0.55, 0.7, 0.88]) P.line(W * u, 0, W * u, H, 1, 0.22);
  return P.textures();
}

/** A decal on a transparent canvas: the national insignia, letters, numbers. */
export function decalTexture(kind, L, opts = {}) {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = opts.w || S; cv.height = opts.h || S;
  const c = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  if (kind === 'usaaf') {
    // star and bar (the bars make it 2:1)
    const cx = W / 2, cy = H / 2, R = H * 0.42;
    c.fillStyle = '#1f2f5a';
    c.fillRect(cx - R * 2.05, cy - R * 0.52, R * 4.1, R * 1.04);
    c.beginPath(); c.arc(cx, cy, R * 1.03, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f2f2ee';
    c.fillRect(cx - R * 1.95, cy - R * 0.42, R * 3.9, R * 0.84);
    c.fillStyle = '#1f2f5a';
    c.beginPath(); c.arc(cx, cy, R * 0.93, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f2f2ee';
    star(c, cx, cy, R * 0.9);
  } else if (kind === 'crowns') {
    const cx = W / 2, cy = H / 2, R = H * 0.46;
    c.fillStyle = '#e8c21c'; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1d4f9a'; c.beginPath(); c.arc(cx, cy, R * 0.86, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e8c21c';
    crown(c, cx - R * 0.32, cy - R * 0.28, R * 0.28);
    crown(c, cx + R * 0.32, cy - R * 0.28, R * 0.28);
    crown(c, cx, cy + R * 0.3, R * 0.28);
  } else if (kind === 'text') {
    c.fillStyle = opts.color || L.codeColor;
    c.font = `bold ${Math.round(H * 0.82)}px "Arial Narrow", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (opts.outline) { c.lineWidth = H * 0.06; c.strokeStyle = opts.outline; c.strokeText(opts.text, W / 2, H * 0.54); }
    c.fillText(opts.text, W / 2, H * 0.54);
  } else if (kind === 'cross') {
    // a generic enemy marking: a black cross on white
    const cx = W / 2, cy = H / 2, a = H * 0.45, b = H * 0.12;
    c.fillStyle = '#f0f0f0'; c.fillRect(cx - a, cy - b - H * 0.06, 2 * a, 2 * b + H * 0.12); c.fillRect(cx - b - H * 0.06, cy - a, 2 * b + H * 0.12, 2 * a);
    c.fillStyle = '#111'; c.fillRect(cx - a + H * 0.06, cy - b, 2 * a - H * 0.12, 2 * b); c.fillRect(cx - b, cy - a + H * 0.06, 2 * b, 2 * a - H * 0.12);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function star(c, cx, cy, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.382 : r;
    c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  c.closePath(); c.fill();
}

function crown(c, x, y, s) {
  c.beginPath();
  c.moveTo(x - s, y + s * 0.6);
  c.lineTo(x - s, y - s * 0.2);
  c.lineTo(x - s * 0.5, y + s * 0.15);
  c.lineTo(x, y - s * 0.6);
  c.lineTo(x + s * 0.5, y + s * 0.15);
  c.lineTo(x + s, y - s * 0.2);
  c.lineTo(x + s, y + s * 0.6);
  c.closePath(); c.fill();
  c.fillRect(x - s, y + s * 0.7, 2 * s, s * 0.25);
}
