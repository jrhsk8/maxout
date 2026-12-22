/** Prints boards in the terminal. */

import { COLS, type Grid, ROWS } from '@trainer/core';

export function renderBoard(board: Grid | string): string {
  const rows: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    let cells = '';
    for (let c = 0; c < COLS; c++) {
      const filled = typeof board === 'string' ? board[r * COLS + c] === '1' : Boolean(board[r][c]);
      cells += filled ? '█' : '·';
    }
    if (cells.includes('█')) rows.push(`  r${String(r).padStart(2)} ${cells}`);
  }
  return rows.join('\n');
}
