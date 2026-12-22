/** Checks the recorder guards from the first real field failure. */

import { describe, expect, it } from 'vitest';

import { type CaptureDuelReading, createCaptureRecorder } from './capture-duel.js';

function reading(over: Partial<CaptureDuelReading> = {}): CaptureDuelReading {
  return {
    readable: true,
    board: new Uint8Array(200),
    next: 'T',
    score: 0,
    lines: 0,
    ...over,
  };
}

function stack(): Uint8Array {
  const board = new Uint8Array(200);
  for (let row = 12; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      if (!(row === 12 && col > 6)) board[row * 10 + col] = 1;
    }
  }
  return board;
}

describe('impossible score jumps', () => {
  it('never adopts a +300k score read while lines have not moved', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 823_940, lines: 219 }), 0);
    expect(recorder.live()!.score).toBe(823_940);
    // The misread: the leading 8 reads as B, score jumps to 1.12M in 66ms.
    recorder.observe(reading({ board: stack(), score: 1_123_940, lines: 219 }), 66);
    expect(recorder.live()!.score).toBe(823_940);
  });

  it('a PERSISTENT misread never outwaits the guard while lines hold still', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 823_940, lines: 219 }), 0);
    for (let i = 1; i <= 1800; i++) {
      recorder.observe(reading({ board: stack(), score: 1_123_940, lines: 219 }), i * 66);
    }
    expect(recorder.live()!.score).toBe(823_940);
    expect(recorder.claim()).toBeNull();
  });

  it('a real crossing is adopted: the lines moved to earn it', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 998_200, lines: 220 }), 0);
    // A tetris at level 27 pays 33,600: the Gym display crosses into letters.
    recorder.observe(reading({ board: stack(), score: 1_031_800, lines: 224 }), 66);
    expect(recorder.live()!.score).toBe(1_031_800);
  });

  it('score still dribbles up without line movement (pushdown points)', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 500_000, lines: 128 }), 0);
    recorder.observe(reading({ board: stack(), score: 500_012, lines: 128 }), 66);
    expect(recorder.live()!.score).toBe(500_012);
  });
});

describe('reset classification', () => {
  it('a sustained counter drop on a STACKED board never ends the game', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 500_000, lines: 219 }), 0);
    for (let i = 1; i <= 30; i++) {
      recorder.observe(reading({ board: stack(), score: 200_000, lines: 219 }), i * 66);
    }
    expect(recorder.claim()).toBeNull();
    expect(recorder.live()!.score).toBe(500_000);
  });

  it('a true console reset (fresh board, zeroed counters) still ends the game', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 50_000, lines: 40 }), 0);
    for (let i = 1; i <= 4; i++) {
      recorder.observe(reading({ board: new Uint8Array(200), score: 0, lines: 0 }), i * 66);
    }
    expect(recorder.claim()).not.toBeNull();
    expect(recorder.claim()!.score).toBe(50_000);
  });
});

describe('fresh-game begin', () => {
  it('unreadable counters are not zeroed counters: no game begins on nulls', () => {
    const recorder = createCaptureRecorder({ startLevel: 29, capLevel: Infinity });
    // A low stack at the killscreen that's hard to read. It isn't a new game.
    const sparse = new Uint8Array(200);
    for (let col = 0; col < 10; col++) sparse[190 + col] = 1;
    for (let i = 0; i < 10; i++) {
      recorder.observe(reading({ board: sparse, score: null, lines: null }), i * 66);
    }
    expect(recorder.started()).toBe(false);
  });

  it('a real fresh game (zero READS on an empty board) still begins', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity });
    recorder.observe(reading({ board: new Uint8Array(200), score: 0, lines: 0 }), 0);
    expect(recorder.started()).toBe(true);
  });
});
