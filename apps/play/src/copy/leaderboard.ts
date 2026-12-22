/**
 * Leaderboard page copy: the three boards (Solo, Ranked, Puzzles), their column headers, the Show
 * bots and Level 39 Super Killscreen checkbox facets, and the pinned-self-row / empty / unranked
 * states each tab can show.
 */

export const leaderboardCopy = {
  title: 'Leaderboard',
  regionLabel: 'leaderboard',
  tabSelectorLabel: 'leaderboard mode',
  loading: 'Loading leaderboard…',
  loadError: (detail: string) => `Couldn't load the leaderboard: ${detail}`,
  youChip: 'You',

  // --- Shared column headers ---
  colRank: '#',
  colPlayer: 'Player',

  // --- Ranked ---
  colRating: 'Rating',
  colGames: 'Games',
  colWinLoss: 'W-L',
  rankedEmpty: 'No ranked players yet.',
  rankedUnrankedNudge: 'Play a ranked match to show up here.',
  showBotsLabel: 'Show bots',
  botStatsTitle: "Bots have a rating, but their wins and losses aren't tracked",

  // --- Solo ---
  colBestScore: 'Best score',
  colMaxouts: 'Maxouts',
  colRollovers: 'Rollovers',
  colLines: 'Lines',
  colGamesPlayed: 'Games played',
  soloEmpty: 'No games yet.',
  soloUnrankedNudge: 'Sign up and finish a game to show up here.',
  l39FacetLabel: 'Level 39 Super Killscreen only',

  // --- Puzzles ---
  colPuzzleRating: 'Rating',
  colSolved: 'Solved',
  colAccuracy: 'Accuracy',
  puzzleEmpty: 'No puzzle ratings yet.',
  // You need a username and a rated puzzle to be on it.
  puzzleUnrankedNudge: 'Sign up and play a rated puzzle to show up here.',
} as const;
