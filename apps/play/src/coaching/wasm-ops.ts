/**
 * Lets the coach ask the engine in the browser. The offline script uses the one on this computer.
 */

import { decodeBoard, encodeBoard, type Grid, type Piece } from '@trainer/core';

import { type AnalysisEngine, continuationValue, ratePlayedMove } from '../analysis/index.js';
import { flattenGrid } from './board-flat.js';
import type { CoachEngineOps, CoachQuery } from './index.js';

function queryKey(
  q: { board: Grid; piece: Piece; level: number; lines: number; timeline: string },
  next: Piece | null,
): string {
  return `${encodeBoard(q.board)}|${q.piece}|${next ?? '-'}|${q.level}|${q.lines}|${q.timeline}`;
}

/** Synchronous memoization of a possibly-null computed value, keyed by a caller-supplied key. */
function memoized<T>(cache: Map<string, T>, key: string, compute: () => T): T {
  if (cache.has(key)) return cache.get(key)!;
  const value = compute();
  cache.set(key, value);
  return value;
}

export function createWasmCoachOps(engine: AnalysisEngine): CoachEngineOps {
  const bestCache = new Map<string, Grid | null>();
  const rateCache = new Map<string, { playerValue: number; bestValue: number }>();
  const valueCache = new Map<string, number | null>();

  return {
    async bestBoard(q: CoachQuery) {
      return memoized(bestCache, queryKey(q, q.nextPiece), () => {
        const best = engine.bestMove({
          board: flattenGrid(q.board),
          currentPiece: q.piece,
          nextPiece: q.nextPiece,
          level: q.level,
          lines: q.lines,
          timeline: q.timeline,
        });
        return best.resultingBoard ? decodeBoard(best.resultingBoard) : null;
      });
    },

    async rateMove(q: CoachQuery, boardAfter: Grid) {
      // gradeGame needs this to throw, so it can try something else.
      const key = `${queryKey(q, q.nextPiece)}|${encodeBoard(boardAfter)}`;
      return memoized(rateCache, key, () => {
        const query = {
          board: flattenGrid(q.board),
          currentPiece: q.piece,
          nextPiece: q.nextPiece,
          level: q.level,
          lines: q.lines,
          timeline: q.timeline,
        };
        // Has to be the grade the board shows, so they can't disagree.
        const rated = ratePlayedMove(
          engine,
          query,
          engine.topMoves(query),
          flattenGrid(boardAfter),
        );
        return { playerValue: rated.playerValue, bestValue: rated.bestValue };
      });
    },

    async valueBoard(board: Grid, piece: Piece, level: number, lines: number, timeline: string) {
      // A board is worth whatever its best next move is worth.
      const key = `${encodeBoard(board)}|${piece}|${level}|${lines}|${timeline}`;
      return memoized(valueCache, key, () => {
        try {
          return continuationValue(engine, flattenGrid(board), piece, level, lines, timeline);
        } catch {
          return null;
        }
      });
    },
  };
}
