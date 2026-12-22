/** What the bots work out about a board without asking the engine. */

import { COLS, type Grid, gridFromRows, type Piece, ROWS } from '@trainer/core';
import { BUTTON, ORIENTATION_CELLS, ORIENTATION_PIECE, ROTATION_TABLE } from '@trainer/game';

export { COLS, ROWS };

export const PIECE_ORIENTATIONS: Record<Piece, number[]> = {
  T: [],
  J: [],
  Z: [],
  O: [],
  S: [],
  L: [],
  I: [],
};
ORIENTATION_PIECE.forEach((piece, id) => PIECE_ORIENTATIONS[piece].push(id));

/** A flat 200-cell 0/1 board (row-major), the pilot's working representation. */
export type Cells = Uint8Array;

/** Converts the flat ROM-space board to core's row-major Grid. */
export function cellsToGrid(cells: Cells): Grid {
  return gridFromRows(
    Array.from({ length: ROWS }, (_, r) =>
      Array.from({ length: COLS }, (_, c) => cells[r * COLS + c]),
    ),
  );
}

/** Converts a core Grid back to the flat ROM-space board. */
export function gridToCells(grid: Grid): Cells {
  const out = new Uint8Array(200);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) out[r * COLS + c] = grid[r][c] ? 1 : 0;
  return out;
}

export function cellsEqual(a: Cells, b: Cells): boolean {
  for (let i = 0; i < 200; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The board's current max stack height and count of covered (buried) holes. */
export function stackMetrics(cells: Cells): { height: number; holes: number } {
  let height = 0;
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let top = -1;
    for (let r = 0; r < ROWS; r++) {
      if (cells[r * COLS + c]) {
        if (top < 0) top = r;
      } else if (top >= 0) {
        holes++;
      }
    }
    if (top >= 0) height = Math.max(height, ROWS - top);
  }
  return { height, holes };
}

export function validAt(cells: Cells, orient: number, x: number, y: number): boolean {
  for (const [dy, dx] of ORIENTATION_CELLS[orient]) {
    const r = y + dy;
    const c = x + dx;
    if (r >= ROWS || c < 0 || c >= COLS) return false;
    if (r >= 0 && cells[r * COLS + c]) return false;
  }
  return true;
}

/** Null when it can't get in. */
export function restRow(cells: Cells, orient: number, x: number): number | null {
  let y = 0;
  if (!validAt(cells, orient, x, y)) return null;
  while (validAt(cells, orient, x, y + 1)) y++;
  return y;
}

export function placeAndClear(cells: Cells, orient: number, x: number, y: number): Cells {
  const out = cells.slice();
  for (const [dy, dx] of ORIENTATION_CELLS[orient]) {
    const r = y + dy;
    if (r >= 0) out[r * COLS + x + dx] = 1;
  }
  for (let r = 0; r < ROWS; r++) {
    let full = true;
    for (let c = 0; c < COLS; c++) if (!out[r * COLS + c]) full = false;
    if (full) {
      out.copyWithin(COLS, 0, r * COLS);
      out.fill(0, 0, COLS);
    }
  }
  return out;
}

export function afterHardDrop(cells: Cells, orient: number, x: number): Cells | null {
  const y = restRow(cells, orient, x);
  if (y === null) return null;
  return placeAndClear(cells, orient, x, y);
}

export function countFilled(cells: Cells): number {
  let n = 0;
  for (let i = 0; i < 200; i++) n += cells[i];
  return n;
}

export function clearsFromBoards(before: Cells, after: Cells): number {
  return (countFilled(before) + 4 - countFilled(after)) / 10;
}

export interface PlacementOption {
  orient: number;
  x: number;
  clears: number;
  newHoles: number;
  /** Max stack height after the placement. */
  height: number;
}

/**
 * What stops a player from getting a piece somewhere: where it starts, how fast it falls, and their
 * hands.
 */
export interface ReachContext {
  /** The piece's spawn column (origin x). */
  spawnX: number;
  /** Gravity at the current level (frames per row). */
  framesPerRow: number;
  /** Frames per lateral tap cycle. */
  tapPeriod: number;
  /** Frames the piece falls untouched before the first input (think time). */
  delayFrames: number;
}

/** Whether they can get it there before it lands. */
export function isReachable(cells: Cells, orient: number, x: number, reach: ReachContext): boolean {
  const dir = Math.sign(x - reach.spawnX);
  if (dir === 0) return true;
  const rest = restRow(cells, orient, x);
  if (rest === null) return false;
  // It falls while they tap, so follow both.
  for (let c = reach.spawnX + dir; dir > 0 ? c <= x : c >= x; c += dir) {
    const arriveFrame = reach.delayFrames + Math.abs(c - reach.spawnX) * reach.tapPeriod;
    const arriveRow = Math.floor(arriveFrame / reach.framesPerRow);
    // Leave a row to spare, but only when they've already waited a while.
    const margin = reach.delayFrames > 0 ? 1 : 0;
    if (c === x) return arriveRow <= rest - margin;
    let surface = ROWS;
    if (c >= 0 && c < COLS) {
      for (let r = 0; r < ROWS; r++) {
        if (cells[r * COLS + c]) {
          surface = r;
          break;
        }
      }
    }
    if (arriveRow >= surface - margin) return false;
  }
  return true;
}

/** How much higher the stack can get before a longbar can't reach the well. */
export function wellAccessMargin(cells: Cells, reach: ReachContext, wellCol: number): number {
  const dir = Math.sign(wellCol - reach.spawnX);
  if (dir === 0) return ROWS;
  let margin = ROWS;
  for (let c = reach.spawnX + dir; dir > 0 ? c <= wellCol : c >= wellCol; c += dir) {
    const arriveRow = Math.floor(
      (Math.abs(c - reach.spawnX) * reach.tapPeriod) / reach.framesPerRow,
    );
    let surface = ROWS;
    for (let r = 0; r < ROWS; r++) {
      if (cells[r * COLS + c]) {
        surface = r;
        break;
      }
    }
    // It has to clear the columns on the way, and only fit into the well itself.
    const slack = c === wellCol ? surface - arriveRow : surface - 1 - arriveRow;
    margin = Math.min(margin, slack);
  }
  return margin;
}

/** Frame-exact dry-run of the pilot's steering routine. */
export function simulateSteer(
  cells: Cells,
  spawnOrient: number,
  spawnX: number,
  spawnY: number,
  targetOrient: number,
  targetX: number,
  timing: {
    framesPerRow: number;
    tapPeriod: number;
    delayFrames: number;
    /** 1 when they're still holding that direction, because they have to let go first. */
    lateralStartDelay: number;
  },
): { orient: number; x: number } | null {
  let orient = spawnOrient;
  let x = spawnX;
  let y = spawnY;
  if (!validAt(cells, orient, x, y)) return null;
  let tapPhase = 0;
  let lateralHold = timing.lateralStartDelay;
  let rotatedLastFrame = false;
  let delay = timing.delayFrames;
  let dropAcc = 0;
  for (let frame = 0; frame < 600; frame++) {
    if (delay > 0) {
      delay--;
      rotatedLastFrame = false;
    } else {
      // Has to match how the inputs are really sent.
      if (orient !== targetOrient && !rotatedLastFrame) {
        const press = rotationPress(orient, targetOrient);
        const next = ROTATION_TABLE[orient][press === BUTTON.A ? 1 : 0];
        if (validAt(cells, next, x, y)) orient = next;
        rotatedLastFrame = true;
      } else {
        rotatedLastFrame = false;
      }
      if (x !== targetX) {
        if (lateralHold > 0) {
          lateralHold--;
        } else {
          if (tapPhase % timing.tapPeriod === 0) {
            const dx = x < targetX ? 1 : -1;
            if (validAt(cells, orient, x + dx, y)) x += dx;
          }
          tapPhase++;
        }
      }
    }
    dropAcc += 1 / timing.framesPerRow;
    while (dropAcc >= 1) {
      dropAcc -= 1;
      if (validAt(cells, orient, x, y + 1)) {
        y++;
      } else {
        return { orient, x };
      }
    }
  }
  return { orient, x };
}

export function enumeratePlacements(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption[] {
  const before = stackMetrics(cells);
  const out: PlacementOption[] = [];
  for (const orient of PIECE_ORIENTATIONS[piece]) {
    for (let x = -2; x < COLS + 2; x++) {
      if (!isReachable(cells, orient, x, reach)) continue;
      const after = afterHardDrop(cells, orient, x);
      if (!after) continue;
      const m = stackMetrics(after);
      out.push({
        orient,
        x,
        clears: clearsFromBoards(cells, after),
        newHoles: m.holes - before.holes,
        height: m.height,
      });
    }
  }
  return out;
}

/** Clear something now, whatever makes the least mess. */
export function burnPlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption | null {
  const clearing = enumeratePlacements(cells, piece, reach).filter((p) => p.clears > 0);
  clearing.sort((a, b) => a.newHoles - b.newHoles || a.height - b.height || b.clears - a.clears);
  return clearing[0] ?? null;
}

/** A safe boring placement: fewest new holes, then lowest stack. */
export function safePlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption | null {
  const all = enumeratePlacements(cells, piece, reach);
  all.sort((a, b) => a.newHoles - b.newHoles || a.height - b.height);
  return all[0] ?? null;
}

export function bailPlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption | null {
  const all = enumeratePlacements(cells, piece, reach);
  all.sort((a, b) => a.height - b.height || a.newHoles - b.newHoles);
  return all[0] ?? null;
}

/** Rows that are waiting on different columns, so one longbar can't fix them all. */
export function splitReadyColumns(cells: Cells): number {
  const firstFilled: number[] = [];
  for (let c = 0; c < COLS; c++) {
    let top = ROWS;
    for (let r = 0; r < ROWS; r++) {
      if (cells[r * COLS + c]) {
        top = r;
        break;
      }
    }
    firstFilled.push(top);
  }
  const stuck = new Set<number>();
  for (let r = 0; r < ROWS; r++) {
    let hole = -1;
    let filled = 0;
    for (let c = 0; c < COLS; c++) {
      if (cells[r * COLS + c]) filled++;
      else hole = c;
    }
    if (filled !== COLS - 1) continue;
    const covered = firstFilled[hole] < r;
    const nL = hole === 0 ? -1 : firstFilled[hole - 1];
    const nR = hole === COLS - 1 ? -1 : firstFilled[hole + 1];
    const deepShaft = r >= nL + 2 && r >= nR + 2;
    if (covered || deepShaft) stuck.add(hole);
  }
  return stuck.size;
}

/** Narrow holes of four or more, not counting the well. */
export function extraShafts(cells: Cells): number {
  const heights: number[] = [];
  for (let c = 0; c < COLS; c++) {
    let h = 0;
    for (let r = 0; r < ROWS; r++) {
      if (cells[r * COLS + c]) {
        h = ROWS - r;
        break;
      }
    }
    heights.push(h);
  }
  let n = 0;
  for (let c = 0; c < COLS - 1; c++) {
    const left = c === 0 ? ROWS : heights[c - 1];
    const right = heights[c + 1];
    if (Math.min(left, right) - heights[c] >= 4) n++;
  }
  return n;
}

/** Problems that clean stacking won't fix. */
export function structureDebt(cells: Cells): number {
  return extraShafts(cells) + splitReadyColumns(cells);
}

/** The move that fixes the most of that, even if it makes a small mess. */
export function structureFixPlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption | null {
  const options = enumeratePlacements(cells, piece, reach);
  let best: PlacementOption | null = null;
  let bestDebt = Number.POSITIVE_INFINITY;
  for (const opt of options) {
    const after = afterHardDrop(cells, opt.orient, opt.x);
    if (!after) continue;
    const debt = structureDebt(after);
    if (
      debt < bestDebt ||
      (debt === bestDebt &&
        best !== null &&
        (opt.newHoles < best.newHoles ||
          (opt.newHoles === best.newHoles && opt.height < best.height)))
    ) {
      best = opt;
      bestDebt = debt;
    }
  }
  return best;
}

/** The column most rows are waiting on. Null when no row is one cell short. */
export function wellColumn(cells: Cells): number | null {
  for (let r = 0; r < ROWS; r++) {
    let hole = -1;
    let filled = 0;
    for (let c = 0; c < COLS; c++) {
      if (cells[r * COLS + c]) filled++;
      else hole = c;
    }
    if (filled === COLS - 1) return hole;
  }
  return null;
}

/**
 * No longbar, the well is too deep to burn, and the stack is getting high. Cover the well and dig
 * later, like a real player would.
 */
export function wellBurialPlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
): PlacementOption | null {
  const col = wellColumn(cells);
  if (col === null) return null;
  const options = enumeratePlacements(cells, piece, reach).filter((opt) => {
    for (const [, dx] of ORIENTATION_CELLS[opt.orient]) if (opt.x + dx === col) return true;
    return false;
  });
  options.sort((a, b) => a.newHoles - b.newHoles || a.height - b.height);
  return options[0] ?? null;
}

export function wellStaysOpen(cells: Cells, wellCol: number): boolean {
  let seen = false;
  for (let r = 0; r < ROWS; r++) {
    if (cells[r * COLS + wellCol]) seen = true;
    else if (seen) return false;
  }
  return true;
}

/** A burn that keeps the well open. */
export function skimPlacement(
  cells: Cells,
  piece: Piece,
  reach: ReachContext,
  maxDirt: number,
): PlacementOption | null {
  const col = wellColumn(cells);
  if (col === null) return null;
  const options = enumeratePlacements(cells, piece, reach).filter((opt) => {
    if (opt.clears < 1 || opt.newHoles > maxDirt) return false;
    const after = afterHardDrop(cells, opt.orient, opt.x);
    return after !== null && wellStaysOpen(after, col);
  });
  options.sort((a, b) => a.newHoles - b.newHoles || a.clears - b.clears || a.height - b.height);
  return options[0] ?? null;
}

/** How far the column next to the well sticks up over the rows waiting for a longbar. */
export function skimLedgeGap(cells: Cells): number | null {
  const col = wellColumn(cells);
  if (col === null) return null;
  let bankTop = -1;
  for (let r = 0; r < ROWS; r++) {
    let filled = 0;
    for (let c = 0; c < COLS; c++) if (cells[r * COLS + c]) filled++;
    if (filled === COLS - 1 && !cells[r * COLS + col]) {
      bankTop = r;
      break;
    }
  }
  if (bankTop < 0) return null;
  const ledgeCol = col > 0 ? col - 1 : col + 1;
  let surface = ROWS;
  for (let r = 0; r < ROWS; r++) {
    if (cells[r * COLS + ledgeCol]) {
      surface = r;
      break;
    }
  }
  return bankTop - surface;
}

/** Rows with one cell missing. */
export function readyRows(cells: Cells): number {
  let n = 0;
  for (let r = 0; r < ROWS; r++) {
    let filled = 0;
    for (let c = 0; c < COLS; c++) if (cells[r * COLS + c]) filled++;
    if (filled === COLS - 1) n++;
  }
  return n;
}

/** Find the hard-drop (orient, x) reproducing the engine's resulting board. */
export function matchHardDrop(
  cells: Cells,
  piece: Piece,
  srBoard: Cells,
): { orient: number; x: number } | null {
  for (const orient of PIECE_ORIENTATIONS[piece]) {
    for (let x = -2; x < COLS + 2; x++) {
      const result = afterHardDrop(cells, orient, x);
      if (result && cellsEqual(result, srBoard)) return { orient, x };
    }
  }
  return null;
}

export function matchResting(
  cells: Cells,
  piece: Piece,
  srBoard: Cells,
): { orient: number; x: number; y: number } | null {
  for (const orient of PIECE_ORIENTATIONS[piece]) {
    for (let x = -2; x < COLS + 2; x++) {
      for (let y = 0; y < ROWS; y++) {
        if (!validAt(cells, orient, x, y)) continue;
        if (validAt(cells, orient, x, y + 1)) continue; // not resting
        const out = placeAndClear(cells, orient, x, y);
        if (cellsEqual(out, srBoard)) return { orient, x, y };
      }
    }
  }
  return null;
}

export function rotationPress(from: number, to: number): number {
  if (from === to) return 0;
  // Walk clockwise first (A steps through ROTATION_TABLE's successors[1]).
  let cur = from;
  for (let steps = 1; steps <= 2; steps++) {
    cur = ROTATION_TABLE[cur][1];
    if (cur === to) return BUTTON.A;
  }
  return BUTTON.B;
}
