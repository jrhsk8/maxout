/** Gathers everything known about a disputed puzzle. */

import { decodeBoard, gradeUserLine, isPiece, type Line } from '@trainer/core';
import type { PuzzleReviewPuzzle } from '@trainer/data';

import {
  type ComboContext,
  compareCombosDeeper,
  compareContestedLines,
  DAS_SPEED_TIMELINE,
  normalizedScores,
  rankCombosBySanity,
  sweepCombos,
} from '../pipeline/index.js';
import { certifyStoredPuzzleRow } from '../puzzle-generation/index.js';
import { comboForLine } from './line-reconstruction.js';
import type {
  PuzzleDisputeEngine,
  PuzzleDisputeRequest,
  PuzzleDisputeResult,
  PuzzleDisputeSource,
} from './model.js';
import { markdownFor } from './report.js';
import { reduceSignals, reduceSignalsWithoutLines } from './signals.js';

/** Never changes a puzzle. */
export async function buildPuzzleDisputeEvidence(
  request: PuzzleDisputeRequest,
  source: PuzzleDisputeSource,
  engine: PuzzleDisputeEngine,
): Promise<PuzzleDisputeResult> {
  const review = await source.loadReview(request.number);
  if (!review) throw new Error(`Puzzle #${request.number} was not found`);
  const { puzzle: row, signals } = review;
  if (row.number === null) throw new Error(`Puzzle ${row.id} has no number`);
  const technical = certifyStoredPuzzleRow(row);

  const board = /^[01]{200}$/.test(row.board) ? decodeBoard(row.board) : null;
  const pieces =
    isPiece(row.piece1) && isPiece(row.piece2) ? { piece1: row.piece1, piece2: row.piece2 } : null;
  const rank1Key = row.combos?.entries[0]?.boardKey;
  const reducedSignals =
    board && pieces
      ? reduceSignals(signals, board, pieces, rank1Key)
      : reduceSignalsWithoutLines(signals);
  const repeated = reducedSignals.alternatives.find(
    (alternative) => alternative.players >= 2 || alternative.attempts >= 2,
  );
  const disputedLine = request.disputedLine ?? repeated?.line;
  const sourceKind = request.disputedLine
    ? ('explicit' as const)
    : disputedLine
      ? ('attempts' as const)
      : null;
  const selectedAttempts = request.disputedLine ? 0 : (repeated?.attempts ?? 0);
  const selectedPlayers = request.disputedLine ? 0 : (repeated?.players ?? 0);
  const storedGrade = storedGradeFor(row, row.optimalLine);
  const disputedGrade = disputedLine
    ? storedGradeFor(row, disputedLine)
    : { rank: null, score: null };
  const stored = board && pieces ? comboForLine(board, pieces, row.optimalLine, rank1Key) : null;
  const disputed =
    board && pieces && disputedLine ? comboForLine(board, pieces, disputedLine) : null;

  let currentRanking: PuzzleDisputeResult['packet']['currentRanking'] = {
    status: 'inconclusive',
    reason: 'technical checks or line reconstruction prevented the current sweep',
  };
  let deeper: PuzzleDisputeResult['packet']['deeper'] = {
    status: 'inconclusive',
    reason: 'technical checks or line reconstruction prevented direct deeper comparison',
  };
  let paired: PuzzleDisputeResult['packet']['paired'] = {
    status: 'inconclusive',
    reason: 'technical checks or line reconstruction prevented paired play-forward',
  };
  let storedCurrentRank: number | null = null;
  let disputedCurrentRank: number | null = null;
  let storedCurrentScore: number | null = null;
  let disputedCurrentScore: number | null = null;
  let storedCurrentValue: number | null = null;
  let disputedCurrentValue: number | null = null;

  if (technical.status === 'pass' && board && pieces && stored && disputed) {
    const ctx: ComboContext = {
      board,
      piece1: pieces.piece1,
      piece2: pieces.piece2,
      level: 18,
      lines: 0,
    };
    try {
      const ranked = rankCombosBySanity(await sweepCombos(engine, ctx, DAS_SPEED_TIMELINE));
      const scores = normalizedScores(ranked);
      const storedIndex = ranked.findIndex((combo) => combo.boardKey === stored.boardKey);
      const disputedIndex = ranked.findIndex((combo) => combo.boardKey === disputed.boardKey);
      currentRanking = {
        status: 'measured',
        storedRank: storedIndex >= 0 ? storedIndex + 1 : null,
        disputedRank: disputedIndex >= 0 ? disputedIndex + 1 : null,
        total: ranked.length,
      };
      storedCurrentRank = currentRanking.storedRank;
      disputedCurrentRank = currentRanking.disputedRank;
      if (storedIndex >= 0) {
        stored.value = ranked[storedIndex]!.value;
        storedCurrentValue = ranked[storedIndex]!.value;
        storedCurrentScore = scores[storedIndex] ?? null;
      }
      if (disputedIndex >= 0) {
        disputed.value = ranked[disputedIndex]!.value;
        disputedCurrentValue = ranked[disputedIndex]!.value;
        disputedCurrentScore = scores[disputedIndex] ?? null;
      }
    } catch (error) {
      currentRanking = {
        status: 'inconclusive',
        reason: errorMessage(error),
      };
    }

    try {
      const deep = await compareCombosDeeper(engine, ctx, stored, disputed, DAS_SPEED_TIMELINE);
      if (deep.kind === 'measured') {
        deeper = { status: 'measured', disputedMinusStored: deep.secondMinusFirst };
      } else {
        deeper = {
          status: 'inconclusive',
          reason: `engine refused ${deep.missing.join(' and ')} named line`,
        };
      }
    } catch (error) {
      deeper = {
        status: 'inconclusive',
        reason: errorMessage(error),
      };
    }

    try {
      const contest = await compareContestedLines(
        engine,
        ctx,
        stored,
        disputed,
        DAS_SPEED_TIMELINE,
      );
      paired = {
        status: 'measured',
        disputedWins: contest.secondWins,
        games: contest.games,
        meanDiff: contest.meanSecondMinusFirst,
      };
    } catch (error) {
      paired = {
        status: 'inconclusive',
        reason: errorMessage(error),
      };
    }
  }

  const classification = classify(technical.status, paired, stored !== null && disputed !== null);
  const packet: PuzzleDisputeResult['packet'] = {
    schemaVersion: 1,
    readOnly: true,
    puzzleSnapshot: structuredClone(row),
    puzzle: {
      id: row.id,
      number: row.number,
      board: row.board,
      piece1: row.piece1,
      piece2: row.piece2,
      tags: row.tags,
      markers: row.markers,
      active: row.active,
    },
    disputedLine:
      sourceKind && disputedLine
        ? {
            source: sourceKind,
            line: disputedLine,
            attempts: selectedAttempts,
            players: selectedPlayers,
          }
        : null,
    playerSignals: {
      ...reducedSignals.summary,
      alternatives: reducedSignals.alternatives,
      reportComments: signals.reports
        .filter((report): report is typeof report & { comment: string } => report.comment !== null)
        .map((report) => ({
          action: report.action,
          comment: report.comment,
          createdAt: report.createdAt,
        })),
    },
    technical,
    familyRule: {
      status: 'inconclusive',
      reason: 'Legacy row has no stored family proof or construction evidence.',
    },
    compatibility: {
      status: 'legacy-unavailable',
      reason: 'Legacy row has no certification receipt or compatibility identity.',
    },
    stored: stored
      ? {
          line: row.optimalLine,
          outcomeKey: stored.boardKey,
          resultingBoard: stored.boardKey,
          storedRank: storedGrade.rank,
          storedScore: storedGrade.score,
          currentRank: storedCurrentRank,
          currentScore: storedCurrentScore,
          currentValue: storedCurrentValue,
        }
      : null,
    disputed:
      disputed && disputedLine
        ? {
            line: disputedLine,
            outcomeKey: disputed.boardKey,
            resultingBoard: disputed.boardKey,
            storedRank: disputedGrade.rank,
            storedScore: disputedGrade.score,
            currentRank: disputedCurrentRank,
            currentScore: disputedCurrentScore,
            currentValue: disputedCurrentValue,
          }
        : null,
    currentRanking,
    deeper,
    paired,
    classification,
  };
  return { packet, markdown: markdownFor(packet) };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function storedGradeFor(
  row: PuzzleReviewPuzzle,
  line: Line,
): { rank: number | null; score: number | null } {
  if (!row.combos || !isPiece(row.piece1) || !isPiece(row.piece2)) {
    return { rank: null, score: null };
  }
  try {
    const grade = gradeUserLine(row.combos, decodeBoard(row.board), row.piece1, row.piece2, line);
    return { rank: grade.rank, score: grade.score };
  } catch {
    // The report already says this line is broken, so leave the grade empty.
    return { rank: null, score: null };
  }
}

function classify(
  technical: 'pass' | 'fail',
  paired: PuzzleDisputeResult['packet']['paired'],
  linesAvailable: boolean,
): PuzzleDisputeResult['packet']['classification'] {
  if (technical === 'fail') return 'technical-record-failure';
  if (!linesAvailable) return 'inconclusive';
  if (paired.status === 'inconclusive') return 'inconclusive';
  if ((paired.meanDiff ?? 0) > 0 && paired.disputedWins * 2 > paired.games) {
    return 'puzzle-evaluation-failure';
  }
  return 'needs-owner-review';
}
