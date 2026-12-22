/** Sums up how players did on a disputed puzzle, and what they played instead. */

import { type Grid, type Line, type Piece, type Placement } from '@trainer/core';

import { comboForLine } from './line-reconstruction.js';
import type { PuzzleDisputePacket, PuzzleDisputeSignals } from './model.js';

export interface AlternativeSignal {
  line: Line;
  outcomeKey: string;
  attempts: number;
  players: number;
  solved: number;
  averageScore: number | null;
}

type SignalSummary = Omit<PuzzleDisputePacket['playerSignals'], 'alternatives' | 'reportComments'>;

function asCompleteLine(line: readonly Placement[]): Line | null {
  if (line.length < 2) return null;
  const first = line[0];
  const second = line[1];
  if (
    !first ||
    !second ||
    !Number.isInteger(first.rotation) ||
    !Number.isInteger(first.col) ||
    !Number.isInteger(second.rotation) ||
    !Number.isInteger(second.col)
  ) {
    return null;
  }
  return [first, second];
}

export function reduceSignals(
  signals: PuzzleDisputeSignals,
  board: Grid,
  pieces: { piece1: Piece; piece2: Piece },
  storedKey?: string,
): {
  summary: SignalSummary;
  alternatives: AlternativeSignal[];
} {
  const groups = new Map<
    string,
    { lines: Line[]; attempts: number; players: Set<string>; solved: number; scores: number[] }
  >();
  let complete = 0;
  for (const attempt of signals.attempts) {
    const line = asCompleteLine(attempt.line);
    if (!line) continue;
    complete++;
    const combo = comboForLine(board, pieces, line);
    if (!combo || combo.boardKey === storedKey) continue;
    const group = groups.get(combo.boardKey) ?? {
      lines: [],
      attempts: 0,
      players: new Set(),
      solved: 0,
      scores: [],
    };
    group.lines.push(line);
    group.attempts++;
    group.players.add(attempt.playerId);
    if (attempt.solved) group.solved++;
    if (attempt.score !== null) group.scores.push(attempt.score);
    groups.set(combo.boardKey, group);
  }
  const alternatives = [...groups.entries()]
    .map(([outcomeKey, group]) => ({
      outcomeKey,
      line: group.lines.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))[0]!,
      attempts: group.attempts,
      players: group.players.size,
      solved: group.solved,
      averageScore:
        group.scores.length === 0
          ? null
          : group.scores.reduce((total, score) => total + score, 0) / group.scores.length,
    }))
    .sort(
      (a, b) =>
        b.players - a.players ||
        b.attempts - a.attempts ||
        a.outcomeKey.localeCompare(b.outcomeKey),
    );
  return { summary: signalSummary(signals, complete), alternatives };
}

export function reduceSignalsWithoutLines(signals: PuzzleDisputeSignals): {
  summary: SignalSummary;
  alternatives: AlternativeSignal[];
} {
  return {
    summary: signalSummary(
      signals,
      signals.attempts.filter((attempt) => asCompleteLine(attempt.line) !== null).length,
    ),
    alternatives: [],
  };
}

function signalSummary(signals: PuzzleDisputeSignals, complete: number): SignalSummary {
  const distribution: Record<string, number> = {};
  for (const stars of signals.stars) {
    distribution[String(stars)] = (distribution[String(stars)] ?? 0) + 1;
  }
  return {
    attempts: {
      total: signals.attempts.length,
      complete,
      distinctPlayers: new Set(signals.attempts.map((attempt) => attempt.playerId)).size,
      solved: signals.attempts.filter((attempt) => attempt.solved).length,
    },
    stars: {
      count: signals.stars.length,
      average:
        signals.stars.length === 0
          ? null
          : signals.stars.reduce((total, stars) => total + stars, 0) / signals.stars.length,
      distribution,
    },
    reports: {
      count: signals.reports.length,
      flags: signals.reports.filter((report) => report.action === 'flag').length,
      culls: signals.reports.filter((report) => report.action === 'cull').length,
    },
  };
}
