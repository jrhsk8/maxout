/**
 * Checks the stale combo-table census classifications against small synthetic rows, including the
 * distinction between invisible residue and failures in the top-five or Correct windows.
 */

import { describe, expect, it } from 'vitest';

import {
  applyRestingPlacement,
  boardKey,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  type Line,
} from '@trainer/core';
import type { ComboEntry, PuzzleRow } from '@trainer/data';

import { auditStaleComboRow, parsePuzzleNumbers } from './stale-combo-audit.js';

type Row = Pick<
  PuzzleRow,
  'id' | 'number' | 'board' | 'piece1' | 'piece2' | 'optimal_line' | 'combos' | 'accept_count'
>;

function entries(count: number): ComboEntry[] {
  const board0 = emptyBoard();
  const byOutcome = new Map<string, ComboEntry>();
  for (const p1 of enumerateResting(board0, 'T')) {
    const board1 = applyRestingPlacement(board0, 'T', p1);
    for (const p2 of enumerateResting(board1, 'I')) {
      const key = boardKey(applyRestingPlacement(board1, 'I', p2));
      if (!byOutcome.has(key)) {
        byOutcome.set(key, {
          rot1: p1.rotation,
          col1: p1.col,
          rot2: p2.rotation,
          col2: p2.col,
          score: Math.max(0, 100 - byOutcome.size),
          boardKey: key,
        });
      }
      if (byOutcome.size === count) return [...byOutcome.values()];
    }
  }
  throw new Error(`could not build ${count} distinct entries`);
}

function rowWith(entryCount = 6): Row {
  const stored = entries(entryCount);
  const optimalLine: Line = [
    { rotation: stored[0].rot1, col: stored[0].col1 },
    { rotation: stored[0].rot2, col: stored[0].col2 },
  ];
  const row: Row = {
    id: 'puzzle-a',
    number: 1,
    board: encodeBoard(emptyBoard()),
    piece1: 'T',
    piece2: 'I',
    optimal_line: optimalLine,
    combos: { entries: stored, total: 0 },
    accept_count: 4,
  };
  row.combos!.total = auditStaleComboRow(row).currentTotal!;
  return row;
}

function breakEntry(row: Row, index: number, score: number): void {
  row.combos!.entries[index] = {
    ...row.combos!.entries[index],
    score,
    boardKey: '1'.repeat(200),
  };
}

describe('auditStaleComboRow', () => {
  it('accepts a table whose total, stored entries, and advertised answer remain current', () => {
    expect(auditStaleComboRow(rowWith())).toMatchObject({
      classification: 'clean',
      advertisedAnswer: 'reachable',
      totalDelta: 0,
      staleEntries: [],
    });
  });

  it('separates an unreconstructible rank below both player-facing windows', () => {
    const row = rowWith();
    breakEntry(row, 5, 80);
    row.combos!.total += 1;

    const audit = auditStaleComboRow(row);
    expect(audit.classification).toBe('below-window-residue');
    expect(audit.staleEntries).toEqual([
      expect.objectContaining({ rank: 6, inTopFive: false, inCorrectWindow: false }),
    ]);
  });

  it('calls an unreconstructible top-five entry player-facing', () => {
    const row = rowWith();
    breakEntry(row, 4, 80);

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'player-facing-failure',
      staleEntries: [expect.objectContaining({ rank: 5, inTopFive: true })],
    });
  });

  it('calls an unreconstructible Correct-window entry player-facing below rank five', () => {
    const row = rowWith();
    breakEntry(row, 5, 96.9);

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'player-facing-failure',
      staleEntries: [expect.objectContaining({ rank: 6, gradedScore: 97, inCorrectWindow: true })],
    });
  });

  it('calls a broken advertised answer player-facing', () => {
    const row = rowWith();
    breakEntry(row, 0, 100);

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'player-facing-failure',
      advertisedAnswer: 'not-reconstructible',
    });
  });

  it('separates redundant optimal-line metadata drift from answer reachability', () => {
    const row = rowWith();
    row.optimal_line = [
      { rotation: 0, col: 0 },
      { rotation: 0, col: 0 },
    ];

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'metadata-drift',
      advertisedAnswer: 'reachable',
      optimalLineMatchesRank1: false,
    });
  });

  it('calls a Correct window wider than the stored table player-facing', () => {
    const row = rowWith();
    row.accept_count = row.combos!.entries.length + 1;

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'player-facing-failure',
      correctWindowTruncated: true,
    });
  });

  it('reports a total-only disagreement separately', () => {
    const row = rowWith();
    row.combos!.total += 1;

    expect(auditStaleComboRow(row)).toMatchObject({
      classification: 'count-only-drift',
      totalDelta: -1,
      staleEntries: [],
    });
  });
});

describe('parsePuzzleNumbers', () => {
  it('leaves an omitted filter empty instead of selecting puzzle zero', () => {
    expect([...parsePuzzleNumbers('')]).toEqual([]);
    expect([...parsePuzzleNumbers('2643, 4031')]).toEqual([2643, 4031]);
  });
});
