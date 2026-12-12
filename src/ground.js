// Ground targets for the strafing mission: a convoy of lorries and half-tracks on a road, and
// the flak guns that guard it, firing bursts at where the Mustang will be.
import * as THREE from 'three';
import { heightAt } from './terrain.js';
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
  return g;
}

export class GroundTarget {
  constructor(kind, scene, x, z, heading) {
    this.kind = kind;
    this.mesh = vehicleModel(kind);
    this.pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = heading;
    scene.add(this.mesh);
    this.hp = kind === 'flak' ? 10 : kind === 'halftrack' ? 9 : 6;
    this.alive = true;
    this.burning = 0;
    this.r = kind === 'flak' ? 4 : 4.2;
    this.center = this.pos.clone().setY(this.pos.y + 1.4);
    this.fireT = 2 + Math.random() * 3;
    this.score = kind === 'flak' ? 150 : 75;
    this.heading = heading;
    this.speed = kind === 'flak' ? 0 : 7;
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
    if (this.kind === 'flak') {
      const P = ctx.player;
      if (!P.alive) return;
      const d = P.pos.distanceTo(this.pos);
      if (this.mesh.userData.barrel) this.mesh.rotation.y = Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z));
      this.fireT -= dt;
      if (d < 3200 && this.fireT <= 0) {
        this.fireT = 1.2 + Math.random() * 1.6;
        // a burst where the aircraft will be when the shell gets there, with an error that grows with range
        const t = leadPoint(this.pos, _zero, P.pos, P.vel, 700, _lead);
        if (t < 0) return;
        const err = 12 + d * 0.025;
        _lead.x += (Math.random() - 0.5) * err * 2; _lead.y += (Math.random() - 0.5) * err * 2; _lead.z += (Math.random() - 0.5) * err * 2;
        _lead.y -= 0.5 * 9.81 * t * t; // (leadPoint aims high for drop; a timed fuse bursts where it is)
        ctx.flak(_lead.clone(), t);
        ctx.effects.flash(_t.copy(this.pos).setY(this.pos.y + 3.5), 4, 0.08);
      }
    }
  }
  dispose(scene) { scene.remove(this.mesh); }
}
