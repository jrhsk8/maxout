/** Board model: pure functions over a Tetris board grid. No engine, network, or DOM dependency. */

import type { ColorGroup, Piece } from './pieces.js';
import { cellsAt } from './pieces.js';

export const ROWS = 20;
export const COLS = 10;

declare const gridKind: unique symbol;

/** `grid[row][col]`. It has its own type so a color grid can't be passed in by mistake. */
export type Grid = number[][] & { readonly [gridKind]: 'binary' };

export function gridFromRows(rows: number[][]): Grid {
  return rows as Grid;
}

/** `col` is the piece's left edge. */
export interface Placement {
  /** Rotation index into the piece's orientation table (see `ORIENTATIONS`). */
  rotation: number;
  /** Board column of the placed piece's left-most cell (0 = leftmost column). */
  col: number;
  /** Optional exact resting row (the bounding box's top). */
  row?: number;
}

/** An ordered two-placement line: the first placement, then the second. */
export type Line = readonly [Placement, Placement];

export function emptyBoard(): Grid {
  return gridFromRows(Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0)));
}

export function cloneBoard(grid: Grid): Grid {
  return gridFromRows(grid.map((row) => row.slice()));
}

/** Decode a 200-char board string into a grid. */
export function decodeBoard(encoded: string): Grid {
  if (encoded.length !== ROWS * COLS) {
    throw new Error(`board string must be ${ROWS * COLS} chars, got ${encoded.length}`);
  }
  const grid = emptyBoard();
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      grid[row][col] = encoded[row * COLS + col] === '0' ? 0 : 1;
    }
  }
  return grid;
}

/** '0' is empty and '1' is filled, row by row from the top. */
export function encodeBoard(grid: Grid): string {
  let out = '';
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      out += grid[row][col] ? '1' : '0';
    }
  }
  return out;
}

function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < ROWS && col >= 0 && col < COLS;
}

function placedCells(
  piece: Piece,
  rotation: number,
  col: number,
  drop: number,
): Array<[number, number]> {
  return cellsAt(piece, rotation, drop, col);
}

function fits(grid: Grid, piece: Piece, rotation: number, col: number, drop: number): boolean {
  for (const [r, c] of placedCells(piece, rotation, col, drop)) {
    if (!inBounds(r, c) || grid[r][c]) return false;
  }
  return true;
}

/** Where the piece lands if it drops straight down. */
export function restingCells(
  grid: Grid,
  piece: Piece,
  placement: Placement,
): Array<[number, number]> | null {
  const { rotation, col, row } = placement;

  // A tuck or spin says which row it rests on.
  if (row !== undefined) {
    if (!fits(grid, piece, rotation, col, row)) return null;
    return placedCells(piece, rotation, col, row);
  }

  let resting = -1;
  for (let drop = 0; drop <= ROWS; drop++) {
    if (fits(grid, piece, rotation, col, drop)) resting = drop;
    else if (resting >= 0) break; // first collision after a valid rest: stop.
  }
  if (resting < 0) return null;
  return placedCells(piece, rotation, col, resting);
}

/** Clone `grid` and mark `cells` filled, without clearing full rows. */
export function lockCells(grid: Grid, cells: ReadonlyArray<readonly [number, number]>): Grid {
  const next = cloneBoard(grid);
  for (const [r, c] of cells) {
    next[r][c] = 1;
  }
  return next;
}

export function applyPlacement(grid: Grid, piece: Piece, placement: Placement): Grid {
  const cells = restingCells(grid, piece, placement);
  if (!cells) {
    throw new Error(`illegal placement: ${piece} rot ${placement.rotation} col ${placement.col}`);
  }
  return clearFullRows(lockCells(grid, cells));
}

/** The rows about to clear. */
export function fullRowIndices(grid: Grid): number[] {
  const indices: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    if (grid[row].every((cell) => cell)) indices.push(row);
  }
  return indices;
}

export function cellCount(grid: Grid): number {
  let count = 0;
  for (const row of grid) for (const cell of row) if (cell) count++;
  return count;
}

export function fullRowCount(grid: Grid): number {
  return fullRowIndices(grid).length;
}

/** Ignores color. */
export function sameOccupancy(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < 200; i++) {
    if (Boolean(a[i]) !== Boolean(b[i])) return false;
  }
  return true;
}

/**
 * Every piece adds 4 cells and every line removes 10, so a real board always has an even number of
 * them.
 */
export function isBuildableStartBoard(grid: Grid): boolean {
  return cellCount(grid) % 2 === 0 && fullRowCount(grid) === 0;
}

function clearRowsAt<T>(rows: readonly T[], full: ReadonlySet<number>, emptyRow: () => T): T[] {
  const kept = rows.filter((_, row) => !full.has(row));
  const top = Array.from({ length: rows.length - kept.length }, emptyRow);
  return top.concat(kept);
}

export function clearFullRows(grid: Grid): Grid {
  const full = new Set(fullRowIndices(grid));
  return gridFromRows(clearRowsAt(grid, full, () => new Array<number>(COLS).fill(0)));
}

/** 0 is empty. 1, 2 and 3 are the level's three colors. */
export type ColorGrid = number[][] & { readonly [gridKind]: 'color' };

export function colorGridFromRows(rows: number[][]): ColorGrid {
  return rows as ColorGrid;
}

/** An empty `ROWS`×`COLS` color grid (all cells `0`). */
export function emptyColorGrid(): ColorGrid {
  return colorGridFromRows(Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0)));
}

export function cloneColorGrid(grid: ColorGrid): ColorGrid {
  return colorGridFromRows(grid.map((row) => row.slice()));
}

export function encodeColors(grid: ColorGrid): string {
  let out = '';
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      out += String(grid[row][col] || 0);
    }
  }
  return out;
}

export function decodeColors(encoded: string): ColorGrid {
  if (encoded.length !== ROWS * COLS) {
    throw new Error(`color string must be ${ROWS * COLS} chars, got ${encoded.length}`);
  }
  const grid = emptyColorGrid();
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      grid[row][col] = Number(encoded[row * COLS + col]) || 0;
    }
  }
  return grid;
}

export function applyPlacementColored(
  board: Grid,
  colors: ColorGrid,
  piece: Piece,
  placement: Placement,
  group: ColorGroup,
): { board: Grid; colors: ColorGrid } {
  const cells = restingCells(board, piece, placement);
  if (!cells) {
    throw new Error(`illegal placement: ${piece} rot ${placement.rotation} col ${placement.col}`);
  }

  const lockedBoard = lockCells(board, cells);
  const lockedColors = cloneColorGrid(colors);
  for (const [r, c] of cells) {
    lockedColors[r][c] = group;
  }

  // Clear both the same way, so the colors stay lined up with the cells.
  const full = new Set(fullRowIndices(lockedBoard));
  const nextBoard = gridFromRows(
    clearRowsAt(lockedBoard, full, () => new Array<number>(COLS).fill(0)),
  );
  const nextColors = colorGridFromRows(
    clearRowsAt(lockedColors, full, () => new Array<number>(COLS).fill(0)),
  );
  return { board: nextBoard, colors: nextColors };
}
