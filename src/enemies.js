// The enemy: single-engine fighters (a generic radial-engined type) and twin-engined medium
// bombers, with their AI. They fly a simpler model than ours: a velocity turned towards where
// they want to go no faster than their g limit allows, banked into the turn, gaining speed in
// a dive and losing it in a climb.
import * as THREE from 'three';
import { loft, ring, station, wingPanel, mirrorX } from './geom.js';
import { decalTexture } from './livery.js';
import { surfaceAt } from './terrain.js';
import { leadPoint } from './weapons.js';
import { fighterPieces, bomberPieces } from './effects.js';

const G = 9.81;

// --- models -------------------------------------------------------------------------------

function camoTexture(top, bottom, blotch) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 512;
  const c = cv.getContext('2d');
  c.fillStyle = bottom; c.fillRect(0, 0, 256, 512);
  c.fillStyle = top; c.fillRect(64, 0, 128, 512);
  c.fillStyle = blotch;
  for (let i = 0; i < 70; i++) { c.beginPath(); c.ellipse(64 + Math.random() * 128, Math.random() * 512, 6 + Math.random() * 14, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2); c.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  return t;
}

let fighterProto = null, bomberProto = null;

function buildFighter() {
  const g = new THREE.Group();
  const tex = camoTexture('#59624f', '#a9b4b8', '#3f4a3a');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.15 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x5f6854, roughness: 0.6, metalness: 0.15 });
  const under = new THREE.MeshStandardMaterial({ color: 0xa9b4b8, roughness: 0.6, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd8b21a, roughness: 0.5 });
  const F = [
    { z: -4.0, w: 0.62, t: 0.6, b: -0.6 },
    { z: -3.3, w: 0.64, t: 0.62, b: -0.62 },
    { z: -2.2, w: 0.55, t: 0.6, b: -0.58 },
    { z: -0.6, w: 0.48, t: 0.66, b: -0.6 },
    { z: 0.8, w: 0.42, t: 0.6, b: -0.55 },
    { z: 2.4, w: 0.26, t: 0.42, b: -0.38 },
    { z: 3.8, w: 0.1, t: 0.3, b: -0.15 },
    { z: 4.2, w: 0.04, t: 0.26, b: 0 },
  ];
  const rings = [];
  for (let i = 0; i <= 24; i++) { const z = -4 + (8.2 * i) / 24; const s = station(F, z); rings.push(ring(z, s.w, s.t, s.b, 20, 2)); }
  const fus = new THREE.Mesh(loft(rings), mat);
  g.add(fus);
  // radial cowling ring, spinner, canopy
  const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 8, 24), dark);
  cowl.position.z = -4.0;
  const nose = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), dark);
  nose.position.z = -3.98; nose.rotation.y = Math.PI;
  const spin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 14), yellow);
  spin.rotation.x = -Math.PI / 2; spin.position.z = -4.3;
  const can = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.6 }));
  can.scale.set(0.85, 0.85, 2.6); can.position.set(0, 0.6, -0.5);
  g.add(cowl, nose, spin, can);
  // wings
  const secs = [];
  for (let i = 0; i <= 5; i++) {
    const x = 0.4 + (5.0 * i) / 5;
    const chord = 2.3 - (1.2 * i) / 5;
    secs.push({ le: new THREE.Vector3(x, -0.35 + x * 0.08, -1.3 + (x - 0.4) * 0.12), chord, tk: 0.14 });
  }
  const wg = wingPanel(secs, {});
  g.add(new THREE.Mesh(wg, wingMat), new THREE.Mesh(mirrorX(wg), wingMat));
  // undersides lighter: a thin plate under each wing
  // tail
  const ts = [0, 1, 2].map((i) => ({ le: new THREE.Vector3(0.1 + i * 0.85, 0.15, 3.2 + i * 0.15), chord: 1.0 - i * 0.25, tk: 0.1 }));
  const tg = wingPanel(ts, { cm: 0 });
  g.add(new THREE.Mesh(tg, wingMat), new THREE.Mesh(mirrorX(tg), wingMat));
  const fs = [0, 1, 2].map((i) => ({ le: new THREE.Vector3(0, 0.25 + i * 0.55, 3.1 + i * 0.22), chord: 1.2 - i * 0.3, tk: 0.1, up: new THREE.Vector3(1, 0, 0) }));
  g.add(new THREE.Mesh(wingPanel(fs, { cm: 0, flip: true }), wingMat));
  // markings
  const cross = decalTexture('cross', null);
  const crossMat = new THREE.MeshBasicMaterial({ map: cross, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), crossMat);
    m.position.set(side * 0.43, 0.0, 1.2); m.rotation.y = side * Math.PI / 2;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), crossMat);
    w.position.set(side * 3.8, -0.35 + 3.8 * 0.08 + 0.13, -0.6); w.rotation.x = -Math.PI / 2;
    const wu = w.clone(); wu.position.y -= 0.27; wu.rotation.x = Math.PI / 2;
    g.add(m, w, wu);
  }
  // yellow theatre band round the rear fuselage
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.37, 0.4, 16, 1, true), yellow);
  band.rotation.x = Math.PI / 2; band.position.set(0, 0.02, 2.2);
  g.add(band);
  // propeller
  const prop = new THREE.Group();
  prop.position.z = -4.15;
  const bladeG = new THREE.BoxGeometry(0.16, 1.5, 0.04);
  bladeG.translate(0, 0.75, 0);
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(bladeG, dark); b.rotation.z = (i * Math.PI * 2) / 3; prop.add(b); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }));
  prop.add(disc);
  g.add(prop);
  g.userData.prop = prop;
  g.userData.under = under;
  return g;
}

function buildBomber() {
  const g = new THREE.Group();
  const tex = camoTexture('#4e5744', '#9aa6ab', '#3a4232');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.1 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x535c48, roughness: 0.65, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a3e50, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.8 });
  const F = [
    { z: -8.0, w: 0.4, t: 0.3, b: -0.5 },
    { z: -7.3, w: 0.95, t: 0.9, b: -1.0 },
    { z: -5.5, w: 1.0, t: 1.0, b: -1.05 },
    { z: -1.0, w: 0.95, t: 0.95, b: -1.0 },
    { z: 3.0, w: 0.75, t: 0.75, b: -0.75 },
    { z: 7.0, w: 0.35, t: 0.5, b: -0.3 },
    { z: 8.5, w: 0.15, t: 0.4, b: -0.05 },
  ];
  const rings = [];
  for (let i = 0; i <= 26; i++) { const z = -8 + (16.5 * i) / 26; const s = station(F, z); rings.push(ring(z, s.w, s.t, s.b, 20, 2)); }
  g.add(new THREE.Mesh(loft(rings), mat));
  const noseG = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  noseG.rotation.x = -Math.PI / 2; noseG.position.z = -7.3; noseG.scale.set(0.95, 0.95, 0.9);
  g.add(noseG);
  // wings and engines
  const secs = [];
  for (let i = 0; i <= 6; i++) {
    const x = 0.8 + (10.5 * i) / 6;
    secs.push({ le: new THREE.Vector3(x, -0.3 + x * 0.05, -2.6 + x * 0.12), chord: 4.4 - (2.6 * i) / 6, tk: 0.15 });
  }
  const wg = wingPanel(secs, {});
  g.add(new THREE.Mesh(wg, wingMat), new THREE.Mesh(mirrorX(wg), wingMat));
  const props = [];
  for (const side of [1, -1]) {
    const nac = [];
    for (const [z, r] of [[-3.6, 0.55], [-3.0, 0.75], [-1.0, 0.75], [1.2, 0.45], [2.6, 0.1]]) nac.push(ring(z, r, r - 0.1, -r - 0.1, 14, 2).map((p) => p.add(new THREE.Vector3(side * 3.6, -0.1, 0))));
    g.add(new THREE.Mesh(loft(nac), mat));
    const prop = new THREE.Group();
    prop.position.set(side * 3.6, -0.15, -3.8);
    const bladeG = new THREE.BoxGeometry(0.18, 1.6, 0.04); bladeG.translate(0, 0.8, 0);
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(bladeG, dark); b.rotation.z = (i * Math.PI * 2) / 3; prop.add(b); }
    g.add(prop);
    props.push(prop);
  }
  // tail
  const ts = [0, 1, 2].map((i) => ({ le: new THREE.Vector3(0.2 + i * 1.6, 0.3, 6.4 + i * 0.3), chord: 2.0 - i * 0.55, tk: 0.1 }));
  const tg = wingPanel(ts, { cm: 0 });
  g.add(new THREE.Mesh(tg, wingMat), new THREE.Mesh(mirrorX(tg), wingMat));
  const fs = [0, 1, 2].map((i) => ({ le: new THREE.Vector3(0, 0.4 + i * 1.1, 6.2 + i * 0.45), chord: 2.2 - i * 0.6, tk: 0.1, up: new THREE.Vector3(1, 0, 0) }));
  g.add(new THREE.Mesh(wingPanel(fs, { cm: 0, flip: true }), wingMat));
  // gunner positions: a dorsal blister and a ventral gondola
  const blister = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  blister.position.set(0, 0.92, 0.5);
  const gond = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 2.2), mat);
  gond.position.set(0, -1.1, -1.5);
  g.add(blister, gond);
  const cross = decalTexture('cross', null);
  const crossMat = new THREE.MeshBasicMaterial({ map: cross, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), crossMat);
    m.position.set(side * 0.84, 0, 3.4); m.rotation.y = side * Math.PI / 2;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), crossMat);
    w.position.set(side * 8.5, -0.3 + 8.5 * 0.05 + 0.18, -0.4); w.rotation.x = -Math.PI / 2;
    g.add(m, w);
  }
  g.userData.props = props;
  return g;
}

export function fighterModel() {
  if (!fighterProto) fighterProto = buildFighter();
  const m = fighterProto.clone();
  m.userData.prop = m.children.find((c) => c.isGroup && c.children.length >= 3);
  return m;
}
export function bomberModel() {
  if (!bomberProto) bomberProto = buildBomber();
  const m = bomberProto.clone();
  m.userData.props = m.children.filter((c) => c.isGroup);
  return m;
}

// --- AI -----------------------------------------------------------------------------------

const _d = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3();
const _m = new THREE.Matrix4(), _lead = new THREE.Vector3(), _a = new THREE.Vector3(), _old = new THREE.Vector3();

export const TYPES = {
  fighter: { hp: 22, r: 5.2, speed: 150, maxSpeed: 205, minSpeed: 75, gLimit: 5.5, score: 100, gunRange: 480, rof: 9, spread: 0.022 },
  bomber: { hp: 70, r: 10, speed: 115, maxSpeed: 140, minSpeed: 90, gLimit: 1.6, score: 250, gunRange: 800, rof: 6, spread: 0.03 },
};

let nextId = 1;

export class Enemy {
  constructor(type, scene, pos, dir, skill = 0.6) {
    this.id = nextId++;
    this.type = type;
    this.T = TYPES[type];
    this.mesh = type === 'bomber' ? bomberModel() : fighterModel();
    scene.add(this.mesh);
    this.pos = pos.clone();
    this.dir = dir.clone().normalize();
    this.speed = this.T.speed;
    this.vel = this.dir.clone().multiplyScalar(this.speed);
    this.up = new THREE.Vector3(0, 1, 0);
    this.hp = this.T.hp;
    this.alive = true; // flying and fighting
    this.falling = false; // shot down, on its way to the ground
    this.gone = false; // to be removed
    this.skill = skill;
    this.mode = 'attack';
    this.modeT = 0;
    this.fireT = 0;
    this.burst = 0;
    this.smoke = 0; // damage smoke 0..1
    this.onFire = false;
    this.spin = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 2);
    this.waypoint = null; // bombers: where they're heading
    this.formation = null; // bombers: offset from the leader
    this.jink = Math.random() * 10;
    this.lastHitBy = null;
    this.r = this.T.r;
    this.place();
  }
  place() {
    _d.copy(this.dir);
    _u.copy(this.up).addScaledVector(_d, -this.up.dot(_d)).normalize();
    _r.crossVectors(_d, _u).normalize();
    _t.copy(_d).negate();
    _m.makeBasis(_r, _u, _t);
    this.mesh.quaternion.setFromRotationMatrix(_m);
    this.mesh.position.copy(this.pos);
  }
  damage(n) {
    if (!this.alive) return false;
    this.hp -= n;
    this.smoke = Math.min(1, Math.max(this.smoke, 1 - this.hp / this.T.hp));
    if (this.hp < this.T.hp * 0.35) this.onFire = Math.random() < 0.6 || this.onFire;
    if (this.mode !== 'evade' && this.type === 'fighter' && Math.random() < 0.5) { this.mode = 'evade'; this.modeT = 1.5 + Math.random() * 2; }
    if (this.hp <= 0) { this.kill(); return true; }
    return false;
  }
  kill() {
    this.alive = false; this.falling = true; this.onFire = true; this.smoke = 1;
    // a third of them come apart in the air; the rest go down burning and break up on the ground
    this.breakup = Math.random() < (this.type === 'bomber' ? 0.25 : 0.35);
  }
  /** Break the aircraft into pieces (in the air, or where it hits). */
  shatter(fx, violence) {
    const classify = this.type === 'bomber' ? bomberPieces() : fighterPieces(5.4, 2.6, -2.6, -4.1);
    fx.breakApart(this.mesh, this.vel, classify, { violence, burn: 0.6, life: 30 });
    this.gone = true;
  }

  /**
   * ctx: { player: {pos, vel, alive}, fire(from, vel), effects, dt, others }.
   */
  update(dt, ctx) {
    const T = this.T;
    _old.copy(this.dir);
    if (this.falling) {
      // shot down: nose drops, it spins, it burns
      this.dir.y -= dt * 0.35;
      this.dir.normalize();
      this.speed = Math.min(T.maxSpeed * 1.2, this.speed + dt * 6);
      _a.copy(this.dir);
      this.up.applyAxisAngle(_a, this.spin * dt).normalize();
    } else {
      const want = this.steer(dt, ctx);
      // turn towards `want` no faster than the g limit allows
      const maxRate = (T.gLimit * G) / Math.max(this.speed, 40) * (0.6 + 0.4 * this.skill);
      const ang = this.dir.angleTo(want);
      if (ang > 1e-4) {
        const k = Math.min(1, (maxRate * dt) / ang);
        this.dir.lerp(want, k).normalize();
      }
      // speed: dive to gain it, climb to lose it, the engine pulls towards cruise
      // close in fast on an attack from far off; slow to the target's pace once close
      const far = this.mode === 'attack' && ctx.player.alive ? Math.min(1, Math.max(0, (this.pos.distanceTo(ctx.player.pos) - 250) / 600)) : 0;
      const target = this.mode === 'evade' ? T.maxSpeed : T.speed + (T.maxSpeed * 0.92 - T.speed) * far;
      this.speed += (-G * this.dir.y * 0.8 + (target - this.speed) * 0.25) * dt;
      this.speed = Math.max(T.minSpeed, Math.min(T.maxSpeed, this.speed));
      // bank into the turn: lift = gravity + centripetal
      _a.subVectors(this.dir, _old).multiplyScalar(this.speed / Math.max(dt, 1e-4));
      _a.y += G;
      _a.addScaledVector(this.dir, -_a.dot(this.dir));
      if (_a.lengthSq() > 1e-4) this.up.lerp(_a.normalize(), Math.min(1, dt * 5)).normalize();
    }
    this.vel.copy(this.dir).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
    this.place();
    // propellers
    if (this.mesh.userData.prop) this.mesh.userData.prop.rotation.z += dt * 60;
    if (this.mesh.userData.props) for (const p of this.mesh.userData.props) p.rotation.z += dt * 50;
    // smoke and fire
    const fx = ctx.effects;
    if (this.smoke > 0.3 && Math.random() < dt * 40 * this.smoke) fx.smoke(this.pos, null, 2 + this.smoke * 3, 3 + this.smoke * 3, this.onFire ? 0.12 : 0.45, 0.55);
    if (this.onFire && Math.random() < dt * 50) fx.fire(this.pos, this.vel.clone().multiplyScalar(0.15), 2.2, 0.35);
    // shot to pieces in the air
    if (this.falling && this.breakup && !this.gone) {
      this.breakupT = (this.breakupT || 0) + dt;
      if (this.breakupT > 0.25) {
        fx.explosion(this.pos, this.type === 'bomber' ? 1.3 : 0.9, this.vel);
        this.shatter(fx, 1.2);
        ctx.onCrash && ctx.onCrash(this);
        return;
      }
    }
    // the ground
    const g = surfaceAt(this.pos.x, this.pos.z);
    if (this.pos.y < g + (this.falling ? 1 : 3)) {
      if (!this.falling) this.kill();
      this.pos.y = g + 1;
      this.mesh.position.copy(this.pos);
      fx.groundBlast(this.pos, this.type === 'bomber' ? 2.5 : 1.6);
      this.vel.y = Math.abs(this.vel.y) * 0.3; // the pieces skid and bounce on
      this.shatter(fx, 0.9);
      ctx.onCrash && ctx.onCrash(this);
    }
    // guns
    if (this.alive) this.shoot(dt, ctx);
  }

  steer(dt, ctx) {
    const P = ctx.player;
    const out = new THREE.Vector3();
    if (this.type === 'bomber') {
      if (this.formation && this.formation.leader && this.formation.leader.alive) {
        // hold station on the leader
        const L = this.formation.leader;
        _t.copy(this.formation.offset).applyQuaternion(L.mesh.quaternion).add(L.pos);
        out.copy(_t).addScaledVector(L.dir, 250).sub(this.pos).normalize();
        this.speed += (L.speed - this.speed + _t.sub(this.pos).dot(L.dir) * 0.05) * dt;
        return out;
      }
      if (this.waypoint) out.copy(this.waypoint).sub(this.pos).normalize();
      else out.copy(this.dir);
      out.y = (1800 - this.pos.y) * 0.002;
      return out.normalize();
    }
    // fighters
    this.modeT -= dt;
    _d.subVectors(P.pos, this.pos);
    const dist = _d.length();
    _d.divideScalar(Math.max(dist, 1));
    // Is the player on my tail and pointing at me?
    _t.copy(P.vel).normalize();
    const onTail = P.alive && dist < 700 && _d.dot(this.dir) < -0.3 && _t.dot(_d) < -0.85;
    if (this.mode === 'attack' && onTail && Math.random() < dt * (0.4 + this.skill)) { this.mode = 'evade'; this.modeT = 2 + Math.random() * 3; }
    if (this.mode === 'evade' && this.modeT <= 0) this.mode = 'attack';
    if (this.mode === 'extend' && (this.modeT <= 0 || dist > 1400)) this.mode = 'attack';
    if (this.mode === 'attack' && dist < 120 && _d.dot(this.dir) > 0.5) { this.mode = 'extend'; this.modeT = 3 + Math.random() * 2; }
    if (!P.alive) this.mode = 'patrol';

    if (this.mode === 'attack') {
      const t = leadPoint(this.pos, this.vel, P.pos, P.vel, 800, _lead);
      if (t > 0 && t < 3) out.subVectors(_lead, this.pos).normalize();
      else out.copy(_d);
    } else if (this.mode === 'evade') {
      // a hard break turn with a roll: the side and the vertical sense change now and then
      this.jink += dt;
      const side = Math.sin(this.jink * 0.9 + this.id) > 0 ? 1 : -1;
      _r.crossVectors(this.dir, this.up).normalize();
      out.copy(this.dir).addScaledVector(_r, side * 1.5).addScaledVector(this.up, Math.sin(this.jink * 1.7) * 0.6).normalize();
    } else if (this.mode === 'extend') {
      out.copy(this.dir).addScaledVector(_d, -0.6).normalize();
      out.y += 0.15;
    } else {
      // patrol: a wide circle
      out.copy(this.dir).applyAxisAngle(_u.set(0, 1, 0), 0.25).setY((1500 - this.pos.y) * 0.002).normalize();
    }
    // don't fly into the ground, nor too far off the island
    const agl = this.pos.y - surfaceAt(this.pos.x + this.dir.x * 300, this.pos.z + this.dir.z * 300);
    if (agl < 350) out.y += (350 - agl) / 200;
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 14000) { out.x -= (this.pos.x / r) * 0.8; out.z -= (this.pos.z / r) * 0.8; }
    // keep clear of the others
    if (ctx.others) for (const o of ctx.others) {
      if (o === this || !o.alive) continue;
      _t.subVectors(this.pos, o.pos);
      const d2 = _t.lengthSq();
      if (d2 < 120 * 120) out.addScaledVector(_t.normalize(), 0.5);
    }
    return out.normalize();
  }

  shoot(dt, ctx) {
    const P = ctx.player;
    if (!P.alive) return;
    const T = this.T;
    this.fireT -= dt;
    _d.subVectors(P.pos, this.pos);
    const dist = _d.length();
    if (dist > T.gunRange) return;
    if (this.type === 'fighter') {
      const t = leadPoint(this.pos, this.vel, P.pos, P.vel, 800, _lead);
      if (t < 0) return;
      _t.subVectors(_lead, this.pos).normalize();
      const off = this.dir.angleTo(_t);
      if (off > 0.07 + (1 - this.skill) * 0.04) { this.burst = 0; return; }
      if (this.burst <= 0 && Math.random() < dt * 3) this.burst = 0.6 + Math.random() * 1.2;
      if (this.burst > 0) {
        this.burst -= dt;
        if (this.fireT <= 0) {
          this.fireT = 1 / T.rof;
          const spread = T.spread * (1.6 - this.skill);
          for (const side of [-1, 1]) {
            _a.crossVectors(this.dir, this.up).normalize().multiplyScalar(side * 2.2).add(this.pos);
            _t.copy(this.dir).add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)).normalize();
            ctx.fire(_a, _t.multiplyScalar(800).add(this.vel), Math.random() < 0.5);
          }
        }
      }
    } else {
      // bomber gunners: flexible guns, poor accuracy at range
      if (this.fireT > 0) return;
      if (this.burst <= 0) { if (Math.random() < dt * 1.5) this.burst = 0.8 + Math.random(); else return; }
      this.burst -= 1 / T.rof;
      this.fireT = 1 / T.rof;
      const t = leadPoint(this.pos, this.vel, P.pos, P.vel, 760, _lead);
      if (t < 0) return;
      const spread = T.spread * (0.6 + dist / 600);
      _t.subVectors(_lead, this.pos).normalize().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)).normalize();
      ctx.fire(_a.copy(this.pos).addScaledVector(this.up, 1.2), _t.multiplyScalar(760).add(this.vel), true);
    }
  }

  dispose(scene) {
    scene.remove(this.mesh);
  }
}
