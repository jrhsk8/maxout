/**
 * Signs in real test users and checks what a player can see and change: ratings, attempts and solo
 * games.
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
  it('shows a player their own rating but never lets them set it', async () => {
    const { client, userId } = await makeSignedInUser();
    const db = createDataAccess(client);
    const cheat = { userId, rating: 2999, deviation: 50, volatility: 0.06 };

    await expect(db.upsertUserRating(cheat)).rejects.toThrow(/row-level security/);
    expect(await db.getUserRating(userId)).toBeNull();

    await createDataAccess(admin!).upsertUserRating({ ...cheat, rating: 1575 });
    await expect(db.upsertUserRating(cheat)).rejects.toThrow(/row-level security/);
    expect((await db.getUserRating(userId))?.rating).toBe(1575);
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

  it('saves practice attempts, but not a rated one the player wrote themselves', async () => {
    const { client, userId } = await makeSignedInUser();
    const other = await makeSignedInUser();
    const db = createDataAccess(client);
    const puzzle = await client.from('puzzles').select('id').limit(1).single();
    expect(puzzle.error).toBeNull();
    const attempt = {
      userId,
      puzzleId: puzzle.data!.id as string,
      userLine: [{ rotation: 0, col: 0 }],
      solved: true,
    };

    await expect(db.insertAttempt({ ...attempt, rated: true })).rejects.toThrow(
      /row-level security/,
    );
    await expect(
      db.insertAttempt({ ...attempt, userId: other.userId, rated: false }),
    ).rejects.toThrow(/row-level security/);
    await db.insertAttempt({ ...attempt, rated: false });

    const mine = await db.getUserAttempts(userId);
    expect(mine).toHaveLength(1);
    expect(mine[0].solved).toBe(true);
    expect(mine[0].puzzleId).toBe(attempt.puzzleId);
    expect(await createDataAccess(other.client).getUserAttempts(userId)).toHaveLength(0);
  });

  it('logs a solo game anyone can see but only its player can add or delete', async () => {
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
    expect(await otherDb.getUserSoloGames(a.userId)).toHaveLength(1);
    // A blocked delete says it worked and changes nothing.
    await otherDb.deleteSoloGames(a.userId, [mine[0].id]);
    expect(await db.getUserSoloGames(a.userId)).toHaveLength(1);
    await expect(
      otherDb.insertSoloGame({
        userId: a.userId,
        startLevel: 18,
        score: 999999,
        lines: 1,
        level: 18,
        seed: '00FF00',
      }),
    ).rejects.toThrow(/row-level security/);
  });
});
