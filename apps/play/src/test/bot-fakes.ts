/** A bot and its games, for the bot page tests. */

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import type { BotProfileDb } from '../profile/BotProfile.js';

export function persona(over: Partial<BotPersonaRecord> & { key: string }): BotPersonaRecord {
  return {
    name: over.key,
    rating: 1800,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: 1800,
    ...over,
  };
}

export function recordedGame(over: Partial<BotGameMeta> & { id: string }): BotGameMeta {
  return {
    personaKey: 'mekk',
    seed: 'ABCDEF',
    startLevel: 18,
    score: 500000,
    lines: 150,
    level: 25,
    endReason: 'topout',
    modelVersion: 7,
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

export function botMatch(
  over: Partial<DuelMatchRecord['match']> & { id: string; createdAt: string },
  result: Partial<DuelMatchRecord['results'][number]> | null = {},
): DuelMatchRecord {
  return {
    match: {
      seed: 'CAFE01',
      startLevel: 18,
      capLevel: 49,
      source: 'clone',
      playerA: 'human-1',
      playerB: 'bot-synth-mekk',
      ratings: {
        a: { rating: 1600, deviation: 100, volatility: 0.06 },
        b: { rating: 1800, deviation: 60, volatility: 0.06 },
      },
      rated: true,
      region: 'ntsc',
      botKey: 'mekk',
      botGameId: 'g1',
      botScore: 400000,
      setId: null,
      gameNumber: 1,
      ...over,
    },
    // Null means they never finished.
    results:
      result === null
        ? []
        : [
            {
              matchId: over.id,
              userId: 'human-1',
              inputs: '',
              score: 450000,
              lines: 140,
              level: 24,
              endReason: 'topout',
              source: 'clone',
              verifiedOpponent: true,
              ratingAfter: 1620,
              relay: null,
              createdAt: over.createdAt,
              ...result,
            },
          ],
  };
}

export function botDb(over: {
  bots?: BotPersonaRecord[];
  recorded?: BotGameMeta[];
  matches?: DuelMatchRecord[];
  usernames?: Map<string, string>;
}): BotProfileDb {
  const bots = over.bots ?? [persona({ key: 'mekk', name: 'Mekk' })];
  return {
    getBotPersona: async (key) => bots.find((b) => b.key === key) ?? null,
    listBotPersonas: async () => bots,
    listBotGamesForPersona: async () => over.recorded ?? [],
    getBotDuelMatches: async () => over.matches ?? [],
    getUsernames: async () => over.usernames ?? new Map([['human-1', 'stackmaster']]),
  };
}
