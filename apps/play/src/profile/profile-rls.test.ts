/** Live RLS integration test for the profile rank aggregate. */

import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';

import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

const admin: SupabaseClient | null = rlsConfigured ? rlsAdminClient() : null;
const createdUserIds: string[] = [];

afterAll(async () => {
  if (!admin) return;
  for (const id of createdUserIds) {
    await admin.from('user_ratings').delete().eq('user_id', id);
    await admin.auth.admin.deleteUser(id);
  }
});

async function makeSignedInUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `profile-${Date.now()}-${createdUserIds.length}@example.test`;
  const password = 'Test-pw-123456';
  const created = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user!.id;
  createdUserIds.push(userId);
  const client = rlsAnonClient();
  const signin = await client.auth.signInWithPassword({ email, password });
  if (signin.error) throw new Error(signin.error.message);
  return { client, userId };
}

describe.skipIf(!rlsConfigured)('Profile rank RLS (live Supabase)', () => {
  it('ranks the caller across all players without exposing other ratings', async () => {
    const strong = await makeSignedInUser();
    const weak = await makeSignedInUser();
    const strongDb = createDataAccess(strong.client);
    const weakDb = createDataAccess(weak.client);

    // Players can't set a rating, so the test does it for them.
    const adminDb = createDataAccess(admin!);
    await adminDb.upsertUserRating({
      userId: strong.userId,
      rating: 2400,
      deviation: 50,
      volatility: 0.06,
    });
    await adminDb.upsertUserRating({
      userId: weak.userId,
      rating: 900,
      deviation: 50,
      volatility: 0.06,
    });

    const strongRank = await strongDb.getPuzzleRankPercentile();
    const weakRank = await weakDb.getPuzzleRankPercentile();
    expect(strongRank).not.toBeNull();
    expect(weakRank).not.toBeNull();

    expect(strongRank!.total).toBe(weakRank!.total);
    expect(strongRank!.total).toBeGreaterThanOrEqual(2);
    expect(strongRank!.rank).toBeGreaterThanOrEqual(1);
    expect(strongRank!.rank).toBeLessThanOrEqual(strongRank!.total);
    expect(strongRank!.rank).toBeLessThan(weakRank!.rank);

    // They can see the rank but not the other player's rating row.
    expect(await weakDb.getUserRating(strong.userId)).toBeNull();
  });

  it('returns no rank for a caller who has never rated a puzzle', async () => {
    const fresh = await makeSignedInUser();
    const db = createDataAccess(fresh.client);
    expect(await db.getPuzzleRankPercentile()).toBeNull();
  });

  it("serves another player's recent attempts and solo games past own-row RLS, rows still unreadable directly (2026-07-22)", async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    const aId = a.userId;
    const { data: puz, error: e0 } = await admin!
      .from('puzzles')
      .insert({
        board: '0'.repeat(200),
        piece1: 'T',
        piece2: 'I',
        optimal_line: [
          { rotation: 0, col: 0 },
          { rotation: 0, col: 4 },
        ],
        optimal_metrics: {},
        active: false,
        tags: ['t-spin'],
      })
      .select('id')
      .single();
    expect(e0).toBeNull();
    const { data: att, error: e1 } = await admin!
      .from('attempts')
      .insert({
        user_id: aId,
        puzzle_id: puz!.id,
        user_line: [],
        solved: true,
        rating_after: 1510,
      })
      .select('id')
      .single();
    const { data: game, error: e2 } = await admin!
      .from('solo_games')
      .insert({
        user_id: aId,
        start_level: 18,
        score: 123456,
        lines: 40,
        level: 20,
        seed: 'ABCDEF',
      })
      .select('id')
      .single();
    try {
      expect(e1).toBeNull();
      expect(e2).toBeNull();

      const bDb = createDataAccess(b.client);
      const attempts = await bDb.getPlayerRecentAttempts(aId);
      expect(attempts.map((r) => r.id)).toContain(att!.id);
      expect(attempts[0].solved).toBe(true);
      expect(attempts[0].tags).toEqual(['t-spin']);
      const games = await bDb.getPlayerRecentSoloGames(aId);
      expect(games.map((r) => r.id)).toContain(game!.id);
      expect(games[0].score).toBe(123456);

      const direct = await b.client.from('attempts').select('id').eq('user_id', aId);
      expect(direct.data ?? []).toHaveLength(0);
      const directSolo = await b.client.from('solo_games').select('id').eq('user_id', aId);
      expect((directSolo.data ?? []).map((r) => r.id)).toContain(game!.id);
    } finally {
      await admin!.from('attempts').delete().eq('user_id', aId);
      await admin!.from('solo_games').delete().eq('user_id', aId);
      if (puz) await admin!.from('puzzles').delete().eq('id', puz.id);
    }
  });
});
