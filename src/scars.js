// The ground takes damage: bullet pocks where rounds strike, burn marks where things burn or
// blow up, and craters with a raised rim of thrown-up earth. Laid on the drawn ground and
// tilted to its slope; the oldest are recycled.
import * as THREE from 'three';
import { groundAt, groundNormal } from './terrain.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function scorchTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  // a blotchy black stain, browner and broken towards its edge
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * S * 0.22;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, R = S * (0.14 + Math.random() * 0.2);
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(12,10,8,0.55)');
    g.addColorStop(0.6, 'rgba(30,24,16,0.3)');
    g.addColorStop(1, 'rgba(40,32,20,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A crater: a dark bowl inside a rim of earth, as a lathe with vertex colours. */
function craterGeo() {
  // [radius, height, shade]
  const prof = [[0, 0.06, 0.12], [0.35, 0.08, 0.16], [0.62, 0.18, 0.26], [0.82, 0.42, 0.42], [0.95, 0.34, 0.5], [1.15, 0.12, 0.55], [1.35, 0.0, 0.6]];
  const seg = 12;
  const pos = [], col = [];
  const pt = (k, j) => {
    const [r, h] = prof[k];
    const a = (j / seg) * Math.PI * 2;
    const jag = 1 + (k > 2 ? Math.sin(j * 2.3 + k) * 0.08 : 0);
    return [Math.cos(a) * r * jag, h, Math.sin(a) * r * jag];
  };
  for (let k = 0; k < prof.length - 1; k++) {
    for (let j = 0; j < seg; j++) {
      const a = pt(k, j), b = pt(k, j + 1), c = pt(k + 1, j + 1), d = pt(k + 1, j);
      for (const v of [a, c, b, a, d, c]) pos.push(...v);
      const s0 = prof[k][2], s1 = prof[k + 1][2];
      for (const s of [s0, s1, s0, s0, s1, s1]) col.push(s * 0.95, s * 0.8, s * 0.6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

class Ring {
  constructor(mesh, scene) {
    this.mesh = mesh;
    this.n = mesh.count;
    this.next = 0;
    mesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.n; i++) mesh.setMatrixAt(i, zero);
    scene.add(mesh);
  }
  /** Lay one at (x, z), radius r, turned a random way, tilted to the slope. */
  put(x, z, r, lift, flat = 1) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    groundNormal(x, z, _n);
    _q.setFromUnitVectors(UP, _n);
    _q2.setFromAxisAngle(UP, Math.random() * 6.28);
    _q.multiply(_q2);
    _m.compose(_p.set(x, groundAt(x, z) + lift, z), _q, _s.set(r, r * flat, r));
    this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Scars {
  constructor(scene, quality = 'medium') {
    const k = quality === 'low' ? 0.5 : quality === 'high' ? 1.5 : 1;
    const flat = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2);
    const decal = (map, color, opacity) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.pocks = new Ring(new THREE.InstancedMesh(flat, decal(null, 0x2a2216, 0.75), Math.round(500 * k)), scene);
    const sq = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.scorches = new Ring(new THREE.InstancedMesh(sq, decal(scorchTexture(), 0xffffff, 1), Math.round(90 * k)), scene);
    this.craters = new Ring(new THREE.InstancedMesh(craterGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), Math.round(70 * k)), scene);
    this.scorches.mesh.renderOrder = 1;
  }
  /** A bullet strike. */
  pock(p) { this.pocks.put(p.x, p.z, 0.35 + Math.random() * 0.35, 0.08); }
  /** A burn mark of radius r. */
  scorch(p, r) { this.scorches.put(p.x, p.z, r * (0.8 + Math.random() * 0.4), 0.12); }
  /** A crater of radius r, with a burn mark round it. */
  crater(p, r) {
    this.craters.put(p.x, p.z, r, -0.15, 0.6 + Math.random() * 0.4);
    this.scorch(p, r * 2.2);
  }
  clear() { this.pocks.clear(); this.scorches.clear(); this.craters.clear(); }
}
