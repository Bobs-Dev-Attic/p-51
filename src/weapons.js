// Guns and rounds: the Mustang's six .50-calibre Brownings (three in each wing, converging
// ahead), the enemy's guns, tracers drawn as stretched instanced boxes, and hit tests (swept:
// a round's path over a frame against each target's sphere).
import * as THREE from 'three';
import { surfaceAt } from './terrain.js';

export const GUN = {
  rof: 13.3, // rounds a second per gun
  muzzleVel: 870,
  ammo: 1880, // rounds in all (400 inboard, 270 in the others: the D's load, rounded)
  convergence: 300, // m
  dmg: 1,
  tracerEvery: 3,
};

const MAX = 900;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);

export class Bullets {
  constructor(scene) {
    this.list = [];
    for (let i = 0; i < MAX; i++) this.list.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, owner: 0, tracer: false, dmg: 1, fuse: false });
    this.next = 0;
    const g = new THREE.BoxGeometry(0.09, 0.09, 1);
    const mats = [
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      new THREE.MeshBasicMaterial({ color: 0xff7a4a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    ];
    this.meshes = mats.map((m) => {
      const im = new THREE.InstancedMesh(g, m, MAX);
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    });
  }
  /** owner: 0 = player, 1 = enemy. */
  /** fuse: the round bursts (onFuse) when its life runs out, as a light flak shell does. */
  fire(p, v, owner, tracer, life = 2.6, dmg = 1, fuse = false) {
    const b = this.list[this.next];
    this.next = (this.next + 1) % MAX;
    b.p.copy(p); b.v.copy(v); b.life = life; b.owner = owner; b.tracer = tracer; b.dmg = dmg; b.fuse = fuse;
    return b;
  }
  /**
   * Move every round; targets: [{ pos, r, owner, hit(bullet, point) }]. onGround(point) for a
   * round striking the ground or the sea; solid(a, b) → { b, point } for one striking a
   * building, handled by onSolid(hit, bullet); onFuse(point, bullet) when a fused round bursts.
   */
  update(dt, targets, onGround, solid = null, onSolid = null, onFuse = null) {
    const counts = [0, 0];
    for (const b of this.list) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0 && b.fuse) { onFuse && onFuse(b.p, b); continue; }
      _a.copy(b.p);
      b.v.y -= 9.81 * dt;
      b.v.multiplyScalar(1 - 0.12 * dt);
      b.p.addScaledVector(b.v, dt);
      // hit test against targets of the other side
      for (const t of targets) {
        if (t.owner === b.owner || !t.alive()) continue;
        if (segSphere(_a, b.p, t.pos, t.r)) { t.hit(b, b.p); b.life = 0; break; }
      }
      if (b.life <= 0) continue;
      if (solid) {
        const h = solid(_a, b.p);
        if (h) { b.life = 0; onSolid(h, b); continue; }
      }
      const g = surfaceAt(b.p.x, b.p.z);
      if (b.p.y < g) { b.life = 0; onGround(b.p.setY(g + 0.2), b); continue; }
      if (b.tracer) {
        const k = b.owner ? 1 : 0;
        const im = this.meshes[k];
        const i = counts[k]++;
        _d.copy(b.v).normalize();
        _q.setFromUnitVectors(_z, _d);
        const len = Math.min(14, b.v.length() * 0.016);
        _s.set(1.3, 1.3, len);
        _b.copy(b.p).addScaledVector(_d, -len / 2);
        _m.compose(_b, _q, _s);
        im.setMatrixAt(i, _m);
      }
    }
    this.meshes.forEach((im, k) => { im.count = counts[k]; im.instanceMatrix.needsUpdate = true; });
  }
  clear() { for (const b of this.list) b.life = 0; }
}

const _ab = new THREE.Vector3(), _ac = new THREE.Vector3();
/** Does the segment a→b pass within r of c? */
export function segSphere(a, b, c, r) {
  _ab.subVectors(b, a);
  _ac.subVectors(c, a);
  const l2 = _ab.lengthSq();
  let t = l2 > 0 ? _ac.dot(_ab) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + _ab.x * t - c.x, y = a.y + _ab.y * t - c.y, z = a.z + _ab.z * t - c.z;
  return x * x + y * y + z * z <= r * r;
}

/**
 * Where to aim to hit a target: the lead point for a round of speed vb fired from `from` (the
 * shooter moving at vs) at a target at tp moving at tv. Returns the time of flight, or -1.
 */
export function leadPoint(from, vs, tp, tv, vb, out) {
  // relative motion: the round inherits the shooter's velocity
  _ab.subVectors(tp, from);
  _ac.subVectors(tv, vs);
  const a = _ac.dot(_ac) - vb * vb;
  const b = 2 * _ab.dot(_ac);
  const c = _ab.dot(_ab);
  const disc = b * b - 4 * a * c;
  if (disc < 0 || Math.abs(a) < 1e-6) return -1;
  const s = Math.sqrt(disc);
  let t = (-b - s) / (2 * a);
  if (t < 0) t = (-b + s) / (2 * a);
  if (t < 0) return -1;
  out.copy(tp).addScaledVector(_ac, t);
  // gravity drop: aim above by half g t²
  out.y += 0.5 * 9.81 * t * t;
  return t;
}
