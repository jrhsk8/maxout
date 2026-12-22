/** Draws a game on a canvas. Every live board uses this. */

import type { NesGameSnapshot } from '@trainer/game';

import { type ColorGroup, PIECE_GROUP } from '../board/index.js';
import { tileImage } from './tiles.js';

export { FRAME_MS } from '@trainer/game';

export const CELL = 22;

/** Draws a game snapshot (display board and sprite) to a 10x20-cell canvas. */

/** Optional on-board guide overlays, drawn after the board and sprite. */
export interface DrawGuides {
  lowStackModifier?: number;
}

export function drawGame(
  canvas: HTMLCanvasElement | null,
  s: NesGameSnapshot,
  flashEnabled = true,
  guides?: DrawGuides,
): void {
  // `desynchronized` gets the picture on screen a frame or two sooner.
  const ctx = canvas?.getContext('2d', { desynchronized: true });
  if (!canvas || !ctx) return;
  ctx.imageSmoothingEnabled = false;
  const flashing = flashEnabled && s.tetrisFlash;
  ctx.fillStyle = flashing ? '#bcbcbc' : '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  for (let i = 0; i < 200; i++) {
    let group = s.displayBoard[i] as ColorGroup | 0;
    if (group) {
      // Gym marks the next well in another color (tapqty.asm).
      if (s.tapQtyNextWell !== null && i % 10 === s.tapQtyNextWell) group = 2;
      const x = (i % 10) * CELL;
      const y = Math.floor(i / 10) * CELL;
      if (flashing) ctx.fillRect(x, y, CELL, CELL);
      ctx.drawImage(tileImage(group, s.level), x, y, CELL, CELL);
    }
  }
  if (s.sprite) {
    const group = PIECE_GROUP[s.sprite.piece];
    for (const [row, col] of s.sprite.cells) {
      if (row >= 0) {
        if (flashing) ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
        ctx.drawImage(tileImage(group, s.level), col * CELL, row * CELL, CELL, CELL);
      }
    }
  }
  if (guides?.lowStackModifier != null) {
    // Topping out is in row 19 minus the modifier, so the line goes just below it.
    const y = (20 - guides.lowStackModifier) * CELL;
    ctx.save();
    ctx.strokeStyle = 'rgba(252, 252, 252, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
    ctx.restore();
  }
}
