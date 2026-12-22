/**
 * The recording core's defining invariant: a frame recorded, encoded, decoded, and replayed must
 * exactly reproduce the FrameReading the live pipeline (digitizeFrame) produced from the original
 * frame.
 */

import { describe, expect, it } from 'vitest';

import type { FullCalibration } from './calibration.js';
import {
  createCaptureRecorder,
  decodeRecording,
  encodeRecording,
  replayRecording,
} from './capture-record.js';
import { digitizeFrame } from './read-frame.js';
import { blankFrame, boardFrame, fillRect, TEST_CAL } from './synthetic-frame.js';

const CAL: FullCalibration = { ...TEST_CAL };

function sampleBoard(): Uint8Array {
  const b = new Uint8Array(200);
  // A settled T on the floor: row 19 cols 3-5, row 18 col 4.
  b[19 * 10 + 3] = b[19 * 10 + 4] = b[19 * 10 + 5] = 1;
  b[18 * 10 + 4] = 1;
  b[19 * 10 + 0] = b[18 * 10 + 0] = b[17 * 10 + 0] = 1;
  b[19 * 10 + 1] = 1;
  return b;
}

/** Light the next box so classifyNextPieceAt reads a real piece (an O). */
function withNextO(frame: ReturnType<typeof boardFrame>): void {
  const { next } = TEST_CAL;
  for (const [nx, ny] of [
    [8, 0],
    [16, 0],
    [8, 8],
    [16, 8],
  ]) {
    const px = next.x + ((nx + 0.5) / 32) * next.w;
    const py = next.y + ((ny + 0.5) / 16) * next.h;
    fillRect(frame, Math.round(px) - 2, Math.round(py) - 2, 5, 5, 180);
  }
}

describe('capture recording round-trip', () => {
  it('replays each frame to the exact FrameReading the live pipeline produced', () => {
    const frames = [boardFrame(new Uint8Array(200)), boardFrame(sampleBoard())];
    withNextO(frames[1]);

    const recorder = createCaptureRecorder(CAL);
    frames.forEach((frame, i) => recorder.observe(frame, i * 16));

    const replayed = replayRecording(decodeRecording(encodeRecording(recorder.recording()))!);

    expect(replayed).toHaveLength(frames.length);
    frames.forEach((frame, i) => {
      const live = digitizeFrame(frame, CAL);
      expect(replayed[i].reading.quality).toEqual(live.quality);
      expect(replayed[i].reading.next).toEqual(live.next);
      expect(replayed[i].reading.board).toEqual(live.board);
      expect(replayed[i].reading.digits).toEqual(live.digits);
    });
  });

  it('captures the record-time baseline verdict alongside the pixels', () => {
    const frame = boardFrame(sampleBoard());
    const recorder = createCaptureRecorder(CAL);
    recorder.observe(frame, 0);

    const live = digitizeFrame(frame, CAL);
    const baseline = recorder.recording().frames[0].baseline;
    expect(baseline.board).toEqual(live.board);
    expect(baseline.next).toEqual(live.next);
    expect(baseline.quality).toEqual(live.quality);
  });

  it('round-trips digit-strip reads when score/lines are calibrated', () => {
    const cal: FullCalibration = {
      ...TEST_CAL,
      score: { x: 224, y: 40, w: 96, h: 16 },
      lines: { x: 224, y: 8, w: 48, h: 16 },
    };
    const frame = boardFrame(sampleBoard(), TEST_CAL);
    fillRect(frame, 228, 42, 8, 12, 200);
    fillRect(frame, 260, 42, 8, 12, 200);
    fillRect(frame, 228, 10, 8, 12, 200);

    const recorder = createCaptureRecorder(cal);
    recorder.observe(frame, 0);
    const replayed = replayRecording(decodeRecording(encodeRecording(recorder.recording()))!);

    const live = digitizeFrame(frame, cal);
    expect(replayed[0].reading.digits).toEqual(live.digits);
    expect(replayed[0].reading.board).toEqual(live.board);
  });

  it('stores far less than a full frame per record (sparse sampling)', () => {
    const frame = boardFrame(sampleBoard());
    const recorder = createCaptureRecorder(CAL);
    recorder.observe(frame, 0);
    const bytesPerFrame = encodeRecording(recorder.recording()).length;
    const fullFrameBytes = frame.width * frame.height * 3;
    expect(bytesPerFrame).toBeLessThan(fullFrameBytes / 3);
  });

  it('preserves frame timestamps in order', () => {
    const recorder = createCaptureRecorder(CAL);
    [0, 16, 33, 50].forEach((t) => recorder.observe(boardFrame(new Uint8Array(200)), t));
    expect(recorder.recording().frames.map((f) => f.t)).toEqual([0, 16, 33, 50]);
  });

  it('rejects a malformed or wrong-version record', () => {
    expect(decodeRecording('not json')).toBeNull();
    expect(decodeRecording(JSON.stringify({ v: 999, frames: [] }))).toBeNull();
    expect(decodeRecording(JSON.stringify({ v: 1 }))).toBeNull();
  });

  it('rejects a corrupt baseline with null, never throwing', () => {
    const recorder = createCaptureRecorder(CAL);
    recorder.observe(boardFrame(sampleBoard()), 0);
    const encoded = encodeRecording(recorder.recording());

    const badBoard = JSON.parse(encoded);
    badBoard.frames[0].baseline.board = '@@@ not base64';
    expect(decodeRecording(JSON.stringify(badBoard))).toBeNull();

    const badScore = JSON.parse(encoded);
    badScore.frames[0].baseline.score = 'oops';
    expect(decodeRecording(JSON.stringify(badScore))).toBeNull();
  });

  it('round-trips the no-signal rescue path (dark grid, bright board edges)', () => {
    // A pristine-digital frame: dark on the whole-frame grid, so frameQuality must rescue it
    // through the just-outside-the-board probes.
    const frame = blankFrame();
    const { board } = TEST_CAL;
    const mx = board.w * 0.03;
    const my = board.h * 0.015;
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const pts = [
        [board.x + t * board.w, board.y - my],
        [board.x + t * board.w, board.y + board.h + my],
        [board.x - mx, board.y + t * board.h],
        [board.x + board.w + mx, board.y + t * board.h],
      ];
      for (const [x, y] of pts) fillRect(frame, Math.round(x) - 1, Math.round(y) - 1, 3, 3, 200);
    }

    const live = digitizeFrame(frame, CAL);
    expect(live.quality.readable).toBe(true);

    const recorder = createCaptureRecorder(CAL);
    recorder.observe(frame, 0);
    const replayed = replayRecording(decodeRecording(encodeRecording(recorder.recording()))!);
    expect(replayed[0].reading.quality).toEqual(live.quality);
    expect(replayed[0].reading.board).toEqual(live.board);
  });
});
