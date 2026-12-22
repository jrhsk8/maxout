/**
 * Checks the next-puzzle prefetch: the serve after the current one is selected in the background
 * the moment a puzzle appears, so pressing "Next puzzle" swaps the board instantly instead of
 * sitting on the loading line for the selection round trips.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyPlacement,
  boardMetrics,
  emptyBoard,
  encodeBoard,
  type Line,
  type Placement,
} from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type PlayDb, PuzzlePlay } from './PuzzlePlay.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

const LINE: Line = [
  { rotation: 0, col: 3 },
  { rotation: 0, col: 6 },
];

/** A gradeable puzzle (its optimal line is a rank-1 combo) with a chosen number. */
function solvable(n: number): Puzzle {
  const board0 = emptyBoard();
  const board2 = applyPlacement(applyPlacement(board0, 'T', LINE[0]), 'L', LINE[1]);
  return {
    id: `p${n}`,
    number: n,
    board: encodeBoard(board0),
    piece1: 'T',
    piece2: 'L',
    optimalLine: LINE,
    optimalMetrics: boardMetrics(board2),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    combos: {
      entries: [{ rot1: 0, col1: 3, rot2: 0, col2: 6, score: 100, boardKey: encodeBoard(board2) }],
      total: 18,
    },
    tags: [],
    markers: [],
    acceptCount: null,
    margin: null,
  };
}

/** A db that serves solvable, solvable, … per matchmade call, and can be gated. */
function sequenceDb() {
  let n = 0;
  let gated = false;
  let release: (() => void) | null = null;
  const db: PlayDb = createFakeDataAccess({
    async getMatchmadePuzzle() {
      n += 1;
      const puzzle = solvable(n);
      if (gated) await new Promise<void>((resolve) => (release = resolve));
      return puzzle;
    },
    async settlePuzzleSkillAttempt(attempt) {
      return {
        attemptId: attempt.attemptId,
        createdAt: '2026-01-01T00:00:00Z',
        ratingBefore: 5000,
        ratingAfter: attempt.solved ? 5012 : 4988,
      };
    },
    async getPuzzleSolveStats() {
      return { total: 0, solved: 0 };
    },
  });
  return {
    db,
    calls: () => n,
    gate: () => (gated = true),
    open: () => release?.(),
  };
}

async function start() {
  await userEvent.click(await screen.findByRole('button', { name: 'Start' }));
}

async function place(user: ReturnType<typeof userEvent.setup>, target: Placement) {
  const input = () => screen.getByLabelText('placement input');
  for (let i = 0; i < 8 && Number(input().getAttribute('data-rotation')) !== target.rotation; i++) {
    await user.click(screen.getByRole('button', { name: 'Rotate clockwise' }));
  }
  for (let i = 0; i < 20 && Number(input().getAttribute('data-col')) !== target.col; i++) {
    const current = Number(input().getAttribute('data-col'));
    await user.click(
      screen.getByRole('button', { name: current < target.col ? 'Move right' : 'Move left' }),
    );
  }
  input().focus();
  for (let i = 0; i < 22 && input().getAttribute('data-resting') !== 'true'; i++) {
    await user.keyboard('{ArrowDown}');
  }
  await user.click(screen.getByRole('button', { name: 'Confirm placement' }));
}

async function solve(user: ReturnType<typeof userEvent.setup>) {
  await place(user, LINE[0]);
  await place(user, LINE[1]);
  await screen.findByTestId('grade-banner');
}

describe('PuzzlePlay next-puzzle prefetch', () => {
  it('Next swaps in the prefetched puzzle instantly, with no loading line', async () => {
    const user = userEvent.setup();
    const { db, calls, gate } = sequenceDb();
    render(<PuzzlePlay db={db} userId="u1" />);
    await start();
    expect(await screen.findByText(/Puzzle #1/)).toBeInTheDocument();

    // The prefetch for the following serve fires as soon as #1 is up.
    await waitFor(() => expect(calls()).toBe(2));

    // From here every selection hangs: only the already-prefetched #2 can appear.
    gate();
    await solve(user);
    await user.click(screen.getByRole('button', { name: 'Next puzzle' }));

    expect(screen.getByText(/Puzzle #2/)).toBeInTheDocument();
    expect(screen.queryByText('Loading puzzle…')).not.toBeInTheDocument();

    // And the prefetch for #3 kicked off behind the fresh board.
    await waitFor(() => expect(calls()).toBe(3));
  });

  it('a Next that beats the prefetch waits on the same selection, not a second one', async () => {
    const user = userEvent.setup();
    const { db, calls, gate, open } = sequenceDb();
    render(<PuzzlePlay db={db} userId="u1" />);
    await start();
    expect(await screen.findByText(/Puzzle #1/)).toBeInTheDocument();

    await waitFor(() => expect(calls()).toBe(2));
    gate();
    await solve(user);
    await user.click(screen.getByRole('button', { name: 'Next puzzle' }));
    expect(screen.getByText(/Puzzle #2/)).toBeInTheDocument();

    // Now the #3 prefetch (call 3) is hung.
    await waitFor(() => expect(calls()).toBe(3));
    await solve(user);
    await user.click(screen.getByRole('button', { name: 'Next puzzle' }));
    expect(await screen.findByText('Loading puzzle…')).toBeInTheDocument();
    expect(calls()).toBe(3);

    open();
    expect(await screen.findByText(/Puzzle #3/)).toBeInTheDocument();
    await waitFor(() => expect(calls()).toBe(4));
  });
});
