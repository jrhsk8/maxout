/** Finds puzzles whose stored answers don't match how pieces move now. */

import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
  applyRestingPlacement,
  boardKey,
  classifyComboLine,
  CORRECT_SCORE_THRESHOLD,
  decodeBoard,
  enumerateResting,
  gradedScore,
  isPiece,
  matchesLine,
  type Piece,
} from '@trainer/core';
import type { ComboEntry, PuzzleRow } from '@trainer/data';

import { createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';

type AuditRow = Pick<
  PuzzleRow,
  'id' | 'number' | 'board' | 'piece1' | 'piece2' | 'optimal_line' | 'combos' | 'accept_count'
>;

export type StoredEntryFailure = 'missing-board-key' | 'not-reconstructible';

export interface StaleStoredEntry {
  rank: number;
  score: number;
  gradedScore: number;
  inTopFive: boolean;
  inCorrectWindow: boolean;
  boardKey: string | null;
  failure: StoredEntryFailure;
}

export type StaleComboClassification =
  | 'clean'
  | 'below-window-residue'
  | 'count-only-drift'
  | 'metadata-drift'
  | 'player-facing-failure'
  | 'malformed';

/** The current rank-1 answer's reconstruction and play-input status. */
export type AdvertisedAnswerStatus =
  | 'reachable'
  | 'missing'
  | 'not-reconstructible'
  | 'input-unreachable';

export interface StaleComboPuzzleAudit {
  id: string;
  number: number | null;
  classification: StaleComboClassification;
  reasons: string[];
  storedTotal: number | null;
  currentTotal: number | null;
  totalDelta: number | null;
  storedEntryCount: number;
  acceptCount: number | null;
  advertisedAnswer: AdvertisedAnswerStatus;
  optimalLineMatchesRank1: boolean | null;
  correctWindowTruncated: boolean;
  staleEntries: StaleStoredEntry[];
}

export interface StaleComboAuditReport {
  generatedAt: string;
  readOnly: true;
  activeRows: number;
  counts: {
    clean: number;
    belowWindowResidue: number;
    countOnlyDrift: number;
    metadataDrift: number;
    playerFacingFailure: number;
    malformed: number;
    totalMismatch: number;
    staleTopK: number;
    advertisedAnswerReachabilityFailure: number;
    correctWindowTruncated: number;
  };
  affected: StaleComboPuzzleAudit[];
}

function currentOutcomeTotal(board: ReturnType<typeof decodeBoard>, piece1: Piece, piece2: Piece) {
  const outcomes = new Set<string>();
  for (const p1 of enumerateResting(board, piece1)) {
    const board1 = applyRestingPlacement(board, piece1, p1);
    for (const p2 of enumerateResting(board1, piece2)) {
      outcomes.add(boardKey(applyRestingPlacement(board1, piece2, p2)));
    }
  }
  return outcomes.size;
}

function storedEntryFailure(
  board: ReturnType<typeof decodeBoard>,
  piece1: Piece,
  piece2: Piece,
  entry: ComboEntry,
): StoredEntryFailure | null {
  if (!entry.boardKey) return 'missing-board-key';
  return classifyComboLine(board, piece1, piece2, entry) === null ? 'not-reconstructible' : null;
}

function advertisedAnswerStatus(
  row: AuditRow,
  board: ReturnType<typeof decodeBoard>,
  piece1: Piece,
  piece2: Piece,
): AdvertisedAnswerStatus {
  const rank1 = row.combos?.entries[0];
  if (!rank1) return 'missing';
  const line = classifyComboLine(board, piece1, piece2, rank1);
  if (!line) return 'not-reconstructible';
  if (!line.p1.reachable || !line.p2.reachable) return 'input-unreachable';
  return 'reachable';
}

function malformedAudit(row: AuditRow, reason: string): StaleComboPuzzleAudit {
  return {
    id: row.id,
    number: row.number,
    classification: 'malformed',
    reasons: [reason],
    storedTotal: row.combos?.total ?? null,
    currentTotal: null,
    totalDelta: null,
    storedEntryCount: row.combos?.entries.length ?? 0,
    acceptCount: row.accept_count,
    advertisedAnswer: row.combos?.entries[0] ? 'not-reconstructible' : 'missing',
    optimalLineMatchesRank1: null,
    correctWindowTruncated: false,
    staleEntries: [],
  };
}

export function auditStaleComboRow(row: AuditRow): StaleComboPuzzleAudit {
  if (!isPiece(row.piece1) || !isPiece(row.piece2)) {
    return malformedAudit(row, `invalid piece pair ${row.piece1}/${row.piece2}`);
  }
  if (!row.combos || row.combos.entries.length === 0) {
    return malformedAudit(row, 'missing combo table');
  }

  let board: ReturnType<typeof decodeBoard>;
  try {
    board = decodeBoard(row.board);
  } catch (error) {
    return malformedAudit(row, error instanceof Error ? error.message : String(error));
  }

  const currentTotal = currentOutcomeTotal(board, row.piece1, row.piece2);
  const staleEntries: StaleStoredEntry[] = [];
  row.combos.entries.forEach((entry, index) => {
    const failure = storedEntryFailure(board, row.piece1 as Piece, row.piece2 as Piece, entry);
    if (!failure) return;
    const score = gradedScore(entry.score);
    staleEntries.push({
      rank: index + 1,
      score: entry.score,
      gradedScore: score,
      inTopFive: index < 5,
      inCorrectWindow: score >= CORRECT_SCORE_THRESHOLD,
      boardKey: entry.boardKey ?? null,
      failure,
    });
  });

  const advertisedAnswer = advertisedAnswerStatus(row, board, row.piece1, row.piece2);
  const optimalLineMatchesRank1 = matchesLine(row.combos.entries[0], row.optimal_line);
  const correctWindowTruncated =
    row.accept_count !== null && row.accept_count > row.combos.entries.length;
  const totalDelta = currentTotal - row.combos.total;
  const totalMismatch = totalDelta !== 0;
  const playerFacingEntry = staleEntries.some((entry) => entry.inTopFive || entry.inCorrectWindow);
  const advertisedFailure = advertisedAnswer !== 'reachable';

  let classification: StaleComboClassification;
  if (playerFacingEntry || advertisedFailure || correctWindowTruncated) {
    classification = 'player-facing-failure';
  } else if (!optimalLineMatchesRank1) classification = 'metadata-drift';
  else if (staleEntries.length > 0) classification = 'below-window-residue';
  else if (totalMismatch) classification = 'count-only-drift';
  else classification = 'clean';

  const reasons: string[] = [];
  if (totalMismatch) reasons.push(`combo total ${row.combos.total} -> ${currentTotal}`);
  if (staleEntries.length > 0) {
    reasons.push(
      `unreconstructible stored ranks ${staleEntries.map((entry) => entry.rank).join(', ')}`,
    );
  }
  if (advertisedFailure) reasons.push(`advertised answer ${advertisedAnswer}`);
  if (!optimalLineMatchesRank1) reasons.push('optimal_line does not match rank 1');
  if (correctWindowTruncated) {
    reasons.push(
      `Correct window has ${row.accept_count} outcomes but only ${row.combos.entries.length} are stored`,
    );
  }

  return {
    id: row.id,
    number: row.number,
    classification,
    reasons,
    storedTotal: row.combos.total,
    currentTotal,
    totalDelta,
    storedEntryCount: row.combos.entries.length,
    acceptCount: row.accept_count,
    advertisedAnswer,
    optimalLineMatchesRank1,
    correctWindowTruncated,
    staleEntries,
  };
}

/** Summarizes already-loaded active rows and retains every row that is not clean. */
export function buildStaleComboAuditReport(
  rows: readonly AuditRow[],
  generatedAt: string,
  onProgress?: (done: number, total: number) => void,
): StaleComboAuditReport {
  const audits: StaleComboPuzzleAudit[] = [];
  for (let index = 0; index < rows.length; index++) {
    audits.push(auditStaleComboRow(rows[index]));
    onProgress?.(index + 1, rows.length);
  }
  const affected = audits
    .filter((audit) => audit.classification !== 'clean')
    .sort((a, b) => (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER));
  const count = (classification: StaleComboClassification): number =>
    audits.filter((audit) => audit.classification === classification).length;
  return {
    generatedAt,
    readOnly: true,
    activeRows: rows.length,
    counts: {
      clean: count('clean'),
      belowWindowResidue: count('below-window-residue'),
      countOnlyDrift: count('count-only-drift'),
      metadataDrift: count('metadata-drift'),
      playerFacingFailure: count('player-facing-failure'),
      malformed: count('malformed'),
      totalMismatch: audits.filter((audit) => audit.totalDelta !== null && audit.totalDelta !== 0)
        .length,
      staleTopK: audits.filter((audit) => audit.staleEntries.length > 0).length,
      advertisedAnswerReachabilityFailure: audits.filter(
        (audit) => audit.advertisedAnswer !== 'reachable',
      ).length,
      correctWindowTruncated: audits.filter((audit) => audit.correctWindowTruncated).length,
    },
    affected,
  };
}

export function parsePuzzleNumbers(value: string): Set<number> {
  return new Set(
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .map(Number)
      .filter(Number.isInteger),
  );
}

async function main(): Promise<void> {
  loadRepoEnv();
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    out: { type: 'string', default: 'stale-combo-audit.local.json' },
    limit: { type: 'number', default: 0 },
    numbers: { type: 'string', default: '' },
  });
  const selectedNumbers = parsePuzzleNumbers(cli.numbers);
  const { db } = createOpsDataAccess('service');
  const active = await db.scanPuzzles(
    ['id', 'number', 'board', 'piece1', 'piece2', 'optimal_line', 'combos', 'accept_count'],
    { active: true },
  );
  const filtered =
    selectedNumbers.size > 0
      ? active.filter((row) => selectedNumbers.has(row.number ?? -1))
      : active;
  const rows = cli.limit > 0 ? filtered.slice(0, Math.floor(cli.limit)) : filtered;
  console.log(`auditing ${rows.length} of ${active.length} active puzzles with current core rules`);

  let lastProgress = Date.now();
  const report = buildStaleComboAuditReport(rows, new Date().toISOString(), (done, total) => {
    const now = Date.now();
    if (done === total || now - lastProgress >= 30_000) {
      console.log(`  ${done}/${total} audited`);
      lastProgress = now;
    }
  });
  writeFileSync(cli.out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.counts, null, 2));
  console.log(`wrote ${report.affected.length} affected rows to ${cli.out}`);
  console.log('read-only audit complete; no bank rows were changed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
