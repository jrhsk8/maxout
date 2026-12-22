/**
 * Checks the fix flashing loop: an unstable `onAdvance` passed in on every render must not cause
 * the loader to re-select a puzzle on every render.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyPlacement, boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type PlayDb, PuzzlePlay } from './PuzzlePlay.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function samplePuzzle(id: string): Puzzle {
  const line: Line = [
    { rotation: 0, col: 3 },
    { rotation: 0, col: 6 },
  ];
  const board2 = applyPlacement(applyPlacement(emptyBoard(), 'T', line[0]), 'L', line[1]);
  return {
    id,
    number: 1,
    board: encodeBoard(emptyBoard()),
    piece1: 'T',
    piece2: 'L',
    optimalLine: line,
    optimalMetrics: boardMetrics(board2),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    combos: { entries: [], total: 0 },
    tags: [],
    markers: [],
    acceptCount: null,
    margin: null,
  };
}

function countingDb(): { db: PlayDb; calls: () => number } {
  let n = 0;
  const db: PlayDb = createFakeDataAccess({
    async getMatchmadePuzzle() {
      n += 1;
      return samplePuzzle(`p${n}`);
    },
    async getUserRating() {
      return null;
    },
  });
  return { db, calls: () => n };
}

/** Like the real page, which passes a new function on every render. */
function AccountLikeHarness({ db }: { db: PlayDb }) {
  const [, setRefreshes] = useState(0);
  return <PuzzlePlay db={db} userId="u1" onAdvance={() => setRefreshes((x) => x + 1)} />;
}

describe('PuzzlePlay render-loop safety', () => {
  it('selects a puzzle exactly once and keeps it fixed, despite an unstable onAdvance', async () => {
    const { db, calls } = countingDb();
    render(<AccountLikeHarness db={db} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }));

    expect(await screen.findByTestId('next-piece')).toBeInTheDocument();

    await waitFor(() => expect(calls()).toBeGreaterThanOrEqual(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls()).toBe(2);

    // And exactly one active puzzle/board is on screen (not many cycled).
    expect(screen.getAllByLabelText('placement input')).toHaveLength(1);
  });
});
