// Infantry: low-poly soldiers round the enemy's positions. They stand about or stroll; when an
// aircraft comes in low they scatter for cover and throw themselves flat, or kneel and fire at
// it. Rounds striking near them and blasts wound or kill them: the wounded crawl, the blasts
// throw them. Drawn as instanced body parts (all soldiers in a handful of draw calls).
import * as THREE from 'three';
import { groundAt } from './terrain.js';

const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

// Body parts: geometry built hanging from its joint, and where the joint sits on a standing man.
const PARTS = {
  torso: { geo: () => new THREE.BoxGeometry(0.46, 0.62, 0.26).translate(0, 0.31, 0), joint: [0, 0.92, 0], color: 0x5d6150 },
  head: { geo: () => new THREE.BoxGeometry(0.2, 0.22, 0.22).translate(0, 0.11, 0), joint: [0, 1.56, 0], color: 0xc89a78 },
  helmet: { geo: () => new THREE.SphereGeometry(0.17, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1.1).translate(0, 0.15, 0), joint: [0, 1.6, 0], color: 0x3e4236 },
  legL: { geo: () => new THREE.BoxGeometry(0.17, 0.9, 0.2).translate(0, -0.45, 0), joint: [-0.12, 0.92, 0], color: 0x4f5345 },
  legR: { geo: () => new THREE.BoxGeometry(0.17, 0.9, 0.2).translate(0, -0.45, 0), joint: [0.12, 0.92, 0], color: 0x4f5345 },
  armL: { geo: () => new THREE.BoxGeometry(0.13, 0.62, 0.15).translate(0, -0.31, 0), joint: [-0.3, 1.5, 0], color: 0x5d6150 },
  armR: { geo: () => new THREE.BoxGeometry(0.13, 0.62, 0.15).translate(0, -0.31, 0), joint: [0.3, 1.5, 0], color: 0x5d6150 },
  rifle: { geo: () => new THREE.BoxGeometry(0.06, 0.07, 1.1).translate(0, 0, -0.35), joint: [0.22, 1.2, -0.1], color: 0x2e2620 },
};
const PART_NAMES = Object.keys(PARTS);

export class Soldiers {
  constructor(scene, cap = 220) {
    this.cap = cap;
    this.list = [];
    this.meshes = {};
    for (const n of PART_NAMES) {
      const mat = new THREE.MeshStandardMaterial({ color: PARTS[n].color, roughness: 0.9, flatShading: true });
      const m = new THREE.InstancedMesh(PARTS[n].geo(), mat, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      this.meshes[n] = m;
    }
    this.hitScore = 0;
  }
  clear() { this.list = []; for (const m of Object.values(this.meshes)) m.count = 0; }

  /** A squad of n round (x, z), within spread metres. */
  squad(x, z, n, spread = 30) {
    for (let k = 0; k < n && this.list.length < this.cap; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
      this.list.push({
        x: sx, z: sz, y: groundAt(sx, sz), hx: sx, hz: sz, yaw: Math.random() * 6.28,
        state: 'idle', t: Math.random() * 5, phase: Math.random() * 6, tx: sx, tz: sz,
        rifleman: Math.random() < 0.35, fireT: 1 + Math.random() * 3, lie: 0, hurt: 0, dead: false, wounded: false,
        vx: 0, vy: 0, vz: 0, spin: 0, flight: false, shade: 0.85 + Math.random() * 0.3,
      });
    }
  }

  /** Rounds striking the ground at p hit anyone within r. Returns the number hit. */
  splash(p, r = 2) {
    let n = 0;
    for (const s of this.list) {
      if (s.dead) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d > r || Math.abs(s.y - p.y) > 3) continue;
      // lying flat is a smaller target
      if (s.lie > 0.5 && Math.random() < 0.5) continue;
      n += this.hit(s, Math.random() < 0.55 ? 'wound' : 'kill');
    }
    return n;
  }
  /** A blast at p of radius r: those close are killed and thrown, further out wounded. */
  blast(p, r) {
    let n = 0;
    for (const s of this.list) {
      if (s.dead) continue;
      _v.set(s.x - p.x, s.y + 0.8 - p.y, s.z - p.z);
      const d = _v.length();
      if (d > r) continue;
      const k = 1 - d / r;
      n += this.hit(s, k > 0.45 || Math.random() < k ? 'kill' : 'wound');
      // thrown
      _v.normalize().multiplyScalar(6 + 14 * k);
      s.vx = _v.x; s.vy = Math.abs(_v.y) + 4 + 6 * k; s.vz = _v.z;
      s.spin = (Math.random() - 0.5) * 10;
      s.flight = true;
    }
    return n;
  }
  hit(s, how) {
    const fresh = !s.wounded;
    if (how === 'kill' || s.wounded) { s.dead = true; s.state = 'dead'; }
    else { s.wounded = true; s.state = 'wounded'; s.t = 0; }
    return fresh ? 1 : 0;
  }

  /**
   * ctx: { planePos, planeVel, planeAlive, fire(from, vel) } — the soldiers' rifles at the
   * aircraft.
   */
  update(dt, ctx) {
    const P = ctx.planePos, V = ctx.planeVel;
    let i = 0;
    for (const s of this.list) {
      s.t += dt;
      // the threat: an aircraft low and close, or coming in
      const dx = P.x - s.x, dz = P.z - s.z;
      const dist = Math.hypot(dx, dz);
      const agl = P.y - s.y;
      const closing = (-(dx * V.x + dz * V.z) / Math.max(dist, 1)) > 20;
      const threat = ctx.planeAlive && agl < 600 && (dist < 450 || (dist < 1400 && closing));

      if (s.flight) {
        s.vy -= 9.81 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        s.yaw += s.spin * dt;
        s.lie = Math.min(1, s.lie + dt * 3);
        const g = groundAt(s.x, s.z);
        if (s.y <= g) { s.y = g; s.flight = false; }
      } else if (s.dead) {
        s.lie = Math.min(1, s.lie + dt * 4);
      } else if (s.wounded) {
        // down, and crawling slowly for cover
        s.lie = Math.min(1, s.lie + dt * 3);
        const sp = 0.25;
        s.x += Math.sin(s.yaw) * -sp * dt; s.z += Math.cos(s.yaw) * -sp * dt;
        s.y = groundAt(s.x, s.z);
        s.phase += dt * 2;
      } else if (s.state === 'run') {
        const ex = s.tx - s.x, ez = s.tz - s.z;
        const d = Math.hypot(ex, ez);
        if (d < 1) { s.state = 'prone'; s.t = 0; } else {
          const sp = 4.8;
          s.x += (ex / d) * sp * dt; s.z += (ez / d) * sp * dt;
          s.yaw = Math.atan2(-ex, -ez);
          s.phase += dt * 11;
        }
        s.y = groundAt(s.x, s.z);
        s.lie = Math.max(0, s.lie - dt * 4);
      } else if (s.state === 'prone') {
        s.lie = Math.min(1, s.lie + dt * 3);
        if (!threat && s.t > 6) { s.state = 'idle'; s.t = 0; }
      } else if (s.state === 'shoot') {
        s.lie = Math.max(0, s.lie - dt * 4);
        s.yaw = Math.atan2(-dx, -dz);
        s.fireT -= dt;
        if (s.fireT <= 0 && dist < 650 && agl < 500) {
          s.fireT = 1.2 + Math.random() * 1.5;
          _p.set(s.x, s.y + 1.4, s.z);
          // a rifleman leads his target a little, and misses a lot
          _v.set(P.x + V.x * 0.6 - _p.x, P.y + V.y * 0.6 - _p.y, P.z + V.z * 0.6 - _p.z).normalize();
          _v.x += (Math.random() - 0.5) * 0.06; _v.y += (Math.random() - 0.5) * 0.06; _v.z += (Math.random() - 0.5) * 0.06;
          ctx.fire(_p, _v.normalize().multiplyScalar(740));
        }
        if (!threat && s.t > 5) { s.state = 'idle'; s.t = 0; }
      } else {
        // idle: stand about, now and then wander a few steps round home
        s.lie = Math.max(0, s.lie - dt * 2);
        if (threat) {
          s.t = 0;
          if (s.rifleman) s.state = 'shoot';
          else {
            // run off to one side of the aircraft's track, then go flat
            const side = Math.random() < 0.5 ? 1 : -1;
            const vl = Math.hypot(V.x, V.z) || 1;
            const d = 18 + Math.random() * 40;
            s.tx = s.x + (-V.z / vl) * side * d + (Math.random() - 0.5) * 10;
            s.tz = s.z + (V.x / vl) * side * d + (Math.random() - 0.5) * 10;
            s.state = 'run';
          }
        } else if (s.t > 4 + Math.random() * 6) {
          s.t = 0;
          const a = Math.random() * 6.28, r = Math.random() * 12;
          s.tx = s.hx + Math.cos(a) * r; s.tz = s.hz + Math.sin(a) * r;
          s.state = 'walk';
        }
      }
      if (s.state === 'walk') {
        const ex = s.tx - s.x, ez = s.tz - s.z;
        const d = Math.hypot(ex, ez);
        if (threat) s.state = 'idle';
        else if (d < 0.5) s.state = 'idle';
        else { s.x += (ex / d) * 1.4 * dt; s.z += (ez / d) * 1.4 * dt; s.yaw = Math.atan2(-ex, -ez); s.phase += dt * 5; s.y = groundAt(s.x, s.z); }
      }
      this.pose(s, i++);
    }
    for (const n of PART_NAMES) {
      const m = this.meshes[n];
      m.count = i;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  pose(s, i) {
    const moving = s.state === 'run' || s.state === 'walk';
    const swing = moving ? Math.sin(s.phase) * (s.state === 'run' ? 0.75 : 0.35) : 0;
    const kneel = s.state === 'shoot' ? 1 : 0;
    const crawl = s.wounded && !s.dead ? Math.sin(s.phase) * 0.4 : 0;
    // the body: standing, or lying face down (pivoting about the feet)
    _q.setFromAxisAngle(UP, s.yaw);
    _q2.setFromAxisAngle(X, -s.lie * Math.PI / 2);
    _q.multiply(_q2);
    _m.compose(_p.set(s.x, s.y + 0.12 * s.lie - kneel * 0.4, s.z), _q, _s.set(1, 1, 1));
    const shade = s.dead ? 0.55 : s.wounded ? 0.8 : s.shade;
    for (const n of PART_NAMES) {
      const P = PARTS[n];
      let rx = 0, rz = 0;
      if (n === 'legL') rx = swing + crawl + kneel * 1.2;
      if (n === 'legR') rx = -swing - crawl - kneel * 0.2;
      if (n === 'armL') rx = -swing * 0.8 + (s.state === 'shoot' ? -1.3 : 0) + crawl;
      if (n === 'armR') rx = swing * 0.8 + (s.state === 'shoot' ? -1.4 : 0) - crawl;
      if (n === 'rifle') rx = s.state === 'shoot' ? -0.5 : 0.3;
      if (s.dead && (n === 'armL' || n === 'armR')) rz = n === 'armL' ? -1.2 : 1.2;
      _q2.setFromEuler(_e.set(rx, 0, rz));
      _l.compose(_p.set(P.joint[0], P.joint[1], P.joint[2]), _q2, _s.set(1, 1, 1));
      _l.premultiply(_m);
      this.meshes[n].setMatrixAt(i, _l);
      // the wounded: blood on the tunic
      if (n === 'torso' && s.wounded && !s.dead) _c.setRGB(0.9, 0.55, 0.5);
      else _c.setRGB(shade, shade, shade);
      this.meshes[n].setColorAt(i, _c);
    }
  }
}
