/** Live acceptance test: pins that the star-rating table is own-row RLS (anonymous allowed). */

import { describe, expect, it } from 'vitest';

import { boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';
const sampleLine: Line = [
  { rotation: 0, col: 0 },
  { rotation: 1, col: 3 },
];

describe.skipIf(!rlsConfigured)('Star-rating RLS own-row (live Supabase)', () => {
  it('lets a user read/write only their own rating; community avg still aggregates', async () => {
    const admin = rlsAdminClient();
    // A throwaway puzzle so the only star rows are the ones this test makes. It's turned off, so
    // nobody on the site can get it.
    const { data: puzzle, error: puzzleErr } = await admin
      .from('puzzles')
      .insert({
        board: encodeBoard(emptyBoard()),
        piece1: 'T',
        piece2: 'L',
        optimal_line: sampleLine,
        optimal_metrics: boardMetrics(emptyBoard()),
        active: false,
      })
      .select('id')
      .single();
    if (puzzleErr) throw new Error(puzzleErr.message);

    let userA: string | undefined;
    const client = rlsAnonClient();
    try {
      // A second user's rating, seeded past RLS through the service role.
      const userB = crypto.randomUUID();
      await admin
        .from('puzzle_star_ratings')
        .insert({ user_id: userB, puzzle_id: puzzle.id, stars: 2 });

      const { data: auth, error: authErr } = await client.auth.signInAnonymously();
      expect(authErr).toBeNull();
      userA = auth.user!.id;
      const db = createDataAccess(client);

      await db.upsertStarRating(userA, puzzle.id, 4);
      expect(await db.getMyStarRating(userA, puzzle.id)).toBe(4);

      // A cannot read B's row (own-row select): the direct query returns nothing.
      const { data: bRows } = await client
        .from('puzzle_star_ratings')
        .select('*')
        .eq('user_id', userB);
      expect(bRows ?? []).toHaveLength(0);

      const { error: spoofErr } = await client
        .from('puzzle_star_ratings')
        .insert({ user_id: userB, puzzle_id: puzzle.id, stars: 5 });
      expect(spoofErr).not.toBeNull();

      expect(await db.getStarStats(puzzle.id)).toEqual({ avg: 3, count: 2 });
    } finally {
      await admin.from('puzzles').delete().eq('id', puzzle.id);
      if (userA) await admin.auth.admin.deleteUser(userA);
      await client.auth.signOut();
    }
  });
});
