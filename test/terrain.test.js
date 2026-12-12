import { describe, it, expect } from 'vitest';
import { heightAt, groundAt, setTerrainGrid, WORLD } from '../src/terrain.js';

describe('ground height', () => {
  it('follows the drawn mesh: exact at its vertices, between them on its triangles', () => {
    const G = setTerrainGrid(100);
    // a vertex
    const x = 20 * G.step - G.half, z = 37 * G.step - G.half;
    expect(groundAt(x, z)).toBeCloseTo(heightAt(x, z), 4);
    // the middle of a square's edge lies halfway between its two vertices
    const m = groundAt(x + G.step / 2, z);
    expect(m).toBeCloseTo((heightAt(x, z) + heightAt(x + G.step, z)) / 2, 3);
    // the airfield is flat
    expect(groundAt(0, 0)).toBeCloseTo(WORLD.fieldHeight, 1);
  });
});
