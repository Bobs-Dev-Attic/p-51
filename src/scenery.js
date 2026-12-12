// What stands on the island: villages (houses along a street, a church), farms (a house and a
// barn), pine forests, hedgerows of broadleaf trees, bushes. All instanced, all breakable:
// gunfire chips at buildings until they collapse and burn; blasts knock trees flat and scorch
// them, and wreck buildings nearby. The east of the island is held by the enemy.
import * as THREE from 'three';
import { groundAt, forestAt, fieldWeight, slopeAt, heightAt } from './terrain.js';
import { mergeColored } from './world.js';

const CELL = 100;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color(), _n = new THREE.Vector3(), _ax = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The enemy holds the east of the island. */
export const isEnemyGround = (x, _z) => x > 2200;

// --- shapes -------------------------------------------------------------------------------

/** A gabled roof: a triangular prism along z, eaves at y0, ridge at y0 + h. */
function roof(w, d, h, y0, over = 0.5) {
  const x = w / 2 + over, z = d / 2 + over, t = y0 + h;
  const v = [
    // two slopes
    -x, y0, -z, 0, t, -z, 0, t, z, -x, y0, -z, 0, t, z, -x, y0, z,
    x, y0, -z, x, y0, z, 0, t, z, x, y0, -z, 0, t, z, 0, t, -z,
    // gables
    -x, y0, z, 0, t, z, x, y0, z,
    x, y0, -z, 0, t, -z, -x, y0, -z,
    // underside (seen from below when flying low)
    -x, y0, -z, x, y0, z, x, y0, -z, -x, y0, -z, -x, y0, z, x, y0, z,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
const box = (w, h, d, x = 0, y = h / 2, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function houseGeo() {
  return mergeColored([
    [box(7, 4.6, 9), [0.86, 0.82, 0.72]], // plastered walls
    [roof(7, 9, 3.2, 4.6), [0.62, 0.26, 0.18]], // tiles
    [box(0.8, 2, 0.8, 1.8, 7.2, 2), [0.5, 0.36, 0.3]], // chimney
    [box(1.2, 2.1, 0.12, 0, 1.05, 4.52), [0.3, 0.2, 0.14]], // door
    [box(0.12, 1.1, 1.1, 3.52, 2.6, -2), [0.22, 0.26, 0.3]], [box(0.12, 1.1, 1.1, 3.52, 2.6, 2), [0.22, 0.26, 0.3]],
    [box(0.12, 1.1, 1.1, -3.52, 2.6, -2), [0.22, 0.26, 0.3]], [box(0.12, 1.1, 1.1, -3.52, 2.6, 2), [0.22, 0.26, 0.3]],
  ]);
}
function barnGeo() {
  return mergeColored([
    [box(10, 5.2, 16), [0.48, 0.32, 0.22]],
    [roof(10, 16, 4.4, 5.2, 0.6), [0.42, 0.42, 0.4]],
    [box(3.6, 3.8, 0.15, 0, 1.9, 8.05), [0.32, 0.22, 0.15]],
  ]);
}
function churchGeo() {
  const spire = new THREE.ConeGeometry(2.4, 9, 4).rotateY(Math.PI / 4).translate(0, 20.5, -10);
  return mergeColored([
    [box(9, 7.5, 18), [0.9, 0.88, 0.82]],
    [roof(9, 18, 4.5, 7.5), [0.32, 0.34, 0.36]],
    [box(5, 16, 5, 0, 8, -10), [0.88, 0.86, 0.8]],
    [spire, [0.3, 0.32, 0.34]],
    [box(1.6, 3, 0.12, 0, 1.5, -12.55), [0.3, 0.2, 0.14]],
  ]);
}
function pineGeo() {
  const c1 = new THREE.ConeGeometry(4, 9, 6).translate(0, 7.5, 0);
  const c2 = new THREE.ConeGeometry(3, 7, 6).translate(0, 12, 0);
  return mergeColored([[c1, [0.27, 0.4, 0.2]], [c2, [0.3, 0.44, 0.22]], [new THREE.CylinderGeometry(0.5, 0.6, 3.5, 5).translate(0, 1.75, 0), [0.36, 0.27, 0.17]]]);
}
function broadleafGeo() {
  const crown = new THREE.IcosahedronGeometry(4.2, 0).scale(1, 0.85, 1).translate(0, 8, 0);
  const crown2 = new THREE.IcosahedronGeometry(2.8, 0).translate(1.8, 10, 0.8);
  return mergeColored([[crown, [0.36, 0.5, 0.22]], [crown2, [0.4, 0.55, 0.24]], [new THREE.CylinderGeometry(0.45, 0.6, 5, 5).translate(0, 2.5, 0), [0.38, 0.29, 0.19]]]);
}
function bushGeo() {
  return mergeColored([[new THREE.IcosahedronGeometry(1.6, 0).scale(1.3, 0.8, 1).translate(0, 1, 0), [0.34, 0.46, 0.2]]]);
}

const KINDS = {
  house: { geo: houseGeo, hp: 22, hw: 3.5, hd: 4.5, h: 7.8, score: 40 },
  barn: { geo: barnGeo, hp: 28, hw: 5, hd: 8, h: 9.6, score: 40 },
  church: { geo: churchGeo, hp: 60, hw: 4.5, hd: 12.5, h: 25, score: 80 },
};

class Instances {
  constructor(geo, cap, scene) {
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cap = cap;
    scene.add(this.mesh);
  }
  add(matrix, color) {
    if (this.mesh.count >= this.cap) return -1;
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, color);
    return i;
  }
  set(i, matrix, color) {
    if (matrix) { this.mesh.setMatrixAt(i, matrix); this.mesh.instanceMatrix.needsUpdate = true; }
    if (color) { this.mesh.setColorAt(i, color); this.mesh.instanceColor.needsUpdate = true; }
  }
}

const QUALITY = {
  low: { pines: 1500, broad: 700, bush: 500, villages: 9, farms: 25 },
  medium: { pines: 3500, broad: 1800, bush: 1200, villages: 12, farms: 45 },
  high: { pines: 7000, broad: 3500, bush: 2500, villages: 14, farms: 70 },
};

export class Scenery {
  constructor(scene, quality = 'medium') {
    const Q = QUALITY[quality] || QUALITY.medium;
    this.scene = scene;
    this.grid = new Map();
    this.buildings = [];
    this.trees = [];
    this.villages = [];
    this.burning = new Set();
    let seed = 90210;
    this.rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    this.inst = {
      house: new Instances(houseGeo(), 400, scene),
      barn: new Instances(barnGeo(), 160, scene),
      church: new Instances(churchGeo(), 20, scene),
      pine: new Instances(pineGeo(), Q.pines, scene),
      broad: new Instances(broadleafGeo(), Q.broad, scene),
      bush: new Instances(bushGeo(), Q.bush, scene),
    };
    this.placeVillages(Q.villages);
    this.placeFarms(Q.farms);
    this.placeForests(Q.pines);
    this.placeHedgerows(Q.broad, Q.bush);
    for (const k of Object.values(this.inst)) { k.mesh.instanceMatrix.needsUpdate = true; if (k.mesh.instanceColor) k.mesh.instanceColor.needsUpdate = true; }
  }

  cellOf(x, z) { return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; }
  cell(x, z, make = false) {
    const k = this.cellOf(x, z);
    let c = this.grid.get(k);
    if (!c && make) { c = { b: [], t: [] }; this.grid.set(k, c); }
    return c;
  }
  /** Room for a building at (x, z)? Clear of others, on dry, gentle ground, off the airfield. */
  free(x, z, r) {
    if (heightAt(x, z) < 3 || slopeAt(x, z) > 0.12 || fieldWeight(x, z) > 0.01) return false;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const c = this.grid.get(`${Math.floor(x / CELL) + dx},${Math.floor(z / CELL) + dz}`);
      if (c) for (const b of c.b) if (Math.hypot(b.x - x, b.z - z) < r + Math.max(b.hw, b.hd)) return false;
    }
    return true;
  }

  addBuilding(kind, x, z, rot, village = null) {
    const K = KINDS[kind];
    const y = groundAt(x, z) - 0.3;
    _q.setFromAxisAngle(UP, rot);
    _m.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
    const tint = 0.85 + this.rnd() * 0.25;
    _c.setRGB(tint, tint * (0.95 + this.rnd() * 0.08), tint * (0.9 + this.rnd() * 0.1));
    const i = this.inst[kind].add(_m, _c);
    if (i < 0) return null;
    // an axis-aligned box round the rotated footprint, for the guns
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const b = {
      kind, i, x, y, z, rot, hw: K.hw, hd: K.hd, h: K.h, hp: K.hp, dead: false, burn: 0, village,
      ax: c * K.hw + s * K.hd, az: s * K.hw + c * K.hd, enemy: isEnemyGround(x, z), tint: _c.clone(),
    };
    this.buildings.push(b);
    // registered in every cell its box touches
    for (let gx = Math.floor((x - b.ax) / CELL); gx <= Math.floor((x + b.ax) / CELL); gx++) {
      for (let gz = Math.floor((z - b.az) / CELL); gz <= Math.floor((z + b.az) / CELL); gz++) {
        const key = `${gx},${gz}`;
        if (!this.grid.has(key)) this.grid.set(key, { b: [], t: [] });
        this.grid.get(key).b.push(b);
      }
    }
    return b;
  }

  placeVillages(count) {
    const R = this.rnd;
    let tries = 0;
    while (this.villages.length < count && tries++ < 3000) {
      const r = 1800 + Math.sqrt(R()) * 9500, a = R() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 8 || h > 320 || slopeAt(x, z) > 0.05 || forestAt(x, z, h) > 0) continue;
      if (this.villages.some((v) => Math.hypot(v.x - x, v.z - z) < 1800)) continue;
      const v = { x, z, enemy: isEnemyGround(x, z), buildings: [] };
      const road = R() * Math.PI;
      const dx = Math.cos(road), dz = Math.sin(road);
      const n = 10 + Math.floor(R() * 16);
      if (n > 15 && this.free(x, z, 14)) { const b = this.addBuilding('church', x, z, -road + Math.PI / 2, v); if (b) v.buildings.push(b); }
      for (let k = 0; k < n * 2 && v.buildings.length < n; k++) {
        const along = (k / 2 - n / 2) * 20 + (R() - 0.5) * 6;
        const side = k % 2 ? 1 : -1;
        const row = R() < 0.25 ? 2 : 1; // a few houses stand back from the street
        const off = side * (13 + R() * 5 + (row - 1) * 20);
        const hx = x + dx * along - dz * off, hz = z + dz * along + dx * off;
        if (!this.free(hx, hz, 7)) continue;
        // houses face the street
        const rot = Math.atan2(dx, dz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
        const b = this.addBuilding(R() < 0.15 ? 'barn' : 'house', hx, hz, rot, v);
        if (b) v.buildings.push(b);
      }
      if (v.buildings.length < 6) continue;
      this.villages.push(v);
      // trees in the gardens round the village
      for (let k = 0; k < 18; k++) {
        const tx = x + (R() - 0.5) * n * 30, tz = z + (R() - 0.5) * n * 30;
        if (this.free(tx, tz, 5)) this.addTree(R() < 0.75 ? 'broad' : 'bush', tx, tz);
      }
    }
  }

  placeFarms(count) {
    const R = this.rnd;
    let n = 0, tries = 0;
    while (n < count && tries++ < count * 40) {
      const r = 1500 + Math.sqrt(R()) * 10500, a = R() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 6 || h > 400 || forestAt(x, z, h) > 0) continue;
      if (!this.free(x, z, 12) || !this.free(x + 22, z + 6, 12)) continue;
      const rot = R() * Math.PI * 2;
      this.addBuilding('house', x, z, rot);
      this.addBuilding('barn', x + 22, z + 6, rot + Math.PI / 2);
      for (let k = 0; k < 5; k++) this.addTree('broad', x + (R() - 0.5) * 70, z + (R() - 0.5) * 70);
      n++;
    }
  }

  addTree(kind, x, z, s = 0.7 + this.rnd() * 0.7) {
    const h = groundAt(x, z);
    if (h < 2 || fieldWeight(x, z) > 0.02) return null;
    const rot = this.rnd() * 6.28;
    _q.setFromAxisAngle(UP, rot);
    _m.compose(_p.set(x, h - 0.4, z), _q, _s.set(s, s * (0.85 + this.rnd() * 0.35), s));
    const tint = 0.75 + this.rnd() * 0.45;
    _c.setRGB(tint, tint * (0.95 + this.rnd() * 0.15), tint * 0.9);
    const i = this.inst[kind].add(_m, _c);
    if (i < 0) return null;
    const t = { kind, i, x, y: h - 0.4, z, s, sy: _s.y, rot, down: false, burn: 0, tint: _c.clone() };
    this.trees.push(t);
    this.cell(x, z, true).t.push(t);
    return t;
  }

  placeForests(count) {
    const R = this.rnd;
    let n = 0, tries = 0;
    while (n < count && tries++ < count * 30) {
      const r = Math.sqrt(R()) * 11500, a = R() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const f = forestAt(x, z);
      if (f < 0.3 || R() > f) continue;
      if (this.addTree('pine', x, z)) n++;
    }
  }

  /** Lines of trees and bushes along field edges. */
  placeHedgerows(broad, bushes) {
    const R = this.rnd;
    let nb = 0, ns = 0, tries = 0;
    while ((nb < broad || ns < bushes) && tries++ < 4000) {
      const r = 1200 + Math.sqrt(R()) * 10500, a = R() * Math.PI * 2;
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 6 || h > 600 || forestAt(x, z, h) > 0) continue;
      const dir = Math.floor(R() * 2) * (Math.PI / 2) + (R() - 0.5) * 0.3;
      const len = 6 + Math.floor(R() * 14);
      for (let k = 0; k < len; k++) {
        x += Math.cos(dir) * (9 + R() * 6); z += Math.sin(dir) * (9 + R() * 6);
        if (forestAt(x, z) > 0) break;
        if (R() < 0.6 && nb < broad) { if (this.addTree('broad', x + (R() - 0.5) * 3, z + (R() - 0.5) * 3)) nb++; }
        else if (ns < bushes) { if (this.addTree('bush', x + (R() - 0.5) * 3, z + (R() - 0.5) * 3)) ns++; }
      }
    }
  }

  // --- damage -------------------------------------------------------------------------------

  /** Stand everything up again (a new sortie). */
  reset() {
    for (const b of this.buildings) {
      if (!b.dead && b.hp === KINDS[b.kind].hp) continue;
      b.dead = false; b.hp = KINDS[b.kind].hp; b.burn = 0;
      _q.setFromAxisAngle(UP, b.rot);
      _m.compose(_p.set(b.x, b.y, b.z), _q, _s.set(1, 1, 1));
      this.inst[b.kind].set(b.i, _m, b.tint);
    }
    for (const t of this.trees) {
      if (!t.down) continue;
      t.down = false; t.burn = 0;
      _q.setFromAxisAngle(UP, t.rot);
      _m.compose(_p.set(t.x, t.y, t.z), _q, _s.set(t.s, t.sy, t.s));
      this.inst[t.kind].set(t.i, _m, t.tint);
    }
    this.burning.clear();
  }

  /** The first standing building a round's path a→b passes through: { b, point } or null. */
  solid(a, b) {
    if (Math.min(a.y, b.y) > 300) return null;
    const seen = new Set();
    for (const p of [a, b]) {
      const c = this.cell(p.x, p.z);
      if (!c) continue;
      for (const bl of c.b) {
        if (bl.dead || seen.has(bl)) continue;
        seen.add(bl);
        const t = segBox(a, b, bl.x - bl.ax, bl.y, bl.z - bl.az, bl.x + bl.ax, bl.y + bl.h, bl.z + bl.az);
        if (t >= 0) return { b: bl, point: new THREE.Vector3().lerpVectors(a, b, t) };
      }
    }
    return null;
  }

  /** Damage a building; true if this brought it down. */
  damageBuilding(b, n, fx) {
    if (b.dead) return false;
    b.hp -= n;
    if (b.hp > 0) return false;
    b.dead = true;
    // it collapses into a heap of rubble and burns
    _q.setFromAxisAngle(UP, b.rot);
    _q2.setFromAxisAngle(_ax.set(1, 0, 0), (this.rnd() - 0.5) * 0.25);
    _q.multiply(_q2);
    _m.compose(_p.set(b.x, b.y - 0.5, b.z), _q, _s.set(1.08, 0.24, 1.05));
    this.inst[b.kind].set(b.i, _m, _c.setRGB(0.32, 0.3, 0.28));
    b.burn = 30 + this.rnd() * 40;
    this.burning.add(b);
    if (fx) {
      const c = _p.set(b.x, b.y + b.h * 0.4, b.z);
      fx.explosion(c, b.kind === 'church' ? 1.4 : 1, null);
      for (let k = 0; k < 10; k++) fx.impact(_n.set(b.x + (this.rnd() - 0.5) * b.ax * 2, b.y + 1, b.z + (this.rnd() - 0.5) * b.az * 2));
    }
    return true;
  }

  /**
   * A blast at p (radius r, strength power): wrecks buildings, flattens and scorches trees.
   * Returns the buildings brought down.
   */
  blast(p, r, power, fx) {
    const down = [];
    const c0x = Math.floor((p.x - r) / CELL), c1x = Math.floor((p.x + r) / CELL);
    const c0z = Math.floor((p.z - r) / CELL), c1z = Math.floor((p.z + r) / CELL);
    for (let gx = c0x; gx <= c1x; gx++) for (let gz = c0z; gz <= c1z; gz++) {
      const c = this.grid.get(`${gx},${gz}`);
      if (!c) continue;
      for (const b of c.b) {
        if (b.dead) continue;
        const d = Math.max(0, Math.hypot(b.x - p.x, b.z - p.z) - Math.max(b.ax, b.az) * 0.6);
        if (d < r && this.damageBuilding(b, power * (1 - d / r), fx)) down.push(b);
      }
      for (const t of c.t) {
        if (t.down) continue;
        const dx = t.x - p.x, dz = t.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > r) continue;
        // knocked flat away from the blast, and scorched
        t.down = true;
        const away = d > 0.1 ? Math.atan2(dx, dz) : this.rnd() * 6.28;
        _ax.set(Math.cos(away), 0, -Math.sin(away)); // tip over, away from the blast
        _q.setFromAxisAngle(UP, t.rot);
        _q2.setFromAxisAngle(_ax, 1.25 + this.rnd() * 0.25);
        _q.premultiply(_q2);
        _m.compose(_p.set(t.x, t.y + 0.3, t.z), _q, _s.set(t.s, t.sy, t.s));
        const k = d < r * 0.6 ? 0.22 : 0.45;
        this.inst[t.kind].set(t.i, _m, _c.setRGB(t.tint.r * k + 0.08, t.tint.g * k * 0.8 + 0.05, t.tint.b * k * 0.6 + 0.04));
        if (d < r * 0.7) { t.burn = 6 + this.rnd() * 12; this.burning.add(t); }
      }
    }
    return down;
  }

  /** Smoke and fire from what burns (only near the camera, to spare the particle pools). */
  update(dt, fx, cam) {
    for (const o of this.burning) {
      o.burn -= dt;
      if (o.burn <= 0) { this.burning.delete(o); continue; }
      const far = Math.hypot(o.x - cam.x, o.z - cam.z);
      if (far > 5000) continue;
      const big = o.h ? 1 : 0.5;
      const top = o.h ? o.y + 2 : o.y + 2;
      if (Math.random() < dt * 10 * big) fx.fire(_p.set(o.x + (Math.random() - 0.5) * 4 * big, top, o.z + (Math.random() - 0.5) * 4 * big), null, 2 + 1.5 * big, 0.5);
      if (Math.random() < dt * 6 * big) fx.smoke(_p.set(o.x, top + 3, o.z), null, 3 + 3 * big, 6, 0.12);
    }
  }
}

/** Where along a→b (0..1) the segment enters the box, or -1. */
function segBox(a, b, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1], [a.z, b.z - a.z, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return -1; continue; }
    let ta = (lo - o) / d, tb = (hi - o) / d;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}

