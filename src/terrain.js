// The island the game is flown over: a deterministic height function (no three.js here, so the
// flight model and the tests can use it too). Units are metres; y is up. The map is an island of
// about 28 km across, ringed by sea, with rolling farmland in the middle, a ridge of mountains to
// the north-east and our airfield at the origin. The runway runs along the z axis (take off
// towards -z).

export const WORLD = {
  size: 32000, // square terrain mesh, centred on the origin
  islandRadius: 13000, // land falls into the sea past this
  boundary: 15500, // past this the pilot is told to turn back
  fieldHeight: 42, // the airfield's elevation
  runway: { x: 0, z: 0, length: 1700, width: 46, dir: -1 },
  seaLevel: 0,
};

// --- value noise --------------------------------------------------------------------------

function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const fade = (t) => t * t * (3 - 2 * t);

export function valueNoise(x, z, seed = 1) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz; // 0..1
}

export function fbm(x, z, octaves = 5, seed = 1) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * f, z * f, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm; // 0..1
}

/** Ridged noise for the mountains: sharp crests, 0..1. */
function ridged(x, z, seed) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(valueNoise(x * f, z * f, seed + i * 31) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return sum / norm;
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The airfield's flattening weight at (x, z): 1 on the field, 0 well clear of it. */
export function fieldWeight(x, z) {
  const dx = Math.abs(x) / 520, dz = Math.abs(z) / 1250;
  const d = Math.max(dx, dz);
  return 1 - smooth(1, 1.9, d);
}

/** Raw land height before the airfield is cut in. */
function landHeight(x, z) {
  // Island mask: a wobbly coastline.
  const r = Math.hypot(x, z);
  const coast = WORLD.islandRadius * (0.86 + 0.28 * fbm(x / 9000 + 7, z / 9000 + 3, 3, 5));
  const mask = 1 - smooth(coast * 0.78, coast, r);

  // Rolling farmland.
  let h = 18 + fbm(x / 2600, z / 2600, 5, 2) * 210;
  // Small hills.
  h += Math.pow(fbm(x / 900, z / 900, 4, 9), 2) * 90;
  // A mountain ridge to the north-east.
  const mx = x - 6500, mz = z + 6000;
  const md = Math.hypot(mx * 0.8, mz * 1.3);
  const mWeight = 1 - smooth(1500, 6500, md);
  h += mWeight * ridged(x / 3200, z / 3200, 41) * 1900;
  // A river valley crossing the island west of the field.
  const riverX = -2600 + Math.sin(z / 2100) * 900 + Math.sin(z / 700) * 140;
  const rv = smooth(0, 340, Math.abs(x - riverX));
  h = h * (0.25 + 0.75 * rv) - (1 - rv) * 6;

  return h * mask - (1 - mask) * 60;
}

/** Terrain height (m) at world (x, z). The sea floor can be below 0: water is drawn at 0. */
export function heightAt(x, z) {
  const w = fieldWeight(x, z);
  const h = landHeight(x, z);
  return h * (1 - w) + WORLD.fieldHeight * w;
}

// The drawn terrain is a grid of triangles through heightAt's values at its vertices. Between
// vertices the true function has finer detail the mesh can't show, so everything that sits on
// or hits the ground uses the mesh's own surface (once the world has set the grid), or things
// would float above or sink into what you see.
let grid = null; // { seg, step, h: Float32Array }

/** Use the drawn terrain's grid (seg segments across WORLD.size) for ground heights. */
export function setTerrainGrid(seg) {
  const n = seg + 1, step = WORLD.size / seg, half = WORLD.size / 2;
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = heightAt(i * step - half, j * step - half);
  grid = { seg, n, step, half, h };
  return grid;
}

/** Height of the drawn ground at (x, z): the triangle of the terrain mesh under the point. */
export function groundAt(x, z) {
  if (!grid) return heightAt(x, z);
  const { n, step, half, h } = grid;
  const gx = (x + half) / step, gz = (z + half) / step;
  if (gx < 0 || gz < 0 || gx >= n - 1 || gz >= n - 1) return heightAt(x, z);
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const a = h[iz * n + ix], d = h[iz * n + ix + 1], b = h[(iz + 1) * n + ix], c = h[(iz + 1) * n + ix + 1];
  // the same split of each square into two triangles as three.js's PlaneGeometry
  if (fx + fz <= 1) return a + (d - a) * fx + (b - a) * fz;
  return c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
}

/** The drawn ground's normal at (x, z). */
export function groundNormal(x, z, out) {
  const e = 2;
  const hx = groundAt(x + e, z) - groundAt(x - e, z);
  const hz = groundAt(x, z + e) - groundAt(x, z - e);
  out.x = -hx; out.y = 2 * e; out.z = -hz;
  const l = Math.hypot(out.x, out.y, out.z);
  out.x /= l; out.y /= l; out.z /= l;
  return out;
}

/** Surface height for collision: the sea counts as a surface at 0. */
export function surfaceAt(x, z) {
  return Math.max(WORLD.seaLevel, groundAt(x, z));
}

/** Whether (x, z) is on the runway (or close enough to roll on it). */
export function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) < r.width / 2 + 4 && Math.abs(z - r.z) < r.length / 2 + 20;
}

/** Whether a plane can roll on the ground at (x, z): the airfield, or flat dry land. */
export function canLandAt(x, z) {
  if (onRunway(x, z)) return true;
  const h = heightAt(x, z);
  if (h < 1) return false; // the sea
  const s = slopeAt(x, z);
  return s < 0.08;
}

export function slopeAt(x, z) {
  const e = 6;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

/** Forest density 0..1 at (x, z): where the trees and the dark green go. */
export function forestAt(x, z, h = heightAt(x, z)) {
  if (h < 6 || fieldWeight(x, z) > 0.05) return 0;
  const n = fbm(x / 1400 + 30, z / 1400 - 12, 4, 77);
  const alt = 1 - smooth(900, 1300, h);
  return smooth(0.56, 0.66, n) * alt;
}
