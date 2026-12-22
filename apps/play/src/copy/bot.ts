/** Text for bot profiles. */

import type { DuelOutcome } from '@trainer/data';

export const botProfileCopy = {
  regionLabel: 'bot profile',
  loading: 'Loading…',

  // --- Rank and stat cards ---
  rankOfTotal: (rank: number, total: number) => `#${rank} of ${total} bots`,
  ratingLabel: 'Rating',
  ratingHint: 'From playing the other bots',
  bestScoreLabel: 'Best score',
  bestScoreHint: 'Against bots or players',
  noBestYet: 'No games yet',
  gamesLabel: 'Games',
  gamesHint: (banked: number, ranked: number) => `${banked} against bots · ${ranked} ranked`,

  feedTitle: 'Recent games',
  feedEmpty: 'No games yet.',
  matchMeta: (username: string) => `vs ${username}`,
  // The name after it is a link, so this is by itself.
  vsWord: 'vs',
  unknownOpponent: '(unknown)',
  showMore: 'Show more',

  // --- The ranked history page: the feed's Show more door ---
  rankedRegionLabel: 'bot ranked history',
  rankedTitle: 'Ranked history',
  backToProfile: '← Back to profile',
  rankedEmpty: 'No games yet.',
  colWhen: 'Time',
  colOpponent: 'Opponent',
  colLevel: 'Level',
  colScorePair: 'Score · bot vs opponent',
  colResult: 'Result',
} as const;

/** Plain-language label for a duel's standing, from the bot's own side. */
export const OUTCOME_LABEL: Record<DuelOutcome, string> = {
  win: 'Won',
  loss: 'Lost',
  draw: 'Draw',
  pending: 'Pending',
  void: 'Void',
  abandoned: 'Abandoned',
};
