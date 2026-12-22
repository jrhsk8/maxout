/**
 * Checks the retune step: it interpolates between doses on both sides of the target, and when fixed
 * seeds leave a step's games unchanged it pushes further instead of repeating the same dose
 * forever.
 */

import { describe, expect, it } from 'vitest';

import { nextError } from './retune-to-targets.js';

describe('retune step', () => {
  it('interpolates between a too-strong and a too-weak dose', () => {
    const next = nextError(
      [
        { error: 0.01, rating: 1600 },
        { error: 0.02, rating: 1400 },
      ],
      1500,
    );
    expect(next).toBeGreaterThan(0.01);
    expect(next).toBeLessThan(0.02);
  });

  it('never repeats a dose whose games came out identical', () => {
    // Two doses earned the same rating: the step must not land on either again.
    const points = [
      { error: 0.0127, rating: 2073 },
      { error: 0.02, rating: 1800 },
      { error: 0.01269, rating: 2073 },
    ];
    const next = nextError(points, 1994);
    for (const p of points) expect(Math.abs(p.error - next) / p.error).toBeGreaterThan(0.01);
    expect(next).toBeGreaterThan(0.0127);
  });
});
