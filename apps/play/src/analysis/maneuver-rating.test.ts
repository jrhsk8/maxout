/**
 * The maneuver rating fallback: an unreachable tuck or spin gets a real verdict by board
 * comparison, and every case where the comparison is impossible comes back null instead of
 * throwing.
 */

import { describe, expect, it } from 'vitest';

import type { AnalysisEngine, AnalysisQuery, TopMove } from './engine.js';
import { maneuverRating } from './maneuver-rating.js';

const emptyBoard = new Uint8Array(200);

/** A top-moves entry whose first placement is a flat T on the floor (columns 1-3). */
const flatT: TopMove = {
  firstPlacement: [0, -3, 18],
  playoutScore: 0,
  breakdown: {},
};

/** The board a different T placement leaves: flat T on the floor at columns 6-8. */
const playerBoard = (() => {
  const b = new Uint8Array(200);
  for (const i of [186, 187, 188, 197]) b[i] = 1;
  return b;
})();

const query: AnalysisQuery = {
  board: emptyBoard,
  currentPiece: 'T',
  nextPiece: 'I',
  level: 18,
  lines: 100,
  timeline: 'X.',
};

function fakeEngine(): AnalysisEngine {
  return {
    bestMove: (q) => {
      expect(q.currentPiece).toBe('I');
      expect(q.nextPiece).toBeNull();
      let s = '';
      for (let i = 0; i < 200; i++) s += q.board[i] ? '1' : '0';
      return { resultingBoard: s };
    },
    rateMove: (q) => ({
      playerValue: q.board[181] ? 20 : 12,
      bestValue: 0,
    }),
    topMoves: () => [],
  };
}

describe('maneuverRating', () => {
  it('scores the placement by comparing the two resulting boards', () => {
    const rating = maneuverRating(fakeEngine(), query, [flatT], playerBoard);
    expect(rating).toEqual({ playerValue: 12, bestValue: 20 });
  });

  it('returns null when there is no next piece to continue with', () => {
    expect(
      maneuverRating(fakeEngine(), { ...query, nextPiece: null }, [flatT], playerBoard),
    ).toBeNull();
  });

  it('returns null when the engine ranked no moves for the position', () => {
    expect(maneuverRating(fakeEngine(), query, [], playerBoard)).toBeNull();
  });

  it('returns null instead of throwing when a continuation query refuses', () => {
    const engine = fakeEngine();
    engine.rateMove = () => {
      throw new Error('Error: player move not found');
    };
    expect(maneuverRating(engine, query, [flatT], playerBoard)).toBeNull();
  });

  it('returns null when a continuation is dead on either board', () => {
    const engine = fakeEngine();
    engine.bestMove = () => ({ resultingBoard: null });
    expect(maneuverRating(engine, query, [flatT], playerBoard)).toBeNull();
  });
});
