import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { predictBomb, predictRocket, resolveLoadout } from '../src/ordnance.js';
import { surfaceAt } from '../src/terrain.js';

describe('ordnance', () => {
  it('a bomb from level flight lands about v·√(2h/g) ahead', () => {
    // over the sea, where the surface is flat at 0
    const pos = new Vector3(0, 300, 14000), vel = new Vector3(0, 0, -100);
    expect(surfaceAt(0, 13000)).toBe(0);
    const p = predictBomb(pos, vel, new Vector3());
    const ahead = pos.z - p.z;
    expect(ahead).toBeGreaterThan(680);
    expect(ahead).toBeLessThan(800);
  });
  it('a rocket fired in a dive strikes ahead and below', () => {
    const pos = new Vector3(0, 400, 14000);
    const dir = new Vector3(0, -0.4, -1).normalize();
    const p = predictRocket(pos, dir.clone().multiplyScalar(140), dir, new Vector3());
    expect(p).not.toBeNull();
    expect(pos.z - p.z).toBeGreaterThan(700);
    expect(pos.z - p.z).toBeLessThan(1200);
  });
  it('auto loads bombs and rockets for ground attack only', () => {
    expect(resolveLoadout('auto', 'strafe').bombs).toBe(2);
    expect(resolveLoadout('auto', 'dogfight').rockets).toBe(0);
    expect(resolveLoadout('rockets', 'free').rockets).toBe(6);
  });
});
