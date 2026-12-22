/**
 * Checks one-click auto-calibration: render a whole synthetic Gym game screen at an arbitrary
 * scale/offset, click an empty part of the board, and require the full calibration to lock on with
 * no dragging.
 */

import { describe, expect, it } from 'vitest';

import { PIECES } from '@trainer/core';

import { autoCalibrate } from './autocal.js';
import { readGameDigits } from './digits.js';
import {
  BOARD,
  clickField,
  FIELD_BORDER,
  freshGame,
  type GymScreen,
  NEXT,
  type Render,
  renderGymScreen,
} from './gym-screen.fixture.js';
import { classifyNextPieceAt, readBoardCells, type Region } from './ocr.js';

describe('autoCalibrate: one click on a fresh game locks everything on', () => {
  it('derives board, next, and digit regions that all read correctly', () => {
    const screen = freshGame();
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);

    expect(result.nextPiece).toBe('T');
    expect(result.digitsReadable).toBe(true);
    expect(result.level).toBe(18);
    const cells = readBoardCells(screen.frame, result.calibration);
    expect(cells[4]).toBe(1);
    expect(cells[5]).toBe(1);
    expect(cells[6]).toBe(1);
    expect(cells[15]).toBe(1);
    expect([...cells].reduce((a, b) => a + b, 0)).toBe(4);
    expect(readGameDigits(screen.frame, result.calibration)).toEqual({
      score: 0,
      lines: 0,
      level: 18,
    });
  });

  it('locks on under non-uniform scaling and odd offsets', () => {
    const screen = freshGame({
      scale: { x: 3, y: 2.5 },
      offset: { x: 41, y: 17 },
      next: 'S',
    } as Render);
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    expect(result.nextPiece).toBe('S');
    expect(result.digitsReadable).toBe(true);
    expect(readGameDigits(screen.frame, result.calibration)).toEqual({
      score: 0,
      lines: 0,
      level: 18,
    });
  });

  it('locks on with a DARK-bodied next piece (J on real palettes) via the shine dot', () => {
    const screen = freshGame({ next: 'J' } as Render);
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    expect(result.nextPiece).toBe('J');
  });

  it('keeps dark-bodied board blocks visible to occupancy reads', () => {
    const board = new Uint8Array(200);
    board[4] = board[5] = board[6] = board[15] = 1;
    const screen = renderGymScreen({
      board,
      boardBody: 80,
      next: 'T',
      score: '000000',
      lines: '000',
    });
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    const cells = readBoardCells(screen.frame, result.calibration);
    expect([...cells].reduce((a, b) => a + (b ? 1 : 0), 0)).toBe(4);
    expect(cells[4]).toBeGreaterThan(0);
  });

  it('absorbs a small geometry error in the digit strips (nudge lock)', () => {
    const screen = freshGame({ digitShift: { x: 3, y: 2 } });
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    expect(result.digitsReadable).toBe(true);
    expect(readGameDigits(screen.frame, result.calibration)).toEqual({
      score: 0,
      lines: 0,
      level: 18,
    });
  });

  it('auto-tunes the threshold on a washed-out capture', () => {
    // Elevated black level: the stock threshold (60) would read the whole board as occupied.
    const screen = freshGame({ blackLevel: 65, brightLuma: 170 });
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    expect(result.calibration.threshold).toBeGreaterThan(80);
    const cells = readBoardCells(screen.frame, result.calibration);
    expect([...cells].reduce((a, b) => a + b, 0)).toBe(4);
  });
});

describe('autoCalibrate: failures are diagnosed rather than guessed', () => {
  it('rejects a click on a bright pixel', () => {
    const screen = freshGame();
    const result = autoCalibrate(screen.frame, screen.at(FIELD_BORDER.x - 2, FIELD_BORDER.y - 2));
    expect(result).toEqual({ ok: false, reason: 'click-not-dark' });
  });

  it('rejects a click in open dark background (no board shape there)', () => {
    const screen = freshGame();
    const result = autoCalibrate(screen.frame, { x: 5, y: 5 });
    expect(result).toEqual({ ok: false, reason: 'no-board-found' });
  });

  it('rejects a mid-game board: the ritual is a fresh game', () => {
    const board = new Uint8Array(200);
    for (let i = 140; i < 200; i++) board[i] = 1;
    const screen = renderGymScreen({ board, next: 'T', score: '004200', lines: '012' });
    const result = autoCalibrate(screen.frame, screen.at(BOARD.x + 40, BOARD.y + 40));
    expect(result).toEqual({ ok: false, reason: 'not-a-fresh-game' });
  });

  it('fails when the next box cannot be read', () => {
    const screen = freshGame({ next: null } as Render);
    const result = autoCalibrate(screen.frame, clickField(screen));
    expect(result).toEqual({ ok: false, reason: 'next-unreadable' });
  });
});

describe('autoCalibrate: tiered digits', () => {
  it('still locks board+next when digit strips are unreadable, flagged', () => {
    const screen = freshGame({ score: null, lines: null } as Render);
    const result = autoCalibrate(screen.frame, clickField(screen));
    if (!result.ok) throw new Error(`expected lock-on, got ${result.reason}`);
    expect(result.digitsReadable).toBe(false);
    expect(result.calibration.score).toBeUndefined();
    expect(result.calibration.lines).toBeUndefined();
    expect(result.nextPiece).toBe('T');
  });
});

describe('classifyNextPieceAt: ROM-true preview sprites', () => {
  const nextRegion = (screen: GymScreen): Region => {
    const p0 = screen.at(NEXT.x, NEXT.y);
    const p1 = screen.at(NEXT.x + 32, NEXT.y + 16);
    return { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y };
  };

  it('classifies every piece at its half-tile-centered sprite position', () => {
    for (const piece of PIECES) {
      const screen = renderGymScreen({ next: piece });
      expect(classifyNextPieceAt(screen.frame, nextRegion(screen), 90)).toBe(piece);
    }
  });

  it('classifies at small scales too (native-resolution capture)', () => {
    for (const piece of PIECES) {
      const screen = renderGymScreen({
        next: piece,
        scale: { x: 1.5, y: 1.5 },
        offset: { x: 8, y: 6 },
        frame: { w: 400, h: 360 },
      });
      expect(classifyNextPieceAt(screen.frame, nextRegion(screen), 90)).toBe(piece);
    }
  });

  it('reads an empty box as null', () => {
    const screen = renderGymScreen({ next: null });
    expect(classifyNextPieceAt(screen.frame, nextRegion(screen), 90)).toBeNull();
  });
});
