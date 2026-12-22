/** Grades a puzzle answer by the board it leaves. */

import { applyPlacement, type Grid, type Line } from './board.js';
import type { Piece } from './pieces.js';
import { boardKey } from './placement.js';

export interface ComboEntry {
  rot1: number;
  col1: number;
  rot2: number;
  col2: number;
  /** Gap-anchored 0-100 quality (rank 1 = 100). */
  score: number;
  /** The board after both pieces, without colors. */
  boardKey?: string;
}

/** Only the best answers are stored, along with how many there were in total. */
export interface ComboTable {
  entries: ComboEntry[];
  /** Total ranked combos found at generation (at least `entries.length`). */
  total: number;
}

/** 97 passes. */
export const CORRECT_SCORE_THRESHOLD = 97;

/** Just under 97 rounds up to it. */
export const CORRECT_ROUND_UP_FROM = 96.9;

/** Rounds a score just under 97 up to it. */
export function gradedScore(raw: number): number {
  return raw >= CORRECT_ROUND_UP_FROM ? Math.max(raw, CORRECT_SCORE_THRESHOLD) : raw;
}

export interface ComboResult {
  /** True when the combo's score is at least `CORRECT_SCORE_THRESHOLD` (the Glicko signal). */
  correct: boolean;
  /** Null when it wasn't in the list. */
  score: number | null;
  /** The combo's 1-based rank within the stored top-K, or `null` when unranked. */
  rank: number | null;
  total: number;
  ranked: boolean;
}

export function matchesLine(entry: ComboEntry, line: Line): boolean {
  const [p1, p2] = line;
  return (
    entry.rot1 === p1.rotation &&
    entry.col1 === p1.col &&
    entry.rot2 === p2.rotation &&
    entry.col2 === p2.col
  );
}

export function sameLine(a: Line, b: Line): boolean {
  return (
    a[0].rotation === b[0].rotation &&
    a[0].col === b[0].col &&
    a[1].rotation === b[1].rotation &&
    a[1].col === b[1].col
  );
}

/** Stored answers don't have rows. */
export function entryToLine(entry: ComboEntry): Line {
  return [
    { rotation: entry.rot1, col: entry.col1 },
    { rotation: entry.rot2, col: entry.col2 },
  ];
}

/** The board after both pieces. Two answers that end at the same board are the same answer. */
export function comboOutcomeKey(board0: Grid, piece1: Piece, piece2: Piece, line: Line): string {
  const after1 = applyPlacement(board0, piece1, line[0]);
  const after2 = applyPlacement(after1, piece2, line[1]);
  return boardKey(after2);
}

export function gradeUserLine(
  table: ComboTable,
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  line: Line,
): ComboResult {
  return gradeCombo(table, comboOutcomeKey(board0, piece1, piece2, line));
}

export function gradeCombo(table: ComboTable, userKey: string): ComboResult {
  const index = table.entries.findIndex((entry) => entry.boardKey === userKey);
  if (index === -1) {
    return { correct: false, score: null, rank: null, total: table.total, ranked: false };
  }
  const score = gradedScore(table.entries[index].score);
  return {
    correct: score >= CORRECT_SCORE_THRESHOLD,
    score,
    rank: index + 1,
    total: table.total,
    ranked: true,
  };
}
