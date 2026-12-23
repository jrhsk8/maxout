/** Loads a bot and the matches it has played. */

import { useEffect, useState } from 'react';

import type { BotPersonaRecord, DuelMatchRecord, DuelOutcome } from '@trainer/data';
import { duelOutcomeFor } from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';
import type { BotProfileDb } from './BotProfile.js';

/** One match, from the bot's side. */
export interface BotGame {
  id: string;
  createdAt: string;
  startLevel: number;
  rated: boolean;
  /** Null when they don't have a username anymore. */
  opponent: string | null;
  outcome: DuelOutcome;
  score: number;
  opponentScore: number;
}

/** Newest first. Leaves out matches someone quit, because there's nothing to watch. */
export function botGames(
  matches: readonly DuelMatchRecord[],
  usernames: ReadonlyMap<string, string>,
): BotGame[] {
  return matches
    .flatMap((record): BotGame[] => {
      const { match } = record;
      const { mine, outcome, replayable } = duelOutcomeFor(record, match.playerA);
      if (!replayable || !mine || match.botScore === null) return [];
      return [
        {
          id: match.id,
          createdAt: match.createdAt,
          startLevel: match.startLevel,
          rated: match.rated,
          opponent: usernames.get(match.playerA) ?? null,
          outcome: outcome === 'win' ? 'loss' : outcome === 'loss' ? 'win' : outcome,
          score: match.botScore,
          opponentScore: mine.score,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export interface BotGames {
  /** Undefined while loading, null when there's no such bot. */
  bot: BotPersonaRecord | null | undefined;
  /** Every bot, to rank this one. */
  roster: BotPersonaRecord[];
  /** Counts the games it recorded by itself too. */
  best: number | null;
  /** Null while loading. */
  games: BotGame[] | null;
}

export function useBotGames(db: BotProfileDb, botKey: string): BotGames {
  const [bot, setBot] = useState<BotPersonaRecord | null | undefined>(undefined);
  const [roster, setRoster] = useState<BotPersonaRecord[]>([]);
  const [best, setBest] = useState<number | null>(null);
  const [games, setGames] = useState<BotGame[] | null>(null);

  useEffect(() => {
    setBot(undefined);
    setBest(null);
    setGames(null);
    return runAlive(async (isAlive) => {
      const [found, bots] = await Promise.all([db.getBotPersona(botKey), db.listBotPersonas()]);
      if (!isAlive()) return;
      setBot(found);
      setRoster(bots);
      if (!found) return;
      const [recorded, matches] = await Promise.all([
        db.listBotGamesForPersona(botKey),
        db.getBotDuelMatches(botKey),
      ]);
      const usernames = await db.getUsernames([...new Set(matches.map((r) => r.match.playerA))]);
      if (!isAlive()) return;
      const played = botGames(matches, usernames);
      const scores = [...recorded, ...played].map((g) => g.score);
      setBest(scores.length > 0 ? Math.max(...scores) : null);
      setGames(played);
    });
  }, [db, botKey]);

  return { bot, roster, best, games };
}
