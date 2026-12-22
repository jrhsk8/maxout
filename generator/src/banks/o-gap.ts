/** Carves a gap only an O fills, so a tuck or spin can come second. */

import {
  applyRestingPlacement,
  cellCount,
  cloneBoard,
  enumerateResting,
  fullRowCount,
  type Grid,
  type RestingPlacement,
} from '@trainer/core';

export interface OGap {
  board0: Grid;
  oCol: number;
  oPlacement: RestingPlacement;
}

/** Leaves a 2 by 2 hole for the O to fill. Null when there's no room. */
export function carveOGap(board: Grid, footprint: ReadonlySet<number>): OGap | null {
  for (let row = 1; row < 19; row++) {
    for (let col = 0; col < 9; col++) {
      const cells: Array<[number, number]> = [
        [row - 1, col],
        [row - 1, col + 1],
        [row, col],
        [row, col + 1],
      ];
      if (cells.some(([r, c]) => !board[r][c] || footprint.has(r * 10 + c))) continue;
      if (board[row - 2]?.[col] || board[row - 2]?.[col + 1]) continue; // The gap must stay open above for the O to drop in.
      const board0 = cloneBoard(board);
      for (const [r, c] of cells) board0[r][c] = 0;
      if (fullRowCount(board0) > 0) continue;
      const o = enumerateResting(board0, 'O')
        .filter((p) => p.col === col)
        .sort((a, b) => b.row - a.row)[0];
      if (!o || o.row !== row - 1) continue;
      if (cellCount(applyRestingPlacement(board0, 'O', o)) !== cellCount(board)) continue; // The O must refill the carve exactly.
      return { board0, oCol: col, oPlacement: o };
    }
  }
  return null;
}
