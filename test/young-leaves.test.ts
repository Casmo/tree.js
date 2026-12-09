import { describe, expect, it } from 'vitest';
import { leafYouth, YOUNG_LEAF_SPAN } from '../src/growth';

// Spec #206 / ADR 0029: a Climber's leaves unfold just behind each tip, young-green near it.
describe('leafYouth: how young a Climber leaf looks (1 = just unfolded, 0 = mature)', () => {
  it('is young while unfolding and right behind the tip, mature once the tip has grown well past', () => {
    // A tip leaf at full Growth: its window ends at 1, it has only just unfolded.
    expect(leafYouth(1, 1)).toBe(1);
    // Still unfolding.
    expect(leafYouth(0.4, 0.45)).toBe(1);
    // Half a span after it unfolded.
    expect(leafYouth(0.5 + YOUNG_LEAF_SPAN / 2, 0.5)).toBeCloseTo(0.5);
    // Long unfolded: an old leaf near the Rooting Point.
    expect(leafYouth(1, 0.2)).toBe(0);
  });
});
