/**
 * The reconstruction consistency check: a clean chain scores 1.0 with no issues, and each way a
 * console reconstruction can be wrong is caught and anchored to the placement.
 */

import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';

import type { ExtractedPlacement } from '../analysis/index.js';
import { checkReconstruction } from './reconstruction-check.js';

function boardWith(cells: number[]): Uint8Array {
  const board = new Uint8Array(200);
  for (const i of cells) board[i] = 1;
  return board;
}

/** A minimal placement; only the fields the checker reads need to be real. */
function place(
  index: number,
  before: number[],
  after: number[],
  lines: number,
  score: number,
  piece: Piece = 'O',
): ExtractedPlacement {
  return {
    index,
    boardBefore: boardWith(before),
    piece,
    nextPiece: null,
    level: 18,
    lines,
    score,
    boardAfter: boardWith(after),
    scoreAfter: score,
    frame: 0,
  };
}

// Three O's stacking left to right along the floor: a clean, clear-free chain.
const O1 = [180, 181, 190, 191];
const O2 = [182, 183, 192, 193];
const O3 = [184, 185, 194, 195];

describe('checkReconstruction', () => {
  it('scores a clean chain 1.0 with no issues', () => {
    const pl = [
      place(1, [], O1, 0, 0),
      place(2, O1, [...O1, ...O2], 0, 0),
      place(3, [...O1, ...O2], [...O1, ...O2, ...O3], 0, 0),
    ];
    const report = checkReconstruction(pl);
    expect(report.issues).toHaveLength(0);
    expect(report.consistency).toBe(1);
    expect(report.estimatedLost).toBe(0);
  });

  it('flags a break in the board chain and estimates the loss', () => {
    const pl = [
      place(1, [], O1, 0, 0),
      // Start board jumps ahead by two pieces that were never emitted.
      place(2, [...O1, ...O2, ...O3], [...O1, ...O2, ...O3, 186, 187, 196, 197], 0, 0),
    ];
    const report = checkReconstruction(pl);
    const chain = report.issues.find((x) => x.kind === 'chain-break');
    expect(chain?.index).toBe(2);
    expect(chain?.lostEstimate).toBe(2);
    expect(report.estimatedLost).toBe(2);
    expect(report.consistency).toBe(0.5);
  });

  it('flags an impossible one-piece step', () => {
    // The end board added six cells: not a tetromino, no clear.
    const pl = [place(1, [], [180, 181, 182, 190, 191, 192], 0, 0)];
    expect(checkReconstruction(pl).issues[0].kind).toBe('illegal-step');
  });

  it('flags the board and the lines counter disagreeing about a clear', () => {
    // Piece 1 completes and clears one row, but the counter shows zero lines cleared across it.
    const rowGap = [190, 191, 192, 193, 194, 195]; // row 19, cols 0-5
    const pl = [
      place(1, rowGap, [], 0, 0), // board delta 10 -> one line cleared
      place(2, [], O1, 0, 0), // counter: still 0 lines
    ];
    const mismatch = checkReconstruction(pl).issues.find((x) => x.kind === 'clear-mismatch');
    expect(mismatch?.index).toBe(1);
    expect(mismatch?.detail).toMatch(/board cleared 1/);
  });

  it('flags a counter that runs backwards', () => {
    const pl = [place(1, [], O1, 5, 5000), place(2, O1, [...O1, ...O2], 3, 4000)];
    const kinds = checkReconstruction(pl).issues.map((x) => x.kind);
    expect(kinds).toContain('lines-regression');
    expect(kinds).toContain('score-regression');
  });
});
