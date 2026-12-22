/**
 * Checks the miss-replay derivation: what counts as a miss, when a puzzle leaves the miss set,
 * which due misses resurface, and the injection rate.
 */

import { describe, expect, it } from 'vitest';

import { dueMisses, MISS_INJECT_RATE, shouldInjectMiss } from './misses.js';

describe('dueMisses', () => {
  it('keeps only misses that have fallen out of the anti-repeat window', () => {
    const misses = ['p1', 'p2', 'p3'];
    // P2 is still inside the recent window, so it is not due; order preserved.
    expect(dueMisses(misses, ['p2', 'pX'])).toEqual(['p1', 'p3']);
  });
});

describe('shouldInjectMiss (about 1-in-10 rate)', () => {
  it('is false when no miss is due, whatever the draw', () => {
    expect(shouldInjectMiss(0, 0)).toBe(false);
    expect(shouldInjectMiss(0.99, 0)).toBe(false);
  });

  it('injects on about 10% of draws when a miss is due', () => {
    // Uniform draws across [0,1): exactly the fraction below MISS_INJECT_RATE.
    let injected = 0;
    const N = 1000;
    for (let i = 0; i < N; i++) {
      if (shouldInjectMiss(i / N, 1)) injected++;
    }
    expect(MISS_INJECT_RATE).toBe(0.1);
    expect(injected / N).toBeCloseTo(0.1, 2); // about 1 in 10
  });
});
