/** Makes a game snapshot that's only a board, for places that aren't playing a game. */

import type { Piece } from '@trainer/core';

import type { NesGameSnapshot } from './frame-engine.js';

export interface BoardOnlySnapshotFields {
  board: Uint8Array;
  nextPiece: Piece | null;
  score: number;
  lines: number;
  level: number;
  sprite?: NesGameSnapshot['sprite'];
  frame?: number;
  gameOver?: boolean;
  endReason?: NesGameSnapshot['endReason'];
}

export function boardOnlySnapshot(fields: BoardOnlySnapshotFields): NesGameSnapshot {
  return {
    board: fields.board,
    displayBoard: fields.board,
    tetrisFlash: false,
    piece: null,
    sprite: fields.sprite ?? null,
    nextPiece: fields.nextPiece,
    score: fields.score,
    lines: fields.lines,
    level: fields.level,
    frame: fields.frame ?? 0,
    spawnCount: 0,
    gameOver: fields.gameOver ?? false,
    endReason: fields.endReason ?? null,
    clearing: null,
    tapQtyNextWell: null,
    dasCounter: 0,
    playState: 1,
  };
}
