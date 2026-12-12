import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { createState, placeInAir, placeOnGround, step, airDensity, liftCoef, attitude, fuelFlow } from '../src/flight.js';
import { heightAt, WORLD, onRunway } from '../src/terrain.js';

const neutral = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 1, flaps: 0, gear: 0, brake: 0, ...o });
const run = (s, ctl, secs, assist = { coordinate: true, stallGuard: true }) => {
  let ev = null;
  for (let t = 0; t < secs; t += 1 / 120) { const e = step(s, typeof ctl === 'function' ? ctl(t) : ctl, 1 / 120, assist); if (e) ev = ev || e; }
  return ev;
};

describe('atmosphere and aero', () => {
  it('thins with height', () => {
    expect(airDensity(0)).toBeCloseTo(1.225, 3);
    expect(airDensity(7600)).toBeGreaterThan(0.5);
    expect(airDensity(7600)).toBeLessThan(0.6);
  });
  it('stalls', () => {
    expect(liftCoef(0.27)).toBeGreaterThan(liftCoef(0.5));
    expect(liftCoef(0.1)).toBeGreaterThan(liftCoef(0));
  });
});

describe('flight', () => {
  it('holds level flight hands off', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, 2000, 0), 0, 140);
    run(s, neutral({ throttle: 0.7 }), 20);
    expect(s.alive).toBe(true);
    expect(Math.abs(s.pos.y - 2000)).toBeLessThan(400);
    expect(Math.abs(attitude(s.q).bank)).toBeLessThan(0.3);
  });
  it('reaches a plausible top speed at altitude', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, 7500, 0), 0, 160);
    run(s, () => neutral({ throttle: 1, pitch: Math.max(-0.3, Math.min(0.3, -s.vs * 0.03)) }), 150);
    expect(Math.abs(s.pos.y - 7500)).toBeLessThan(500);
    const kmh = s.tas * 3.6;
    expect(kmh).toBeGreaterThan(620);
    expect(kmh).toBeLessThan(800);
  });
  it('rolls right with right stick', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, 2000, 0), 0, 140);
    run(s, neutral({ roll: 1, throttle: 0.7 }), 0.5);
    expect(attitude(s.q).bank).toBeGreaterThan(0.3);
  });
  it('turns right in a right bank with back stick', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, 2000, 0), 0, 140);
    run(s, (t) => neutral({ roll: t < 0.6 ? 1 : 0, pitch: t > 0.6 ? 0.6 : 0, throttle: 0.9 }), 6);
    expect(s.alive).toBe(true);
    // heading 0 points at -z: a right turn swings the nose to +x.
    const f = new Vector3(0, 0, -1).applyQuaternion(s.q);
    expect(f.x).toBeGreaterThan(0.3);
  });
  it('climbs with back stick', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, 2000, 0), 0, 150);
    run(s, neutral({ pitch: 0.5 }), 3);
    expect(s.pos.y).toBeGreaterThan(2100);
  });
  it('takes off from the runway', () => {
    expect(onRunway(0, 0)).toBe(true);
    const s = createState();
    placeOnGround(s, 0, 600, 0);
    const ev = run(s, (t) => neutral({ throttle: 1, flaps: 0.5, gear: 1, pitch: t > 15 ? 0.7 : 0 }), 40);
    expect(ev).toBe('liftoff');
    expect(s.alive).toBe(true);
    expect(s.pos.y).toBeGreaterThan(WORLD.fieldHeight + 30);
  });
  it('lands on the runway and rolls to a stop', () => {
    const s = createState();
    placeInAir(s, new Vector3(0, WORLD.fieldHeight + 12, 900), 0, 58);
    s.gear = 1; s.flaps = 1;
    // hold a shallow descent: pitch to keep about -2.5 m/s
    const ev = run(s, () => neutral({ throttle: s.onGround ? 0 : 0.25, gear: 1, flaps: 1, pitch: s.onGround ? 0 : Math.max(-0.5, Math.min(0.6, (-2.5 - s.vs) * 0.15 + 0.1)) }), 40);
    expect(ev).toBe('touchdown');
    expect(s.alive).toBe(true);
    expect(s.onGround).toBe(true);
    expect(s.groundSpeed).toBeLessThan(1);
  });
  it('burns fuel, and the engine stops when the tanks are dry', () => {
    expect(fuelFlow(1)).toBeGreaterThan(fuelFlow(0.5));
    const s = createState();
    placeInAir(s, new Vector3(0, 3000, 0), 0, 140);
    const f0 = s.fuel;
    run(s, neutral({ throttle: 1 }), 60);
    expect(f0 - s.fuel).toBeGreaterThan(2); // about 170 gal/h: 2.8 gal a minute
    expect(f0 - s.fuel).toBeLessThan(4);
    s.fuel = 0.01;
    run(s, neutral({ throttle: 1 }), 5);
    expect(s.fuel).toBe(0);
    expect(s.thrust).toBe(0);
  });
  it('crashes into a hill', () => {
    const s = createState();
    placeInAir(s, new Vector3(3000, heightAt(3000, 3000) + 30, 3000), 0, 150);
    const ev = run(s, neutral({ pitch: -1 }), 10);
    expect(['crash', 'water']).toContain(ev);
  });
});
