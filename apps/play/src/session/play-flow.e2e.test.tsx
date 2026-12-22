/**
 * Checks the whole play loop against a real stored puzzle: present, place, place, grade, rate, and
 * show feedback, with persistence read back through the data layer.
 */

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, describe, expect, it } from 'vitest';

import type { Placement } from '@trainer/core';
import {
  createDataAccess,
  createSupabaseClient,
  maybeSupabaseCreds,
  type Puzzle,
} from '@trainer/data';

import { PuzzleSession } from './PuzzleSession.js';

import '@testing-library/jest-dom/vitest';

const creds = maybeSupabaseCreds('service');
const configured = Boolean(creds);
const db = creds ? createDataAccess(createSupabaseClient(creds.url, creds.key)) : null;

const userId = configured ? crypto.randomUUID() : '';

afterAll(async () => {
  cleanup();
  if (!configured) return;
  const client = createSupabaseClient(creds!.url, creds!.key);
  await client.from('attempts').delete().eq('user_id', userId);
  await client.from('user_ratings').delete().eq('user_id', userId);
});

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

describe.skipIf(!configured)('Play flow (deep, real stored puzzle)', () => {
  it('plays the optimal line of a stored puzzle to a solved outcome, persists, and shows feedback', async () => {
    const puzzle: Puzzle | null = await db!.getMatchmadePuzzle({ userId });
    expect(puzzle).not.toBeNull();
    if (!puzzle) return;

    const user = userEvent.setup();
    render(<PuzzleSession puzzle={puzzle} userId={userId} db={db!} />);

    expect(screen.getByTestId('next-piece')).toHaveTextContent(puzzle.piece2);

    await place(user, puzzle.optimalLine[0]);
    await place(user, puzzle.optimalLine[1]);

    // Grade + rating: the rank-1 combo is correct (green A+ banner), rating up.
    expect(await screen.findByTestId('grade-banner')).toHaveAttribute('data-correct', 'true');
    expect(screen.getByTestId('rating-change')).toHaveTextContent('(+');

    expect(screen.getByTestId('combo-list')).toBeInTheDocument();

    await waitFor(async () => {
      const attempts = await db!.getUserAttempts(userId);
      expect(attempts).toHaveLength(1);
      expect(attempts[0].solved).toBe(true);
    });
    const rating = await db!.getUserRating(userId);
    expect(rating!.rating).toBeGreaterThan(1500);
  }, 30_000);
});
