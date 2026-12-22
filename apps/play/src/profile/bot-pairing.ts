/** Pairs up recorded bot games with the same seed, so a bot's page can show them as matches. */

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord, DuelOutcome } from '@trainer/data';
import { duelOutcomeFor } from '@trainer/data';

import { botProfileCopy } from '../copy/bot.js';

/** The player who isn't the bot. */
export function humanIdFor(record: DuelMatchRecord): string {
  return record.results[0]?.userId ?? record.match.playerA;
}

export function flipOutcome(human: DuelOutcome): DuelOutcome {
  return human === 'win' ? 'loss' : human === 'loss' ? 'win' : human;
}

export interface BankedPairing {
  opponent: BotPersonaRecord;
  opponentGame: BotGameMeta;
  /** This bot's standing: the real score comparison, from this bot's side. */
  outcome: 'win' | 'loss' | 'draw';
}

/** A bot's saved games were played alone, so give each one an opponent who's near its rating. */
export interface LevelOpponent {
  persona: BotPersonaRecord;
  games: readonly BotGameMeta[];
}

/** Always gives the same number for the same game, so its opponent never changes. */
export function gameHash(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 33) ^ id.charCodeAt(i);
  }
  return h >>> 0;
}

export function opponentOrder(
  self: BotPersonaRecord,
  roster: readonly BotPersonaRecord[],
): BotPersonaRecord[] {
  return roster
    .filter((p) => p.key !== self.key)
    .sort(
      (a, b) =>
        Math.abs(a.rating - self.rating) - Math.abs(b.rating - self.rating) ||
        a.key.localeCompare(b.key),
    );
}

export async function resolveLevelOpponents(
  self: BotPersonaRecord,
  roster: readonly BotPersonaRecord[],
  levels: readonly number[],
  listGamesAt: (personaKey: string, startLevel: number) => Promise<BotGameMeta[]>,
): Promise<Map<number, LevelOpponent>> {
  const candidates = opponentOrder(self, roster);
  const result = new Map<number, LevelOpponent>();
  for (const level of levels) {
    for (const candidate of candidates) {
      const games = await listGamesAt(candidate.key, level);
      if (games.length > 0) {
        result.set(level, { persona: candidate, games });
        break;
      }
    }
  }
  return result;
}

/** Always gives the same opponent for the same game. The scores are real. */
export function pairBankedGame(
  game: BotGameMeta,
  levelOpponent: LevelOpponent | undefined,
): BankedPairing | null {
  if (!levelOpponent || levelOpponent.games.length === 0) return null;
  const ordered = [...levelOpponent.games].sort((a, b) => a.id.localeCompare(b.id));
  const opponentGame = ordered[gameHash(game.id) % ordered.length];
  const outcome =
    game.score > opponentGame.score ? 'win' : game.score < opponentGame.score ? 'loss' : 'draw';
  return { opponent: levelOpponent.persona, opponentGame, outcome };
}

export function pairBankedGames(
  games: readonly BotGameMeta[],
  levelOpponents: ReadonlyMap<number, LevelOpponent>,
): Map<string, BankedPairing> {
  const pairings = new Map<string, BankedPairing>();
  for (const game of games) {
    const pairing = pairBankedGame(game, levelOpponents.get(game.startLevel));
    if (pairing) pairings.set(game.id, pairing);
  }
  return pairings;
}

export type BotPairingRow =
  | { kind: 'banked'; id: string; createdAt: string; game: BotGameMeta; pairing: BankedPairing }
  | {
      kind: 'match';
      id: string;
      createdAt: string;
      record: DuelMatchRecord;
      opponentUsername: string;
    };

export function buildBotPairingRows(
  games: readonly BotGameMeta[],
  matches: readonly DuelMatchRecord[],
  usernames: ReadonlyMap<string, string>,
  pairings: ReadonlyMap<string, BankedPairing>,
): BotPairingRow[] {
  const rows: BotPairingRow[] = [
    ...games.flatMap((game): BotPairingRow[] => {
      const pairing = pairings.get(game.id);
      return pairing
        ? [{ kind: 'banked', id: game.id, createdAt: game.createdAt, game, pairing }]
        : [];
    }),
    ...matches.map(
      (record): BotPairingRow => ({
        kind: 'match',
        id: record.match.id,
        createdAt: record.match.createdAt,
        record,
        opponentUsername: usernames.get(humanIdFor(record)) ?? botProfileCopy.unknownOpponent,
      }),
    ),
  ];
  rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return rows;
}

/** From the bot's side. */
export function pairingRowOutcome(row: BotPairingRow): DuelOutcome {
  if (row.kind === 'banked') return row.pairing.outcome;
  return flipOutcome(duelOutcomeFor(row.record, humanIdFor(row.record)).outcome);
}

/** Null until the result comes in. */
export function pairingRowMyScore(row: BotPairingRow): number | null {
  return row.kind === 'banked' ? row.game.score : row.record.match.botScore;
}

export function pairingRowOpponentScore(row: BotPairingRow): number | null {
  return row.kind === 'banked'
    ? row.pairing.opponentGame.score
    : (row.record.results[0]?.score ?? null);
}
