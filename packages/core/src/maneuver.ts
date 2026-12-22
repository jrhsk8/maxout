/** Says if a move is a drop, tuck, spin or spintuck. */

import { COLS, type Grid } from './board.js';
import { slideReachableAtSpeed, spinReachableAtSpeed } from './nes-reachability.js';
import type { Piece } from './pieces.js';
import { fitsAt, hardDropRow, pieceCells, type RestingPlacement, stateKey } from './placement.js';
import { traverse } from './traversal.js';

function isHardDrop(grid: Grid, piece: Piece, placement: RestingPlacement): boolean {
  return hardDropRow(grid, piece, placement.rotation, placement.col) === placement.row;
}

function transKey(row: number, col: number): number {
  return stateKey(0, row, col);
}

/** Whether the piece can get there without rotating on the way down. */
function translationReachable(
  grid: Grid,
  piece: Piece,
  rotation: number,
  targetRow: number,
  targetCol: number,
): boolean {
  const seeds: Array<[number, number]> = [];
  for (let c = 0; c < COLS; c++) seeds.push([0, c]);
  return traverse(seeds, {
    key: ([r, c]) => transKey(r, c),
    accepts: ([r, c]) => fitsAt(grid, piece, rotation, r, c),
    neighbors: ([r, c], visit) => {
      visit([r + 1, c]);
      visit([r, c - 1]);
      visit([r, c + 1]);
    },
    stopAt: ([r, c]) => r === targetRow && c === targetCol,
  }).stopped;
}

export type ManeuverKind = 'hard-drop' | 'tuck' | 'spin';

export function maneuver(grid: Grid, piece: Piece, placement: RestingPlacement): ManeuverKind {
  if (isHardDrop(grid, piece, placement)) return 'hard-drop';
  return translationReachable(grid, piece, placement.rotation, placement.row, placement.col)
    ? 'tuck'
    : 'spin';
}

/** A tuck you can only make at 19 speed by rotating at the last second. */
export function isSpintuck(grid: Grid, piece: Piece, placement: RestingPlacement): boolean {
  if (maneuver(grid, piece, placement) !== 'tuck') return false;
  if (slideReachableAtSpeed(grid, piece, placement)) return false;
  return spinReachableAtSpeed(grid, piece, placement);
}

/** An O that has to go two columns under an overhang. */
export function isODoubletuck(grid: Grid, placement: RestingPlacement): boolean {
  if (maneuver(grid, 'O', placement) !== 'tuck') return false;
  const cells = pieceCells('O', placement.rotation, placement.row, placement.col);
  const topByCol = new Map<number, number>();
  for (const [r, c] of cells) topByCol.set(c, Math.min(topByCol.get(c) ?? r, r));
  for (const [c, top] of topByCol) {
    let covered = false;
    for (let r = 0; r < top; r++) {
      if (grid[r][c]) {
        covered = true;
        break;
      }
    }
    if (!covered) return false;
  }
  return true;
}
