/** Checks the ASSEMBLED capture pipeline as a unit: frame in, full reading out. */

import { describe, expect, it } from 'vitest';

import type { FullCalibration } from './calibration.js';
import { digitizeFrame, flattenReading } from './read-frame.js';
import { blankFrame, boardFrame, fillRect, TEST_CAL } from './synthetic-frame.js';

const CAL: FullCalibration = TEST_CAL;
const liveFrame = (board: ArrayLike<number>) => boardFrame(board, CAL);

describe('digitizeFrame: the assembled frame to reading pipeline', () => {
  it('reads a live frame end to end: board round-trips, digits report their shape', () => {
    const board = new Uint8Array(200);
    for (let i = 140; i < 200; i++) board[i] = i % 10 === 9 ? 0 : 1;
    const reading = digitizeFrame(liveFrame(board), CAL);
    expect(reading.quality.readable).toBe(true);
    expect([...reading.board!]).toEqual([...board]);
    // No digit strips calibrated: the reading is present, carrying null fields instead of being
    // absent.
    expect(reading.digits).toEqual({ score: null, lines: null, level: null });
  });

  it('a dead feed reads as no-signal with nothing digitized', () => {
    const reading = digitizeFrame(blankFrame(320, 360, 4), CAL);
    expect(reading.quality).toEqual({ readable: false, reason: 'no-signal' });
    expect(reading.board).toBeNull();
    expect(reading.next).toBeNull();
    expect(reading.digits).toBeNull();
  });

  it('the topout curtain (no-contrast) digitizes only under the recorder policy', () => {
    // A bright, flat board region: exactly what the curtain looks like.
    const curtain = blankFrame();
    fillRect(curtain, CAL.board.x, CAL.board.y, CAL.board.w, CAL.board.h, 200);
    const strict = digitizeFrame(curtain, CAL);
    expect(strict.quality.reason).toBe('no-contrast');
    expect(strict.board).toBeNull();

    const recorder = digitizeFrame(curtain, CAL, { throughReasons: ['no-contrast'] });
    expect(recorder.board).not.toBeNull();
    expect([...recorder.board!].every((c) => c === 1)).toBe(true);
  });

  it("no-signal is never read through, whatever the caller's policy", () => {
    const reading = digitizeFrame(blankFrame(320, 360, 4), CAL, {
      throughReasons: ['no-signal', 'no-contrast'],
    });
    expect(reading.board).toBeNull();
  });
});

describe('flattenReading: FrameReading to the recorder reading shape', () => {
  it('carries board/next/score/lines and the passed level from a read frame', () => {
    const board = new Uint8Array(200);
    for (let i = 140; i < 200; i++) board[i] = i % 10 === 9 ? 0 : 1;
    const flat = flattenReading(digitizeFrame(liveFrame(board), CAL), 19);
    expect(flat.readable).toBe(true);
    expect([...flat.board!]).toEqual([...board]);
    expect(flat.level).toBe(19);
    expect(flat.score).toBeNull();
    expect(flat.lines).toBeNull();
  });

  it('defaults level to null, and an unread frame flattens to all nulls', () => {
    const board = new Uint8Array(200);
    board[199] = 1;
    expect(flattenReading(digitizeFrame(liveFrame(board), CAL)).level).toBeNull();
    expect(flattenReading(digitizeFrame(blankFrame(320, 360, 4), CAL))).toEqual({
      readable: false,
      board: null,
      next: null,
      score: null,
      lines: null,
      level: null,
    });
  });
});
