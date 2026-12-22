/** Types for looking into a disputed puzzle. */

import type { Line } from '@trainer/core';
import type { PuzzleReviewAttempt, PuzzleReviewPuzzle, PuzzleReviewSignals } from '@trainer/data';

import type { ParsedMove } from '../engine/index.js';
import type { ComboEngine } from '../pipeline/index.js';

export type PuzzleDisputeAttempt = PuzzleReviewAttempt;

/** The target puzzle's complete player and curator signals. */
export type PuzzleDisputeSignals = PuzzleReviewSignals;

/** The read-only database capability one dispute review needs. */
export interface PuzzleDisputeSource {
  loadReview(
    number: number,
  ): Promise<{ puzzle: PuzzleReviewPuzzle; signals: PuzzleDisputeSignals } | null>;
}

export interface PuzzleDisputeRequest {
  number: number;
  disputedLine?: Line;
}

/** The engine capability used only by offline ranking evidence. */
export interface PuzzleDisputeEngine extends ComboEngine {
  getBestMoveUnscored?(
    query: Parameters<ComboEngine['getBestMove']>[0],
  ): Promise<ParsedMove | null>;
}

export type CurrentRankingEvidence =
  | {
      status: 'measured';
      storedRank: number | null;
      disputedRank: number | null;
      total: number;
    }
  | { status: 'inconclusive'; reason: string };

export type DeeperEvidence =
  | { status: 'measured'; disputedMinusStored: number }
  | { status: 'inconclusive'; reason: string };

export type PairedEvidence =
  | { status: 'measured'; disputedWins: number; games: number; meanDiff: number }
  | { status: 'inconclusive'; reason: string };

export interface PuzzleDisputePacket {
  schemaVersion: 1;
  readOnly: true;
  puzzleSnapshot: PuzzleReviewPuzzle;
  puzzle: {
    id: string;
    number: number;
    board: string;
    piece1: string;
    piece2: string;
    tags: readonly string[];
    markers: readonly string[];
    active: boolean;
  };
  disputedLine: {
    source: 'explicit' | 'attempts';
    line: Line;
    attempts: number;
    players: number;
  } | null;
  playerSignals: {
    attempts: { total: number; complete: number; distinctPlayers: number; solved: number };
    stars: { count: number; average: number | null; distribution: Record<string, number> };
    reports: { count: number; flags: number; culls: number };
    alternatives: readonly {
      line: Line;
      outcomeKey: string;
      attempts: number;
      players: number;
      solved: number;
      averageScore: number | null;
    }[];
    reportComments: readonly {
      action: 'flag' | 'cull';
      comment: string;
      createdAt: string;
    }[];
  };
  technical: {
    status: 'pass' | 'fail';
    checks: readonly {
      name: string;
      status: 'pass' | 'fail' | 'inconclusive';
      detail: string;
    }[];
  };
  familyRule: {
    status: 'inconclusive';
    reason: string;
  };
  compatibility: {
    status: 'legacy-unavailable';
    reason: string;
  };
  stored: LineEvidence | null;
  disputed: LineEvidence | null;
  currentRanking: CurrentRankingEvidence;
  deeper: DeeperEvidence;
  paired: PairedEvidence;
  classification:
    | 'technical-record-failure'
    | 'puzzle-evaluation-failure'
    | 'needs-owner-review'
    | 'inconclusive';
}

export interface LineEvidence {
  line: Line;
  outcomeKey: string;
  resultingBoard: string;
  storedRank: number | null;
  storedScore: number | null;
  currentRank: number | null;
  currentScore: number | null;
  currentValue: number | null;
}

export interface PuzzleDisputeResult {
  packet: PuzzleDisputePacket;
  markdown: string;
}
