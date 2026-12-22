/** Checks the shared true-counter derivation. */

import { describe, expect, it } from 'vitest';

import { type CounterFrame, deriveTrueCounters } from './true-counters.js';

function stack(): Uint8Array {
  const board = new Uint8Array(200);
  for (let i = 140; i < 200; i++) board[i] = 1;
  return board;
}

function frame(partial: Partial<CounterFrame>): CounterFrame {
  return { board: stack(), score: null, lines: null, level: null, ...partial };
}

/** Repeats each reading twice so the stability debounce adopts it. */
function stable(readings: Array<Partial<CounterFrame>>): CounterFrame[] {
  return readings.flatMap((r) => [frame(r), frame(r)]);
}

describe('deriveTrueCounters', () => {
  it('keeps counting past a Gym 000000 rollover', () => {
    const frames = stable([
      { score: 1_599_900, lines: 310 },
      // The Classic display wraps at 1.6M: the strip reads near zero while the stacked board plays
      // on.
      { score: 50, lines: 310 },
      { score: 2_150, lines: 312 },
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(score[score.length - 1]).toBe(1_602_150);
    for (let i = 1; i < score.length; i++) expect(score[i]).toBeGreaterThanOrEqual(score[i - 1]);
  });

  it('a console reset (fresh board) starts a new count instead of rolling over', () => {
    const empty = new Uint8Array(200);
    const frames = stable([
      { score: 950_000, lines: 200 },
      { board: empty, score: 0, lines: 0 },
      { board: empty, score: 40, lines: 1 },
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(score[score.length - 1]).toBe(40);
  });

  it('continues the stock score past the pin from observed clears', () => {
    const frames = stable([
      { score: 999_000, lines: 128 },
      { score: 999_999, lines: 130 },
      // A tetris while pinned: 1200 x 20.
      { score: 999_999, lines: 134 },
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(score[3]).toBe(1_001_000);
    expect(score[5]).toBe(1_025_000);
  });

  it('trusts the level strip below 30 and derives from lines at the glitch', () => {
    const frames = stable([
      { score: 100, lines: 120, level: 18 },
      // Stock level 32 (start 18, 265 lines) displays "14": a confident lie.
      { score: 999_999, lines: 265, level: 14 },
    ]);
    const { level } = deriveTrueCounters(frames, 18);
    expect(level[1]).toBe(18);
    expect(level[3]).toBe(32);
  });

  it('never adopts an impossible score jump', () => {
    // On a blurry capture the 8 looks like a B, which adds 300,000 at once with no lines.
    const frames = stable([
      { score: 823_940, lines: 219 },
      ...Array.from({ length: 20 }, () => ({ score: 1_123_940, lines: 219 })),
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(score[score.length - 1]).toBe(823_940);
  });

  it('a sub-wrap score drop on a stacked board is a misread, never a reset', () => {
    const frames = stable([
      { score: 500_000, lines: 219 },
      ...Array.from({ length: 10 }, () => ({ score: 200_000, lines: 219 })),
      { score: 500_040, lines: 219 },
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(Math.min(...score)).toBe(500_000);
    expect(score[score.length - 1]).toBe(500_040);
  });

  it('a real letter crossing still derives: the lines moved to earn it', () => {
    const frames = stable([
      { score: 998_200, lines: 220 },
      { score: 1_031_800, lines: 224 },
    ]);
    const { score } = deriveTrueCounters(frames, 18);
    expect(score[score.length - 1]).toBe(1_031_800);
  });

  it('carries counters through unreadable frames', () => {
    const frames = [
      ...stable([{ score: 5_000, lines: 40, level: 19 }]),
      frame({ score: null, lines: null, level: null }),
      frame({ score: null, lines: null, level: null }),
    ];
    const { score, lines, level } = deriveTrueCounters(frames, 19);
    expect(score[3]).toBe(5_000);
    expect(lines[3]).toBe(40);
    expect(level[3]).toBe(19);
  });
});
