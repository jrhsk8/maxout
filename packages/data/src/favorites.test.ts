/** Round-trips the favorites and per-level-PB surface against a real Supabase instance. */

import { afterAll, describe, expect, it } from 'vitest';

import { createDataAccess, createSupabaseClient } from './data-access.js';
import { maybeSupabaseCreds } from './env.js';
import { FavoritesFullError } from './favorites.js';

const creds = maybeSupabaseCreds('service');
const configured = Boolean(creds);

const db = creds ? createDataAccess(createSupabaseClient(creds.url, creds.key)) : null;

const createdSoloGameIds: string[] = [];
const createdPbUserIds: string[] = [];

afterAll(async () => {
  if (!configured) return;
  const client = createSupabaseClient(creds!.url, creds!.key);
  for (const id of createdSoloGameIds) {
    await client.from('solo_games').delete().eq('id', id);
  }
  for (const userId of createdPbUserIds) {
    await client.from('solo_level_pbs').delete().eq('user_id', userId);
  }
});

async function makeSoloGame(userId: string) {
  const game = await db!.insertSoloGame({
    userId,
    startLevel: 18,
    score: 100_000,
    lines: 40,
    level: 19,
    seed: null,
  });
  createdSoloGameIds.push(game.id);
  return game;
}

describe.skipIf(!configured)('favorites and per-level PBs (live Supabase)', () => {
  it('addFavorite maps the inserted row to the domain shape', async () => {
    const userId = crypto.randomUUID();
    const game = await makeSoloGame(userId);

    const fav = await db!.addFavorite(userId, { soloGameId: game.id });
    expect(fav.soloGameId).toBe(game.id);
    expect(fav.duelMatchId).toBeNull();
    expect(typeof fav.id).toBe('string');
    expect(typeof fav.createdAt).toBe('string');

    const listed = await db!.getUserFavorites(userId);
    expect(listed.map((f) => f.id)).toContain(fav.id);

    await db!.removeFavorite(userId, { soloGameId: game.id });
    expect(await db!.getUserFavorites(userId)).toEqual([]);
  });

  it('surfaces the free cap trigger as FavoritesFullError past 3 favorites', async () => {
    const userId = crypto.randomUUID();
    for (let i = 0; i < 3; i++) {
      const game = await makeSoloGame(userId);
      await db!.addFavorite(userId, { soloGameId: game.id });
    }

    const fourth = await makeSoloGame(userId);
    await expect(db!.addFavorite(userId, { soloGameId: fourth.id })).rejects.toBeInstanceOf(
      FavoritesFullError,
    );
  });

  it('upsertLevelPbClaim writes when the claim beats the stored score, skips otherwise', async () => {
    const userId = crypto.randomUUID();
    createdPbUserIds.push(userId);

    await db!.upsertLevelPbClaim(userId, {
      startLevel: 18,
      score: 500_000,
      lines: 100,
      seed: null,
    });
    let pbs = await db!.getPlayerLevelPbs(userId);
    expect(pbs).toEqual([{ startLevel: 18, score: 500_000, lines: 100 }]);

    // A lower claim never overwrites the stored PB (max wins).
    await db!.upsertLevelPbClaim(userId, {
      startLevel: 18,
      score: 400_000,
      lines: 90,
      seed: null,
    });
    pbs = await db!.getPlayerLevelPbs(userId);
    expect(pbs).toEqual([{ startLevel: 18, score: 500_000, lines: 100 }]);

    await db!.upsertLevelPbClaim(userId, {
      startLevel: 18,
      score: 600_000,
      lines: 110,
      seed: null,
    });
    pbs = await db!.getPlayerLevelPbs(userId);
    expect(pbs).toEqual([{ startLevel: 18, score: 600_000, lines: 110 }]);
  });

  it('getPlayerLevelPbs folds in an earned solo game alongside a local claim', async () => {
    const userId = crypto.randomUUID();
    createdPbUserIds.push(userId);
    // A server-known earned game at level 9, and a local claim at level 18.
    const game = await db!.insertSoloGame({
      userId,
      startLevel: 9,
      score: 300_000,
      lines: 60,
      level: 15,
      seed: null,
    });
    createdSoloGameIds.push(game.id);
    await db!.upsertLevelPbClaim(userId, {
      startLevel: 18,
      score: 700_000,
      lines: 120,
      seed: null,
    });

    const pbs = await db!.getPlayerLevelPbs(userId);
    const byLevel = new Map(pbs.map((p) => [p.startLevel, p]));
    expect(byLevel.get(9)).toEqual({ startLevel: 9, score: 300_000, lines: 60 });
    expect(byLevel.get(18)).toEqual({ startLevel: 18, score: 700_000, lines: 120 });
  });
});
