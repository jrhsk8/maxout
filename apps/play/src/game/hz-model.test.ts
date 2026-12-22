/**
 * Checks the native hz tracker against Gym's measurement rules as Gym does them.
 */

import { describe, expect, it } from 'vitest';

import { BUTTON } from '@trainer/game';

import { createHzTracker, type HzReadout } from './hz-model.js';

/** Drives the tracker with a press pattern: one entry per frame, 0 = no buttons. */
function drive(
  tracker = createHzTracker(),
  frames: Array<{ b?: number; control?: boolean; spawn?: number }>,
): HzReadout {
  let last: HzReadout | null = null;
  for (const f of frames) {
    last = tracker.frame(f.b ?? 0, f.control ?? true, f.spawn ?? 1);
  }
  return last!;
}

function taps(button: number, count: number, period: number): Array<{ b: number }> {
  const out: Array<{ b: number }> = [];
  for (let i = 0; i < count; i++) {
    out.push({ b: button });
    for (let k = 1; k < period; k++) out.push({ b: 0 });
  }
  return out;
}

describe('hz tracker: Gym measurement laws', () => {
  it('computes the NN.NN readout from taps and frames (10hz at 6-frame spacing)', () => {
    const out = drive(undefined, taps(BUTTON.RIGHT, 3, 6));
    // 60.098 x (3 - 1) / 12 frames spanned.
    expect(out.hz).toBeCloseTo(10.016, 2);
    expect(out.tap).toBe(3);
    expect(out.dir).toBe('right');
  });

  it("a PAL tracker computes the readout on Gym's own PAL constant", () => {
    // Same 3 taps at 6-frame spacing.
    const out = drive(createHzTracker('pal'), taps(BUTTON.RIGHT, 3, 6));
    expect(out.hz).toBeCloseTo(8.334, 2);
  });

  it('latches the readout across sequences until the next 2-tap burst lands', () => {
    const tracker = createHzTracker();
    drive(tracker, taps(BUTTON.RIGHT, 3, 6));
    const idle = Array.from({ length: 40 }, () => ({ b: 0 }));
    const afterLone = drive(tracker, [...idle, { b: BUTTON.LEFT }]);
    expect(afterLone.hz).toBeCloseTo(10.016, 2);
    expect(afterLone.tap).toBe(1);
    expect(afterLone.dir).toBe('left');
    const afterBurst = drive(tracker, [{ b: 0 }, { b: 0 }, { b: 0 }, { b: BUTTON.LEFT }]);
    expect(afterBurst.hz).toBeCloseTo(15.02, 2);
  });

  it('breaks the sequence on a direction change', () => {
    const tracker = createHzTracker();
    drive(tracker, taps(BUTTON.RIGHT, 2, 5));
    const out = drive(tracker, [{ b: 0 }, { b: BUTTON.LEFT }]);
    expect(out.tap).toBe(1);
  });

  it('breaks the sequence at a 16-frame gap but not at 15', () => {
    const at15 = drive(undefined, [
      { b: BUTTON.RIGHT },
      ...Array.from({ length: 14 }, () => ({ b: 0 })),
      { b: BUTTON.RIGHT },
    ]);
    expect(at15.tap).toBe(2);
    const at16 = drive(undefined, [
      { b: BUTTON.RIGHT },
      ...Array.from({ length: 15 }, () => ({ b: 0 })),
      { b: BUTTON.RIGHT },
    ]);
    expect(at16.tap).toBe(1);
  });

  it('wraps the 16th tap into a fresh sequence measuring anew', () => {
    const out = drive(undefined, taps(BUTTON.RIGHT, 16, 4));
    expect(out.tap).toBe(1);
  });

  it('counts Left+Right on the same frame as nothing', () => {
    const out = drive(undefined, [{ b: BUTTON.LEFT | BUTTON.RIGHT }, { b: 0 }]);
    expect(out.tap).toBe(0);
    expect(out.dir).toBeNull();
  });

  it('resets TAP and DLY at every spawn while the readout persists', () => {
    const tracker = createHzTracker();
    drive(
      tracker,
      taps(BUTTON.RIGHT, 3, 6).map((f) => ({ ...f, spawn: 1 })),
    );
    const out = drive(tracker, [{ b: 0, spawn: 2 }]);
    expect(out.tap).toBe(0);
    expect(out.hz).toBeCloseTo(10.016, 2);
    expect(out.dly).toBe(0);
  });

  it('splits a burst that spans a lock instead of stretching it', () => {
    const tracker = createHzTracker();
    drive(tracker, taps(BUTTON.RIGHT, 2, 5));
    drive(
      tracker,
      Array.from({ length: 20 }, () => ({ b: 0, control: false })),
    );
    const out = drive(tracker, [
      { b: BUTTON.RIGHT, spawn: 2 },
      { b: 0, spawn: 2 },
      { b: 0, spawn: 2 },
      { b: 0, spawn: 2 },
      { b: BUTTON.RIGHT, spawn: 2 },
    ]);
    expect(out.tap).toBe(2);
    // The new burst's rate comes from its own 4-frame span only.
    expect(out.hz).toBeCloseTo(15.02, 2);
  });

  it('counts DLY up live, freezes it at the first tap, and caps at 15', () => {
    const tracker = createHzTracker();
    const live = drive(tracker, [{ b: 0 }, { b: 0 }, { b: 0 }]);
    expect(live.dly).toBe(2);
    const frozen = drive(tracker, [{ b: BUTTON.LEFT }, { b: 0 }, { b: 0 }]);
    expect(frozen.dly).toBe(3);
    const capped = drive(
      createHzTracker(),
      Array.from({ length: 40 }, () => ({ b: 0 })),
    );
    expect(capped.dly).toBe(15);
  });

  it('reads a press in the entry-delay tail as a negative DLY first tap', () => {
    const tracker = createHzTracker();
    const out = drive(tracker, [
      { b: 0, control: false },
      { b: BUTTON.RIGHT, control: false },
      { b: 0, control: false },
      { b: 0, control: false },
      { b: 0, control: true, spawn: 2 },
    ]);
    expect(out.dly).toBe(-2);
    expect(out.tap).toBe(1);
  });

  it('ignores presses four or more frames before control starts', () => {
    const tracker = createHzTracker();
    const out = drive(tracker, [
      { b: BUTTON.RIGHT, control: false },
      { b: 0, control: false },
      { b: 0, control: false },
      { b: 0, control: false },
      { b: 0, control: false },
      { b: 0, control: true, spawn: 2 },
    ]);
    expect(out.tap).toBe(0);
    expect(out.dly).toBe(0);
  });

  it('reports every held button for the input-display sprites', () => {
    const out = drive(undefined, [{ b: BUTTON.LEFT | BUTTON.DOWN | BUTTON.A }]);
    expect(out.held).toEqual({
      left: true,
      right: false,
      down: true,
      up: false,
      a: true,
      b: false,
      start: false,
      select: false,
    });
  });
});
