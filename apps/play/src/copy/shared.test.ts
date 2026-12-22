/** Checks the copy home's shared helpers: plural and abbreviateScore. */

import { describe, expect, it } from 'vitest';

import { abbreviateScore, formatPuzzleRatingDelta, plural } from './shared.js';

describe('formatPuzzleRatingDelta', () => {
  it('shows hundredths and preserves smaller real movement', () => {
    expect(formatPuzzleRatingDelta(0.375)).toBe('+0.38');
    expect(formatPuzzleRatingDelta(-12)).toBe('-12.00');
    expect(formatPuzzleRatingDelta(0.004)).toBe('+<0.01');
    expect(formatPuzzleRatingDelta(-0.004)).toBe('-<0.01');
    expect(formatPuzzleRatingDelta(0)).toBe('0.00');
  });
});

describe('plural', () => {
  it('picks the singular or plural form by count', () => {
    expect(plural(1, 'game')).toBe('1 game');
    expect(plural(3, 'game')).toBe('3 games');
    expect(plural(0, 'game')).toBe('0 games');
  });

  it('takes an irregular plural form when given one', () => {
    expect(plural(2, 'match', 'matches')).toBe('2 matches');
    expect(plural(1, 'match', 'matches')).toBe('1 match');
  });
});

describe('abbreviateScore', () => {
  it('abbreviates round thousands as K', () => {
    expect(abbreviateScore(100000)).toBe('100K');
    expect(abbreviateScore(600000)).toBe('600K');
    expect(abbreviateScore(1000)).toBe('1K');
  });

  it('abbreviates round millions as M, dropping a trailing .0', () => {
    expect(abbreviateScore(1000000)).toBe('1M');
    expect(abbreviateScore(1400000)).toBe('1.4M');
    expect(abbreviateScore(1500000)).toBe('1.5M');
  });

  it('falls back to plain digits when a value is not a round million short of it, like the NES score ceiling', () => {
    // 999999 is one short of a million.
    expect(abbreviateScore(999999)).toBe('999999');
  });

  it('falls back to plain digits for any other value the rounding would misrepresent', () => {
    // 12.3K would hide 40 points.
    expect(abbreviateScore(12340)).toBe('12340');
    expect(abbreviateScore(123456)).toBe('123456');
  });

  it('abbreviates a delta-sized value cleanly when it does land on a round tenth', () => {
    expect(abbreviateScore(12300)).toBe('12.3K');
    expect(abbreviateScore(5000)).toBe('5K');
  });

  it('leaves small values under a thousand as plain digits', () => {
    expect(abbreviateScore(0)).toBe('0');
    expect(abbreviateScore(340)).toBe('340');
    expect(abbreviateScore(999)).toBe('999');
  });

  it('keeps the sign on a negative value', () => {
    expect(abbreviateScore(-1400000)).toBe('-1.4M');
    expect(abbreviateScore(-500)).toBe('-500');
  });
});
