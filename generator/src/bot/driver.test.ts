/** Checks the calibration instrument's pure math. */

import { describe, expect, it } from 'vitest';

import { median, segmentStats } from './driver.js';
import type { GhostGame } from './pilot.js';

const INERT_STATS: GhostGame['stats'] = {
  pieces: 0,
  errors: 0,
  secondGuesses: 0,
  tucksAttempted: 0,
  tucksDeclined: 0,
  tetrises: 0,
  burns: 0,
  lastBoard: null,
  holesBy: {},
  pre19: {
    clears: [0, 0, 0, 0, 0],
    crossing: 0,
    ptSeen: 0,
    ptOverridden: 0,
    ptDowngraded: 0,
    ptNoClean: 0,
    ptDeclinedGaps: [],
    holePieces: 0,
    holeTakes: 0,
    holeDodges: 0,
    digBurnLines: 0,
    overshoot: 0,
  },
};

/** A finished game carrying only the fields segmentStats reads; the rest inert. */
function game(over: Partial<GhostGame>): GhostGame {
  return {
    seed: 'AAAA01',
    startLevel: 18,
    personaKey: 'test',
    inputs: [],
    finalScore: 0,
    lines: 0,
    level: 18,
    frames: 0,
    endReason: 'topout',
    scoreAt19: null,
    scoreAt29: null,
    scoreAt38: null,
    linesAt39: null,
    stats: INERT_STATS,
    ...over,
  };
}

describe('median', () => {
  it('takes the middle of an odd list and rounds the mean of the two middles on even', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(3); // round((2 + 3) / 2) = round(2.5) = 3
    expect(median([10])).toBe(10);
    expect(median([1, 2])).toBe(2); // round(1.5) = 2
  });
});

describe('segmentStats', () => {
  it('measures each segment only over the games that reached that milestone', () => {
    const runs = [
      game({
        scoreAt19: 400000,
        scoreAt29: 600000,
        finalScore: 700000,
        lines: 230,
        linesAt39: 210,
      }),
      game({
        scoreAt19: 500000,
        scoreAt29: 650000,
        finalScore: 720000,
        lines: 250,
        linesAt39: 230,
      }),
      game({ finalScore: 120000, lines: 90 }), // died before the 19 transition
    ];
    const s = segmentStats(runs);
    expect(s.m19t).toBe(median([400000, 500000]));
    expect(s.post).toBe(median([600000 - 400000, 650000 - 500000]));
    expect(s.pp).toBe(median([700000 - 600000, 720000 - 650000]));
    expect(s.pct19).toBe(67); // round(2/3 * 100)
    expect(s.pct29).toBe(67);
    expect(s.pct38).toBe(0);
    expect(s.past39max).toBe(20); // max(230 - 210, 250 - 230)
  });

  it('falls the post segment back to the final score when a game topped out before 29', () => {
    // scoreAt29 null: the 19->29 segment measures finalScore - scoreAt19 instead.
    const runs = [game({ scoreAt19: 300000, scoreAt29: null, finalScore: 480000, lines: 180 })];
    expect(segmentStats(runs).post).toBe(180000);
    expect(segmentStats(runs).pp).toBe(0); // no game reached 29, so the 29+ segment is empty
  });

  it('is all zeros for an empty batch', () => {
    expect(segmentStats([])).toEqual({
      m19t: 0,
      post: 0,
      pp: 0,
      pct19: 0,
      pct29: 0,
      pct38: 0,
      past39max: 0,
    });
  });
});
