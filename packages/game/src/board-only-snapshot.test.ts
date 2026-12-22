/**
 * Checks boardOnlySnapshot's defaults: the fixed board-only shape every display-only surface gets
 * for free when it omits a field, and that the board it is handed becomes both the logical and
 * display layer.
 */

import { describe, expect, it } from 'vitest';

import { boardOnlySnapshot } from './board-only-snapshot.js';

const board = new Uint8Array(200);
board[0] = 1;

describe('boardOnlySnapshot', () => {
  it('uses the passed board as both the logical and display layer', () => {
    const snapshot = boardOnlySnapshot({ board, nextPiece: null, score: 0, lines: 0, level: 0 });
    expect(snapshot.board).toBe(board);
    expect(snapshot.displayBoard).toBe(board);
  });

  it('defaults sprite, frame, gameOver, and endReason when they are omitted', () => {
    const snapshot = boardOnlySnapshot({ board, nextPiece: null, score: 0, lines: 0, level: 0 });
    expect(snapshot.sprite).toBeNull();
    expect(snapshot.frame).toBe(0);
    expect(snapshot.gameOver).toBe(false);
    expect(snapshot.endReason).toBeNull();
  });

  it('takes the given sprite, frame, gameOver, and endReason over the defaults', () => {
    const sprite = { piece: 'T', orientationId: 0x00, x: 5, y: 5, cells: [] } as const;
    const snapshot = boardOnlySnapshot({
      board,
      nextPiece: null,
      score: 0,
      lines: 0,
      level: 0,
      sprite,
      frame: 42,
      gameOver: true,
      endReason: 'topout',
    });
    expect(snapshot.sprite).toBe(sprite);
    expect(snapshot.frame).toBe(42);
    expect(snapshot.gameOver).toBe(true);
    expect(snapshot.endReason).toBe('topout');
  });

  it('the fixed board-only shape: no piloted piece, no dissolve, no Tap Quantity well', () => {
    const snapshot = boardOnlySnapshot({ board, nextPiece: null, score: 0, lines: 0, level: 0 });
    expect(snapshot.tetrisFlash).toBe(false);
    expect(snapshot.piece).toBeNull();
    expect(snapshot.spawnCount).toBe(0);
    expect(snapshot.clearing).toBeNull();
    expect(snapshot.tapQtyNextWell).toBeNull();
  });

  it('carries the passed nextPiece, score, lines, and level through unchanged', () => {
    const snapshot = boardOnlySnapshot({ board, nextPiece: 'L', score: 1200, lines: 4, level: 5 });
    expect(snapshot.nextPiece).toBe('L');
    expect(snapshot.score).toBe(1200);
    expect(snapshot.lines).toBe(4);
    expect(snapshot.level).toBe(5);
  });
});
