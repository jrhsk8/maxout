/** Text for bot profiles. */

import type { DuelOutcome } from '@trainer/data';

export const botProfileCopy = {
  regionLabel: 'bot profile',
  loading: 'Loading…',

  rankOfTotal: (rank: number, total: number) => `#${rank} of ${total} bots`,
  ratingLabel: 'Rating',
  bestScoreLabel: 'Best score',
  gamesLabel: 'Games',
  recordHint: (won: number, lost: number) => `${won} won, ${lost} lost`,

  feedTitle: 'Recent games',
  feedEmpty: 'Nobody has played this bot yet.',
  gameTitle: (outcome: DuelOutcome, opponent: string) =>
    `${outcome === 'win' ? 'Beat' : outcome === 'loss' ? 'Lost to' : 'Tied'} ${opponent}`,
  gameMeta: (score: string, opponentScore: string, level: number) =>
    `${score} to ${opponentScore}, level ${level}`,
  unrated: 'Unrated',
  vsWord: 'vs',
  unknownOpponent: '(unknown)',
  replay: 'Replay',
  seeAll: 'See all',

  // --- All of its games ---
  gamesRegionLabel: 'bot games',
  gamesTitle: 'Games',
  backToProfile: '← Back to profile',
  colWhen: 'Time',
  colOpponent: 'Opponent',
  colLevel: 'Level',
  colScorePair: 'Score · bot vs opponent',
  colResult: 'Result',
} as const;

/** How a bot plays, for picking one. */
export const botTraitCopy = {
  styleLabel: 'Style',
  reactionLabel: 'Reaction',
  misdropsLabel: 'Misdrops',
  scoreLabel: 'Usual score',
  none: '-',

  das: 'DAS',
  dasQuicktap: 'DAS, quicktaps',
  tap: (hz: number) => `Tap, ${hz}Hz`,
  roll: (hz: number) => `Roll, ${hz}Hz`,
  reaction: (ms: number) => `${ms}ms`,
  rare: 'Rare',
  some: 'Some',
  often: 'Often',

  centerWell: 'Center well',
  leftLean: 'Misdrops to the left',
  hesitator: 'Freezes on close calls',
  burnShy: 'Hates burning',
  tallStacker: 'Fine on a high stack',
  streaky: 'Streaky',
  holes: 'Struggles with holes',
  pureTetris: 'Goes for tetrises',
  tucks: 'Good at tucks',
} as const;
