/**
 * Checks family-dependent natural-board evidence: a legacy row with no family receipt cannot be
 * failed against the stricter base floating-cell allowance.
 */

import { describe, expect, it } from 'vitest';

import { boardMetrics, emptyBoard, encodeBoard } from '@trainer/core';
import type { PuzzleReviewPuzzle } from '@trainer/data';

import { certifyStoredPuzzleRow } from './stored-row-certification.js';

describe('certifyStoredPuzzleRow', () => {
  it('keeps a failed base natural-board rule inconclusive without family evidence', () => {
    const board = emptyBoard();
    for (let col = 0; col < 5; col++) board[10]![col] = 1;
    const row: PuzzleReviewPuzzle = {
      id: 'legacy-family-row',
      number: 1,
      board: encodeBoard(board),
      piece1: 'O',
      piece2: 'O',
      optimalLine: [
        { rotation: 0, col: 0 },
        { rotation: 0, col: 2 },
      ],
      optimalMetrics: boardMetrics(board),
      glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
      createdAt: '2026-01-01T00:00:00.000Z',
      colors: '0'.repeat(200),
      combos: {
        entries: [{ rot1: 0, col1: 0, rot2: 0, col2: 2, score: 100, boardKey: 'missing' }],
        total: 1,
      },
      tags: [],
      markers: [],
      acceptCount: 1,
      margin: 0,
      active: true,
    };

    expect(certifyStoredPuzzleRow(row).checks).toContainEqual({
      name: 'natural-board',
      status: 'inconclusive',
      detail: expect.stringContaining('family-specific'),
    });
  });
});
