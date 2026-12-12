// Geometry helpers: every model in the game is built from code out of lofted cross-sections.
import * as THREE from 'three';

/**
 * Loft a list of rings (arrays of Vector3, all the same length, each a closed loop without the
 * repeated first point) into a mesh. u runs around the ring, v along the list. capStart/capEnd
 * close the ends with a fan. flip reverses the winding (for mirrored parts).
 */
export function loft(rings, { capStart = true, capEnd = true, flip = false, smoothSeam = true } = {}) {
  const n = rings[0].length;
  const m = rings.length;
  const pos = [], uv = [], idx = [];
  // arc-length v
  const vlen = [0];
  for (let i = 1; i < m; i++) {
    let d = 0;
    for (let j = 0; j < n; j++) d += rings[i][j].distanceTo(rings[i - 1][j]);
    vlen.push(vlen[i - 1] + d / n);
  }
  const total = vlen[m - 1] || 1;
  for (let i = 0; i < m; i++) {
    for (let j = 0; j <= n; j++) {
      const p = rings[i][j % n];
      pos.push(p.x, p.y, p.z);
      uv.push(j / n, vlen[i] / total);
    }
  }
  const row = n + 1;
  for (let i = 0; i < m - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const capAt = (i, reverse) => {
    const ring = rings[i];
    const ctr = new THREE.Vector3();
    ring.forEach((p) => ctr.add(p));
    ctr.divideScalar(n);
    const base = pos.length / 3;
    pos.push(ctr.x, ctr.y, ctr.z);
    uv.push(0.5, i === 0 ? 0 : 1);
    for (let j = 0; j < n; j++) { pos.push(ring[j].x, ring[j].y, ring[j].z); uv.push(j / n, i === 0 ? 0 : 1); }
    for (let j = 0; j < n; j++) {
      const a = base + 1 + j, b = base + 1 + ((j + 1) % n);
      if (reverse !== flip) idx.push(base, a, b); else idx.push(base, b, a);
    }
  };
  if (capStart) capAt(0, true);
  if (capEnd) capAt(m - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (smoothSeam) {
    // The seam's duplicated vertices get the average of both sides' normals.
    const nrm = g.attributes.normal;
    for (let i = 0; i < m; i++) {
      const a = i * row, b = i * row + n;
      const x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l);
    }
  }
  return g;
}

/**
 * A superellipse ring in the x-y plane at z: half-width w, top yt, bottom yb, exponent e
 * (2 = ellipse, higher = boxier). Starts at the bottom centre and goes round by the left side
 * (-x), so that lofting rings along +z gives outward-facing triangles.
 */
export function ring(z, w, yt, yb, n = 24, e = 2.3, cx = 0) {
  const pts = [];
  const cy = (yt + yb) / 2, h = (yt - yb) / 2;
  for (let j = 0; j < n; j++) {
    const t = (j / n) * Math.PI * 2 - Math.PI / 2; // -90° = bottom
    const c = Math.cos(t), s = Math.sin(t);
    const x = -Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * w;
    const y = Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * h;
    pts.push(new THREE.Vector3(cx + x, cy + y, z));
  }
  return pts;
}

/** Interpolate fuselage stations [{z, w, t, b}] at z (linear). */
export function station(list, z) {
  if (z <= list[0].z) return list[0];
  for (let i = 1; i < list.length; i++) {
    if (z <= list[i].z) {
      const a = list[i - 1], b = list[i];
      const k = (z - a.z) / (b.z - a.z);
      const o = {};
      for (const key of Object.keys(a)) o[key] = a[key] + (b[key] - a[key]) * k;
      return o;
    }
  }
  return list[list.length - 1];
}

/**
 * An airfoil section as a closed loop (no repeated point), starting at the trailing edge,
 * over the top to the leading edge and back under the bottom. Chord along local +t from
 * c0 to c1 (fractions), thickness tk (fraction of chord), camber cm.
 * Returns [{t, y}] in chord units (t from 0 at the LE to 1 at the TE).
 */
export function airfoil(np = 9, tk = 0.14, cm = 0.015, c0 = 0, c1 = 1) {
  const top = [], bot = [];
  for (let i = 0; i <= np; i++) {
    // cosine spacing for a round nose
    const f = (1 - Math.cos((i / np) * Math.PI)) / 2;
    const t = c0 + (c1 - c0) * f;
    const yt = 5 * tk * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
    const yc = cm * (1 - (2 * t - 1) ** 2);
    top.push({ t, y: yc + yt });
    bot.push({ t, y: yc - yt });
  }
  // TE -> LE over the top, then LE -> TE under (skip the duplicate LE point)
  const loop = [];
  for (let i = np; i >= 0; i--) loop.push(top[i]);
  // A cut leading edge (a control surface's hinge) keeps both points: a flat face between them.
  for (let i = c0 > 0 ? 0 : 1; i <= np; i++) loop.push(bot[i]);
  return loop;
}

/**
 * A lofted wing (or tail) panel. sections: [{ s, le: Vector3 (leading-edge point), chord,
 * tk, twist }] along the span; the chord lies along +z from le, the thickness along the local up
 * (the given up vector), the span along whatever the sections say. c0..c1 cut the chord.
 */
export function wingPanel(sections, { c0 = 0, c1 = 1, np = 9, cm = 0.012, up = new THREE.Vector3(0, 1, 0), flip = false } = {}) {
  const rings = sections.map((sec) => {
    const af = airfoil(np, sec.tk, cm, c0, c1);
    const u = sec.up || up;
    return af.map(({ t, y }) => new THREE.Vector3(
      sec.le.x + u.x * y * sec.chord,
      sec.le.y + u.y * y * sec.chord - Math.sin(sec.twist || 0) * (t - 0.25) * sec.chord,
      sec.le.z + t * sec.chord + u.z * y * sec.chord,
    ));
  });
  return loft(rings, { flip, smoothSeam: false });
}

/** Mirror a geometry across x (and fix the winding). */
export function mirrorX(g) {
  const m = g.clone();
  m.scale(-1, 1, 1);
  const idx = m.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  m.index.needsUpdate = true;
  m.computeVertexNormals();
  return m;
}

/** A mesh with its pivot moved to `pivot` (for control surfaces): returns { group, mesh }. */
export function pivoted(geom, mat, pivot) {
  const g = geom.clone();
  g.translate(-pivot.x, -pivot.y, -pivot.z);
  const mesh = new THREE.Mesh(g, mat);
  const group = new THREE.Group();
  group.position.copy(pivot);
  group.add(mesh);
  return group;
}
