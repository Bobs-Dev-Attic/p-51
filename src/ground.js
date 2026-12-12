// Ground targets: lorries and half-tracks, and the anti-aircraft guns. Heavy flak (an 88)
// fires timed shells that burst in black clouds where the aircraft will be, bigger or smaller,
// closer or wilder; light flak (a quadruple 20 mm) hoses streams of tracer at low aircraft,
// the rounds bursting in small grey puffs at the end of their fuses.
import * as THREE from 'three';
import { groundAt as heightAt } from './terrain.js';
import { leadPoint } from './weapons.js';

const _t = new THREE.Vector3(), _lead = new THREE.Vector3(), _zero = new THREE.Vector3();

function vehicleModel(kind) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: kind === 'flak' ? 0x5c5f4c : 0x6a6450, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
  const canvas = new THREE.MeshStandardMaterial({ color: 0x7d7556, roughness: 1 });
  if (kind === 'truck') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 1.8), paint); cab.position.set(0, 1.5, -2.2);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.2, 4.2), canvas); bed.position.set(0, 1.8, 0.8);
    g.add(cab, bed);
    for (const z of [-2.2, 1.6]) for (const x of [-1.1, 1.1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 10), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); g.add(w); }
  } else if (kind === 'halftrack') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 5.6), paint); body.position.y = 1.3;
    const tr = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 3.2), dark); tr.position.set(0, 0.45, 1.0);
    g.add(body, tr);
  } else {
    // flak: a gun on a cross mount in a ring of sandbags
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.7, 6, 14), new THREE.MeshStandardMaterial({ color: 0x8a7d5c, roughness: 1 }));
    ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.5;
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 1.2, 8), paint); mount.position.y = 0.9;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.2, 8), dark);
    barrel.position.set(0, 2.8, -0.8); barrel.rotation.x = -1.0;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.1), paint); shield.position.set(0, 1.8, -0.6);
    g.add(ringM, mount, barrel, shield);
    g.userData.barrel = barrel;
  }
  if (kind === 'aagun') {
    // a quadruple 20 mm on its platform: four barrels on a cradle, shield, sandbags
    g.clear();
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.6, 6, 12), new THREE.MeshStandardMaterial({ color: 0x8a7d5c, roughness: 1 }));
    ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.45;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.6, 8), paint); base.position.y = 0.5;
    const cradle = new THREE.Group(); cradle.position.y = 1.5;
    for (const [x, y] of [[-0.3, 0.18], [0.3, 0.18], [-0.3, -0.18], [0.3, -0.18]]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), dark);
      b.rotation.x = Math.PI / 2; b.position.set(x, y, -0.9);
      cradle.add(b);
    }
    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.08), paint); shield.position.set(0, 0, -0.1);
    cradle.add(shield);
    g.add(ringM, base, cradle);
    g.userData.cradle = cradle;
  }
  return g;
}

export class GroundTarget {
  constructor(kind, scene, x, z, heading, opts = {}) {
    this.kind = kind;
    this.mesh = vehicleModel(kind);
    this.pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = heading;
    scene.add(this.mesh);
    const gun = kind === 'flak' || kind === 'aagun';
    this.hp = kind === 'flak' ? 10 : kind === 'aagun' ? 8 : kind === 'halftrack' ? 9 : 6;
    this.alive = true;
    this.burning = 0;
    this.r = gun ? 3.6 : 4.2;
    this.center = this.pos.clone().setY(this.pos.y + 1.4);
    this.fireT = 2 + Math.random() * 3;
    this.burst = 0;
    this.score = kind === 'flak' ? 150 : kind === 'aagun' ? 120 : 75;
    this.heading = heading;
    this.speed = gun ? 0 : opts.speed ?? 7;
    this.level = opts.level ?? 1; // how good and how busy the gun crews are
  }
  damage(n) {
    if (!this.alive) return false;
    this.hp -= n;
    if (this.hp <= 0) {
      this.alive = false;
      this.burning = 25;
      this.mesh.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } });
      return true;
    }
    return false;
  }
  update(dt, ctx) {
    const fx = ctx.effects;
    if (this.burning > 0) {
      this.burning -= dt;
      if (Math.random() < dt * 14) fx.smoke(_t.copy(this.center).setY(this.center.y + 1), null, 4, 6, 0.1, 0.6);
      if (Math.random() < dt * 20) fx.fire(this.center, null, 2.5, 0.5);
      return;
    }
    if (!this.alive) return;
    if (this.speed > 0) {
      // trundle along the road
      this.pos.x -= Math.sin(this.heading) * this.speed * dt;
      this.pos.z -= Math.cos(this.heading) * this.speed * dt;
      this.pos.y = heightAt(this.pos.x, this.pos.z);
      this.mesh.position.copy(this.pos);
      this.center.copy(this.pos).setY(this.pos.y + 1.4);
    }
    const P = ctx.player;
    if (!P.alive) return;
    const L = this.level;
    if (this.kind === 'flak') {
      const d = P.pos.distanceTo(this.pos);
      const agl = P.pos.y - this.pos.y;
      if (this.mesh.userData.barrel) this.mesh.rotation.y = Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z));
      this.fireT -= dt;
      // the 88 reaches far and high, but can't follow anything low and close
      if (d < 5500 && agl > 250 && this.fireT <= 0) {
        this.fireT = (2.2 + Math.random() * 2.4) / L;
        // a salvo of one to three shells where the aircraft will be when they get there,
        // with an error that grows with range; each burst is its own size
        const salvo = 1 + Math.floor(Math.random() * (1 + 2 * Math.min(1, L)));
        for (let k = 0; k < salvo; k++) {
          const t = leadPoint(this.pos, _zero, P.pos, P.vel, 760, _lead);
          if (t < 0) return;
          const err = (14 + d * 0.022) / Math.sqrt(L);
          _lead.x += (Math.random() - 0.5) * err * 2; _lead.y += (Math.random() - 0.5) * err * 2; _lead.z += (Math.random() - 0.5) * err * 2;
          _lead.y -= 0.5 * 9.81 * t * t; // (leadPoint aims high for drop; a timed fuse bursts where it is)
          const size = 0.7 + Math.random() * 0.8;
          ctx.flak(_lead.clone(), t + k * 0.35, size);
        }
        ctx.effects.flash(_t.copy(this.pos).setY(this.pos.y + 3.5), 5, 0.08);
      }
    } else if (this.kind === 'aagun') {
      const d = P.pos.distanceTo(this.pos);
      const agl = P.pos.y - this.pos.y;
      const cr = this.mesh.userData.cradle;
      // track the aircraft
      const yaw = Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z));
      this.mesh.rotation.y = yaw;
      if (cr) cr.rotation.x = Math.min(1.4, Math.atan2(agl, Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z)));
      this.fireT -= dt;
      if (d > 2400 || agl > 1900) { this.burst = 0; return; }
      if (this.burst <= 0) {
        if (this.fireT > 0) return;
        this.burst = (1 + Math.random() * 1.6) * Math.min(1.5, L);
        this.fireT = (1.5 + Math.random() * 2.5) / L;
      }
      this.burst -= dt;
      this.gunT = (this.gunT || 0) - dt;
      if (this.gunT > 0) return;
      this.gunT = 1 / (10 * Math.min(1.4, L));
      const t = leadPoint(_t.copy(this.pos).setY(this.pos.y + 1.6), _zero, P.pos, P.vel, 880, _lead);
      if (t < 0) return;
      // the stream wanders about the lead point: worse at range, better for a good crew
      const err = (0.012 + d * 0.000012) / L;
      _lead.sub(_t).normalize();
      _lead.x += (Math.random() - 0.5) * err * 2; _lead.y += (Math.random() - 0.5) * err * 2; _lead.z += (Math.random() - 0.5) * err * 2;
      const fuse = Math.min(2.6, t + 0.1 + Math.random() * 0.4);
      ctx.aaFire(_t.clone(), _lead.normalize().multiplyScalar(880), fuse);
      if (Math.random() < 0.5) ctx.effects.flash(_t.clone().addScaledVector(_lead, 2.5), 1.6, 0.05);
    }
  }
  dispose(scene) { scene.remove(this.mesh); }
}
