/**
 * Serve-logic tests for the bot bank: band widening around the player's duel rating, the per-player
 * seed no-repeat window, and the fall-throughs.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { type BotBankReads, createBotBankAccess, serveBotMatch } from './bot-bank.js';
import type { BotGameMeta, BotPersonaRecord } from './types.js';

function persona(key: string, rating: number, homeLevels: number[] = [18, 19]): BotPersonaRecord {
  return {
    key,
    name: key,
    rating,
    deviation: 75,
    volatility: 0.06,
    homeLevels,
    modelVersion: 5,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  };
}

function game(personaKey: string, seed: string, startLevel = 18): BotGameMeta {
  return {
    id: `${personaKey}-${seed}-${startLevel}`,
    personaKey,
    seed,
    startLevel,
    score: 100000,
    lines: 100,
    level: 20,
    endReason: 'topout',
    modelVersion: 5,
    createdAt: '2026-07-05T00:00:00Z',
  };
}

function bank(
  personas: BotPersonaRecord[],
  games: BotGameMeta[],
): BotBankReads & { fetches: string[] } {
  const fetches: string[] = [];
  return {
    fetches,
    listBotPersonas: async () => personas,
    listBotGameMeta: async (key, level) => {
      fetches.push(key);
      return games.filter((g) => g.personaKey === key && g.startLevel === level);
    },
  };
}

describe('serveBotMatch', () => {
  const roster = [persona('newt', 300), persona('penny', 1500), persona('ghost', 2175)];

  it('serves the in-band persona nearest the player rating', async () => {
    const db = bank(roster, [
      game('newt', 'AAAA01'),
      game('penny', 'BBBB01'),
      game('ghost', 'CCCC01'),
    ]);
    const served = await serveBotMatch(db, { rating: 1450, startLevel: 18, random: () => 0 });
    expect(served?.persona.key).toBe('penny');
  });

  it('serves a far-off persona rather than failing when nothing sits near the rating', async () => {
    const db = bank(roster, [game('ghost', 'CCCC01')]);
    const served = await serveBotMatch(db, { rating: 700, startLevel: 18, random: () => 0 });
    expect(served?.persona.key).toBe('ghost');
  });

  it('falls through a persona with no banked games at the level', async () => {
    const db = bank(roster, [game('ghost', 'CCCC01')]);
    const served = await serveBotMatch(db, { rating: 1450, startLevel: 18, random: () => 0 });
    expect(served?.persona.key).toBe('ghost');
    expect(db.fetches).toContain('penny');
  });

  it('a lone persona serves any rating (queue time never blocks a game)', async () => {
    const lonely = [persona('maxine', 2783)];
    const db = bank(lonely, [game('maxine', 'FFFF01')]);
    const served = await serveBotMatch(db, { rating: 300, startLevel: 18, random: () => 0 });
    expect(served?.persona.key).toBe('maxine');
  });

  it('only considers personas banked at the queued start level', async () => {
    const roster19 = [persona('das-bot', 1400, [15, 18]), persona('roller', 1600, [18, 19])];
    const db = bank(roster19, [game('das-bot', 'AAAA01', 19), game('roller', 'BBBB01', 19)]);
    const served = await serveBotMatch(db, { rating: 1400, startLevel: 19, random: () => 0 });
    expect(served?.persona.key).toBe('roller');
  });

  it("avoids the player's recent duel seeds", async () => {
    const db = bank([persona('penny', 1500)], [game('penny', 'AAAA01'), game('penny', 'BBBB01')]);
    const served = await serveBotMatch(db, {
      rating: 1500,
      startLevel: 18,
      recentSeeds: ['AAAA01'],
      random: () => 0,
    });
    expect(served?.game.seed).toBe('BBBB01');
  });

  it('relaxes the no-repeat window when every banked seed is recent', async () => {
    const db = bank([persona('penny', 1500)], [game('penny', 'AAAA01')]);
    const served = await serveBotMatch(db, {
      rating: 1500,
      startLevel: 18,
      recentSeeds: ['AAAA01'],
      random: () => 0,
    });
    expect(served?.game.seed).toBe('AAAA01');
  });

  it('moves to the next bot in the rating band before repeating a seed', async () => {
    const band = [persona('penny', 1500), persona('poppy', 1600), persona('ghost', 2175)];
    const db = bank(band, [
      game('penny', 'AAAA01'),
      game('poppy', 'BBBB01'),
      game('ghost', 'CCCC01'),
    ]);
    const served = await serveBotMatch(db, {
      rating: 1500,
      startLevel: 18,
      recentSeeds: ['AAAA01'],
      random: () => 0,
    });
    expect(served?.persona.key).toBe('poppy');
    expect(served?.game.seed).toBe('BBBB01');
  });

  it('repeats a seed from the nearest bot rather than leave the rating band', async () => {
    const band = [persona('penny', 1500), persona('poppy', 1600), persona('ghost', 2175)];
    const db = bank(band, [
      game('penny', 'AAAA01'),
      game('poppy', 'BBBB01'),
      game('ghost', 'CCCC01'),
    ]);
    const served = await serveBotMatch(db, {
      rating: 1500,
      startLevel: 18,
      recentSeeds: ['AAAA01', 'BBBB01'],
      random: () => 0,
    });
    expect(served?.persona.key).toBe('penny');
    expect(served?.game.seed).toBe('AAAA01');
    // It never loaded the far-off bot's games.
    expect(db.fetches).not.toContain('ghost');
  });

  it('returns null only when no persona has any game at the level', async () => {
    const db = bank(roster, []);
    expect(await serveBotMatch(db, { rating: 1500, startLevel: 18 })).toBeNull();
  });
});

describe('cullStaleBotGames scope guard', () => {
  it('queries nothing and deletes nothing when no personas are named', async () => {
    // Throws if it's touched at all.
    const throwing = {
      from: () => {
        throw new Error('cullStaleBotGames must not query when unscoped');
      },
    } as unknown as SupabaseClient;
    const access = createBotBankAccess(throwing);
    await expect(access.cullStaleBotGames([], 7)).resolves.toEqual({ stale: 0, deleted: 0 });
  });
});
