/** Checks that a board region that's slightly off still gets read, and gets fixed. */

import { describe, expect, it } from 'vitest';

import { paletteForLevel } from '../board/nes.js';
import { createAlignmentGuard } from './alignment.js';
import {
  createCaptureRecorder,
  decodeRecording,
  encodeRecording,
  replayRecording,
} from './capture-record.js';
import { readBoardCells } from './ocr.js';
import { blankFrame, boardFrame, renderCellRgb, TEST_CAL } from './synthetic-frame.js';

/** The level-18 dark fill at 60% brightness: a dim chain's J/S cell. */
function dimBlue(): [number, number, number] {
  const hex = paletteForLevel(18)[3];
  const scale = 0.6;
  return [
    Math.round(parseInt(hex.slice(1, 3), 16) * scale),
    Math.round(parseInt(hex.slice(3, 5), 16) * scale),
    Math.round(parseInt(hex.slice(5, 7), 16) * scale),
  ];
}

function grazedCal(dx: number) {
  return { ...TEST_CAL, board: { ...TEST_CAL.board, x: TEST_CAL.board.x + dx } };
}

describe('edge-column rescue read', () => {
  it('reads a dim dark cell in column 0 through a leftward board-region graze', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 0, 19, dimBlue());
    // Half a cell off, so the center check lands on the edge of the block and the corner check
    // misses the board.
    const cells = readBoardCells(frame, grazedCal(-8), 18);
    expect(cells[190]).toBe(3);
  });

  it('reads a dim dark cell in column 9 through a rightward graze', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 9, 19, dimBlue());
    const cells = readBoardCells(frame, grazedCal(7), 18);
    expect(cells[199]).toBe(3);
  });

  it('never phantom-fills an aligned empty column 0 from a filled neighbor', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 1, 19, dimBlue());
    const cells = readBoardCells(frame, TEST_CAL, 18);
    expect(cells[190]).toBe(0);
    expect(cells[191]).not.toBe(0);
  });

  it('keeps a grazed empty column 0 empty (the rescue lands on background)', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 1, 19, dimBlue());
    const cells = readBoardCells(frame, grazedCal(-8), 18);
    expect(cells[190]).toBe(0);
  });

  it('reads interior cells the same as before (no rescue outside the edges)', () => {
    const frame = blankFrame();
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 4, 19, dimBlue());
    const cells = readBoardCells(frame, grazedCal(-7), 18);
    expect(cells[194]).toBe(3);
  });
});

describe('alignment guard: clear-rule proof and auto re-lock', () => {
  const WHITE: [number, number, number] = [252, 252, 252];

  /** A frame whose given rows are filled bright in columns 1-9 and dim-dark in column 0. */
  function stackFrame(rows: number[]): ReturnType<typeof boardFrame> {
    const frame = boardFrame(new Uint8Array(200));
    for (const row of rows) {
      renderCellRgb(frame, TEST_CAL.board, 10, 20, 0, row, dimBlue());
      for (let col = 1; col < 10; col++) {
        renderCellRgb(frame, TEST_CAL.board, 10, 20, col, row, WHITE);
      }
    }
    return frame;
  }

  function tick(
    guard: ReturnType<typeof createAlignmentGuard>,
    frame: ReturnType<typeof boardFrame>,
    lines: number,
    t: number,
  ): void {
    const cal = { ...TEST_CAL, board: guard.board() };
    const board = readBoardCells(frame, cal, 18);
    guard.observe(frame, { board, lines, level: 18, t });
  }

  it('proves a harsh graze from vanished clears and re-locks onto the field', () => {
    // This far off, the first column can't be seen at all.
    const grazed = { ...TEST_CAL.board, x: TEST_CAL.board.x - 12 };
    const guard = createAlignmentGuard(grazed);
    let t = 0;
    let lines = 0;
    for (let round = 0; round < 2; round++) {
      const stacked = stackFrame([18, 19]);
      for (let i = 0; i < 45; i++) {
        t += 60;
        tick(guard, stacked, lines, t);
      }
      lines++;
      t += 60;
      tick(guard, stackFrame([19]), lines, t);
    }
    const searching = stackFrame([18, 19]);
    for (let i = 0; i < 45; i++) {
      t += 60;
      tick(guard, searching, lines, t);
    }
    expect(guard.relocked()).toBe(true);
    expect(guard.board().x).toBeGreaterThan(grazed.x);
    const cells = readBoardCells(searching, { ...TEST_CAL, board: guard.board() }, 18);
    expect(cells[180]).toBe(3);
  });

  it('never re-locks on honest play with an aligned region', () => {
    const guard = createAlignmentGuard(TEST_CAL.board);
    let t = 0;
    let lines = 0;
    for (let round = 0; round < 4; round++) {
      const stacked = stackFrame([18, 19]);
      for (let i = 0; i < 45; i++) {
        t += 60;
        tick(guard, stacked, lines, t);
      }
      lines++;
      t += 60;
      tick(guard, stackFrame([19]), lines, t);
    }
    expect(guard.relocked()).toBe(false);
    expect(guard.board()).toEqual(TEST_CAL.board);
  });
});

describe('debug recordings carry the rescue pixels', () => {
  it('a grazed dark cell read live survives replay bit-identically', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 0, 19, dimBlue());
    const cal = grazedCal(-8);
    const recorder = createCaptureRecorder(cal, { level: 18 });
    recorder.observe(frame, 0);
    const rec = decodeRecording(encodeRecording(recorder.recording()));
    expect(rec).not.toBeNull();
    const replayed = replayRecording(rec!);
    expect(replayed[0].baseline.board?.[190]).toBe(3);
    expect(replayed[0].reading.board?.[190]).toBe(3);
  });

  it('a recording from before the rescue pixels replays with its old verdict', () => {
    const frame = boardFrame(new Uint8Array(200));
    renderCellRgb(frame, TEST_CAL.board, 10, 20, 0, 19, dimBlue());
    const recorder = createCaptureRecorder(grazedCal(-8), { level: 18 });
    recorder.observe(frame, 0);
    const old = JSON.parse(encodeRecording(recorder.recording())) as {
      frames: Array<Record<string, unknown>>;
    };
    for (const f of old.frames) delete f.rescue;
    const rec = decodeRecording(JSON.stringify(old));
    expect(rec).not.toBeNull();
    expect(replayRecording(rec!)[0].reading.board?.[190]).toBe(0);
  });
});
