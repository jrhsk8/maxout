/**
 * Builds boards with a pocket inside the stack instead of at the bottom. That gives more variety.
 */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  cloneBoard,
  COLS,
  columnHeights,
  type Grid,
  inputReachableRestingPlacements,
  isBuildableStartBoard,
  isNaturalBoard,
  maneuver,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  type RestingPlacement,
  ROWS,
} from '@trainer/core';

import { pick, randInt, type RandomSource, range, shuffle } from './banks/rand.js';
import { solidHeights, towerColumns } from './banks/stack-shape.js';
import { variedBoard } from './varied-board.js';

const MAX_HOLES = 5;
/** Three covered cells in a column can't be dug out with one piece. */
const SHAFT_DEPTH = 3;
/** How many boards can have one that the answer doesn't touch. */
const SHAFT_SHARE = 0.1;
const MAX_WELL_DEPTH = 3;
const MAX_SURFACE_STEP = 4;

export interface BuriedPocket {
  board: Grid;
  piece: Piece;
  placement: RestingPlacement;
  kind: string;
  clears: number;
}

export function constructBuriedPocket(
  piece: Piece,
  random: RandomSource = Math.random,
): BuriedPocket | null {
  const board = variedBoard(random);
  const surface = columnHeights(board);
  const rotation = randInt(ORIENTATIONS[piece].length, random);
  const shape = ORIENTATIONS[piece][rotation];
  const height = Math.max(...shape.map(([r]) => r)) + 1;
  const width = Math.max(...shape.map(([, c]) => c)) + 1;
  const col = randInt(COLS - width + 1, random);
  const under = 1 + randInt(2, random);
  const row = ROWS - surface[col] + under;
  if (row + height > ROWS - 3) return null;
  const cells = pieceCells(piece, rotation, row, col);
  if (cells.some(([r, c]) => !board[r][c])) return null; // The pocket must be carved out of solid stack.
  for (const [r, c] of cells) board[r][c] = 0;

  // Cut a way in beside it, so the piece can come down and move under.
  const cols = [...new Set(cells.map(([, c]) => c))];
  const vents = [
    range(Math.min(...cols) - width, Math.min(...cols) - 1),
    range(Math.max(...cols) + 1, Math.max(...cols) + width),
  ].filter((v) => v.every((c) => c >= 0 && c < COLS));
  if (!vents.length) return null;
  const vent = pick(vents, random);
  // Down to the bottom of the pocket, not its roof.
  for (const c of vent) for (let r = ROWS - surface[c]; r < row + height; r++) board[r][c] = 0;

  evenUp(board, surface, [...cols, ...vent], random);

  if (!isBuildableStartBoard(board)) return null;
  if (!isNaturalBoard(board, 8)) return null;
  if (towerColumns(board).length > 0) return null;
  const metrics = boardMetrics(board);
  if (metrics.holes < 1 || metrics.holes > MAX_HOLES) return null;
  if (deepestWell(board) > MAX_WELL_DEPTH) return null;
  if (biggestStep(board) > MAX_SURFACE_STEP) return null;

  // Making the pocket doesn't mean a piece can get in, so check what's really reachable.
  const allowShaft = random() < SHAFT_SHARE;
  for (const candidate of shuffle(inputReachableRestingPlacements(board, piece), random)) {
    const kind = maneuver(board, piece, candidate);
    if (kind === 'hard-drop') continue;
    const seat = pieceCells(piece, candidate.rotation, candidate.row, candidate.col);
    // It has to come in from the open side and fill the hole completely.
    if (coveredGapTouches(board, seat)) continue;
    if (hasCavern(board, seat)) continue; // only the answer's own pocket can be this big
    if (!shaftsMayStand(idleShaftColumns(board, seat), allowShaft, random)) continue;
    const after = applyRestingPlacement(board, piece, candidate);
    if (boardMetrics(after).holes >= metrics.holes) continue; // It has to dig the pocket, not stack on it.
    const clears = (cellCount(board) + 4 - cellCount(after)) / 10;
    return { board, piece, placement: candidate, kind, clears };
  }
  return null;
}

function coveredGapTouches(grid: Grid, seat: ReadonlyArray<[number, number]>): boolean {
  const seatKeys = new Set(seat.map(([r, c]) => r * COLS + c));
  const covered = coveredEmpties(grid);
  return [...covered].some((key) => {
    if (seatKeys.has(key)) return false;
    const r = Math.floor(key / COLS);
    const c = key % COLS;
    return [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ].some(([nr, nc]) => seatKeys.has(nr * COLS + nc));
  });
}

interface CoveredClump {
  size: number;
  minCol: number;
  maxCol: number;
}

function coveredClumps(grid: Grid, seat: ReadonlyArray<readonly [number, number]>): CoveredClump[] {
  const seatKeys = new Set(seat.map(([r, c]) => r * COLS + c));
  const cells = new Set([...coveredEmpties(grid)].filter((k) => !seatKeys.has(k)));
  const clumps: CoveredClump[] = [];
  while (cells.size > 0) {
    const start: number = cells.values().next().value!;
    const queue = [start];
    cells.delete(start);
    let size = 0;
    let minCol = COLS;
    let maxCol = 0;
    while (queue.length > 0) {
      const key = queue.pop()!;
      size++;
      const c = key % COLS;
      minCol = Math.min(minCol, c);
      maxCol = Math.max(maxCol, c);
      for (const nk of [
        key - COLS,
        key + COLS,
        ...(c > 0 ? [key - 1] : []),
        ...(c < COLS - 1 ? [key + 1] : []),
      ]) {
        if (cells.has(nk)) {
          cells.delete(nk);
          queue.push(nk);
        }
      }
    }
    clumps.push({ size, minCol, maxCol });
  }
  return clumps;
}

/** A cavern is three or more covered cells next to each other, across at least two columns. */
export function hasCavern(grid: Grid, seat: ReadonlyArray<readonly [number, number]>): boolean {
  return coveredClumps(grid, seat).some((c) => c.size >= 3 && c.maxCol > c.minCol);
}

function coveredEmpties(grid: Grid): Set<number> {
  const out = new Set<number>();
  for (let c = 0; c < COLS; c++) {
    let covered = false;
    for (let r = 0; r < ROWS; r++) {
      if (grid[r][c]) covered = true;
      else if (covered) out.add(r * COLS + c);
    }
  }
  return out;
}

function idleShaftColumns(grid: Grid, seat: ReadonlyArray<[number, number]>): number[] {
  const filled = cloneBoard(grid);
  for (const [r, c] of seat) filled[r][c] = 1;
  const cols: number[] = [];
  for (let c = 0; c < COLS; c++) {
    let covered = false;
    let run = 0;
    for (let r = 0; r < ROWS; r++) {
      if (filled[r][c]) {
        covered = true;
        run = 0;
      } else if (covered) {
        run++;
        if (run >= SHAFT_DEPTH) {
          cols.push(c);
          break;
        }
      }
    }
  }
  return cols;
}

/** Whether this board's shafts (if any) may stand. */
function shaftsMayStand(
  shaftCols: readonly number[],
  allowShaft: boolean,
  random: RandomSource,
): boolean {
  if (shaftCols.length === 0) return true;
  if (!allowShaft) return false;
  return shaftCols.every((c) => c <= 2) || random() < 0.25;
}

/** Every piece adds 4 cells, so a real board always has an even number. */
function evenUp(
  board: Grid,
  surface: readonly number[],
  keepClear: readonly number[],
  random: RandomSource,
): void {
  if (cellCount(board) % 2 === 0) return;
  const heights = solidHeights(board);
  const candidates = shuffle(
    range(0, COLS - 1).filter(
      (c) =>
        !keepClear.includes(c) &&
        heights[c] === surface[c] &&
        [c - 1, c + 1].some((n) => n >= 0 && n < COLS && heights[n] > heights[c]),
    ),
    random,
  );
  const col = candidates[0];
  if (col === undefined) return;
  board[ROWS - heights[col] - 1][col] = 1;
}

function biggestStep(grid: Grid): number {
  const heights = columnHeights(grid);
  let biggest = 0;
  for (let c = 0; c + 1 < COLS; c++)
    biggest = Math.max(biggest, Math.abs(heights[c] - heights[c + 1]));
  return biggest;
}

/** How far each column is below the lower of its neighbors. */
function deepestWell(grid: Grid): number {
  const heights = solidHeights(grid);
  let deepest = 0;
  for (let c = 0; c < COLS; c++) {
    const neighbours: number[] = [];
    if (c > 0) neighbours.push(heights[c - 1]);
    if (c < COLS - 1) neighbours.push(heights[c + 1]);
    deepest = Math.max(deepest, Math.min(...neighbours) - heights[c]);
  }
  return deepest;
}

/**
 * A two wide gap with a hole on one side, where an S or Z goes when the piece you want isn't
 * coming.
 */
export function constructDoubleWellSide(
  piece: 'S' | 'Z',
  random: RandomSource = Math.random,
): BuriedPocket | null {
  const board = variedBoard(random);
  const surface = columnHeights(board);

  // One of the two is a row deeper, and that's the step the piece fills.
  const left = 1 + randInt(COLS - 3, random);
  const depth = 2 + randInt(2, random);
  const deeper = random() < 0.5 ? left : left + 1;
  for (const c of [left, left + 1]) {
    // There has to be enough stack left under it.
    if (surface[c] < depth + 2) return null;
    const cut = c === deeper ? depth : depth - 1;
    for (let k = 0; k < cut; k++) board[ROWS - surface[c] + k][c] = 0;
  }

  evenUp(board, surface, [left, left + 1], random);
  if (!isBuildableStartBoard(board)) return null;
  if (!isNaturalBoard(board, 8)) return null;
  if (towerColumns(board).length > 0) return null;
  if (deepestWell(board) > MAX_WELL_DEPTH) return null;
  if (biggestStep(board) > MAX_SURFACE_STEP) return null;
  const metrics = boardMetrics(board);

  const allowShaft = random() < SHAFT_SHARE;
  for (const candidate of shuffle(inputReachableRestingPlacements(board, piece), random)) {
    const seated = pieceCells(piece, candidate.rotation, candidate.row, candidate.col);
    if (!seated.some(([, c]) => c === left || c === left + 1)) continue;
    const kind = maneuver(board, piece, candidate);
    if (kind === 'hard-drop') continue; // The point is the piece going in sideways, not dropping in.
    if (coveredGapTouches(board, seated)) continue;
    if (hasCavern(board, seated)) continue;
    if (!shaftsMayStand(idleShaftColumns(board, seated), allowShaft, random)) continue;
    const after = applyRestingPlacement(board, piece, candidate);
    const clears = (cellCount(board) + 4 - cellCount(after)) / 10;
    // It has to fit without making the board worse, whether or not it clears.
    if (boardMetrics(after).holes > metrics.holes) continue;
    return { board, piece, placement: candidate, kind, clears };
  }
  return null;
}

export function constructBuried(
  piece: Piece,
  random: RandomSource = Math.random,
): BuriedPocket | null {
  if ((piece === 'S' || piece === 'Z') && random() < 0.5)
    return constructDoubleWellSide(piece, random);
  return constructBuriedPocket(piece, random);
}
