// The game: one sortie at a time. Steps the flight model, fires the guns, moves the enemy, the
// rounds and the particles, runs the cameras (chase, cockpit, far chase; free look on any),
// applies damage, and tells the mission and the HUD what happened.
import * as THREE from 'three';
import { createState, placeOnGround, placeInAir, step, P51 } from './flight.js';
import { buildP51 } from './plane.js';
import { Effects, fighterPieces } from './effects.js';
import { Bullets, GUN, leadPoint } from './weapons.js';
import { Enemy } from './enemies.js';
import { GroundTarget } from './ground.js';
import { MISSIONS } from './missions.js';
import { Hud } from './hud.js';
import { Gauges } from './gauges.js';
import { Scars } from './scars.js';
import { Soldiers } from './soldiers.js';
import { Ordnance, mountStores, resolveLoadout, STORES, predictBomb, predictRocket } from './ordnance.js';
import { WORLD, surfaceAt, fieldWeight, groundAt } from './terrain.js';
import { settings, saveSettings, assists, recordScore } from './storage.js';
import * as sfx from './audio.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _conv = new THREE.Vector3(), _mz = new THREE.Vector3(), _up = new THREE.Vector3();
const VIEWS = ['chase', 'cockpit', 'far'];

export class Game {
  constructor(renderer, world, controls) {
    this.renderer = renderer;
    this.world = world;
    this.scene = world.scene;
    this.controls = controls;
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.08, 70000);
    this.effects = new Effects(this.scene, settings().quality);
    this.bullets = new Bullets(this.scene);
    this.scenery = world.scenery;
    this.scars = new Scars(this.scene, settings().quality);
    this.ordnance = new Ordnance(this.scene);
    this.stores = null;
    this.bombPip = null; this.rocketPip = null;
    this._bp = new THREE.Vector3(); this._rp = new THREE.Vector3();
    this.soldiers = new Soldiers(this.scene);
    this.effects.onScar = (p, kind, size) => { if (groundAt(p.x, p.z) > 0.5) this.scars.scorch(p, size); };
    this.prevPos = new THREE.Vector3();
    this.hud = new Hud();
    this.gauges = new Gauges(document.getElementById('gauges'));
    this.gauges.show(settings().gauges);
    this.state = createState();
    this.plane = null;
    this.livery = null;
    this.enemies = [];
    this.grounds = [];
    this.flakQ = [];
    this.view = 0;
    this.camPos = new THREE.Vector3();
    this.camQ = new THREE.Quaternion();
    this.lookYaw = 0; this.lookPitch = 0;
    this.running = false;
    this.paused = false;
    this.hudOn = true;
    this.shake = 0;
    this.onEnd = null;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.effects.setScale(innerHeight * Math.min(2, window.devicePixelRatio || 1) * 0.9);
  }

  /** Build the Mustang in a livery (reused between sorties). */
  ensurePlane(livery) {
    if (this.plane && this.livery === livery) return;
    if (this.plane) { this.scene.remove(this.plane.root); this.plane.dispose(); }
    this.plane = buildP51(livery, { envMap: this.world.envMap });
    this.livery = livery;
    this.scene.add(this.plane.root);
  }

  start(missionKey) {
    const S = settings();
    this.ensurePlane(S.livery);
    this.clear();
    this.missionKey = missionKey;
    this.M = MISSIONS[missionKey];
    // bombs and rockets under the wings
    if (this.stores) this.stores.group.removeFromParent();
    this.loadout = resolveLoadout(S.loadout, missionKey);
    this.stores = mountStores(this.plane.root, this.loadout);
    this.updateStores();
    this.mission = {};
    this.assist = assists(S.assist);
    this.health = 100;
    this.ammo = GUN.ammo;
    this.scoreN = 0; this.kills = 0;
    this.events = {};
    this.waypoint = null; this.waypointName = '';
    this.outOfBounds = false;
    this.ended = false; this.endT = 0;
    this.gunT = 0; this.volley = 0;
    this.lead = null; this.lockTarget = null;
    this.engineFire = false;
    this.time = 0;
    const s = this.state;
    s.engine = 1; s.controlHealth = 1; s.fuel = P51.fuel;
    this.plane.root.visible = true;
    const start = this.M.start;
    if (start === 'ground') {
      placeOnGround(s, 0, 700, 0);
      this.ctlGear = 1; this.ctlFlaps = 0;
      this.controls.setThrottle(0);
    } else if (start === 'approach') {
      placeInAir(s, new THREE.Vector3(0, WORLD.fieldHeight + 280, 5600), 0, 66);
      s.gear = 1; s.flaps = 0.5; s.throttle = 0.3;
      this.ctlGear = 1; this.ctlFlaps = 0.5;
      this.controls.setThrottle(0.3);
    } else {
      // pointing at the objective (heading 0 is -z; forward is (-sin h, 0, -cos h))
      const p0 = new THREE.Vector3(0, this.M.alt || 2000, 1500);
      const goal = this.M.toward;
      const h = goal ? Math.atan2(-(goal[0] - p0.x), -(goal[1] - p0.z)) : 0;
      placeInAir(s, p0, h, 150);
      this.ctlGear = 0; this.ctlFlaps = 0;
      this.controls.setThrottle(0.8);
    }
    this.controls.setGear(this.ctlGear);
    this.controls.setFlaps(this.ctlFlaps);
    s.throttle = this.controls.state.throttle;
    this.flakLevel = this.M.flak ?? 0.8;
    this.M.setup(this);
    // the enemy's side of the island is defended, whatever the mission (bar landing practice)
    if (this.missionKey !== 'landing') this.setupFront();
    this.prevPos.copy(s.pos);
    this.hud.score(0);
    this.hud.message(this.M.name, 2.5);
    // camera starts behind
    this.placeCamera(1, true);
    this.running = true;
    this.paused = false;
  }

  clear() {
    for (const e of this.enemies) e.dispose(this.scene);
    for (const t of this.grounds) t.dispose(this.scene);
    this.enemies = []; this.grounds = []; this.flakQ = [];
    this.bullets.clear();
    this.ordnance.clear();
    sfx.gunTrigger(false);
    this.effects.clearWreckage();
    this.soldiers.clear();
    this.scars.clear();
    if (this.scenery) this.scenery.reset();
  }

  /** The enemy's villages: light and heavy flak, soldiers, a few vehicles parked about. */
  setupFront() {
    if (!this.scenery) return;
    const L = this.flakLevel;
    for (const v of this.scenery.villages) {
      if (!v.enemy) continue;
      const a = Math.random() * Math.PI * 2;
      const gun = (kind, d, ang) => this.spawnGround(kind, v.x + Math.cos(ang) * d, v.z + Math.sin(ang) * d, Math.random() * 6.28, { level: L });
      gun('aagun', 70 + Math.random() * 40, a);
      if (Math.random() < 0.6 * L) gun('aagun', 90 + Math.random() * 50, a + 2.4);
      if (Math.random() < 0.6) gun('flak', 160 + Math.random() * 80, a + 1.2);
      for (let k = 0; k < 2; k++) gun(Math.random() < 0.5 ? 'truck' : 'halftrack', 30 + Math.random() * 60, Math.random() * 6.28).speed = 0;
      this.soldiers.squad(v.x, v.z, 8 + Math.floor(Math.random() * 8), 60);
    }
  }

  /**
   * An explosion at p of radius r and strength power: wrecks buildings, flattens trees, kills
   * and throws soldiers, damages vehicles, and scars the ground with a crater if it's close to it.
   */
  blast(p, r, power, byPlayer = false) {
    const ground = groundAt(p.x, p.z);
    const h = p.y - ground;
    if (h > r * 1.5) return;
    const k = Math.max(0, 1 - h / (r * 1.5));
    const down = this.scenery ? this.scenery.blast(p, r * 1.4 * k, power * k, this.effects) : [];
    const men = this.soldiers.blast(p, r * 1.6 * k);
    for (const t of this.grounds) {
      if (!t.alive) continue;
      const d = t.center.distanceTo(p);
      if (d < r && t.damage(power * 0.25 * (1 - d / r)) && byPlayer) this.addScore(t.score);
    }
    if (byPlayer) {
      for (const b of down) if (b.enemy) this.addScore(40);
      if (men) this.addScore(15 * men);
    }
    if (ground > 0.5) {
      if (h < r * 0.5) this.scars.crater(_v.set(p.x, ground, p.z), Math.max(1.5, r * 0.28 * k));
      else this.scars.scorch(_v.set(p.x, ground, p.z), r * 0.6 * k);
    }
  }

  spawnEnemy(type, pos, dir, skill) {
    const e = new Enemy(type, this.scene, pos, dir, skill);
    this.enemies.push(e);
    return e;
  }
  spawnGround(kind, x, z, hdg, opts = {}) {
    const t = new GroundTarget(kind, this.scene, x, z, hdg, { level: this.flakLevel, ...opts });
    this.grounds.push(t);
    return t;
  }
  addScore(n) { this.scoreN += n; this.hud.score(this.scoreN); }
  objective(t) { this.hud.objective(t); }
  /** Everything the HUD boxes and the radar show. */
  targets() {
    const out = this.enemies.filter((e) => e.alive);
    for (const t of this.grounds) if (t.alive) out.push(t);
    return out;
  }

  handleEvents() {
    for (const ev of this.controls.takeEvents()) {
      if (ev === 'pause') { this.onPause && this.onPause(); continue; }
      if (this.paused || !this.running) continue;
      if (ev === 'view') this.view = (this.view + 1) % VIEWS.length;
      if (ev === 'bomb') this.dropBomb();
      if (ev === 'rocket') this.fireRockets();
      if (ev === 'gauges') {
        const on = !settings().gauges;
        saveSettings({ gauges: on });
        this.gauges.show(on);
      }
      if (ev === 'gear') {
        if (this.state.onGround) { this.hud.message('NOT ON THE GROUND!', 1.5); continue; }
        this.ctlGear = this.ctlGear > 0.5 ? 0 : 1;
        this.controls.setGear(this.ctlGear);
        sfx.sfxMotor();
      }
      if (ev === 'flaps') {
        this.ctlFlaps = this.ctlFlaps < 0.25 ? 0.5 : this.ctlFlaps < 0.75 ? 1 : 0;
        this.controls.setFlaps(this.ctlFlaps);
        sfx.sfxMotor();
      }
    }
  }

  update(dt) {
    this.handleEvents();
    if (!this.running || this.paused) { sfx.updateAudio(this.state, VIEWS[this.view] === 'cockpit', true); sfx.gunTrigger(false); sfx.updateFlyby([], this.state, _up, true); return; }
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const s = this.state;
    const ctl = this.controls.read(dt);
    if (!s.alive) { ctl.pitch = 0; ctl.roll = 0; ctl.yaw = 0; ctl.fire = false; }
    // damage makes the controls sloppy
    if (s.controlHealth < 1) ctl.roll += (1 - s.controlHealth) * 0.25 * Math.sin(this.time * 0.7);
    // flight, in fixed small steps
    const N = Math.ceil(dt / (1 / 120));
    const h = dt / N;
    for (let i = 0; i < N; i++) {
      const ev = step(s, ctl, h, this.assist);
      if (ev) this.flightEvent(ev);
    }
    this.plane.root.position.copy(s.pos);
    this.plane.root.quaternion.copy(s.q);
    this.plane.update(s, ctl, dt);
    // stopped on the airfield: the bowser tops up the tanks
    if (s.alive && s.onGround && s.groundSpeed < 0.5 && fieldWeight(s.pos.x, s.pos.z) > 0.5 && s.fuel < P51.fuel - 0.5) {
      if (!this.refuelling) { this.refuelling = true; this.hud.message('REFUELLING', 2); }
      s.fuel = Math.min(P51.fuel, s.fuel + dt * 30);
      if (s.fuel >= P51.fuel - 0.5) { this.refuelling = false; this.hud.message('TANKS FULL', 1.5, 'good'); }
    } else this.refuelling = false;

    // guns
    this.gunT -= dt;
    if (ctl.fire && s.alive && this.ammo > 0) this.fireGuns();
    this.gunRec = sfx.gunTrigger(ctl.fire && s.alive && this.ammo > 0);

    // enemies and ground targets
    const ectx = {
      player: { pos: s.pos, vel: s.vel, alive: s.alive && !this.ended },
      effects: this.effects, others: this.enemies, dt,
      fire: (p, v, tracer) => {
        this.bullets.fire(p, v, 1, tracer, 2.2, 1);
        sfx.sfxEnemyGuns(p.distanceTo(s.pos), this.panOf(p));
      },
      flak: (p, t, size = 1) => this.flakQ.push({ p, t, size }),
      aaFire: (p, v, fuse) => {
        this.bullets.fire(p, v, 1, true, fuse, 2.2, true);
        sfx.sfxEnemyGuns(p.distanceTo(s.pos) * 1.3, this.panOf(p));
      },
      onCrash: (e) => {
        sfx.sfxAt('boom', e.pos.distanceTo(s.pos), this.panOf(e.pos), 1.2);
        this.blast(e.pos, e.type === 'bomber' ? 24 : 16, e.type === 'bomber' ? 90 : 60, true);
      },
    };
    for (const e of this.enemies) e.update(dt, ectx);
    for (const t of this.grounds) t.update(dt, ectx);
    this.enemies = this.enemies.filter((e) => { if (e.gone) e.dispose(this.scene); return !e.gone; });
    // flak bursts on their fuses
    for (const f of this.flakQ) {
      f.t -= dt;
      if (f.t <= 0) {
        // the burst: bigger shells, bigger clouds, a wider reach
        this.effects.flak(f.p, f.size);
        const d = f.p.distanceTo(s.pos);
        sfx.sfxAt('flak', d, this.panOf(f.p), 0.7 + f.size * 0.4);
        const reach = 30 * f.size;
        if (d < reach && s.alive) this.takeDamage((reach - d) * 1.3, 'flak');
        if (d < reach * 2.5) this.shake = Math.max(this.shake, (1 - d / (reach * 2.5)) * 1.2);
        if (f.p.y - groundAt(f.p.x, f.p.z) < 20) this.blast(f.p, 10, 20);
      }
    }
    this.flakQ = this.flakQ.filter((f) => f.t > 0);

    // rounds
    const tg = [];
    for (const e of this.enemies) tg.push({ pos: e.pos, r: e.r, owner: 1, alive: () => e.alive, hit: (b, p) => this.hitEnemy(e, b, p) });
    for (const t of this.grounds) tg.push({ pos: t.center, r: t.r, owner: 1, alive: () => t.alive, hit: (b, p) => this.hitGround(t, b, p) });
    tg.push({ pos: s.pos, r: 4.5, owner: 0, alive: () => s.alive && !this.ended, hit: (b, p) => { this.effects.spark(p, 3); this.takeDamage(0.9 * b.dmg, 'gun'); } });
    this.bullets.update(dt, tg,
      // a round into the ground: dust, a pock mark, and anyone standing too close
      (p, b) => {
        const d = p.distanceTo(s.pos);
        if (d < 2500) this.effects.impact(p);
        if (b.owner === 0) {
          if (d < 2200 && p.y > 0.5) this.scars.pock(p);
          const n = this.soldiers.splash(p, 2.2);
          if (n) { this.addScore(15 * n); this.hud.hitMarker(); }
        }
      },
      this.scenery ? (a, b) => this.scenery.solid(a, b) : null,
      // a round into a building: chips and dust; enough of them and it comes down
      (h, b) => {
        this.effects.impact(h.point);
        if (Math.random() < 0.4) this.effects.spark(h.point, 2);
        if (b.owner !== 0) return;
        this.hud.hitMarker();
        if (this.scenery.damageBuilding(h.b, b.dmg, this.effects)) {
          sfx.sfxAt('boom', h.point.distanceTo(s.pos), this.panOf(h.point), 0.9);
          this.scars.scorch(h.b, 9);
          const men = this.soldiers.blast(h.point, 14);
          if (h.b.enemy) { this.addScore(40 + 15 * men); this.hud.message('BUILDING DESTROYED', 1.2, 'good'); }
        }
      },
      // light flak rounds bursting at the end of their fuses
      (p) => {
        this.effects.flakLight(p);
        const d = p.distanceTo(s.pos);
        if (d < 9 && s.alive) this.takeDamage((9 - d) * 0.4, 'flak');
      });
    // bombs and rockets in flight
    this.ordnance.update(dt, {
      effects: this.effects,
      solid: this.scenery ? (a, b) => this.scenery.solid(a, b) : null,
      targets: [
        ...this.grounds.map((t) => ({ pos: t.center, r: t.r, alive: () => t.alive })),
        ...this.enemies.map((e) => ({ pos: e.pos, r: e.r, alive: () => e.alive })),
      ],
      explode: (p, kind) => this.ordnanceBurst(p, kind),
    });
    // where a bomb or a rocket released now would land
    const low = !s.onGround && s.alive && s.agl < 3000;
    this.bombPip = low && this.storesLeft('bombs') ? predictBomb(s.pos, s.vel, this._bp) : null;
    this.rocketPip = low && this.storesLeft('rockets') ? predictRocket(s.pos, s.vel, _w.set(0, 0, -1).applyQuaternion(s.q), this._rp) : null;

    // a building in the way
    if (s.alive && !s.onGround && this.scenery && s.agl < 30) {
      const hit = this.scenery.solid(this.prevPos, s.pos);
      if (hit) { s.alive = false; s.crashed = true; this.flightEvent('crash'); }
    }
    this.prevPos.copy(s.pos);

    // the soldiers, and what burns
    this.soldiers.update(dt, {
      planePos: s.pos, planeVel: s.vel, planeAlive: s.alive && !this.ended,
      fire: (p, v) => this.bullets.fire(p, v, 1, false, 1.4, 0.35),
    });
    if (this.scenery) this.scenery.update(dt, this.effects, this.camera.position);

    // our own smoke when hit
    const dmg = 1 - this.health / 100;
    if (s.alive && dmg > 0.45 && Math.random() < dt * 30 * dmg) {
      this.plane.root.localToWorld(_v.set(0, 0.3, -3));
      this.effects.smoke(_v, null, 1.5, 3, this.engineFire ? 0.1 : 0.4, 0.5);
    }
    if (s.alive && this.engineFire) {
      // flames licking back from the cowling: solid puffs streaming off the aircraft
      for (let k = 0; k < 2; k++) {
        if (Math.random() > dt * 35) continue;
        this.plane.root.localToWorld(_v.set((Math.random() - 0.5) * 0.9, 0.1 + Math.random() * 0.4, -3.2 + Math.random() * 1.2));
        this.effects.fire(_v, _w.copy(s.vel).multiplyScalar(0.94), 1.6 + Math.random() * 0.8, 0.25, 0.05);
      }
    }

    // gunsight lead on the enemy nearest the nose
    this.computeLead();

    // the island's edge
    const r = Math.hypot(s.pos.x, s.pos.z);
    this.outOfBounds = r > WORLD.boundary;

    this.effects.update(dt);
    // mission
    if (!this.ended) {
      const res = this.M.update(this, dt);
      if (res) this.end(res.win, res.text);
    } else {
      this.endT -= dt;
      if (this.endT <= 0 && !this.endShown) { this.endShown = true; this.onEnd && this.onEnd(this.result); }
    }
    this.updateCamera(dt);
    this.world.update(this.camera);
    this.hud.update(dt, this);
    this.gauges.update(dt, s);
    document.getElementById('gauges-btn').classList.toggle('on', settings().gauges);
    // g effects: grey-out pulling hard, red-out pushing
    const gl = s.g;
    const grey = Math.max(0, Math.min(0.85, (gl - 5.5) / 3.5));
    const red = Math.max(0, Math.min(0.6, (-gl - 2) / 3));
    document.getElementById('gfx').style.background = red > grey ? `rgba(140,0,0,${red})` : `radial-gradient(circle, rgba(0,0,0,${grey * 0.5}) 30%, rgba(0,0,0,${grey}) 75%)`;
    sfx.updateAudio(s, VIEWS[this.view] === 'cockpit', false);
    // enemy aircraft you can hear going by
    _w.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    sfx.updateFlyby(this.enemies.filter((e) => !e.gone), s, _w, false);
  }

  panOf(p) {
    // -1 left .. 1 right, from the camera
    _v.subVectors(p, this.camera.position).normalize();
    _w.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    return _v.dot(_w) * 0.8;
  }

  fireGuns() {
    if (this.gunT > 0) return;
    this.gunT += 1 / GUN.rof;
    if (this.gunT < -0.1) this.gunT = 0;
    const s = this.state;
    this.volley++;
    const tracer = this.volley % GUN.tracerEvery === 0;
    // the guns are harmonised to converge 300 m ahead, a little above the boresight
    this.plane.root.localToWorld(_conv.set(0, 0.3, -GUN.convergence));
    let n = 0;
    for (const m of this.plane.muzzles) {
      if (this.ammo <= 0) break;
      this.plane.root.localToWorld(_mz.copy(m));
      _v.subVectors(_conv, _mz).normalize();
      // a touch of dispersion
      _v.x += (Math.random() - 0.5) * 0.004; _v.y += (Math.random() - 0.5) * 0.004; _v.z += (Math.random() - 0.5) * 0.004;
      _v.normalize().multiplyScalar(GUN.muzzleVel).add(s.vel);
      this.bullets.fire(_mz, _v, 0, tracer, 2.6, GUN.dmg);
      if (this.volley % 2 === 0) this.effects.flash(_mz, 1.4, 0.04);
      this.ammo--;
      n++;
    }
    // the recorded guns play while the trigger is held (gunTrigger, in update); the synthesized
    // round only stands in until they've loaded
    if (n) { if (!this.gunRec) sfx.sfxGun(); this.shake = Math.max(this.shake, 0.35); }
    if (this.ammo <= 0) this.hud.message('OUT OF AMMUNITION', 2);
    if (this.ammo === 200) this.hud.message('AMMO LOW', 1.5);
  }

  hitEnemy(e, b, p) {
    this.effects.spark(p, 2);
    if (Math.random() < 0.5) this.effects.flash(p, 1.5, 0.05);
    this.hud.hitMarker();
    if (Math.random() < 0.3) sfx.sfxTick();
    const killed = e.damage(b.dmg);
    if (killed) {
      this.kills++;
      this.addScore(e.T.score);
      this.hud.message(e.type === 'bomber' ? 'BOMBER DOWN!' : 'SPLASH ONE!', 2, 'good');
      if (Math.random() < 0.5) { this.effects.explosion(e.pos, e.type === 'bomber' ? 1.4 : 0.9, e.vel); sfx.sfxAt('boom', e.pos.distanceTo(this.state.pos), this.panOf(e.pos), 1); }
      this.buzz(60);
    }
  }
  hitGround(t, b, p) {
    this.effects.spark(p, 3);
    this.hud.hitMarker();
    if (t.damage(b.dmg)) {
      this.addScore(t.score);
      this.effects.explosion(t.center, t.kind === 'flak' ? 1.0 : 1.2);
      this.blast(t.center, 12, 30, true);
      sfx.sfxAt('boom', t.pos.distanceTo(this.state.pos), this.panOf(t.pos), 1);
      this.hud.message(t.kind === 'flak' || t.kind === 'aagun' ? 'FLAK GUN DESTROYED' : 'VEHICLE DESTROYED', 1.5, 'good');
    }
  }

  takeDamage(n, _src) {
    const s = this.state;
    n *= this.assist.damage;
    this.health -= n;
    this.hud.flashHit();
    sfx.sfxHit();
    this.shake = Math.max(this.shake, 0.6);
    this.buzz(25);
    if (this.health < 50) s.engine = Math.min(s.engine, 0.35 + this.health / 80);
    if (this.health < 30) s.controlHealth = Math.min(s.controlHealth, 0.6);
    if (this.health < 25 && !this.engineFire && Math.random() < 0.08) { this.engineFire = true; this.hud.message('ENGINE FIRE!', 2, 'bad'); }
    if (this.health <= 0 && s.alive) {
      this.health = 0;
      s.engine = 0;
      this.engineFire = true;
      s.controlHealth = 0.3;
      if (!this.ended) this.end(false, 'Shot down.', 5);
    }
  }

  flightEvent(ev) {
    const s = this.state;
    if (ev === 'liftoff') { this.hud.message('AIRBORNE · GEAR UP (G)', 2); }
    if (ev === 'touchdown') {
      this.events.landed = true;
      this.hud.message(s.vs < -3.5 ? 'HARD LANDING' : 'TOUCHDOWN', 1.5);
      sfx.sfxThud();
    }
    if (ev === 'crash' || ev === 'water') {
      this.effects.groundBlast(s.pos.clone(), 1.8);
      sfx.sfxAt('boom', 20, 0, 1.5);
      // she comes apart: the pieces keep some of her speed, skidding and tumbling on
      this.plane.root.position.copy(s.pos);
      this.plane.root.quaternion.copy(s.q);
      const v = s.vel.clone();
      v.y = Math.abs(v.y) * 0.35;
      this.effects.breakApart(this.plane.root, v, fighterPieces(), { violence: 1.1, burn: 0.8, life: 60 });
      this.blast(s.pos, 16, 60, true);
      this.buzz(400);
      this.view = 0;
      if (!this.ended) this.end(false, ev === 'water' ? 'You went into the sea.' : 'You crashed.', 3);
      else this.endT = Math.min(this.endT, 3);
    }
  }

  end(win, text, delay = 3) {
    this.ended = true;
    this.endT = delay;
    this.endShown = false;
    const best = recordScore(this.missionKey, this.scoreN);
    this.result = { win, text, score: this.scoreN, kills: this.kills, best, mission: this.M.name, free: this.missionKey === 'free' };
    this.hud.message(win ? 'MISSION COMPLETE' : 'MISSION FAILED', delay, win ? 'good' : 'bad');
  }

  storesLeft(kind) { return this.stores ? this.stores[kind].filter((x) => x.mesh.visible).length : 0; }
  /** The weight and drag of what's still hanging under the wings. */
  updateStores() {
    const b = this.storesLeft('bombs'), r = this.storesLeft('rockets');
    this.state.stores = b * STORES.bomb.mass + r * STORES.rocket.mass;
    this.state.storesDrag = b * STORES.bomb.drag + r * STORES.rocket.drag;
  }
  /** Drop the next bomb (they go alternately from each wing). */
  dropBomb() {
    const s = this.state;
    if (!s.alive || s.onGround || !this.stores) return;
    const b = this.stores.bombs.find((x) => x.mesh.visible);
    if (!b) { this.hud.message('NO BOMBS LEFT', 1); return; }
    this.ordnance.release('bomb', b, this.plane.root, s.vel);
    this.updateStores();
    sfx.sfxThud();
    this.hud.message('BOMB AWAY', 1);
  }
  /** Fire the next pair of rockets, one from each wing. */
  fireRockets() {
    const s = this.state;
    if (!s.alive || s.onGround || !this.stores) return;
    const pair = this.stores.rockets.filter((x) => x.mesh.visible).slice(0, 2);
    if (!pair.length) { this.hud.message('NO ROCKETS LEFT', 1); return; }
    for (const r of pair) this.ordnance.release('rocket', r, this.plane.root, s.vel);
    this.updateStores();
    sfx.sfxRocket();
    this.shake = Math.max(this.shake, 0.5);
  }
  /** A bomb or a rocket bursting at p. */
  ordnanceBurst(p, kind) {
    const S = STORES[kind];
    const s = this.state;
    const water = surfaceAt(p.x, p.z) <= 0.01 && p.y < 2;
    if (water) this.effects.groundBlast(p, kind === 'bomb' ? 2 : 1); else this.effects.explosion(p, kind === 'bomb' ? 2.4 : 1.3);
    this.blast(p, S.blast, S.power, true);
    const d = p.distanceTo(s.pos);
    sfx.sfxAt('boom', d, this.panOf(p), kind === 'bomb' ? 1.8 : 1.2);
    // aircraft caught in it, ours included (drop from too low and you'll find out)
    for (const e of this.enemies) if (e.alive && e.pos.distanceTo(p) < S.blast * 0.8 && e.damage(S.power * 0.5)) { this.kills++; this.addScore(e.T.score); }
    if (s.alive && d < S.blast * 2.2) {
      this.takeDamage((1 - d / (S.blast * 2.2)) * (kind === 'bomb' ? 70 : 35), 'blast');
      this.shake = Math.max(this.shake, 1.5);
    }
    if (d < 1500) this.shake = Math.max(this.shake, (1 - d / 1500) * (kind === 'bomb' ? 1.2 : 0.6));
  }

  computeLead() {
    const s = this.state;
    this.lead = null; this.lockTarget = null;
    if (!s.alive) return;
    _w.set(0, 0, -1).applyQuaternion(s.q);
    let best = null, bestScore = 0.97;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      _v.subVectors(e.pos, s.pos);
      const d = _v.length();
      if (d > 1100) continue;
      const c = _v.divideScalar(d).dot(_w);
      if (c > bestScore) { bestScore = c; best = e; }
    }
    if (!best) return;
    const out = this._lead || (this._lead = new THREE.Vector3());
    const t = leadPoint(s.pos, s.vel, best.pos, best.vel, GUN.muzzleVel, out);
    if (t > 0) { this.lead = out; this.lockTarget = best; }
  }

  buzz(ms) {
    if (settings().haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* not allowed */ }
  }

  // --- cameras ---------------------------------------------------------------------------
  placeCamera(dt, snap = false) {
    const s = this.state;
    const view = VIEWS[this.view];
    const c = this.controls.state;
    // free look eases back to centre when let go
    const lx = c.looking ? c.lookX : 0, ly = c.looking ? c.lookY : 0;
    const k = Math.min(1, dt * (c.looking ? 12 : 3));
    this.lookYaw += (-lx * Math.PI * 0.95 - this.lookYaw) * k;
    this.lookPitch += (-ly * 0.9 - this.lookPitch) * k;
    const cockpit = view === 'cockpit' && s.alive;
    this.plane.setCockpitView(cockpit);
    document.getElementById('hud').classList.toggle('cockpit', cockpit);
    this.plane.root.visible = s.alive || !s.crashed;
    if (cockpit) {
      this.camera.fov = 70;
      _v.copy(this.plane.eye);
      // the head moves with the g
      _v.y -= Math.max(-0.05, Math.min(0.08, (s.g - 1) * 0.012));
      this.plane.root.localToWorld(_v);
      this.camera.position.copy(_v);
      _e.set(this.lookPitch - 0.09, this.lookYaw, 0, 'YXZ');
      _q.setFromEuler(_e);
      this.camera.quaternion.copy(s.q).multiply(_q);
    } else {
      this.camera.fov = 62;
      const far = view === 'far' ? 2.0 : 1;
      // behind and above, lagging a little behind the aircraft's rotation
      const lag = snap ? 1 : Math.min(1, dt * 6);
      this.camQ.slerp(s.alive ? s.q : this.camQ, lag);
      if (snap) this.camQ.copy(s.q);
      _e.set(this.lookPitch - 0.12, this.lookYaw, 0, 'YXZ');
      _q.copy(this.camQ).multiply(_q2.setFromEuler(_e));
      _v.set(0, 2.6 * far, 15 * far).applyQuaternion(_q);
      const target = _w.copy(s.pos);
      this.camera.position.copy(target).add(_v);
      // keep it above the ground
      const g = surfaceAt(this.camera.position.x, this.camera.position.z) + 1.5;
      if (this.camera.position.y < g) this.camera.position.y = g;
      _up.set(0, 1, 0).applyQuaternion(this.camQ);
      this.camera.up.lerp(_up, 0.5).normalize();
      this.camera.lookAt(_w.copy(s.pos).addScaledVector(_up, 1.2));
      if (!s.alive) {
        // circle the wreck
        const a = this.time * 0.3;
        this.camera.position.set(s.pos.x + Math.cos(a) * 60, Math.max(s.pos.y + 25, surfaceAt(s.pos.x, s.pos.z) + 25), s.pos.z + Math.sin(a) * 60);
        this.camera.up.set(0, 1, 0);
        this.camera.lookAt(s.pos);
      }
    }
    // shake: guns and hits, buffeting near the stall
    const sh = this.shake + s.stall * 0.25 + Math.max(0, s.mach - 0.72) * 3;
    if (sh > 0.01) {
      this.camera.rotateX((Math.random() - 0.5) * 0.004 * sh);
      this.camera.rotateY((Math.random() - 0.5) * 0.004 * sh);
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    this.camera.updateProjectionMatrix();
  }
  updateCamera(dt) { this.placeCamera(dt); }

  render() { this.renderer.render(this.scene, this.camera); }
}

