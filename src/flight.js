// The P-51D's flight model: a rigid body pushed by lift, drag, thrust and gravity, turned by
// aerodynamic moments (stability, controls, damping). Units are SI; world y is up.
// Body axes: x to the right wing, y up, z towards the tail (the nose points along -z).
// Angular velocity w is in body axes: +w.x nose up, +w.y nose left, +w.z roll left.
import { Vector3, Quaternion, Euler } from 'three';
import { surfaceAt, canLandAt } from './terrain.js';

export const P51 = {
  mass: 4350, // kg, combat weight with some fuel burnt
  S: 21.65, // wing area, m²
  b: 11.28, // span, m
  c: 2.0, // mean chord, m
  AR: 5.88,
  e: 0.78,
  CD0: 0.0158,
  CLa: 4.9, // per radian
  CL0: 0.15,
  alphaStall: 0.27,
  power: 1.25e6, // W at military power (1,695 hp Merlin V-1650-7)
  criticalAlt: 6400, // m: the two-stage supercharger holds full power to about here
  propEff: 0.82,
  staticThrust: 17000, // N
  I: new Vector3(18000, 30000, 14000), // pitch, yaw, roll inertia, kg·m²
  // Aerodynamic derivatives.
  Cma: -0.62, Cmde: 0.24, Cmq: -14,
  Clda: 0.032, Clp: -0.46, Clb: 0.05,
  Cnb: 0.09, Cndr: 0.045, Cnr: -0.14,
  CYb: -0.55,
  gearHeight: 1.92, // m: the reference point's height above the ground, sitting on the wheels
  threePoint: 0.19, // rad: nose-up attitude sitting on the tail wheel
  maxG: 8,
  fuel: 269, // US gallons in the wing and fuselage tanks (92 + 92 + 85)
};

/** Fuel flow (US gal/h) at a throttle setting: about 50 cruising, 170 at full power. */
export function fuelFlow(throttle) {
  return 22 + 148 * Math.pow(Math.max(0, Math.min(1, throttle)), 1.6);
}

const G = 9.81;

/** ISA air density (kg/m³) at altitude h (m). */
export function airDensity(h) {
  h = Math.max(0, h);
  if (h < 11000) return 1.225 * Math.pow(1 - 2.25577e-5 * h, 4.2559);
  return 0.3639 * Math.exp(-(h - 11000) / 6341.6);
}

export function speedOfSound(h) {
  return Math.max(295, 340.3 - 0.0041 * Math.max(0, h));
}

/** Engine power at altitude (W) for full throttle. */
export function enginePower(h) {
  if (h <= P51.criticalAlt) return P51.power;
  return P51.power * airDensity(h) / airDensity(P51.criticalAlt);
}

/** Lift coefficient for angle of attack a (rad), with flaps 0..1. */
export function liftCoef(a, flaps = 0) {
  const cl0 = P51.CL0 + flaps * 0.38;
  const as = P51.alphaStall - flaps * 0.025;
  const lin = cl0 + P51.CLa * a;
  const flat = 1.05 * Math.sin(2 * a); // a flat plate, deep in the stall
  if (a > as) {
    const t = Math.min(1, (a - as) / 0.14);
    const s = t * t * (3 - 2 * t);
    return (cl0 + P51.CLa * as) * (1 - s) + flat * s;
  }
  const an = -as - 0.04; // the negative stall
  if (a < an) {
    const t = Math.min(1, (an - a) / 0.14);
    const s = t * t * (3 - 2 * t);
    return (cl0 + P51.CLa * an) * (1 - s) + flat * s;
  }
  return lin;
}

export function dragCoef(a, CL, flaps, gear, mach) {
  let cd = P51.CD0 + flaps * 0.045 + gear * 0.016 + (CL * CL) / (Math.PI * P51.e * P51.AR);
  const as = P51.alphaStall;
  const aa = Math.abs(a);
  if (aa > as) cd += 1.3 * (Math.sin(aa) ** 2 - Math.sin(as) ** 2);
  if (mach > 0.7) cd += 3 * (mach - 0.7) ** 2; // compressibility
  return cd;
}

/** A fresh aircraft state. */
export function createState() {
  return {
    pos: new Vector3(), vel: new Vector3(), q: new Quaternion(), w: new Vector3(),
    throttle: 0, flaps: 0, gear: 1, onGround: false, alive: true, crashed: false,
    engine: 1, // engine health 0..1 (less power, then none)
    controlHealth: 1,
    alpha: 0, beta: 0, ias: 0, tas: 0, mach: 0, g: 1, stall: 0, rpm: 0, thrust: 0,
    trimAlpha: 0.05, groundPitch: P51.threePoint, groundSpeed: 0, heading: 0,
    vs: 0, agl: 0,
    fuel: P51.fuel, // US gallons
    stores: 0, // kg of bombs and rockets under the wings
    storesDrag: 0, // their added drag coefficient
  };
}

/** Place the aircraft sitting on the runway at (x, z), pointing along heading (rad, 0 = -z). */
export function placeOnGround(s, x, z, heading) {
  s.onGround = true; s.gear = 1; s.alive = true; s.crashed = false;
  s.groundPitch = P51.threePoint; s.groundSpeed = 0; s.heading = heading;
  s.pos.set(x, surfaceAt(x, z) + P51.gearHeight, z);
  s.vel.set(0, 0, 0); s.w.set(0, 0, 0);
  s.q.setFromEuler(new Euler(s.groundPitch, heading, 0, 'YXZ'));
  s.throttle = 0; s.flaps = 0;
}

/** Place the aircraft in level flight at pos, heading (rad), speed (m/s). */
export function placeInAir(s, pos, heading, speed) {
  s.onGround = false; s.gear = 0; s.alive = true; s.crashed = false;
  s.pos.copy(pos);
  s.q.setFromEuler(new Euler(0.03, heading, 0, 'YXZ'));
  s.vel.set(0, 0, -speed).applyQuaternion(new Quaternion().setFromEuler(new Euler(0, heading, 0, 'YXZ')));
  s.w.set(0, 0, 0); s.throttle = 0.8; s.flaps = 0;
}

const _qi = new Quaternion(), _vb = new Vector3(), _f = new Vector3(), _m = new Vector3();
const _lift = new Vector3(), _tmp = new Vector3(), _dq = new Quaternion(), _iw = new Vector3();
const _e = new Euler(), _fwd = new Vector3(), _up = new Vector3();
const RIGHT = new Vector3(1, 0, 0);

/**
 * Advance the aircraft by dt (s). ctl: { pitch, roll, yaw, throttle, flaps, gear, brake } with
 * the stick in -1..1 (pitch + = stick back, roll + = right, yaw + = right rudder), throttle,
 * flaps and gear targets 0..1. assist: { coordinate, stallGuard }.
 * Returns an event name ('crash', 'touchdown', 'liftoff', 'water') or null.
 */
export function step(s, ctl, dt, assist = {}) {
  if (!s.alive) return null;
  // Actuators move at their own pace.
  s.throttle += Math.max(-dt * 0.9, Math.min(dt * 0.9, ctl.throttle - s.throttle));
  s.flaps += Math.max(-dt * 0.25, Math.min(dt * 0.25, ctl.flaps - s.flaps));
  if (!s.onGround) s.gear += Math.max(-dt / 6, Math.min(dt / 6, ctl.gear - s.gear));

  const h = s.pos.y;
  const rho = airDensity(h);
  // the engine burns fuel while it runs, and stops when the tanks run dry
  const running = s.engine > 0 && s.fuel > 0;
  if (running) s.fuel = Math.max(0, s.fuel - (fuelFlow(s.throttle) / 3600) * dt);
  const power = running ? enginePower(h) * s.engine * Math.max(0.02, s.throttle) : 0;
  s.rpm = running ? 1200 + 1800 * Math.min(1, s.throttle) : Math.max(0, s.rpm - dt * 600);

  const ev = s.onGround ? groundStep(s, ctl, dt, rho, power) : airStep(s, ctl, dt, rho, power, assist);

  _up.set(0, 1, 0);
  s.vs = s.vel.y;
  s.agl = s.pos.y - surfaceAt(s.pos.x, s.pos.z);
  return ev;
}

function thrustFor(power, v) {
  return Math.min(P51.staticThrust * (power / P51.power), (P51.propEff * power) / Math.max(v, 1));
}

function airStep(s, ctl, dt, rho, power, assist) {
  _qi.copy(s.q).invert();
  _vb.copy(s.vel).applyQuaternion(_qi);
  const V = Math.max(_vb.length(), 0.01);
  s.tas = V;
  s.ias = V * Math.sqrt(rho / 1.225);
  s.mach = V / speedOfSound(s.pos.y);
  const alpha = Math.atan2(-_vb.y, -_vb.z);
  const beta = Math.asin(Math.max(-1, Math.min(1, _vb.x / V)));
  s.alpha = alpha; s.beta = beta;
  const qd = 0.5 * rho * V * V;
  const { S, b, c, I } = P51;
  const mass = P51.mass + s.stores;
  const W = mass * G;

  // Auto-trim: the stick's neutral holds about one g, as a pilot would trim.
  const want = Math.max(-0.05, Math.min(0.2, (W / Math.max(qd * S, 1) - P51.CL0 - s.flaps * 0.38) / P51.CLa));
  s.trimAlpha += (want - s.trimAlpha) * Math.min(1, dt * 0.8);

  // Stick: control power falls off at high speed (and so does what the pilot can pull).
  const qref = 0.5 * 1.225 * 95 * 95;
  const auth = Math.min(1, Math.pow(qref / Math.max(qd, 1), 0.75));
  let elev = ctl.pitch * auth;
  const cs = s.controlHealth;
  if (assist.stallGuard) {
    const limit = (P51.alphaStall * 0.92 - s.trimAlpha) / (P51.Cmde / -P51.Cma);
    elev = Math.min(elev, limit);
    // and the g limit
    const gLimit = ((P51.maxG * W) / Math.max(qd * S, 1) - P51.CL0) / P51.CLa - s.trimAlpha;
    elev = Math.min(elev, gLimit / (P51.Cmde / -P51.Cma));
  }
  const stalled = Math.abs(alpha) > P51.alphaStall - s.flaps * 0.025 ? 1 : 0;
  s.stall += ((stalled ? 1 : 0) - s.stall) * Math.min(1, dt * 4);
  const ailEff = (1 - 0.6 * s.stall) * cs * (s.mach > 0.75 ? 0.5 : 1);
  let rudder = ctl.yaw;
  if (assist.coordinate) rudder = Math.max(-1, Math.min(1, rudder + beta * 7 - s.w.y * 0.25));

  // --- forces (body axes) ---
  const CL = liftCoef(alpha, s.flaps);
  const CD = dragCoef(alpha, CL, s.flaps, s.gear, s.mach) + s.storesDrag;
  _tmp.copy(_vb).divideScalar(V); // airflow direction
  _lift.crossVectors(RIGHT, _tmp);
  if (_lift.lengthSq() < 1e-6) _lift.set(0, 1, 0);
  _lift.normalize().multiplyScalar(CL * qd * S);
  _f.copy(_tmp).multiplyScalar(-CD * qd * S).add(_lift);
  _f.x += P51.CYb * beta * qd * S * 0.35;
  const T = thrustFor(power, V);
  s.thrust = T;
  _f.z -= T;
  _f.applyQuaternion(s.q);
  _f.y -= W;
  s.g = _lift.length() / W * Math.sign(CL) + 0; // load factor felt along the lift

  // --- moments (body axes) ---
  const hv = 1 / (2 * V);
  const ac = Math.max(-0.7, Math.min(0.7, alpha));
  const nosetuck = s.mach > 0.74 ? -(s.mach - 0.74) * 0.8 : 0;
  _m.x = qd * S * c * (P51.Cma * (ac - s.trimAlpha) + P51.Cmde * elev * cs + P51.Cmq * c * hv * s.w.x + nosetuck);
  _m.y = qd * S * b * (-P51.Cnb * beta - P51.Cndr * rudder + P51.Cnr * b * hv * s.w.y);
  _m.z = qd * S * b * (-P51.Clda * ctl.roll * ailEff + P51.Clp * b * hv * s.w.z + P51.Clb * beta);
  // Torque of the propeller at high power and low speed swings the nose left.
  _m.y += (T * 0.12) * (1 - Math.min(1, V / 120));
  // A stall drops a wing.
  if (s.stall > 0.5) _m.z += qd * S * b * 0.012 * Math.sin(performance.now() * 0.0007 + s.pos.x) * s.stall;
  // A touch of damping that is always there.
  _m.x -= s.w.x * I.x * 0.3; _m.y -= s.w.y * I.y * 0.3; _m.z -= s.w.z * I.z * 0.3;

  // Euler's equations: dw = I⁻¹ (M - w × Iw).
  _iw.set(s.w.x * I.x, s.w.y * I.y, s.w.z * I.z);
  _tmp.crossVectors(s.w, _iw);
  _m.sub(_tmp);
  s.w.x += (_m.x / I.x) * dt;
  s.w.y += (_m.y / I.y) * dt;
  s.w.z += (_m.z / I.z) * dt;
  // a safety net: no airframe spins faster than this (and no runaway numbers)
  if (s.w.lengthSq() > 64) s.w.setLength(8);
  if (!Number.isFinite(s.vel.x + s.vel.y + s.vel.z)) s.vel.set(0, 0, -100).applyQuaternion(s.q);
  // integrate
  s.vel.addScaledVector(_f, dt / mass);
  s.pos.addScaledVector(s.vel, dt);
  const wl = s.w.length();
  if (wl > 1e-6) {
    _dq.setFromAxisAngle(_tmp.copy(s.w).divideScalar(wl), wl * dt);
    s.q.multiply(_dq).normalize();
  }

  return checkContact(s);
}

/** Touchdown, crash or a pass close over the ground. */
function checkContact(s) {
  const ground = surfaceAt(s.pos.x, s.pos.z);
  _e.setFromQuaternion(s.q, 'YXZ');
  const pitch = _e.x, roll = _e.z;
  // The lowest point: the wheels, the belly, or a wing tip in a bank.
  const tip = Math.abs(Math.sin(roll)) * 5.4 + Math.cos(roll) * 0.4;
  const belly = s.gear > 0.9 ? P51.gearHeight : 0.95;
  const low = Math.max(belly * Math.cos(roll), tip);
  if (s.pos.y - ground > low) return null;
  const water = ground <= 0.01 && !canLandAt(s.pos.x, s.pos.z);
  const gentle = s.vel.y > -5.5 && Math.abs(roll) < 0.3 && pitch > -0.08 && pitch < 0.4 && s.tas < 95;
  if (!water && s.gear > 0.9 && gentle && canLandAt(s.pos.x, s.pos.z)) {
    s.onGround = true;
    s.heading = _e.y;
    _fwd.set(0, 0, -1).applyQuaternion(s.q);
    s.groundSpeed = Math.max(0, _fwd.x * s.vel.x + _fwd.z * s.vel.z);
    s.groundPitch = Math.max(0, Math.min(P51.threePoint, pitch));
    s.pos.y = ground + P51.gearHeight;
    s.vel.y = 0; s.w.set(0, 0, 0);
    return 'touchdown';
  }
  s.alive = false; s.crashed = true;
  s.pos.y = ground + 0.5;
  return water ? 'water' : 'crash';
}

function groundStep(s, ctl, dt, rho, power) {
  const { S } = P51;
  const mass = P51.mass + s.stores;
  const W = mass * G;
  const v = s.groundSpeed;
  s.tas = v; s.ias = v * Math.sqrt(rho / 1.225); s.mach = v / 340; s.beta = 0; s.stall = 0;
  // The tail comes up as the speed builds (the pilot eases the stick forward), and the
  // stick lifts the nose again for the take-off.
  const tailUp = Math.min(1, Math.max(0, (v - 18) / 16));
  let target = P51.threePoint * (1 - tailUp) + 0.02 * tailUp;
  if (v > 30) target += Math.max(0, ctl.pitch) * 0.2;
  target = Math.min(P51.threePoint, target);
  s.groundPitch += (target - s.groundPitch) * Math.min(1, dt * 2);
  const alpha = s.groundPitch;
  s.alpha = alpha;
  const qd = 0.5 * rho * v * v;
  const CL = liftCoef(alpha, s.flaps);
  const L = CL * qd * S;
  const D = (dragCoef(alpha, CL, s.flaps, 1, 0) + s.storesDrag) * qd * S;
  const T = thrustFor(power, v);
  s.thrust = T;
  const N = Math.max(0, W - L);
  // brakes with the throttle closed (gently while fast, or she'd nose over), rolling friction otherwise
  const braking = ctl.brake || ctl.throttle < 0.05;
  const brake = braking ? (v > 30 ? 0.22 : 0.35) : 0.025;
  const a = (T - D - brake * N * Math.sign(v)) / mass;
  s.groundSpeed = Math.max(0, v + a * dt);
  if (s.groundSpeed < 0.05 && T < brake * N) s.groundSpeed = 0;
  // Steering: the tail wheel at low speed, the rudder as the speed builds.
  const steer = (ctl.yaw + ctl.roll * 0.6) * (v < 1 ? 0 : Math.min(0.5, 6 / (v + 4) + 0.05));
  s.heading -= steer * dt;
  s.g = 1;
  s.q.setFromEuler(_e.set(s.groundPitch, s.heading, 0, 'YXZ'));
  _fwd.set(-Math.sin(s.heading), 0, -Math.cos(s.heading));
  s.vel.copy(_fwd).multiplyScalar(s.groundSpeed);
  s.pos.addScaledVector(s.vel, dt);
  s.w.set(0, 0, 0);
  const ground = surfaceAt(s.pos.x, s.pos.z);
  if (!canLandAt(s.pos.x, s.pos.z) && s.groundSpeed > 3) {
    s.alive = false; s.crashed = true; return 'crash';
  }
  s.pos.y = ground + P51.gearHeight;
  if (L > W * 1.02 && s.groundSpeed > 38) {
    s.onGround = false;
    s.vel.y = 0.6;
    s.w.set(0.05, 0, 0);
    return 'liftoff';
  }
  return null;
}

/** Heading in degrees (0 = north = -z, clockwise). */
export function headingDeg(q) {
  _fwd.set(0, 0, -1).applyQuaternion(q);
  const d = (Math.atan2(_fwd.x, -_fwd.z) * 180) / Math.PI;
  return (d + 360) % 360;
}

/** Pitch and bank (rad) from the orientation. */
export function attitude(q) {
  _e.setFromQuaternion(q, 'YXZ');
  return { pitch: _e.x, bank: -_e.z, yaw: _e.y };
}
