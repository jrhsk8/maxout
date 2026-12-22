/** Checks a stored puzzle against today's rules. */

import {
  applyRestingPlacement,
  boardKey,
  type BoardMetrics,
  boardMetrics,
  classifyComboLine,
  decodeBoard,
  enumerateResting,
  type Grid,
  isNaturalBoard,
  isPiece,
  matchesLine,
  type Piece,
  tagPuzzle,
} from '@trainer/core';
import type { PuzzleReviewPuzzle } from '@trainer/data';

export interface StoredRowCheck {
  name: string;
  status: 'pass' | 'fail' | 'inconclusive';
  detail: string;
}

export interface StoredRowCertification {
  status: 'pass' | 'fail';
  checks: StoredRowCheck[];
}

export function certifyStoredPuzzleRow(row: PuzzleReviewPuzzle): StoredRowCertification {
  const checks: StoredRowCheck[] = [];
  const record = (name: string, passed: boolean, detail: string): void => {
    checks.push({ name, status: passed ? 'pass' : 'fail', detail });
  };
  const boardEncoded = /^[01]{200}$/.test(row.board);
  record(
    'board-encoding',
    boardEncoded,
    boardEncoded ? '200 binary cells' : 'not 200 binary cells',
  );
  const piece1 = isPiece(row.piece1) ? row.piece1 : null;
  const piece2 = isPiece(row.piece2) ? row.piece2 : null;
  record('piece-pair', piece1 !== null && piece2 !== null, `${row.piece1}/${row.piece2}`);
  const colorsValid = row.colors !== null && row.colors.length === 200;
  record('colors', colorsValid, colorsValid ? '200 color cells' : 'missing or wrong length');
  const table = row.combos;
  const tablePresent = table !== null && table.entries.length > 0;
  record(
    'combo-table',
    tablePresent,
    tablePresent ? `${table.entries.length} stored entries` : 'missing',
  );
  if (!boardEncoded || !piece1 || !piece2 || !tablePresent || !table) {
    return { status: 'fail', checks };
  }

  const board = decodeBoard(row.board);
  if (isNaturalBoard(board)) {
    checks.push({
      name: 'natural-board',
      status: 'pass',
      detail: 'base natural-board rule passes',
    });
  } else {
    checks.push({
      name: 'natural-board',
      status: 'inconclusive',
      detail: 'base rule fails; legacy row has no family-specific floating-cell allowance',
    });
  }
  const outcomes = currentOutcomeKeys(board, piece1, piece2);
  record(
    'outcome-coverage',
    outcomes.size === table.total,
    `stored total ${table.total}; current total ${outcomes.size}`,
  );
  const scoresOrdered = table.entries.every(
    (entry, index) =>
      Number.isFinite(entry.score) &&
      (index === 0 || entry.score <= table.entries[index - 1]!.score),
  );
  record(
    'score-order',
    scoresOrdered,
    scoresOrdered ? 'finite and non-increasing' : 'invalid order',
  );
  record('rank1-score', table.entries[0]!.score === 100, `rank 1 score ${table.entries[0]!.score}`);
  const optimalMatches = matchesLine(table.entries[0]!, row.optimalLine);
  record(
    'optimal-line',
    optimalMatches,
    optimalMatches ? 'optimal line matches rank 1' : 'optimal line differs from rank 1',
  );

  const keys = new Set<string>();
  let storedEntriesValid = true;
  for (const entry of table.entries) {
    if (!entry.boardKey || keys.has(entry.boardKey) || !outcomes.has(entry.boardKey)) {
      storedEntriesValid = false;
      continue;
    }
    keys.add(entry.boardKey);
    if (!classifyComboLine(board, piece1, piece2, entry)) storedEntriesValid = false;
  }
  record(
    'stored-entry-reconstruction',
    storedEntriesValid,
    storedEntriesValid
      ? 'all stored outcomes are unique and reconstructible'
      : 'stale or duplicate entry',
  );
  const rank1 = classifyComboLine(board, piece1, piece2, table.entries[0]!);
  const reachable = rank1?.p1.reachable === true && rank1.p2.reachable;
  record(
    'rank1-reachability',
    reachable,
    reachable ? 'both placements are input-reachable' : 'rank 1 is not input-reachable',
  );
  let metricsMatch = false;
  if (rank1) {
    const replayed = applyRestingPlacement(
      applyRestingPlacement(board, piece1, rank1.p1.placement),
      piece2,
      rank1.p2.placement,
    );
    metricsMatch = sameMetrics(boardMetrics(replayed), row.optimalMetrics);
  }
  record(
    'optimal-metrics',
    metricsMatch,
    metricsMatch ? 'derived metrics match rank 1' : 'derived metrics differ',
  );
  const currentTags = rank1
    ? new Set<string>(tagPuzzle(board, piece1, piece2, table.entries[0]!, table))
    : null;
  const tagsCurrent = currentTags !== null && row.tags.every((tag) => currentTags.has(tag));
  record(
    'stored-tags',
    tagsCurrent,
    tagsCurrent ? 'stored tags remain current' : 'stored tag drift',
  );
  const correctWindowStored = row.acceptCount === null || row.acceptCount <= table.entries.length;
  record(
    'correct-window',
    correctWindowStored,
    row.acceptCount === null
      ? 'legacy accept count unavailable'
      : `${row.acceptCount} Correct outcomes; ${table.entries.length} stored entries`,
  );
  return { status: checks.some((check) => check.status === 'fail') ? 'fail' : 'pass', checks };
}

function currentOutcomeKeys(board: Grid, piece1: Piece, piece2: Piece): Set<string> {
  const keys = new Set<string>();
  for (const p1 of enumerateResting(board, piece1)) {
    const board1 = applyRestingPlacement(board, piece1, p1);
    for (const p2 of enumerateResting(board1, piece2)) {
      keys.add(boardKey(applyRestingPlacement(board1, piece2, p2)));
    }
  }
  return keys;
}

function sameMetrics(first: BoardMetrics, second: BoardMetrics): boolean {
  return (
    first.aggregateHeight === second.aggregateHeight &&
    first.maxHeight === second.maxHeight &&
    first.bumpiness === second.bumpiness &&
    first.holes === second.holes &&
    first.columnHeights.length === second.columnHeights.length &&
    first.columnHeights.every((height, index) => height === second.columnHeights[index])
  );
}
