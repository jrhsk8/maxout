/**
 * The super-killscreen gravity check: synthetic replay streams with known fall rates must classify
 * as doubled, undoubled, or insufficient, and only level-39+ frames may count as evidence.
 */

import { describe, expect, it } from 'vitest';

import { nesLevelForLines } from '@trainer/game';

import { detectDoubledGravity, SUPER_KILLSCREEN_LEVEL } from './killscreen-check.js';
import type { ReplayFrame, ReplayStream } from './replay-stream.js';

const START_LEVEL = 29;

/** The smallest lines total that derives to level 39 from a 29 start. */
function linesAtLevel39(): number {
  for (let lines = 0; lines < 2000; lines++) {
    if (nesLevelForLines(START_LEVEL, lines) >= SUPER_KILLSCREEN_LEVEL) return lines;
  }
  throw new Error('no level 39 in range');
}

/** A board with a settled stack (rows 16-19) and one piece cell at `row`. */
function boardWithPieceAt(row: number): Uint8Array {
  const board = new Uint8Array(200);
  for (let i = 160; i < 200; i++) board[i] = 1;
  board[row * 10 + 4] = 1;
  return board;
}

function frame(t: number, row: number, lines: number): ReplayFrame {
  return { t, board: boardWithPieceAt(row), next: 'T', score: 0, lines, level: null };
}

function fallingFrames(options: {
  startT: number;
  lines: number;
  rowsPerStep: number;
  pieces: number;
}): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  let t = options.startT;
  for (let p = 0; p < options.pieces; p++) {
    for (let row = 0; row < 15; row += options.rowsPerStep) {
      frames.push(frame(t, row, options.lines));
      t += 66;
    }
    t += 400; // entry delay before the next piece
  }
  return frames;
}

function stream(frames: ReplayFrame[]): ReplayStream {
  return { v: 4, startLevel: START_LEVEL, frames };
}

describe('super-killscreen gravity check (owner ruling 2026-07-22)', () => {
  it('reads normal killscreen speed at 39+ as undoubled', () => {
    // 4 rows per 66ms sample is one row per NES frame: ~60 rows/s.
    const frames = fallingFrames({
      startT: 0,
      lines: linesAtLevel39(),
      rowsPerStep: 4,
      pieces: 3,
    });
    expect(detectDoubledGravity(stream(frames), START_LEVEL)).toBe('undoubled');
  });

  it('reads doubled speed at 39+ as doubled', () => {
    // 8 rows per 66ms sample is two rows per NES frame: ~120 rows/s.
    const frames = fallingFrames({
      startT: 0,
      lines: linesAtLevel39(),
      rowsPerStep: 8,
      pieces: 3,
    });
    expect(detectDoubledGravity(stream(frames), START_LEVEL)).toBe('doubled');
  });

  it('is insufficient with almost no descent observed at 39+', () => {
    const lines = linesAtLevel39();
    const frames = [frame(0, 0, lines), frame(66, 4, lines)];
    expect(detectDoubledGravity(stream(frames), START_LEVEL)).toBe('insufficient');
  });

  it('never counts pre-39 descent as evidence', () => {
    const frames = fallingFrames({ startT: 0, lines: 0, rowsPerStep: 4, pieces: 5 });
    expect(detectDoubledGravity(stream(frames), START_LEVEL)).toBe('insufficient');
  });

  it('excludes the clear collapse around a lines change from the rate', () => {
    // A clear moves everything down slowly. That can't make fast gravity look normal.
    const lines = linesAtLevel39();
    const fast = fallingFrames({ startT: 0, lines, rowsPerStep: 8, pieces: 3 });
    const lastT = fast[fast.length - 1].t;
    const collapse = [
      frame(lastT + 100, 10, lines),
      frame(lastT + 166, 12, lines + 2),
      frame(lastT + 232, 14, lines + 2),
    ];
    expect(detectDoubledGravity(stream([...fast, ...collapse]), START_LEVEL)).toBe('doubled');
  });
});
