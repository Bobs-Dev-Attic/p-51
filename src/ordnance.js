// Bombs and rockets. The P-51D carried two 500 lb bombs on its wing pylons, or 5-inch HVAR
// rockets on zero-length launchers under the outer wings. Here they hang on the aircraft (and
// add weight and drag), are released one at a time (bombs, alternating wings) or in pairs
// (rockets), fly as projectiles (a bomb falls; a rocket's motor burns for a second, trailing
// smoke) and burst on whatever they meet. predictBomb/predictRocket give the impact points for
// the HUD's pippers.
import * as THREE from 'three';
import { surfaceAt } from './terrain.js';

export const STORES = {
  bomb: { mass: 227, drag: 0.0028, blast: 30, power: 130 },
  rocket: { mass: 64, drag: 0.0007, blast: 15, power: 75, burn: 1.0, accel: 330, speed: 420 },
};

/** The loadouts offered: bombs and rockets carried. */
export const LOADOUTS = {
  auto: { name: 'AUTO', desc: 'Bombs and rockets for ground attack, guns only otherwise' },
  guns: { name: 'GUNS ONLY', bombs: 0, rockets: 0 },
  bombs: { name: 'BOMBS', bombs: 2, rockets: 0 },
  rockets: { name: 'ROCKETS', bombs: 0, rockets: 6 },
  both: { name: 'BOMBS & ROCKETS', bombs: 2, rockets: 6 },
};

/** The loadout actually carried on a mission. */
export function resolveLoadout(key, missionKey) {
  if (key === 'auto' || !LOADOUTS[key]) return missionKey === 'strafe' ? LOADOUTS.both : LOADOUTS.guns;
  return LOADOUTS[key];
}

// --- models ---------------------------------------------------------------------------------

const olive = new THREE.MeshStandardMaterial({ color: 0x55593f, roughness: 0.7, metalness: 0.2 });
const grey = new THREE.MeshStandardMaterial({ color: 0x8b9094, roughness: 0.45, metalness: 0.6 });
const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.6, metalness: 0.4 });
const yellow = new THREE.MeshStandardMaterial({ color: 0xd8b21a, roughness: 0.6 });

/** A 500 lb bomb, nose towards -z. */
function bombModel() {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12; // 0 = nose, 1 = tail
    const r = t < 0.3 ? 0.18 * Math.sin((t / 0.3) * Math.PI / 2) : t < 0.75 ? 0.18 : 0.18 - (t - 0.75) * 0.5;
    pts.push(new THREE.Vector2(Math.max(0.01, r), -0.75 + t * 1.5));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14).rotateX(Math.PI / 2), olive);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.183, 0.183, 0.05, 14).rotateX(Math.PI / 2), yellow);
  band.position.z = -0.35;
  g.add(body, band);
  for (let k = 0; k < 4; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.32, 0.3), olive);
    fin.position.z = 0.75;
    fin.rotation.z = (k * Math.PI) / 2;
    fin.position.x = Math.sin((k * Math.PI) / 2) * 0.12;
    fin.position.y = Math.cos((k * Math.PI) / 2) * 0.12;
    g.add(fin);
  }
  return g;
}

/** A 5-inch HVAR rocket, nose towards -z. */
function rocketModel() {
  const g = new THREE.Group();
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.2, 10).rotateX(Math.PI / 2), grey);
  motor.position.z = 0.15;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.32, 10).rotateX(Math.PI / 2), olive);
  head.position.z = -0.6;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.2, 10).rotateX(-Math.PI / 2), olive);
  nose.position.z = -0.86;
  g.add(motor, head, nose);
  for (let k = 0; k < 4; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.2, 0.22), grey);
    fin.rotation.z = (k * Math.PI) / 2 + Math.PI / 4;
    fin.position.set(Math.sin(fin.rotation.z) * 0.09, Math.cos(fin.rotation.z) * 0.09, 0.66);
    g.add(fin);
  }
  return g;
}

// Hardpoints, in the aircraft's axes (forward -z).
const BOMB_POINTS = [new THREE.Vector3(-2.95, -0.74, -0.55), new THREE.Vector3(2.95, -0.74, -0.55)];
const ROCKET_POINTS = [
  new THREE.Vector3(-3.5, -0.46, -0.4), new THREE.Vector3(3.5, -0.46, -0.4),
  new THREE.Vector3(-3.95, -0.43, -0.32), new THREE.Vector3(3.95, -0.43, -0.32),
  new THREE.Vector3(-4.4, -0.4, -0.24), new THREE.Vector3(4.4, -0.4, -0.24),
];

/**
 * Hang a loadout on the aircraft's model. Returns { group, bombs: [{mesh, point}], rockets: [...] }
 * with what's still on in hanging order.
 */
export function mountStores(root, loadout) {
  const group = new THREE.Group();
  group.name = 'stores';
  const bombs = [], rockets = [];
  for (let i = 0; i < loadout.bombs; i++) {
    const p = BOMB_POINTS[i % 2];
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.7), dark);
    pylon.position.set(p.x, p.y + 0.3, p.z);
    const m = bombModel();
    m.position.copy(p);
    group.add(pylon, m);
    bombs.push({ mesh: m, point: p });
  }
  for (let i = 0; i < loadout.rockets; i++) {
    const p = ROCKET_POINTS[i];
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.5), dark);
    rail.position.set(p.x, p.y + 0.1, p.z - 0.2);
    const m = rocketModel();
    m.position.copy(p);
    group.add(rail, m);
    rockets.push({ mesh: m, point: p });
  }
  root.add(group);
  return { group, bombs, rockets };
}

// --- in flight ------------------------------------------------------------------------------

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, -1);

export class Ordnance {
  constructor(scene) {
    this.scene = scene;
    this.live = [];
    this.bombProto = bombModel();
    this.rocketProto = rocketModel();
  }
  clear() { for (const o of this.live) this.scene.remove(o.mesh); this.live = []; }

  /** Release a store from the aircraft: the hanging mesh is hidden, a flying one takes its place. */
  release(kind, store, root, vel) {
    store.mesh.visible = false;
    const pos = root.localToWorld(store.point.clone());
    const mesh = (kind === 'bomb' ? this.bombProto : this.rocketProto).clone();
    mesh.position.copy(pos);
    mesh.quaternion.copy(root.quaternion);
    this.scene.add(mesh);
    const dir = _z.clone().applyQuaternion(root.quaternion);
    const o = {
      kind, mesh, pos, prev: pos.clone(), dir,
      vel: vel.clone().add(kind === 'bomb' ? new THREE.Vector3(0, -2, 0) : dir.clone().multiplyScalar(15)),
      t: 0, trailT: 0,
    };
    this.live.push(o);
    return o;
  }

  /**
   * ctx: { effects, solid(a, b) → hit|null, targets: [{pos, r, alive()}], explode(point, kind) }.
   */
  update(dt, ctx) {
    const fx = ctx.effects;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const o = this.live[i];
      o.t += dt;
      o.prev.copy(o.pos);
      if (o.kind === 'rocket') {
        if (o.t < STORES.rocket.burn) {
          o.vel.addScaledVector(o.dir, STORES.rocket.accel * dt);
          // the motor's flame and its trail of white smoke
          o.trailT -= dt;
          if (o.trailT <= 0) {
            o.trailT = 0.025;
            _a.copy(o.pos).addScaledVector(o.dir, 0.9);
            fx.smoke(_a, null, 1.3, 2.5, 0.55);
            fx.fire(_a, o.vel.clone().multiplyScalar(0.8), 0.9, 0.08, 0.05);
          }
        }
        o.vel.y -= 9.81 * dt;
        o.vel.multiplyScalar(1 - 0.04 * dt);
      } else {
        o.vel.y -= 9.81 * dt;
        o.vel.multiplyScalar(1 - 0.012 * dt);
      }
      o.pos.addScaledVector(o.vel, dt);
      // nose along the flight path
      _v.copy(o.vel).normalize();
      _q.setFromUnitVectors(_z, _v);
      o.mesh.quaternion.copy(_q);
      o.mesh.position.copy(o.pos);

      // what it hits: aircraft and vehicles (close enough to burst), buildings, the ground
      let hit = null;
      for (const tg of ctx.targets) {
        if (!tg.alive()) continue;
        if (segDist(o.prev, o.pos, tg.pos) < tg.r + (o.kind === 'bomb' ? 2 : 1.2)) { hit = o.pos.clone(); break; }
      }
      if (!hit && ctx.solid) { const h = ctx.solid(o.prev, o.pos); if (h) hit = h.point; }
      const g = surfaceAt(o.pos.x, o.pos.z);
      if (!hit && o.pos.y <= g) hit = o.pos.clone().setY(g + 0.3);
      if (!hit && o.t > 40) { this.remove(i); continue; }
      if (hit) {
        this.remove(i);
        ctx.explode(hit, o.kind);
      }
    }
  }
  remove(i) {
    this.scene.remove(this.live[i].mesh);
    this.live.splice(i, 1);
  }
}

const _ab = new THREE.Vector3(), _ac = new THREE.Vector3();
function segDist(a, b, c) {
  _ab.subVectors(b, a); _ac.subVectors(c, a);
  const l2 = _ab.lengthSq();
  const t = l2 > 0 ? Math.max(0, Math.min(1, _ac.dot(_ab) / l2)) : 0;
  return _ac.addScaledVector(_ab, -t).length();
}

const _p = new THREE.Vector3(), _w = new THREE.Vector3();
/** Where a bomb released now would land (or null). */
export function predictBomb(pos, vel, out) {
  _p.copy(pos); _p.y -= 0.8;
  _w.copy(vel); _w.y -= 2;
  const dt = 0.05;
  for (let t = 0; t < 40; t += dt) {
    _w.y -= 9.81 * dt;
    _w.multiplyScalar(1 - 0.012 * dt);
    _p.addScaledVector(_w, dt);
    const g = surfaceAt(_p.x, _p.z);
    if (_p.y <= g) return out.set(_p.x, g, _p.z);
  }
  return null;
}

/** Where a rocket fired now would strike the ground, within 3.5 km (or null). */
export function predictRocket(pos, vel, dir, out) {
  _p.copy(pos); _p.y -= 0.45;
  _w.copy(vel).addScaledVector(dir, 15);
  const dt = 0.02;
  for (let t = 0; t < 10; t += dt) {
    if (t < STORES.rocket.burn) _w.addScaledVector(dir, STORES.rocket.accel * dt);
    _w.y -= 9.81 * dt;
    _w.multiplyScalar(1 - 0.04 * dt);
    _p.addScaledVector(_w, dt);
    const g = surfaceAt(_p.x, _p.z);
    if (_p.y <= g) return out.set(_p.x, g, _p.z);
    if (_p.distanceTo(pos) > 3500) return null;
  }
  return null;
}
