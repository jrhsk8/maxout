/** Picking a bot to play. */

import type { BotPersonaRecord, DuelFormat } from '@trainer/data';

/** Where the slider starts for someone without a rating. */
export const DEFAULT_BOT_RATING = 1000;

/** The bot they picked. The rating finds the closest one if that bot doesn't play this level. */
export interface BotPick {
  key: string | null;
  rating: number;
}

/** What they had set up before they opened a bot's page, so Back can put it back. */
export interface BotSetup {
  pick: BotPick;
  startLevel: number;
  format: DuelFormat;
}

/** Weakest first. */
export function botsAtLevel(
  bots: readonly BotPersonaRecord[],
  startLevel: number,
): BotPersonaRecord[] {
  return bots
    .filter((bot) => bot.homeLevels.includes(startLevel))
    .sort((a, b) => a.rating - b.rating);
}

export function pickedBot(
  atLevel: readonly BotPersonaRecord[],
  pick: BotPick,
): BotPersonaRecord | null {
  const same = atLevel.find((bot) => bot.key === pick.key);
  if (same) return same;
  let closest: BotPersonaRecord | null = null;
  for (const bot of atLevel) {
    if (!closest || Math.abs(bot.rating - pick.rating) < Math.abs(closest.rating - pick.rating)) {
      closest = bot;
    }
  }
  return closest;
}

/** The middle score, so one great game doesn't make a bot look better than it is. */
export function typicalScore(games: readonly { score: number }[]): number | null {
  if (games.length === 0) return null;
  const scores = games.map((g) => g.score).sort((a, b) => a - b);
  return scores[Math.floor(scores.length / 2)];
}
