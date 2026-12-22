/**
 * Replays a saved game's button presses and splits it into one entry per piece: the board before,
 * the piece, and the board after.
 */

import type { Piece } from '@trainer/core';
import { createNesGame, type NesGameOptions } from '@trainer/game';

export interface ExtractedPlacement {
  /** 1-based piece number in the game. */
  index: number;
  /** The logical board at this piece's spawn (200 cells, nonzero = filled). */
  boardBefore: Uint8Array;
  piece: Piece;
  /** Null when the next box couldn't be read. */
  nextPiece: Piece | null;
  level: number;
  lines: number;
  score: number;
  /** The board when the next piece appears. */
  boardAfter: Uint8Array;
  scoreAfter: number;
  frame: number;
  /** Set when we lost track of some pieces right before this one. */
  gapBefore?: string;
}

/** Replays `inputs` from the game's start and returns every placement. */
export function extractPlacements(
  options: NesGameOptions,
  inputs: ArrayLike<number>,
): ExtractedPlacement[] {
  const game = createNesGame(options);
  const out: ExtractedPlacement[] = [];
  let seenSpawns = 0;

  const recordSpawn = () => {
    const s = game.state();
    if (s.spawnCount <= seenSpawns || s.piece === null) return;
    seenSpawns = s.spawnCount;
    const board = Uint8Array.from(s.board);
    if (out.length > 0) {
      out[out.length - 1].boardAfter = board;
      out[out.length - 1].scoreAfter = s.score;
    }
    out.push({
      index: seenSpawns,
      boardBefore: board,
      piece: s.piece.piece,
      nextPiece: s.nextPiece,
      level: s.level,
      lines: s.lines,
      score: s.score,
      boardAfter: board,
      scoreAfter: s.score,
      frame: s.frame,
    });
  };

  recordSpawn();
  const maxFrames = inputs.length + 60 * 60 * 5;
  for (let frame = 0; frame < maxFrames && !game.state().gameOver; frame++) {
    game.advanceFrame(frame < inputs.length ? inputs[frame] : 0);
    recordSpawn();
  }

  const end = game.state();
  if (out.length > 0) {
    out[out.length - 1].boardAfter = Uint8Array.from(end.board);
    out[out.length - 1].scoreAfter = end.score;
  }
  return out;
}
