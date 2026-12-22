/** Checks how hard a new player's rating moves. */

import { describe, expect, it } from 'vitest';

import { SEED_DEVIATION } from '@trainer/data';

import {
  boostedDelta,
  MAX_BOOSTED_DELTA,
  PLACEMENT_BOOST_MAX,
  placementBoost,
  SETTLED_DEVIATION,
} from './glicko.js';

describe('placementBoost', () => {
  it('is strongest for a new player and gone once their rating settles', () => {
    expect(placementBoost(SEED_DEVIATION)).toBe(PLACEMENT_BOOST_MAX);
    expect(placementBoost(SETTLED_DEVIATION)).toBe(1);
    expect(placementBoost(SETTLED_DEVIATION - 50)).toBe(1);
  });

  it('fades as the rating settles', () => {
    const boosts = [350, 300, 250, 200, 150, 110].map(placementBoost);
    expect(boosts).toEqual([...boosts].sort((a, b) => b - a));
  });
});

describe('boostedDelta', () => {
  const at = (rating: number, deviation: number) => ({ rating, deviation, volatility: 0.06 });

  it("triples a new player's move and leaves a settled one alone", () => {
    expect(boostedDelta(at(1500, 350), at(1510, 340))).toEqual({ delta: 30, capped: false });
    expect(boostedDelta(at(1500, 100), at(1510, 99))).toEqual({ delta: 10, capped: false });
  });

  it('caps how far one game can move anyone', () => {
    expect(boostedDelta(at(1500, 350), at(1700, 300))).toEqual({
      delta: MAX_BOOSTED_DELTA,
      capped: true,
    });
    expect(boostedDelta(at(1500, 350), at(1300, 300))).toEqual({
      delta: -MAX_BOOSTED_DELTA,
      capped: true,
    });
  });
});
