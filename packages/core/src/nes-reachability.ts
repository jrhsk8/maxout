/** What you can reach at level 19 on DAS. Used to tell a spintuck from a tuck. */

import { COLS, type Grid } from './board.js';
import { ORIENTATIONS, type Piece, wrapIndex } from './pieces.js';
import { fitsAt, pieceCells, type RestingPlacement, rotationDelta, stateKey } from './placement.js';
import { traverse } from './traversal.js';

function inFreeSpace(
  grid: Grid,
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
): boolean {
  for (const [r, c] of pieceCells(piece, rotation, row, col)) {
    for (let rr = r - 1; rr >= 0; rr--) if (grid[rr][c]) return false;
  }
  return true;
}

function key(rotation: number, row: number, col: number, usedLipShift: number): number {
  return stateKey(rotation, row, col) * 2 + usedLipShift;
}

interface SpeedOptions {
  /** Whether it can rotate on the way down. */
  allowSpin: boolean;
}

/** Whether a DAS player could get it there at level 19. */
function reachableAtSpeed(
  grid: Grid,
  piece: Piece,
  target: RestingPlacement,
  opts: SpeedOptions,
): boolean {
  const nRot = ORIENTATIONS[piece].length;
  const startRots = opts.allowSpin
    ? Array.from({ length: nRot }, (_, r) => r)
    : [wrapIndex(target.rotation, nRot)];
  const targetRot = wrapIndex(target.rotation, nRot);

  type Node = { rotation: number; row: number; col: number; used: number };

  const seeds: Node[] = [];
  for (const rot of startRots)
    for (let c = 0; c < COLS; c++) seeds.push({ rotation: rot, row: 0, col: c, used: 0 });

  return traverse(seeds, {
    key: (n) => key(n.rotation, n.row, n.col, n.used),
    accepts: (n) => fitsAt(grid, piece, n.rotation, n.row, n.col),
    stopAt: (n) =>
      n.rotation === targetRot &&
      n.row === target.row &&
      n.col === target.col &&
      !fitsAt(grid, piece, n.rotation, n.row + 1, n.col),
    neighbors: ({ rotation, row, col, used }, visit) => {
      visit({ rotation, row: row + 1, col, used });

      for (const d of [-1, 1] as const) {
        const nc = col + d;
        if (!fitsAt(grid, piece, rotation, row, nc)) continue;
        if (inFreeSpace(grid, piece, rotation, row, nc)) {
          visit({ rotation, row, col: nc, used });
        } else if (used === 0) {
          visit({ rotation, row, col: nc, used: 1 });
        }
      }

      // Rotating is one press, so it can happen at any height.
      if (opts.allowSpin && nRot > 1) {
        for (const d of [1, nRot - 1]) {
          const nrot = (rotation + d) % nRot;
          const [dr, dc] = rotationDelta(piece, rotation, nrot);
          visit({ rotation: nrot, row: row + dr, col: col + dc, used });
        }
      }
    },
  }).stopped;
}

export function slideReachableAtSpeed(
  grid: Grid,
  piece: Piece,
  placement: RestingPlacement,
): boolean {
  return reachableAtSpeed(grid, piece, placement, { allowSpin: false });
}

export function spinReachableAtSpeed(
  grid: Grid,
  piece: Piece,
  placement: RestingPlacement,
): boolean {
  return reachableAtSpeed(grid, piece, placement, { allowSpin: true });
}
