/** Loads a bot's games. */

import { useEffect, useState } from 'react';

import type { BotGameMeta, BotPersonaRecord, DuelMatchRecord } from '@trainer/data';

import { runAlive } from '../hooks/alive-load.js';
import {
  type BankedPairing,
  humanIdFor,
  pairBankedGames,
  resolveLevelOpponents,
} from './bot-pairing.js';
import type { BotProfileDb } from './BotProfile.js';

export interface BotCorpus {
  /** The persona: undefined while loading, null when the key names no bot. */
  persona: BotPersonaRecord | null | undefined;
  /** The whole roster, so a page can rank this bot among bots. */
  roster: BotPersonaRecord[];
  games: BotGameMeta[];
  matches: DuelMatchRecord[];
  usernames: Map<string, string>;
  /** Null until it's all worked out. */
  pairings: Map<string, BankedPairing> | null;
}

export function useBotCorpus(db: BotProfileDb, botKey: string): BotCorpus {
  const [persona, setPersona] = useState<BotPersonaRecord | null | undefined>(undefined);
  const [roster, setRoster] = useState<BotPersonaRecord[]>([]);
  const [games, setGames] = useState<BotGameMeta[]>([]);
  const [matches, setMatches] = useState<DuelMatchRecord[]>([]);
  const [usernames, setUsernames] = useState<Map<string, string>>(new Map());
  const [pairings, setPairings] = useState<Map<string, BankedPairing> | null>(null);

  useEffect(() => {
    setPersona(undefined);
    setPairings(null);
    return runAlive(async (isAlive) => {
      const [found, personas] = await Promise.all([db.getBotPersona(botKey), db.listBotPersonas()]);
      if (!isAlive()) return;
      setPersona(found);
      setRoster(personas);
      if (!found) return;
      const [gameRows, matchRows] = await Promise.all([
        db.listBotGamesForPersona(botKey),
        db.getBotDuelMatches(botKey),
      ]);
      if (!isAlive()) return;
      setGames(gameRows);
      setMatches(matchRows);
      const humanIds = [...new Set(matchRows.map(humanIdFor))];
      const [resolved, levelOpponents] = await Promise.all([
        db.getUsernames(humanIds),
        resolveLevelOpponents(
          found,
          personas,
          [...new Set(gameRows.map((g) => g.startLevel))],
          (key, level) => db.listBotGameMeta(key, level),
        ),
      ]);
      if (!isAlive()) return;
      setUsernames(resolved);
      setPairings(pairBankedGames(gameRows, levelOpponents));
    });
  }, [db, botKey]);

  return { persona, roster, games, matches, usernames, pairings };
}
