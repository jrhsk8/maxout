/**
 * Checks the engine placement reconstruction and played-move matching against hand-built fixtures.
 */

import { describe, expect, it } from 'vitest';

import type { TopMove } from './engine.js';
import {
  dedupeFirstPlacements,
  matchPlayedMove,
  placementWhere,
  reconstructPlacementBoard,
  spawnCells,
} from './top-moves.js';

/** A board with `cells` set to filled (group 1). */
function board(cells: number[]): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = 1;
  return b;
}

/** A minimal TopMove; only firstPlacement matters for these tests. */
function entry(firstPlacement: readonly [number, number, number]): TopMove {
  return {
    firstPlacement,
    playoutScore: 0,
    breakdown: {},
  };
}

describe('spawnCells: the graded piece shows at spawn)', () => {
  it('puts every piece at its ROM spawn spot, fully on the board', () => {
    expect(spawnCells('T')).toEqual([
      [0, 4],
      [0, 5],
      [0, 6],
      [1, 5],
    ]);
    expect(spawnCells('I')).toEqual([
      [0, 3],
      [0, 4],
      [0, 5],
      [0, 6],
    ]);
    for (const piece of ['I', 'O', 'L', 'J', 'T', 'S', 'Z'] as const) {
      expect(spawnCells(piece), piece).not.toBeNull();
    }
  });
});

describe('placementWhere: rows say where they go)', () => {
  it('reads orientation and 1-based columns off the four cells', () => {
    // A flat T on the left floor: wider than tall, columns 1-3.
    expect(
      placementWhere([
        [18, 0],
        [18, 1],
        [18, 2],
        [19, 1],
      ]),
    ).toEqual({ upright: false, colStart: 1, colEnd: 3 });
    // An upright longbar in the well: taller than wide, column 10 alone.
    expect(
      placementWhere([
        [16, 9],
        [17, 9],
        [18, 9],
        [19, 9],
      ]),
    ).toEqual({ upright: true, colStart: 10, colEnd: 10 });
    expect(
      placementWhere([
        [18, 4],
        [18, 5],
        [19, 4],
        [19, 5],
      ]),
    ).toEqual({ upright: null, colStart: 5, colEnd: 6 });
  });
});

describe('reconstructPlacementBoard', () => {
  it('places a T piece rot 0 at a known x/y on an empty board', () => {
    const result = reconstructPlacementBoard(board([]), 'T', [0, 0, 3]);
    expect(result).toEqual(board([34, 35, 36, 45]));
  });

  it('clears a completed row and drops the rows above it down', () => {
    const before = board([190, 191, 192, 193, 194, 195, 196, 197]);
    const result = reconstructPlacementBoard(before, 'O', [0, 4, 18]);
    // Row 19 clears; row 18's surviving two cells (cols 8-9) drop into it.
    expect(result).toEqual(board([198, 199]));
  });

  it('returns null when a nonempty row lands off the board', () => {
    // Row 1 of the mask (nonzero) lands at board row -9: out of range.
    expect(reconstructPlacementBoard(board([]), 'T', [0, 0, -9])).toBeNull();
  });

  it('returns null for a rotation index the piece does not have', () => {
    // O only has one rotation entry (index 0).
    expect(reconstructPlacementBoard(board([]), 'O', [1, 0, 0])).toBeNull();
  });
});

describe('matchPlayedMove', () => {
  it('finds the entry whose reconstructed board matches the played board', () => {
    const boardBefore = board([]);
    const boardAfter = board([34, 35, 36, 45]);
    const entries = [
      entry([0, 0, 0]), // T rot0 at the spawn column: does not match.
      entry([0, 0, 3]),
    ];
    expect(matchPlayedMove(entries, boardBefore, boardAfter, 'T')).toBe(1);
  });

  it('returns -1 when no entry reproduces the played board', () => {
    const boardBefore = board([]);
    const boardAfter = board([34, 35, 36, 45]);
    const entries = [entry([0, 0, 0]), entry([2, -4, 19])];
    expect(matchPlayedMove(entries, boardBefore, boardAfter, 'T')).toBe(-1);
  });

  it('skips a malformed entry instead of throwing, and keeps checking the rest', () => {
    const boardBefore = board([]);
    const boardAfter = board([34, 35, 36, 45]);
    const entries = [
      entry([0, 0, -9]), // Off the board: reconstructs to null.
      entry([0, 0, 3]),
    ];
    expect(matchPlayedMove(entries, boardBefore, boardAfter, 'T')).toBe(1);
  });
});

describe('dedupeFirstPlacements', () => {
  it('keeps the best-ranked entry per first placement, in order', () => {
    const entries = [entry([0, 0, 3]), entry([0, 0, 3]), entry([1, 2, 5]), entry([0, 0, 3])];
    const deduped = dedupeFirstPlacements(entries);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]).toBe(entries[0]);
    expect(deduped[1]).toBe(entries[2]);
  });
});
