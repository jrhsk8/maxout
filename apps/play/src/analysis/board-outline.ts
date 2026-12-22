/** Outlines the piece being graded on the Analysis board. */

import { CELL } from '../game/draw.js';
import type { PlacementCell } from './top-moves.js';

const OUTLINE_COLOR = '#3cbcfc';

export function strokeCellOutline(
  canvas: HTMLCanvasElement | null,
  cells: readonly PlacementCell[],
) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const has = new Set(cells.map(([r, c]) => r * 10 + c));
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [r, c] of cells) {
    const x = c * CELL;
    const y = r * CELL;
    if (!has.has((r - 1) * 10 + c)) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + CELL, y);
    }
    if (!has.has((r + 1) * 10 + c)) {
      ctx.moveTo(x, y + CELL);
      ctx.lineTo(x + CELL, y + CELL);
    }
    if (c === 0 || !has.has(r * 10 + c - 1)) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + CELL);
    }
    if (c === 9 || !has.has(r * 10 + c + 1)) {
      ctx.moveTo(x + CELL, y);
      ctx.lineTo(x + CELL, y + CELL);
    }
  }
  ctx.stroke();
}
