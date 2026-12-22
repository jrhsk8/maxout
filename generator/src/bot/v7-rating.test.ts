/** Checks the offline v7 rating curve's pure math. */

import { describe, expect, it } from 'vitest';

import { ratingLevel, v7RatingFromMedian } from './v7-rating.js';

describe('v7RatingFromMedian', () => {
  it('clamps every median at or below the first anchor to the floor rating', () => {
    // Nothing goes under 250.
    expect(v7RatingFromMedian(0, 18)).toBe(250);
    expect(v7RatingFromMedian(1000, 18)).toBe(250);
    expect(v7RatingFromMedian(2000, 18)).toBe(250);
  });

  it('returns the anchor rating exactly when a median lands on an anchor', () => {
    expect(v7RatingFromMedian(10_000, 18)).toBe(330);
    expect(v7RatingFromMedian(90_000, 18)).toBe(575);
  });

  it('interpolates linearly between two anchors', () => {
    // Halfway from [2000, 250] to [10000, 330] is 290.
    expect(v7RatingFromMedian(6000, 18)).toBe(290);
    // 65000 sits halfway from [40000, 450] to [90000, 575]: round(512.5) = 513.
    expect(v7RatingFromMedian(65_000, 18)).toBe(513);
  });

  it('extends past the top anchor with the gentle 25-per-100k tail', () => {
    // Top anchor is [1_550_000, 2880]; each 100k of median past it adds 25.
    expect(v7RatingFromMedian(1_650_000, 18)).toBe(2905);
    expect(v7RatingFromMedian(1_750_000, 18)).toBe(2930);
  });

  it('rates a lower home level up to its 18-start equivalent before the lookup', () => {
    expect(v7RatingFromMedian(100_000, 9)).toBe(750);
    expect(v7RatingFromMedian(100_000, 9)).toBe(v7RatingFromMedian(190_000, 18));
  });
});

describe('ratingLevel', () => {
  it('rates any bot that can reach level 15+ on 18 starts', () => {
    expect(ratingLevel([18])).toBe(18);
    expect(ratingLevel([15])).toBe(18);
    expect(ratingLevel([12, 16])).toBe(18);
  });

  it('rates a true beginner at its own home level', () => {
    expect(ratingLevel([14])).toBe(14);
    expect(ratingLevel([9])).toBe(9);
  });

  it('ignores home levels above 18 when picking the rated level', () => {
    expect(ratingLevel([12, 29])).toBe(12);
    expect(ratingLevel([9, 19])).toBe(9);
    expect(ratingLevel([18, 29])).toBe(18);
  });
});
