/** Checks the capture OCR stages on synthetic frames. */

import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';
import { gymPieceSequence } from '@trainer/game';

import { paletteForLevel } from '../board/index.js';
import type { StorageLike } from '../game/solo-pbs.js';
import { loadCalibration, saveCalibration } from './calibration.js';
import { type CaptureCalibration, type FrameLike, frameQuality, readBoardCells } from './ocr.js';
import { createSequenceTracker, STABLE_FRAMES, VERIFY_PIECES } from './sequence.js';
import { blankFrame, boardFrame, fillRect, TEST_CAL } from './synthetic-frame.js';

const CAL = TEST_CAL;
const renderFrame = (board: ArrayLike<number>) => boardFrame(board, CAL);

describe('board OCR round-trip', () => {
  it('reads back an arbitrary rendered board exactly', () => {
    const board = new Uint8Array(200);
    for (let i = 0; i < 200; i++) {
      const row = Math.floor(i / 10);
      const col = i % 10;
      board[i] = row >= 14 && (col * 7 + row * 3) % 5 !== 0 && col !== 9 ? 1 : 0;
    }
    expect([...readBoardCells(renderFrame(board), CAL)]).toEqual([...board]);
  });

  it('reads an empty board as empty (dark-and-flat is not an error)', () => {
    const frame = renderFrame(new Uint8Array(200));
    expect([...readBoardCells(frame, CAL)]).toEqual(Array(200).fill(0));
    expect(frameQuality(frame, CAL).readable).toBe(true);
  });

  it('classifies occupied cells into NES color groups by their fill color', () => {
    const frame = renderFrame(new Uint8Array(200));
    const paintRgb = (col: number, row: number, r: number, g: number, b: number) => {
      const w = CAL.board.w / 10;
      const h = CAL.board.h / 20;
      const x0 = Math.round(CAL.board.x + col * w) + 1;
      const y0 = Math.round(CAL.board.y + row * h) + 1;
      for (let py = y0; py < y0 + h - 2; py++) {
        for (let px = x0; px < x0 + w - 2; px++) {
          const i = (py * frame.width + px) * 4;
          frame.data[i] = r;
          frame.data[i + 1] = g;
          frame.data[i + 2] = b;
        }
      }
    };
    // Level 18 (palette 8): color-2 is red, color-3 is blue.
    paintRgb(1, 19, 240, 240, 240);
    paintRgb(2, 19, 210, 45, 10);
    paintRgb(3, 19, 10, 90, 240);
    const cells = readBoardCells(frame, CAL, 18);
    expect(cells[19 * 10 + 1]).toBe(1);
    expect(cells[19 * 10 + 2]).toBe(2);
    expect(cells[19 * 10 + 3]).toBe(3);
    expect(cells[19 * 10 + 5]).toBe(0);
  });
});

describe('board OCR under glitched palettes, levels 138-255', () => {
  const hexRgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const paintRgb = (
    frame: FrameLike,
    col: number,
    row: number,
    [r, g, b]: [number, number, number],
  ) => {
    const w = CAL.board.w / 10;
    const h = CAL.board.h / 20;
    const x0 = Math.round(CAL.board.x + col * w) + 1;
    const y0 = Math.round(CAL.board.y + row * h) + 1;
    for (let py = y0; py < y0 + h - 2; py++) {
      for (let px = x0; px < x0 + w - 2; px++) {
        const i = (py * frame.width + px) * 4;
        frame.data[i] = r;
        frame.data[i + 1] = g;
        frame.data[i + 2] = b;
      }
    }
  };

  it('recovers occupancy and color group for every visible fill of every glitched palette', () => {
    for (let level = 138; level <= 255; level++) {
      const palette = paletteForLevel(level);
      const frame = renderFrame(new Uint8Array(200));
      for (let g = 1 as 1 | 2 | 3; g <= 3; g++) paintRgb(frame, g, 19, hexRgb(palette[g]));
      const cells = readBoardCells(frame, CAL, level);
      for (let g = 1 as 1 | 2 | 3; g <= 3; g++) {
        const fill = hexRgb(palette[g]);
        const signal = fill[0] ** 2 + fill[1] ** 2 + fill[2] ** 2;
        const got = cells[19 * 10 + g];
        if (signal < 32 * 32) {
          expect(got, `level ${level} group ${g} (black fill)`).toBe(0);
        } else {
          // Some glitch levels use the same color twice, so compare colors.
          expect(got, `level ${level} group ${g}`).toBeGreaterThan(0);
          expect(palette[got], `level ${level} group ${g} color`).toBe(palette[g]);
        }
      }
      expect(cells[19 * 10 + 5], `level ${level} empty cell`).toBe(0);
    }
  });

  it('still reads an empty board as empty under the darkest palettes', () => {
    for (const level of [146, 148]) {
      const frame = renderFrame(new Uint8Array(200));
      expect([...readBoardCells(frame, CAL, level)]).toEqual(Array(200).fill(0));
    }
  });
});

describe('board OCR on a dim capture', () => {
  const paintRgb = (
    frame: FrameLike,
    col: number,
    row: number,
    [r, g, b]: [number, number, number],
  ) => {
    const w = CAL.board.w / 10;
    const h = CAL.board.h / 20;
    const x0 = Math.round(CAL.board.x + col * w) + 1;
    const y0 = Math.round(CAL.board.y + row * h) + 1;
    for (let py = y0; py < y0 + h - 2; py++) {
      for (let px = x0; px < x0 + w - 2; px++) {
        const i = (py * frame.width + px) * 4;
        frame.data[i] = r;
        frame.data[i + 1] = g;
        frame.data[i + 2] = b;
      }
    }
  };
  const dim = (hex: string, k: number): [number, number, number] => [
    Math.round(parseInt(hex.slice(1, 3), 16) * k),
    Math.round(parseInt(hex.slice(3, 5), 16) * k),
    Math.round(parseInt(hex.slice(5, 7), 16) * k),
  ];

  it('recovers every level-28 fill rendered at 55% brightness with no shine dot', () => {
    // From a real dim capture card, where pieces on 27 and 28 disappeared.
    const palette = paletteForLevel(28);
    const frame = renderFrame(new Uint8Array(200));
    for (let g = 1 as 1 | 2 | 3; g <= 3; g++) paintRgb(frame, g, 19, dim(palette[g], 0.55));
    const cells = readBoardCells(frame, CAL, 28);
    for (let g = 1 as 1 | 2 | 3; g <= 3; g++) {
      expect(cells[19 * 10 + g], `level 28 group ${g} at 55%`).toBe(g);
    }
    expect(cells[19 * 10 + 6]).toBe(0);
  });

  it('recovers the level-27 maroon and purple the player lost', () => {
    const palette = paletteForLevel(27);
    const frame = renderFrame(new Uint8Array(200));
    paintRgb(frame, 2, 19, dim(palette[2], 0.6));
    paintRgb(frame, 3, 19, dim(palette[3], 0.6));
    const cells = readBoardCells(frame, CAL, 27);
    expect(cells[19 * 10 + 2]).toBe(2);
    expect(cells[19 * 10 + 3]).toBe(3);
  });

  it('a dim empty board still reads fully empty (noise never becomes pieces)', () => {
    const frame = renderFrame(new Uint8Array(200));
    expect([...readBoardCells(frame, CAL, 28)]).toEqual(Array(200).fill(0));
  });
});

// Next-piece classification lives in autocal.test.ts: previews are ROM-true sprites at half-tile
// offsets rather than grid-aligned cells.

describe('frame quality (calibration drift feedback)', () => {
  it('flags a dead/black signal', () => {
    expect(frameQuality(blankFrame(320, 360, 2), CAL)).toEqual({
      readable: false,
      reason: 'no-signal',
    });
  });

  it('trusts a pristine dark capture whose bright frame art dodges the sparse grid', () => {
    // True-black background with the playfield frame drawn as thin bands positioned between the
    // 16x16 grid's sample points.
    const cal: CaptureCalibration = {
      board: { x: 32, y: 30, w: 160, h: 320 },
      next: CAL.next,
      threshold: 60,
    };
    const frame = blankFrame(320, 360, 2);
    fillRect(frame, cal.board.x - 8, cal.board.y - 6, cal.board.w + 16, 2, 200);
    fillRect(frame, cal.board.x - 8, cal.board.y + cal.board.h + 4, cal.board.w + 16, 2, 200);
    fillRect(frame, cal.board.x - 6, cal.board.y - 6, 2, cal.board.h + 12, 200);
    fillRect(frame, cal.board.x + cal.board.w + 4, cal.board.y - 6, 2, cal.board.h + 12, 200);
    expect(frameQuality(frame, cal)).toEqual({ readable: true, reason: 'ok' });
  });

  it('flags a bright contrast-free region (calibration off the playfield)', () => {
    expect(frameQuality(blankFrame(320, 360, 150), CAL)).toEqual({
      readable: false,
      reason: 'no-contrast',
    });
  });
});

describe('seed-sequence verification', () => {
  const seed = 'CAFE01';
  const observeStable = (tracker: ReturnType<typeof createSequenceTracker>, piece: Piece) => {
    let status = tracker.status();
    for (let i = 0; i < STABLE_FRAMES; i++) status = tracker.observe(piece);
    return status;
  };

  it('verifies the true sequence within a few pieces, ignoring noise frames', () => {
    const tracker = createSequenceTracker(seed);
    const nexts = gymPieceSequence(seed, VERIFY_PIECES + 1).slice(1);
    let status = tracker.status();
    for (const piece of nexts) {
      tracker.observe(null);
      status = observeStable(tracker, piece);
    }
    expect(status.verified).toBe(true);
    expect(status.mismatch).toBe(false);
  });

  it('fires a mismatch on a wrong seed', () => {
    const tracker = createSequenceTracker(seed);
    const wrong = gymPieceSequence('BEEF02', VERIFY_PIECES + 2).slice(1);
    let status = tracker.status();
    for (const piece of wrong) status = observeStable(tracker, piece);
    expect(status.mismatch).toBe(true);
    expect(status.verified).toBe(false);
  });

  it('does not trust a single-frame flicker', () => {
    const tracker = createSequenceTracker(seed);
    const [first] = gymPieceSequence(seed, 2).slice(1);
    tracker.observe(first === 'T' ? 'I' : 'T');
    const status = observeStable(tracker, first);
    expect(status.observed).toBe(1);
    expect(status.mismatch).toBe(false);
  });

  it('survives a repeat-early seed: a held next box spans the whole repeat run', () => {
    const repeatSeed = 'CA0001';
    const expected = gymPieceSequence(repeatSeed, 6).slice(1);
    expect(expected.slice(0, 4)).toEqual(['O', 'J', 'S', 'S']);
    const tracker = createSequenceTracker(repeatSeed);
    let status = tracker.status();
    for (const piece of ['O', 'J', 'S', 'O', 'I'] as Piece[]) {
      status = observeStable(tracker, piece);
    }
    expect(status.mismatch).toBe(false);
    expect(status.verified).toBe(true);
  });
});

describe('calibration persistence', () => {
  function memoryStorage(): StorageLike {
    const map = new Map<string, string>();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  }

  it('round-trips and rejects corrupt data', () => {
    const storage = memoryStorage();
    expect(loadCalibration(storage)).toBeNull();
    saveCalibration(storage, CAL);
    expect(loadCalibration(storage)).toEqual(CAL);
    storage.setItem('capture-calibration', '{broken');
    expect(loadCalibration(storage)).toBeNull();
  });
});
