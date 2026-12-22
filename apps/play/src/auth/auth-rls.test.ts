/**
 * Checks live auth and RLS: a real signed-in user can persist and read back only their own
 * rating and attempts.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';

import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

const admin: SupabaseClient | null = rlsConfigured ? rlsAdminClient() : null;

const createdUserIds: string[] = [];

afterAll(async () => {
  if (!admin) return;
  for (const id of createdUserIds) {
    await admin.from('attempts').delete().eq('user_id', id);
    await admin.from('solo_games').delete().eq('user_id', id);
    await admin.from('user_ratings').delete().eq('user_id', id);
    await admin.auth.admin.deleteUser(id);
  }
});

async function makeSignedInUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `test-${Date.now()}-${createdUserIds.length}@example.test`;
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

describe.skipIf(!rlsConfigured)('Auth + RLS (live Supabase)', () => {
  it('lets a signed-in user persist and read back their own rating', async () => {
    const { client, userId } = await makeSignedInUser();
    const db = createDataAccess(client);

    const written = await db.upsertUserRating({
      userId,
      rating: 1575,
      deviation: 180,
      volatility: 0.055,
    });
    expect(written.rating).toBe(1575);

    const read = await db.getUserRating(userId);
    expect(read?.rating).toBe(1575);
    expect(read?.deviation).toBe(180);
  });

  it("hides another user's rating row under RLS", async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    await admin!
      .from('user_ratings')
      .upsert({ user_id: b.userId, rating: 1999, deviation: 100, volatility: 0.05 });

    const db = createDataAccess(a.client);
    expect(await db.getUserRating(b.userId)).toBeNull();
    // A's own row (none written) is also null, but B's 1999 must never leak.
  });

  it('records an attempt the user owns and can read it back', async () => {
    const { client, userId } = await makeSignedInUser();
    const db = createDataAccess(client);
    const puzzle = await client.from('puzzles').select('id, number').limit(1).maybeSingle();
    expect(puzzle.error).toBeNull();
    if (!puzzle.data) return;

    const inserted = await db.insertAttempt({
      userId,
      puzzleId: puzzle.data.id,
      userLine: [{ rotation: 0, col: 0 }],
      solved: true,
      ratingAfter: 1575,
    });
    expect(inserted.solved).toBe(true);

    const mine = await db.getUserAttempts(userId);
    expect(mine).toHaveLength(1);
    expect(mine[0].solved).toBe(true);
    expect(mine[0].puzzleId).toBe(puzzle.data.id);
  });

  it('logs a solo game the user owns, hides it from others, and derives the PB', async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    const db = createDataAccess(a.client);

    await db.insertSoloGame({
      userId: a.userId,
      startLevel: 18,
      score: 654321,
      lines: 142,
      level: 24,
      seed: 'AB12CD',
    });
    const mine = await db.getUserSoloGames(a.userId);
    expect(mine).toHaveLength(1);
    expect(mine[0].score).toBe(654321);
    expect(mine[0].backfilled).toBe(false);

    expect(await db.getPersonalBest(a.userId)).toBe(654321);

    const otherDb = createDataAccess(b.client);
    expect(await otherDb.getUserSoloGames(a.userId)).toHaveLength(0);
    // And cannot forge a row under A's uid: RLS rejects the insert.
    await expect(
      otherDb.insertSoloGame({
        userId: a.userId,
        startLevel: 18,
        score: 999999,
        lines: 1,
        level: 18,
        seed: '00FF00',
      }),
    ).rejects.toThrow();
  });
});
