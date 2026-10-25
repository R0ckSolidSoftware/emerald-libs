import { describe, expect, it } from 'vitest';
import { petValueAt } from './pet.ts';

// Values from NEU's petnums: the Rare Armadillo's "Every {0} seconds", which falls with
// level, and the Legendary Golden Dragon's Strength, on its 101 to 200 curve.
const armadillo = { min: 1, max: 100 };
const rollingMiner = { atMin: 59.8, atMax: 40 };
const goldenDragon = { min: 101, max: 200 };
const strength = { atMin: 25, atMax: 50 };

describe('petValueAt', () => {
  it("returns the data's values exactly at both ends", () => {
    expect(petValueAt(armadillo, rollingMiner, 1)).toBe(59.8);
    expect(petValueAt(armadillo, rollingMiner, 100)).toBe(40);
    expect(petValueAt(goldenDragon, strength, 200)).toBe(50);
  });

  it('puts a falling value between its ends at a middle level', () => {
    const value = petValueAt(armadillo, rollingMiner, 50);
    expect(value).toBeLessThan(59.8);
    expect(value).toBeGreaterThan(40);
  });

  it('returns the value at the top for a range of one level', () => {
    expect(petValueAt({ min: 100, max: 100 }, rollingMiner, 100)).toBe(40);
  });

  it("returns a curved dragon's minimum at level 101", () => {
    expect(petValueAt(goldenDragon, strength, 101)).toBe(25);
  });
});
