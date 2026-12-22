/** Checks if a board could come from a real game. */

import { COLS, type Grid, ROWS } from './board.js';

/** Filled cells with nothing right under them. */
export function floatingCellCount(grid: Grid): number {
  let n = 0;
  for (let r = 0; r < ROWS - 1; r++)
    for (let c = 0; c < COLS; c++) if (grid[r][c] && !grid[r + 1][c]) n++;
  return n;
}

/** Blocks that don't connect to the floor. */
export function hasFloatingIsland(grid: Grid): boolean {
  const seen = Array.from({ length: ROWS }, () => new Array<boolean>(COLS).fill(false));
  const N = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!grid[r][c] || seen[r][c]) continue;
      const stack: Array<[number, number]> = [[r, c]];
      seen[r][c] = true;
      let grounded = false;
      while (stack.length) {
        const [cr, cc] = stack.pop()!;
        if (cr === ROWS - 1) grounded = true;
        for (const [dr, dc] of N) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (grid[nr][nc] && !seen[nr][nc]) {
            seen[nr][nc] = true;
            stack.push([nr, nc]);
          }
        }
      }
      if (!grounded) return true;
    }
  }
  return false;
}

/** Whether a board could come up in a real game. */
export function isNaturalBoard(grid: Grid, maxFloating = 4): boolean {
  return !hasFloatingIsland(grid) && floatingCellCount(grid) <= maxFloating;
}
