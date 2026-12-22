/**
 * Grades a puzzle, then saves it. You see the grade right away and the rating when it's done
 * saving.
 */

import {
  type ComboResult,
  type ComboTable,
  gradeUserLine,
  type Grid,
  type Line,
  type Piece,
  type Placement,
} from '@trainer/core';
import type { DataAccess } from '@trainer/data';
import { PUZZLE_RATING_MODEL_VERSION } from '@trainer/rating';

export type RecordAttemptDb = Pick<
  DataAccess,
  'getPuzzleSolveStats' | 'insertAttempt' | 'settlePuzzleSkillAttempt'
>;

/** `unrated` still saves the attempt. `drill` doesn't. */
export type AttemptMode = 'rated' | 'unrated' | 'drill';

export interface AttemptSettlement {
  /** Null when nothing was rated or it didn't save. */
  rating: { before: { rating: number }; after: { rating: number }; delta: number } | null;
  ratingUnavailable: boolean;
  solveStats: { total: number; solved: number } | null;
}

export interface AttemptResult {
  verdict: ComboResult;
  solved: boolean;
  score: number | null;
  settled: Promise<AttemptSettlement>;
}

async function fetchSolveStatsBestEffort(
  db: Pick<DataAccess, 'getPuzzleSolveStats'>,
  puzzleId: string,
): Promise<{ total: number; solved: number } | null> {
  try {
    return await db.getPuzzleSolveStats(puzzleId);
  } catch {
    return null;
  }
}

/** Never throws. They already have their grade. */
async function settleAttempt(
  db: RecordAttemptDb,
  userId: string,
  puzzle: { id: string; combos: ComboTable },
  graded: ComboResult,
  line: Line,
  mode: AttemptMode,
): Promise<AttemptSettlement> {
  if (mode === 'drill') {
    const solveStats = await fetchSolveStatsBestEffort(db, puzzle.id);
    return { rating: null, ratingUnavailable: false, solveStats };
  }

  if (mode === 'unrated') {
    // Goes in their history and the puzzle's solve rate, but doesn't move a rating.
    try {
      await db.insertAttempt({
        userId,
        puzzleId: puzzle.id,
        userLine: line,
        solved: graded.correct,
        score: graded.score,
        rated: false,
      });
    } catch (err) {
      // eslint-disable-next-line no-console -- best-effort diagnostic; the unrated log is a nicety and the verdict already stands.
      console.error('unrated attempt log failed:', err);
    }
    const solveStats = await fetchSolveStatsBestEffort(db, puzzle.id);
    return { rating: null, ratingUnavailable: false, solveStats };
  }

  let rating: AttemptSettlement['rating'];
  let ratingUnavailable: boolean;
  try {
    const input = {
      attemptId: crypto.randomUUID(),
      modelVersion: PUZZLE_RATING_MODEL_VERSION,
      userId,
      puzzleId: puzzle.id,
      userLine: line,
      solved: graded.correct,
      score: graded.score,
    };
    let applied: Awaited<ReturnType<RecordAttemptDb['settlePuzzleSkillAttempt']>>;
    try {
      applied = await db.settlePuzzleSkillAttempt(input);
    } catch {
      // The first try may have saved before it failed. Sending the same id again can't count twice.
      applied = await db.settlePuzzleSkillAttempt(input);
    }
    rating = {
      before: { rating: applied.ratingBefore },
      after: { rating: applied.ratingAfter },
      delta: applied.ratingAfter - applied.ratingBefore,
    };
    ratingUnavailable = false;
  } catch (err) {
    // The active settlement did not return a committed result, so the client has no trustworthy
    // movement to show.
    // eslint-disable-next-line no-console -- best-effort persistence diagnostic.
    console.error('attempt/rating persistence failed:', err);
    rating = null;
    ratingUnavailable = true;
  }

  const solveStats = await fetchSolveStatsBestEffort(db, puzzle.id);

  return { rating, ratingUnavailable, solveStats };
}

/** Gives the answer right away and saves in the background. */
export function recordAttempt(
  db: RecordAttemptDb,
  userId: string,
  puzzle: { id: string; piece1: Piece; piece2: Piece; combos: ComboTable },
  board0: Grid,
  userLine: readonly Placement[],
  mode: AttemptMode = 'rated',
): AttemptResult {
  const line: Line = [userLine[0], userLine[1]];
  const graded = gradeUserLine(puzzle.combos, board0, puzzle.piece1, puzzle.piece2, line);

  return {
    verdict: graded,
    solved: graded.correct,
    score: graded.score,
    settled: settleAttempt(db, userId, puzzle, graded, line, mode),
  };
}
