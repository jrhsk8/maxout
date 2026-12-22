/** Loads everything about one puzzle for the dispute script. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { BoardMetrics, ComboTable, Line } from '@trainer/core';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';
import { scanTable } from './pagination.js';
import type { AttemptRow, PuzzleFlagRow, PuzzleRow, PuzzleStarRatingRow } from './row-types.js';
import type { Glicko } from './types.js';

export interface PuzzleReviewPuzzle {
  id: string;
  number: number | null;
  board: string;
  piece1: string;
  piece2: string;
  optimalLine: Line;
  optimalMetrics: BoardMetrics;
  glicko: Glicko;
  createdAt: string;
  colors: string | null;
  combos: ComboTable | null;
  tags: string[];
  markers: string[];
  acceptCount: number | null;
  margin: number | null;
  active: boolean;
}

export interface PuzzleReviewAttempt {
  id: string;
  playerId: string;
  line: AttemptRow['user_line'];
  solved: boolean;
  score: number | null;
  createdAt: string;
}

/** One curator signal retained without exposing its author's identity. */
export interface PuzzleReviewReport {
  id: string;
  action: PuzzleFlagRow['action'];
  comment: string | null;
  createdAt: string;
}

export interface PuzzleReviewSignals {
  attempts: PuzzleReviewAttempt[];
  stars: number[];
  reports: PuzzleReviewReport[];
}

export interface PuzzleReviewAccess {
  getPuzzleReview(
    number: number,
  ): Promise<{ puzzle: PuzzleReviewPuzzle; signals: PuzzleReviewSignals } | null>;
}

export function createPuzzleReviewAccess(client: SupabaseClient<Database>): PuzzleReviewAccess {
  const getPuzzleReviewSignals = async (puzzleId: string): Promise<PuzzleReviewSignals> => {
    const [attempts, stars, reports] = await Promise.all([
      scanTable<AttemptRow, 'id' | 'user_id' | 'user_line' | 'solved' | 'score' | 'created_at'>(
        client,
        'attempts',
        ['id', 'user_id', 'user_line', 'solved', 'score', 'created_at'],
        ['created_at', 'id'],
        'getPuzzleReviewSignals attempts',
        (query) => query.eq('puzzle_id', puzzleId),
      ),
      scanTable<PuzzleStarRatingRow, 'stars' | 'user_id'>(
        client,
        'puzzle_star_ratings',
        ['stars', 'user_id'],
        ['user_id'],
        'getPuzzleReviewSignals stars',
        (query) => query.eq('puzzle_id', puzzleId),
      ),
      scanTable<PuzzleFlagRow, 'id' | 'action' | 'comment' | 'created_at'>(
        client,
        'puzzle_flags',
        ['id', 'action', 'comment', 'created_at'],
        ['created_at', 'id'],
        'getPuzzleReviewSignals reports',
        (query) => query.eq('puzzle_id', puzzleId),
      ),
    ]);
    return {
      attempts: attempts.map((attempt) => ({
        id: attempt.id,
        playerId: attempt.user_id,
        line: attempt.user_line,
        solved: attempt.solved,
        score: attempt.score,
        createdAt: attempt.created_at,
      })),
      stars: stars.map((rating) => rating.stars),
      reports: reports.map((report) => ({
        id: report.id,
        action: report.action,
        comment: report.comment,
        createdAt: report.created_at,
      })),
    };
  };
  return {
    async getPuzzleReview(number) {
      const { data, error } = await client
        .from('puzzles')
        .select('*')
        .eq('number', number)
        .maybeSingle();
      throwIfDbError('getPuzzleReview puzzle', error);
      if (!data) return null;
      const puzzle = rowToPuzzleReviewPuzzle(data);
      return { puzzle, signals: await getPuzzleReviewSignals(puzzle.id) };
    },
  };
}

function rowToPuzzleReviewPuzzle(row: PuzzleRow): PuzzleReviewPuzzle {
  return {
    id: row.id,
    number: row.number,
    board: row.board,
    piece1: row.piece1,
    piece2: row.piece2,
    optimalLine: row.optimal_line,
    optimalMetrics: row.optimal_metrics,
    glicko: {
      rating: row.rating,
      deviation: row.deviation,
      volatility: row.volatility,
    },
    createdAt: row.created_at,
    colors: row.colors,
    combos: row.combos,
    tags: row.tags,
    markers: row.markers,
    acceptCount: row.accept_count,
    margin: row.margin,
    active: row.active,
  };
}
