/** Checks the capture recorder's live self-view. */

import { describe, expect, it } from 'vitest';

import { unpackBoard } from '../capture/index.js';
import {
  type CaptureDuelReading,
  createCaptureRecorder,
  EVENT_INTERVAL_MS,
} from './capture-duel.js';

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

function boardWith(cells: number[]): Uint8Array {
  const board = new Uint8Array(200);
  for (const i of cells) board[i] = 1;
  return board;
}

describe('CaptureRecorder.live()', () => {
  it('is null before a game begins', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity });
    expect(recorder.live()).toBeNull();
    // A mid-game board with nonzero counters never starts a non-resume game.
    recorder.observe(reading({ board: boardWith([190, 191]), score: 500, lines: 3 }), 0);
    expect(recorder.live()).toBeNull();
  });

  it('tracks every reading between stream events', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: boardWith([190]) }), 0);
    const eventsAfterFirst = recorder.events().length;
    recorder.observe(reading({ board: boardWith([191]) }), 66);
    recorder.observe(reading({ board: boardWith([192]), score: 40 }), 132);
    expect(recorder.events().length).toBe(eventsAfterFirst);
    const live = recorder.live();
    expect(live).not.toBeNull();
    expect(unpackBoard(live!.board)[192]).toBe(1);
    expect(unpackBoard(live!.board)[191]).toBe(0);
    expect(live!.score).toBe(40);
    recorder.observe(reading({ board: boardWith([193]), score: 40 }), EVENT_INTERVAL_MS + 66);
    expect(recorder.events().length).toBe(eventsAfterFirst + 1);
  });

  it('freezes on the finals once the game ends', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ score: 1200, lines: 4 }), 0);
    const curtain = reading({
      board: boardWith(Array.from({ length: 200 }, (_, i) => i)),
      score: 1200,
      lines: 4,
    });
    for (let i = 0; i < 3; i++) recorder.observe(curtain, 100 + i * 66);
    expect(recorder.claim()).not.toBeNull();
    const finals = recorder.live();
    expect(finals?.score).toBe(1200);
    recorder.observe(reading({ board: boardWith([5]), score: 0, lines: 0 }), 2000);
    expect(recorder.live()).toEqual(finals);
  });
});

describe('capture recorder counter rollover', () => {
  const stack = () => boardWith(Array.from({ length: 60 }, (_, i) => 140 + i));

  it('carries a sustained score rollover past 999,999 instead of ending the game', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 999_900, lines: 220 }), 0);
    for (let i = 1; i <= 5; i++) {
      recorder.observe(reading({ board: stack(), score: 50 + i, lines: 220 }), i * 66);
    }
    expect(recorder.claim()).toBeNull();
    expect(recorder.live()!.score).toBe(1_000_055);
  });

  it('sizes the carry from the drop: the Gym Classic 1.6M wrap books 1.6M', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 1_599_980, lines: 300 }), 0);
    for (let i = 1; i <= 5; i++) {
      recorder.observe(reading({ board: stack(), score: 40 + i, lines: 300 }), i * 66);
    }
    expect(recorder.claim()).toBeNull();
    expect(recorder.live()!.score).toBe(1_600_045);
  });

  it('one garbled low read never wraps or ends anything', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 999_900, lines: 220 }), 0);
    recorder.observe(reading({ board: stack(), score: 12, lines: 220 }), 66);
    recorder.observe(reading({ board: stack(), score: 999_910, lines: 220 }), 132);
    expect(recorder.claim()).toBeNull();
    expect(recorder.live()!.score).toBe(999_910);
  });

  it('continues the score from observed clears once the stock display pins', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 999_000, lines: 128 }), 0);
    recorder.observe(reading({ board: stack(), score: 999_999, lines: 130 }), 66);
    expect(recorder.live()!.score).toBe(1_001_000);
    // A tetris while pinned: + 1200 x (19+1) = 24,000.
    recorder.observe(reading({ board: stack(), score: 999_999, lines: 134 }), 132);
    expect(recorder.live()!.score).toBe(1_025_000);
    // Pinned reads without lines movement add nothing.
    recorder.observe(reading({ board: stack(), score: 999_999, lines: 134 }), 198);
    expect(recorder.live()!.score).toBe(1_025_000);
    const curtain = reading({
      board: boardWith(Array.from({ length: 200 }, (_, i) => i)),
      score: 999_999,
      lines: 134,
    });
    for (let i = 0; i < 3; i++) recorder.observe(curtain, 264 + i * 66);
    expect(recorder.claim()!.score).toBe(1_025_000);
    expect(recorder.claim()!.lines).toBe(134);
  });

  it('lines movement below the pin never invents score', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 500_000, lines: 128 }), 0);
    recorder.observe(reading({ board: stack(), score: 500_000, lines: 130 }), 66);
    expect(recorder.live()!.score).toBe(500_000);
  });

  it('a true console reset still ends the game with the pre-reset finals', () => {
    const recorder = createCaptureRecorder({ startLevel: 18, capLevel: Infinity, resume: true });
    recorder.observe(reading({ board: stack(), score: 50_000, lines: 40 }), 0);
    for (let i = 1; i <= 4; i++) {
      recorder.observe(reading({ board: new Uint8Array(200), score: 0, lines: 0 }), i * 66);
    }
    expect(recorder.claim()).not.toBeNull();
    expect(recorder.claim()!.score).toBe(50_000);
    expect(recorder.claim()!.lines).toBe(40);
  });
});
