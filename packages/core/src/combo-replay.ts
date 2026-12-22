/** Works out where the pieces went in a stored answer, and what they cleared. */

import { clearFullRows, type Grid, lockCells } from './board.js';
import type { ComboEntry } from './combo.js';
import { maneuver, type ManeuverKind } from './maneuver.js';
import type { Piece } from './pieces.js';
import {
  findRestingLine,
  isInputReachable,
  pieceCells,
  type RestingPlacement,
} from './placement.js';

/**
 * Stored answers don't say which row a tuck rests on, so work it out from the board they end at.
 */
export function restingLineForEntry(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  entry: ComboEntry,
): { p1: RestingPlacement; p2: RestingPlacement } | null {
  // Old puzzles don't have the final board, so take the first way that fits.
  return findRestingLine(
    board0,
    piece1,
    piece2,
    { rotation: entry.rot1, col: entry.col1 },
    { rotation: entry.rot2, col: entry.col2 },
    entry.boardKey ? entry.boardKey : undefined,
  );
}

export function replayLine(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: RestingPlacement,
  p2: RestingPlacement,
): { board1: Grid; after: Grid; cleared1: number; cleared2: number } {
  const a = lockAndClear(board0, piece1, p1);
  const b = lockAndClear(a.board, piece2, p2);
  return { board1: a.board, after: b.board, cleared1: a.cleared, cleared2: b.cleared };
}

export function lockAndClear(
  grid: Grid,
  piece: Piece,
  p: RestingPlacement,
): { cleared: number; board: Grid } {
  const cells = pieceCells(piece, p.rotation, p.row, p.col);
  const next = lockCells(grid, cells);
  const touchedRows = new Set(cells.map(([r]) => r));
  let cleared = 0;
  for (const r of touchedRows) if (next[r].every((cell) => cell)) cleared++;
  return { cleared, board: clearFullRows(next) };
}

export function lineClearsTetris(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: RestingPlacement,
  p2: RestingPlacement,
): boolean {
  const { cleared1, cleared2 } = replayLine(board0, piece1, piece2, p1, p2);
  return cleared1 === 4 || cleared2 === 4;
}

export interface ManeuverPly {
  placement: RestingPlacement;
  kind: ManeuverKind;
  reachable: boolean;
}

export function classifyComboLine(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  entry: ComboEntry,
): { p1: ManeuverPly; p2: ManeuverPly } | null {
  const line = restingLineForEntry(board0, piece1, piece2, entry);
  if (!line) return null;
  const { p1, p2 } = line;
  const { board1 } = replayLine(board0, piece1, piece2, p1, p2);
  return {
    p1: {
      placement: p1,
      kind: maneuver(board0, piece1, p1),
      reachable: isInputReachable(board0, piece1, p1),
    },
    p2: {
      placement: p2,
      kind: maneuver(board1, piece2, p2),
      reachable: isInputReachable(board1, piece2, p2),
    },
  };
}
