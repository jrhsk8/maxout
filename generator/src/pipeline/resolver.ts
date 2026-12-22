/** Plays both answers out when the engine's quick and deep answers disagree. */

import { applyRestingPlacement, cellCount, type Grid, type Piece } from '@trainer/core';

import type { MoveQuery, ParsedMove } from '../engine/client.js';
import type { ComboContext, ComboEngine, ScoredCombo } from './combo.js';

export interface ContestResolverConfig {
  /** Closer than this and we play it out. */
  margin: number;
  /** Paired piece sequences per contest (both branches share each sequence). */
  seeds: number;
  /** Pieces played per playout game. */
  pieces: number;
}

/** The study's parameters: the measured judge. */
export const DEFAULT_CONTEST_RESOLVER: ContestResolverConfig = {
  margin: 30,
  seeds: 16,
  pieces: 120,
};

export interface PlayoutMover {
  getBestMoveUnscored(query: MoveQuery): Promise<ParsedMove | null>;
}

export type ContestDecision =
  | { kind: 'uncontested' }
  | { kind: 'held'; altWins: number; games: number; meanDiff: number }
  | { kind: 'crowned'; best: ScoredCombo; altWins: number; games: number; meanDiff: number };

export interface ExplicitContestResult {
  games: number;
  firstWins: number;
  secondWins: number;
  ties: number;
  meanSecondMinusFirst: number;
  differences: number[];
}

const PIECES: Piece[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const LINE_POINTS = [0, 40, 100, 300, 1200];

/** From an 18 start. */
function levelFor(lines: number): number {
  return lines < 130 ? 18 : 19 + Math.floor((lines - 130) / 10);
}

/** Deterministic RNG so both branches share piece sequences per seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pieceSequence(seed: number, length: number): Piece[] {
  const rng = mulberry32(seed);
  return Array.from({ length }, () => PIECES[Math.floor(rng() * 7)]);
}

async function nextMove(
  engine: ComboEngine & Partial<PlayoutMover>,
  query: MoveQuery,
): Promise<{ board: Grid } | null> {
  if (engine.getBestMoveUnscored) return engine.getBestMoveUnscored(query);
  return engine.getBestMove(query);
}

async function playForward(
  engine: ComboEngine & Partial<PlayoutMover>,
  timeline: string,
  start: Grid,
  seq: Piece[],
  n: number,
  startLines: number,
  startScore: number,
): Promise<number> {
  let board = start;
  let lines = startLines;
  let score = startScore;
  for (let i = 0; i < n; i++) {
    let move: { board: Grid } | null;
    try {
      move = await nextMove(engine, {
        board,
        currentPiece: seq[i],
        nextPiece: seq[i + 1] ?? null,
        level: levelFor(lines),
        lines,
        inputFrameTimeline: timeline,
      });
    } catch (error) {
      // Tests use a fake engine that makes illegal moves when it tops out.
      if (error instanceof Error && error.message.startsWith('illegal placement:')) return score;
      throw error;
    }
    if (!move) return score;
    const clears = (cellCount(board) + 4 - cellCount(move.board)) / 10;
    if (!Number.isInteger(clears)) return score;
    if (clears > 0) {
      score += LINE_POINTS[clears] * (levelFor(lines) + 1);
      lines += clears;
    }
    board = move.board;
  }
  return score;
}

export async function compareContestedLines(
  engine: ComboEngine & Partial<PlayoutMover>,
  ctx: ComboContext,
  first: ScoredCombo,
  second: ScoredCombo,
  timeline: string,
  config: ContestResolverConfig = DEFAULT_CONTEST_RESOLVER,
): Promise<ExplicitContestResult> {
  const a = branchStart(ctx.board, ctx.piece1, first);
  const b = branchStart(ctx.board, ctx.piece1, second);
  const differences: number[] = [];
  for (let seed = 1; seed <= config.seeds; seed++) {
    const seq = pieceSequence(seed * 7919, config.pieces + 1);
    const firstScore = await playForward(
      engine,
      timeline,
      a.start,
      seq,
      config.pieces,
      a.lines,
      a.score,
    );
    const secondScore = await playForward(
      engine,
      timeline,
      b.start,
      seq,
      config.pieces,
      b.lines,
      b.score,
    );
    differences.push(secondScore - firstScore);
  }
  return {
    games: differences.length,
    firstWins: differences.filter((difference) => difference < 0).length,
    secondWins: differences.filter((difference) => difference > 0).length,
    ties: differences.filter((difference) => difference === 0).length,
    meanSecondMinusFirst:
      differences.reduce((total, difference) => total + difference, 0) / differences.length,
    differences,
  };
}

function branchStart(
  board0: Grid,
  piece1: Piece,
  combo: ScoredCombo,
): { start: Grid; lines: number; score: number } {
  const board1 = applyRestingPlacement(board0, piece1, combo.p1);
  const clears1 = (cellCount(board0) + 4 - cellCount(board1)) / 10;
  const clears2 = (cellCount(board1) + 4 - cellCount(combo.board2)) / 10;
  const score = [clears1, clears2].reduce((a, c) => a + LINE_POINTS[c] * 19, 0);
  return { start: combo.board2, lines: clears1 + clears2, score };
}

/** Settles a contested rank-1 by paired play-forward games. */
export async function resolveContestedBest(
  engine: ComboEngine & Partial<PlayoutMover>,
  ctx: ComboContext,
  ranked: readonly ScoredCombo[],
  timeline: string,
  config: ContestResolverConfig = DEFAULT_CONTEST_RESOLVER,
): Promise<ContestDecision> {
  const top = ranked[0];
  if (!top) return { kind: 'uncontested' };
  const topP1 = JSON.stringify(applyRestingPlacement(ctx.board, ctx.piece1, top.p1));
  const alt = ranked.find(
    (c) => JSON.stringify(applyRestingPlacement(ctx.board, ctx.piece1, c.p1)) !== topP1,
  );
  if (!alt || top.value - alt.value > config.margin) return { kind: 'uncontested' };

  const comparison = await compareContestedLines(engine, ctx, top, alt, timeline, config);
  const meanDiff = comparison.meanSecondMinusFirst;
  const altWins = comparison.secondWins;
  const games = comparison.games;
  if (meanDiff > 0 && altWins * 2 > games) {
    return { kind: 'crowned', best: alt, altWins, games, meanDiff };
  }
  return { kind: 'held', altWins, games, meanDiff };
}
