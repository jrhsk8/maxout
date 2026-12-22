/**
 * Checks the console readiness checklist: the four-step setup state machine that decides when the
 * Console view shows its green Ready banner.
 */

import { describe, expect, it } from 'vitest';

import type { FullCalibration } from './calibration.js';
import type { FrameReading } from './read-frame.js';
import {
  createReadinessTracker,
  LINE_PROOF_STABLE_READINGS,
  type ReadinessObservation,
  type ReadinessSnapshot,
} from './readiness.js';

const CAL: FullCalibration = {
  board: { x: 32, y: 16, w: 160, h: 320 },
  next: { x: 224, y: 96, w: 64, h: 32 },
  threshold: 60,
  score: { x: 224, y: 32, w: 96, h: 16 },
  lines: { x: 224, y: 8, w: 48, h: 16 },
};

const CAL_NO_DIGITS: FullCalibration = {
  board: CAL.board,
  next: CAL.next,
  threshold: CAL.threshold,
};

function reading(over: Partial<FrameReading> = {}): FrameReading {
  return {
    quality: { readable: true, reason: 'ok' },
    board: new Uint8Array(200),
    next: 'T',
    digits: { score: 0, lines: 0, level: 18 },
    ...over,
  };
}

function observation(over: Partial<ReadinessObservation> = {}): ReadinessObservation {
  return {
    sourceActive: true,
    frameAlive: true,
    calibration: CAL,
    reading: reading(),
    ...over,
  };
}

function observeStableLines(
  tracker: ReturnType<typeof createReadinessTracker>,
  lines: number,
  over: Partial<FrameReading> = {},
): ReadinessSnapshot {
  let snapshot = tracker.status();
  for (let i = 0; i < LINE_PROOF_STABLE_READINGS; i++) {
    snapshot = tracker.observe(
      observation({ reading: reading({ digits: { score: 0, lines, level: 18 }, ...over }) }),
    );
  }
  return snapshot;
}

describe('createReadinessTracker', () => {
  it('walks the full setup to Ready: connect, calibrate, read digits, clear a line', () => {
    const tracker = createReadinessTracker();

    let s = tracker.observe(
      observation({ sourceActive: false, frameAlive: false, calibration: null, reading: null }),
    );
    expect(s.video.status).toBe('pending');
    expect(s.calibration.status).toBe('pending');
    expect(s.digits.status).toBe('pending');
    expect(s.lineProof.status).toBe('pending');
    expect(s.ready).toBe(false);

    s = tracker.observe(observation({ calibration: null, reading: null }));
    expect(s.video.status).toBe('passed');
    expect(s.calibration.status).toBe('pending');
    expect(s.calibration.hint).toMatch(/click an empty part of the board/i);

    s = observeStableLines(tracker, 0);
    expect(s.video.status).toBe('passed');
    expect(s.calibration.status).toBe('passed');
    expect(s.digits.status).toBe('passed');
    expect(s.lineProof.status).toBe('in-progress');
    expect(s.lineProof.hint).toMatch(/clear/i);
    expect(s.ready).toBe(false);

    // The lines counter ticks 0 -> 1 with a coherent board read: proof passes.
    s = observeStableLines(tracker, 1);
    expect(s.lineProof.status).toBe('passed');
    expect(s.ready).toBe(true);
  });

  it('a calibration without digit strips fails the digits item (duel-gate parity)', () => {
    const tracker = createReadinessTracker();
    const s = tracker.observe(
      observation({
        calibration: CAL_NO_DIGITS,
        reading: reading({ digits: { score: null, lines: null, level: null } }),
      }),
    );
    expect(s.calibration.status).toBe('passed');
    expect(s.digits.status).toBe('failed');
    expect(s.digits.hint).toMatch(/recalibrate|whole game screen/i);
    expect(s.ready).toBe(false);
  });

  it('unparseable digits on a strip-calibrated capture stay in-progress instead of failing', () => {
    const tracker = createReadinessTracker();
    const s = tracker.observe(
      observation({ reading: reading({ digits: { score: null, lines: null, level: null } }) }),
    );
    expect(s.digits.status).toBe('in-progress');
  });

  it('a dead signal fails the video item', () => {
    const tracker = createReadinessTracker();
    const s = tracker.observe(
      observation({
        reading: reading({
          quality: { readable: false, reason: 'no-signal' },
          board: null,
          next: null,
          digits: null,
        }),
      }),
    );
    expect(s.video.status).toBe('failed');
    expect(s.video.hint).toMatch(/no video/i);
    expect(s.ready).toBe(false);
  });

  it('a contrast-free read fails video with a calibration-drift hint', () => {
    const tracker = createReadinessTracker();
    const s = tracker.observe(
      observation({
        reading: reading({
          quality: { readable: false, reason: 'no-contrast' },
          board: null,
          next: null,
          digits: null,
        }),
      }),
    );
    expect(s.video.status).toBe('failed');
    expect(s.video.hint).toMatch(/recalibrate/i);
  });

  it('a single-frame lines flicker does not pass the proof', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    // One misread frame claims lines=1, then the counter reads 0 again.
    tracker.observe(
      observation({ reading: reading({ digits: { score: 0, lines: 1, level: 18 } }) }),
    );
    const s = observeStableLines(tracker, 0);
    expect(s.lineProof.status).toBe('in-progress');
    expect(s.ready).toBe(false);
  });

  it('a lines jump bigger than a tetris re-baselines instead of passing', () => {
    // Setting up in one game and going back to an older one makes the lines jump.
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    let s = observeStableLines(tracker, 40);
    expect(s.lineProof.status).toBe('in-progress');
    s = observeStableLines(tracker, 41);
    expect(s.lineProof.status).toBe('passed');
  });

  it('a lines decrease re-baselines (new game), and the next clear passes', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 7);
    observeStableLines(tracker, 0);
    const s = observeStableLines(tracker, 2);
    expect(s.lineProof.status).toBe('passed');
  });

  it('the clear only counts when the board read stays coherent through it', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    let s = observeStableLines(tracker, 1, { board: null });
    expect(s.lineProof.status).toBe('in-progress');
    s = observeStableLines(tracker, 2);
    expect(s.lineProof.status).toBe('passed');
  });

  it('digits and the proof stay passed across transient unreadable frames', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    observeStableLines(tracker, 1);
    const s = tracker.observe(
      observation({ reading: reading({ digits: { score: null, lines: null, level: null } }) }),
    );
    expect(s.digits.status).toBe('passed');
    expect(s.lineProof.status).toBe('passed');
    expect(s.ready).toBe(true);
  });

  it('recalibrating resets the line-clear proof', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    observeStableLines(tracker, 1);
    expect(tracker.status().ready).toBe(true);
    // A new calibration object means the regions changed: the end-to-end proof must be re-earned.
    const recal: FullCalibration = { ...CAL };
    const s = tracker.observe(observation({ calibration: recal, reading: reading() }));
    expect(s.lineProof.status).not.toBe('passed');
    expect(s.ready).toBe(false);
  });

  it('losing the signal drops Ready (the banner reflects the present)', () => {
    const tracker = createReadinessTracker();
    observeStableLines(tracker, 0);
    observeStableLines(tracker, 1);
    expect(tracker.status().ready).toBe(true);
    const s = tracker.observe(
      observation({ sourceActive: false, frameAlive: false, reading: null }),
    );
    expect(s.video.status).toBe('pending');
    expect(s.ready).toBe(false);
  });
});
