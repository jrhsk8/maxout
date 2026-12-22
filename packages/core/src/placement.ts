/** Every place a piece can end up, including tucks and spins. */

import {
  clearFullRows,
  COLS,
  encodeBoard,
  type Grid,
  type Line,
  lockCells,
  type Placement,
  ROWS,
} from './board.js';
import { cellsAt, ORIENTATIONS, type Piece, wrapIndex } from './pieces.js';
import { traverse } from './traversal.js';

// The NES rotates a piece inside a fixed box. Our shapes are cropped, so rotating has to shift
// them.
const ROTATION_OFFSETS: Record<Piece, readonly (readonly [number, number])[]> = {
  O: [[0, 0]],
  // For I, S and Z the flat shape sits at the bottom of the box, so they stand up when they rotate.
  I: [
    [2, 0],
    [0, 2],
  ],
  T: [
    [0, 0],
    [0, 1],
    [1, 0],
    [0, 0],
  ],
  S: [
    [1, 0],
    [0, 1],
  ],
  Z: [
    [1, 0],
    [0, 1],
  ],
  J: [
    [0, 0],
    [0, 1],
    [1, 0],
    [0, 0],
  ],
  L: [
    [0, 0],
    [0, 1],
    [1, 0],
    [0, 0],
  ],
};

export function rotationDelta(piece: Piece, fromRot: number, toRot: number): [number, number] {
  const offsets = ROTATION_OFFSETS[piece];
  const from = offsets[fromRot];
  const to = offsets[toRot];
  return [to[0] - from[0], to[1] - from[1]];
}

/** Has a row, so it can be a tuck or a spin and not just a drop. */
export interface RestingPlacement {
  rotation: number;
  row: number;
  col: number;
}

/** Wraps a (possibly out-of-range) rotation index into `0..len-1` for `piece`. */
function normRotation(piece: Piece, rotation: number): number {
  return wrapIndex(rotation, ORIENTATIONS[piece].length);
}

export function pieceCells(
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
): Array<[number, number]> {
  return cellsAt(piece, rotation, row, col);
}

export function fitsAt(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
): boolean {
  for (const [r, c] of pieceCells(piece, rotation, row, col)) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS || grid[r][c]) return false;
  }
  return true;
}

export const SPAWN_COLUMNS: Readonly<Record<Piece, number>> = {
  T: 4,
  J: 4,
  Z: 4,
  O: 4,
  S: 4,
  L: 4,
  I: 3,
};

/** If the normal spot is blocked, the closest column that isn't. */
export function spawnColumn(board: Grid, piece: Piece, rotation: number): number {
  const start = SPAWN_COLUMNS[piece];
  for (let d = 0; d < COLS; d++) {
    for (const col of d === 0 ? [start] : [start - d, start + d]) {
      if (col >= 0 && col < COLS && fitsAt(board, piece, rotation, 0, col)) return col;
    }
  }
  return 0;
}

/** It fits here and can't go any lower. */
export function isResting(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
): boolean {
  return fitsAt(grid, piece, rotation, row, col) && !fitsAt(grid, piece, rotation, row + 1, col);
}

export function hardDropRow(
  grid: Grid,
  piece: Piece,
  rotation: number,
  col: number,
): number | null {
  if (!fitsAt(grid, piece, rotation, 0, col)) return null;
  let row = 0;
  while (fitsAt(grid, piece, rotation, row + 1, col)) row++;
  return row;
}

export function applyRestingPlacement(grid: Grid, piece: Piece, placement: RestingPlacement): Grid {
  const { rotation, row, col } = placement;
  if (!fitsAt(grid, piece, rotation, row, col)) {
    throw new Error(`illegal placement: ${piece} rot ${rotation} row ${row} col ${col}`);
  }
  return clearFullRows(lockCells(grid, pieceCells(piece, rotation, row, col)));
}

/** Packs a row, column and rotation into one number, so searches can tell where they've been. */
export function stateKey(rotation: number, row: number, col: number): number {
  return (rotation * ROWS + row) * COLS + col;
}

function entrySeeds(piece: Piece): RestingPlacement[] {
  const rotations = ORIENTATIONS[piece].length;
  const seeds: RestingPlacement[] = [];
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let col = 0; col < COLS; col++) seeds.push({ rotation, row: 0, col });
  }
  return seeds;
}

/** Includes spots it only passes through on the way down. */
export function reachableStates(grid: Grid, piece: Piece): RestingPlacement[] {
  const rotations = ORIENTATIONS[piece].length;
  const seeds = entrySeeds(piece);

  return traverse(seeds, {
    key: (s) => stateKey(s.rotation, s.row, s.col),
    accepts: (s) => fitsAt(grid, piece, s.rotation, s.row, s.col),
    neighbors: ({ rotation, row, col }, visit) => {
      visit({ rotation, row, col: col - 1 });
      visit({ rotation, row, col: col + 1 });
      visit({ rotation, row: row + 1, col });
      if (rotations > 1) {
        const cw = normRotation(piece, rotation + 1);
        const ccw = normRotation(piece, rotation - 1);
        const [cwDr, cwDc] = rotationDelta(piece, rotation, cw);
        const [ccwDr, ccwDc] = rotationDelta(piece, rotation, ccw);
        visit({ rotation: cw, row: row + cwDr, col: col + cwDc });
        visit({ rotation: ccw, row: row + ccwDr, col: col + ccwDc });
      }
    },
  }).visited;
}

export interface ReachableSet {
  has(rotation: number, row: number, col: number): boolean;
}

export function buildReachableSet(states: readonly RestingPlacement[]): ReachableSet {
  const keys = new Set<number>();
  for (const s of states) keys.add(stateKey(s.rotation, s.row, s.col));
  return {
    has(rotation, row, col) {
      return (
        row >= 0 && row < ROWS && col >= 0 && col < COLS && keys.has(stateKey(rotation, row, col))
      );
    },
  };
}

export function moveToColumn(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  targetCol: number,
  reachable: readonly RestingPlacement[] = reachableStates(grid, piece),
): RestingPlacement | null {
  return nearestReachableState(reachable, rotation, targetCol, row);
}

function scanColumnState(
  reachable: readonly RestingPlacement[],
  targetRotation: number,
  targetCol: number,
  row: number,
  preferNearest: boolean,
): RestingPlacement | null {
  let atOrBelow: RestingPlacement | null = null;
  let above: RestingPlacement | null = null;
  for (const s of reachable) {
    if (s.rotation !== targetRotation || s.col !== targetCol) continue;
    if (s.row >= row) {
      if (atOrBelow === null || (preferNearest ? s.row < atOrBelow.row : s.row > atOrBelow.row)) {
        atOrBelow = s;
      }
    } else if (above === null || s.row > above.row) {
      above = s;
    }
  }
  return atOrBelow ?? above;
}

/** Only goes up if there's nothing at this height or below. */
function nearestReachableState(
  reachable: readonly RestingPlacement[],
  targetRotation: number,
  targetCol: number,
  row: number,
): RestingPlacement | null {
  return scanColumnState(reachable, targetRotation, targetCol, row, true);
}

/**
 * The lowest spot this rotation can reach at or below the current row. It only goes up if there
 * isn't one.
 */
function deepestReachableState(
  reachable: readonly RestingPlacement[],
  targetRotation: number,
  targetCol: number,
  row: number,
): RestingPlacement | null {
  return scanColumnState(reachable, targetRotation, targetCol, row, false);
}

export function spin(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
  dir: 'cw' | 'ccw',
  reachable: readonly RestingPlacement[] = reachableStates(grid, piece),
): RestingPlacement | null {
  const rotations = ORIENTATIONS[piece].length;
  if (rotations <= 1) return null;
  const next = normRotation(piece, rotation + (dir === 'cw' ? 1 : -1));
  const [dr, dc] = rotationDelta(piece, rotation, next);
  return deepestReachableState(reachable, next, col + dc, row + dr);
}

export function lateralMove(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
  dir: -1 | 1,
  reachable?: readonly RestingPlacement[],
): RestingPlacement | null {
  return moveToColumn(grid, piece, rotation, row, col + dir, reachable);
}

export function enumerateResting(
  grid: Grid,
  piece: Piece,
  reachable: readonly RestingPlacement[] = reachableStates(grid, piece),
): RestingPlacement[] {
  return reachable.filter(({ rotation, row, col }) => !fitsAt(grid, piece, rotation, row + 1, col));
}

/** Only the ones a player can really do with the puzzle controls. */
export function inputReachableRestingPlacements(
  grid: Grid,
  piece: Piece,
  reachable: readonly RestingPlacement[] = reachableStates(grid, piece),
): RestingPlacement[] {
  const reachableSet = buildReachableSet(reachable);
  const rotations = ORIENTATIONS[piece].length;
  const seeds = entrySeeds(piece);

  const { visited } = traverse(seeds, {
    key: (s) => stateKey(s.rotation, s.row, s.col),
    accepts: (s) => reachableSet.has(s.rotation, s.row, s.col),
    neighbors: ({ rotation, row, col }, visit) => {
      for (const dir of [-1, 1] as const) {
        const next = lateralMove(grid, piece, rotation, row, col, dir, reachable);
        if (next) visit(next);
      }
      visit({ rotation, row: row + 1, col });
      visit({ rotation, row: row - 1, col });
      if (rotations > 1) {
        for (const dir of ['cw', 'ccw'] as const) {
          const next = spin(grid, piece, rotation, row, col, dir, reachable);
          if (next) visit(next);
        }
      }
    },
  });
  return visited.filter(({ rotation, row, col }) => !fitsAt(grid, piece, rotation, row + 1, col));
}

export function isInputReachable(
  grid: Grid,
  piece: Piece,
  placement: RestingPlacement,
  reachable?: readonly RestingPlacement[],
): boolean {
  return inputReachableRestingPlacements(grid, piece, reachable).some(
    (p) => p.rotation === placement.rotation && p.row === placement.row && p.col === placement.col,
  );
}

export function boardKey(grid: Grid): string {
  return encodeBoard(grid);
}

function restingRowsAt(grid: Grid, piece: Piece, rotation: number, col: number): number[] {
  return enumerateResting(grid, piece)
    .filter((p) => p.rotation === rotation && p.col === col)
    .map((p) => p.row);
}

/** Older puzzles were saved without rows. This finds the rows that end up at the stored board. */
export function findRestingLine(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: Placement,
  p2: Placement,
  targetKey?: string,
): { p1: RestingPlacement; p2: RestingPlacement } | null {
  const rows1 =
    p1.row !== undefined ? [p1.row] : restingRowsAt(board0, piece1, p1.rotation, p1.col);
  for (const r1 of rows1) {
    if (!fitsAt(board0, piece1, p1.rotation, r1, p1.col)) continue;
    const pl1 = { rotation: p1.rotation, row: r1, col: p1.col };
    const board1 = applyRestingPlacement(board0, piece1, pl1);
    const rows2 =
      p2.row !== undefined ? [p2.row] : restingRowsAt(board1, piece2, p2.rotation, p2.col);
    for (const r2 of rows2) {
      if (!fitsAt(board1, piece2, p2.rotation, r2, p2.col)) continue;
      const pl2 = { rotation: p2.rotation, row: r2, col: p2.col };
      if (targetKey === undefined) return { p1: pl1, p2: pl2 };
      if (boardKey(applyRestingPlacement(board1, piece2, pl2)) === targetKey)
        return { p1: pl1, p2: pl2 };
    }
  }
  return null;
}

export function resolveLineByOutcome(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  line: Line,
  targetKey?: string,
): Line {
  const [p1, p2] = line;
  if (targetKey === undefined || (p1.row !== undefined && p2.row !== undefined)) return line;
  const found = findRestingLine(board0, piece1, piece2, p1, p2, targetKey);
  if (!found) return line;
  return [
    { ...p1, row: found.p1.row },
    { ...p2, row: found.p2.row },
  ];
}
