/** Builds the animation of an answer, frame by frame. */

import {
  applyPlacement,
  applyPlacementColored,
  cloneBoard,
  cloneColorGrid,
  type ColorGrid,
  COLS,
  fitsAt,
  fullRowIndices,
  type Grid,
  type Line,
  type Piece,
  PIECE_GROUP,
  restingCells,
  ROWS,
} from '@trainer/core';

import type { Cell } from '../board/index.js';

export interface ReplayOverlay {
  /** The piece's resting cells (their final board positions). */
  cells: readonly Cell[];
  piece: Piece;
  transform: string;
}

export interface Keyframe {
  grid: Grid;
  lookahead?: Piece;
  colorGrid?: ColorGrid;
  overlay?: ReplayOverlay;
  /** Stable identity for the overlay across a piece's frames (React key). */
  overlayKey?: number;
  /** Rows flashing before they collapse, if this frame is a line clear. */
  flashRows?: readonly number[];
}

const SPAWN_COL = 3;

function transforms(cells: readonly Cell[]): { spawn: string; align: string; rest: string } {
  const top = Math.min(...cells.map(([r]) => r));
  const left = Math.min(...cells.map(([, c]) => c));
  const dxPct = (SPAWN_COL - left) * (100 / COLS);
  const upPct = top * (100 / ROWS);
  return {
    spawn: `translate(${dxPct}%, ${-upPct}%)`,
    align: `translate(0%, ${-(upPct * 0.55)}%)`,
    rest: 'translate(0%, 0%)',
  };
}

/** For tucks. Finds a column it can fall down and then slide over from. */
function tuckOffset(
  grid: Grid,
  piece: Piece,
  rotation: number,
  restTop: number,
  restLeft: number,
): number {
  const order = [0];
  for (let d = 1; d < COLS; d++) order.push(-d, d);
  for (const h of order) {
    const chuteCol = restLeft + h;
    if (chuteCol < 0 || chuteCol >= COLS) continue;
    let clear = true;
    for (let r = 0; r <= restTop && clear; r++) {
      if (!fitsAt(grid, piece, rotation, r, chuteCol)) clear = false;
    }
    if (!clear) continue;
    const step = h > 0 ? -1 : 1;
    for (let c = chuteCol; c !== restLeft && clear; c += step) {
      if (!fitsAt(grid, piece, rotation, restTop, c)) clear = false;
    }
    if (clear && fitsAt(grid, piece, rotation, restTop, restLeft)) return h;
  }
  return 0;
}

function replayPath(grid: Grid, piece: Piece, rotation: number, rest: readonly Cell[]): string[] {
  const restTop = Math.min(...rest.map(([r]) => r));
  const restLeft = Math.min(...rest.map(([, c]) => c));
  const h = tuckOffset(grid, piece, rotation, restTop, restLeft);
  if (h === 0) {
    const t = transforms(rest);
    return [t.spawn, t.align, t.rest];
  }
  const dxPct = h * (100 / COLS);
  const upPct = restTop * (100 / ROWS);
  return [`translate(${dxPct}%, ${-upPct}%)`, `translate(${dxPct}%, 0%)`, 'translate(0%, 0%)'];
}

/** The last one is the finished board. */
export function buildReplay(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  line: Line,
  baseColors?: ColorGrid,
): Keyframe[] {
  const plies = [
    { piece: piece1, placement: line[0] },
    { piece: piece2, placement: line[1] },
  ];
  const keyframes: Keyframe[] = [];
  let current = board0;
  let currentColors = baseColors ? cloneColorGrid(baseColors) : undefined;

  plies.forEach(({ piece, placement }, i) => {
    // The box empties when the second piece comes in, like on a real NES.
    const lookahead = i === 0 ? piece2 : undefined;
    const rest = restingCells(current, piece, placement);
    if (!rest) {
      // It can't go there, so leave the board alone.
      return;
    }
    const group = PIECE_GROUP[piece];
    const preClear = cloneBoard(current);
    for (const [r, c] of rest) preClear[r][c] = 1;
    // Colors before the clear: the piece's cells painted onto the live stack.
    const preClearColors = currentColors ? cloneColorGrid(currentColors) : undefined;
    if (preClearColors) for (const [r, c] of rest) preClearColors[r][c] = group;
    const post = applyPlacement(current, piece, placement);
    const postColors = currentColors
      ? applyPlacementColored(current, currentColors, piece, placement, group).colors
      : undefined;
    const cleared = fullRowIndices(preClear);
    const path = replayPath(current, piece, placement.rotation, rest);

    for (const transform of path) {
      keyframes.push({
        grid: current,
        colorGrid: currentColors,
        lookahead,
        overlay: { cells: rest, piece, transform },
        overlayKey: i,
      });
    }

    // Wait a moment before it locks.
    keyframes.push({
      grid: current,
      colorGrid: currentColors,
      lookahead,
      overlay: { cells: rest, piece, transform: path[path.length - 1] },
      overlayKey: i,
    });

    if (cleared.length) {
      keyframes.push({
        grid: preClear,
        colorGrid: preClearColors,
        lookahead,
        flashRows: cleared,
      });
      keyframes.push({ grid: post, colorGrid: postColors, lookahead });
    } else {
      keyframes.push({ grid: post, colorGrid: postColors, lookahead });
    }
    current = post;
    currentColors = postColors;
  });

  keyframes.push({ grid: current, colorGrid: currentColors });
  return keyframes;
}
