/**
 * Builds the boards Analysis draws: when the piece spawns, after your move, and after each of the
 * engine's moves.
 */

import type { Piece } from '@trainer/core';
import { boardOnlySnapshot, type NesGameSnapshot } from '@trainer/game';
import { nesLevelForLines } from '@trainer/game';

import { PIECE_GROUP } from '../board/index.js';
import type { ReplayStream } from '../capture/index.js';
import type { ExtractedPlacement } from './extract.js';

export interface AnalysisChrome {
  startLevel: number;
  capLevel?: number;
}

export interface AnalysisFrame {
  board: Uint8Array;
  score: number;
  lines: number;
  level: number;
  nextPiece: Piece | null;
}

function countCells(board: ArrayLike<number>): number {
  let n = 0;
  for (let i = 0; i < board.length; i++) if (board[i]) n++;
  return n;
}

// A piece adds 4 cells and a line removes 10, so the count says how many cleared.
function clearedLines(before: Uint8Array, after: ArrayLike<number>): number {
  return Math.max(0, Math.round((countCells(before) + 4 - countCells(after)) / 10));
}

function levelFor(lines: number, spawnLevel: number, chrome: AnalysisChrome | null): number {
  if (!chrome) return spawnLevel;
  const level = nesLevelForLines(chrome.startLevel, lines);
  return chrome.capLevel != null ? Math.min(level, chrome.capLevel) : level;
}

export function spawnFrame(p: ExtractedPlacement): AnalysisFrame {
  return {
    board: p.boardBefore,
    score: p.score,
    lines: p.lines,
    level: p.level,
    nextPiece: p.nextPiece,
  };
}

/** The state after the played piece locked and its clears settled. */
export function afterFrame(
  p: ExtractedPlacement,
  next: ExtractedPlacement | undefined,
  chrome: AnalysisChrome | null,
): AnalysisFrame {
  const lines = next ? next.lines : p.lines + clearedLines(p.boardBefore, p.boardAfter);
  const level = next ? next.level : levelFor(lines, p.level, chrome);
  return { board: p.boardAfter, score: p.scoreAfter, lines, level, nextPiece: p.nextPiece };
}

/** Null when there's no legal move. */
export function bestFrame(
  p: ExtractedPlacement,
  resultingBoard: string | null,
  chrome: AnalysisChrome | null,
): AnalysisFrame | null {
  if (!resultingBoard) return null;
  const board = new Uint8Array(200);
  const group = PIECE_GROUP[p.piece];
  for (let i = 0; i < 200; i++) {
    if (resultingBoard[i] === '1') board[i] = p.boardBefore[i] || group;
  }
  const lines = p.lines + clearedLines(p.boardBefore, board);
  const level = levelFor(lines, p.level, chrome);
  return { board, score: p.score, lines, level, nextPiece: p.nextPiece };
}

/** The board the capture card saw. */
export function replayFrame(p: ExtractedPlacement, replay: ReplayStream): AnalysisFrame | null {
  const f = replay.frames[p.frame];
  if (!f) return null;
  return {
    board: f.board,
    score: f.score ?? p.score,
    lines: f.lines ?? p.lines,
    level: f.level ?? p.level,
    nextPiece: f.next ?? p.nextPiece,
  };
}

export function animationSprite(
  piece: Piece,
  cells: readonly (readonly [number, number])[],
): NesGameSnapshot['sprite'] {
  return { piece, orientationId: 0, x: 0, y: 0, cells } as NesGameSnapshot['sprite'];
}

export function frameSnapshot(
  f: AnalysisFrame,
  sprite: NesGameSnapshot['sprite'] = null,
): NesGameSnapshot {
  return boardOnlySnapshot({
    board: f.board,
    sprite,
    nextPiece: f.nextPiece,
    score: f.score,
    lines: f.lines,
    level: f.level,
  });
}
