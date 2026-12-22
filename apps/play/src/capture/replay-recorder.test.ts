/**
 * Checks the lean replay recorder: it accumulates the deduped board/next/counter stream from live
 * OCR readings during a captured game.
 */

import { describe, expect, it } from 'vitest';

import { createReplayRecorder, type ReplayReading } from './replay-recorder.js';

/** A 200-cell color board with the given cells set to color group `g`. */
function board(cells: number[], g = 1): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = g;
  return b;
}

function reading(over: Partial<ReplayReading> = {}): ReplayReading {
  return { readable: true, board: board([190]), next: 'I', score: 0, lines: 0, level: 9, ...over };
}

describe('createReplayRecorder', () => {
  it('dedups consecutive identical boards to a single frame', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    for (let t = 0; t < 10; t++) rec.observe(reading(), t);
    expect(rec.stream().frames).toHaveLength(1);
    expect(rec.stream().startLevel).toBe(9);
  });

  it('emits a new frame when the board changes, keeping the timeline in order', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    rec.observe(reading({ board: board([190]) }), 0);
    rec.observe(reading({ board: board([190, 191]) }), 5);
    rec.observe(reading({ board: board([190, 191, 192]) }), 9);
    const frames = rec.stream().frames;
    expect(frames).toHaveLength(3);
    expect(frames.map((f) => f.t)).toEqual([0, 5, 9]);
  });

  it('records the score/lines/level as read at a frame, and null when unreadable', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    rec.observe(reading({ board: board([190]), score: 40, lines: 0, level: 9 }), 0);
    rec.observe(reading({ board: board([180, 190]), score: null, lines: 1, level: null }), 5);
    const frames = rec.stream().frames;
    expect(frames[0].score).toBe(40);
    expect(frames[1].score).toBeNull();
    expect(frames[1].lines).toBe(1);
    expect(frames[1].level).toBeNull();
  });

  it('debounces the next box: a one-frame flicker never becomes the trusted next', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    rec.observe(reading({ board: board([190]), next: 'I' }), 0);
    rec.observe(reading({ board: board([190, 100]), next: 'I' }), 1);
    rec.observe(reading({ board: board([190, 101]), next: 'I' }), 2);
    rec.observe(reading({ board: board([190, 102]), next: 'Z' }), 3);
    rec.observe(reading({ board: board([190, 103]), next: 'T' }), 4);
    rec.observe(reading({ board: board([190, 104]), next: 'T' }), 5);
    rec.observe(reading({ board: board([190, 105]), next: 'T' }), 6);
    const nexts = rec.stream().frames.map((f) => f.next);
    expect(nexts).not.toContain('Z');
    expect(nexts[0]).toBeNull();
    expect(nexts).toContain('I');
    expect(nexts[nexts.length - 1]).toBe('T');
  });

  it('ignores unreadable frames (no board): they add nothing', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    rec.observe(reading({ board: board([190]) }), 0);
    rec.observe(
      { readable: false, board: null, next: null, score: null, lines: null, level: null },
      1,
    );
    rec.observe(
      { readable: false, board: null, next: null, score: null, lines: null, level: null },
      2,
    );
    rec.observe(reading({ board: board([190, 191]) }), 3);
    expect(rec.stream().frames).toHaveLength(2);
  });

  it('keeps the captured prefix when observing continues after a re-created reference is avoided', () => {
    const rec = createReplayRecorder({ startLevel: 9 });
    rec.observe(reading({ board: board([190]) }), 0);
    rec.observe(reading({ board: board([190, 191]) }), 5);
    const before = rec.stream().frames.length;
    rec.observe(reading({ board: board([190, 191, 192]) }), 9);
    expect(rec.stream().frames.length).toBe(before + 1);
  });
});
