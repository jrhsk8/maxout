/** Text for History. */

import { abbreviateScore } from './shared.js';

export const historyCopy = {
  title: 'History',
  regionLabel: 'history',
  modeSelectorLabel: 'history mode',
  loading: 'Loading history…',
  empty: 'Nothing here yet.',
  loadFailed: "Couldn't load your history",
  loadError: (detail: string) => `Couldn't load your history: ${detail}`,

  // --- Filters ---
  filterSolved: 'Solved',
  filterFailed: 'Failed',
  filterConsole: 'Console',
  filterVideo: 'Video',
  filterInApp: 'In-app',

  // --- Table headers ---
  colWhen: 'Time',
  colPuzzle: 'Puzzle',
  colDifficulty: 'Difficulty',
  colResult: 'Result',
  colRating: 'Rating',
  colScore: 'Score',
  colStart: 'Level',
  colLines: 'Lines',
  colSource: 'Source',
  colType: 'Type',
  colRecording: 'Recording',
  colOpponent: 'Opponent',
  colFormat: 'Format',
  colLevel: 'Level',
  colScorePair: 'Score · you vs opponent',
  colActions: 'Actions',
  colReviewLabel: 'Review',
  colAnalyzeLabel: 'Analyze',

  // --- Rows and actions ---
  solved: 'Solved',
  failed: 'Failed',
  review: 'Review',
  reviewAttemptLabel: 'Review attempt',
  analyze: 'Analyze',
  analyzeGameLabel: 'Analyze game',
  analyzeMyGameLabel: 'Analyze my game',
  opening: 'Opening…',
  replay: 'Replay',
  share: 'Share',
  shareLabel: 'Copy replay link',
  awaitingResult: 'Awaiting result',
  formatSet: 'Set',
  formatGame: 'Game',
  formatCasual: 'Casual',
  ratingUnrated: 'Unrated',
  netRatingDelta: (net: number) => `${net >= 0 ? '+' : ''}${net} net`,
  backToHistory: '← Back to history',
  // --- The public per-player history page ---
  playerHistoryTitle: (username: string) => `${username}'s history`,
  backToPlayerProfile: '← Back to profile',
  scoreVs: 'vs',
  newPb: 'New PB',
  testChip: 'Test',
  gameTypeFloor: (height: number) => (height === 0 ? 'Floor 0' : `Floor ${height}`),
  gameTypeDrought: (modifier: number) => `Drought ${modifier}`,
  gameTypeTspins: 'T-Spins',
  gameTypeGarbage: (style: number) => `Garbage ${style}`,
  // 16 is Gym's setting for no head start.
  gameTypeTransition: (modifier: number) =>
    modifier === 16 ? 'Transition' : `Transition ${abbreviateScore(modifier * 100000)}`,
  gameTypeLowStack: (modifier: number) => `Low Stack ${modifier}`,
  gameTypeCrunch: (modifier: number) => `Crunch ${modifier}`,
  gameTypeBType: (height: number) => `B-Type ${height}`,
  // --- Game type note: the tap drills ---
  gameTypeTaps: (modifier: number) =>
    modifier === 0
      ? 'Taps'
      : modifier <= 16
        ? `Taps left ${modifier}`
        : `Taps right ${modifier - 16}`,
  gameTypeTapQuantity: (modifier: number) => {
    const depth = modifier & 0xf || 4;
    return modifier >= 16 ? `Tap Quantity ${depth} no burns` : `Tap Quantity ${depth}`;
  },
  // --- Game type note: the judgment drills ---
  gameTypeSetups: (preset: number) =>
    `Setups ${['Z', 'T/S', 'T', 'I', 'Buco', 'Various', 'L/J Spintuck', 'L/J Doubletuck'][preset] ?? preset}`,
  gameTypePace: (modifier: number) => `Pace ${abbreviateScore(modifier * 100000)}`,
  sourceConsole: 'Console',
  sourceVideo: 'Video',
  sourceInApp: 'In-app',
  // A normal game.
  gameTypeAType: 'A-Type',
  // A full game on PAL.
  gameTypePal: 'PAL',
  // --- Recording chips: what got saved, shown before the click ---
  recordingReplay: 'Recorded',
  recordingStub: 'Score only',
  recordingNone: 'None',
  recordingReplayTitle: 'The whole game was recorded, so you can analyze it.',
  recordingStubTitle:
    'The site only caught the end of this game, so it has your score but no replay to analyze.',
  recordingNoneTitle: 'There is no recording of this game.',
  unknownOpponent: '(unknown)',
  gameNumber: (n: number) => `Game ${n}`,
  expandSetLabel: 'Expand set games',
  collapseSetLabel: 'Collapse set games',
  puzzleGone: "This puzzle isn't on the site anymore.",

  // --- Analyze notices ---
  recordingLoadFailed: "Couldn't load the recording.",
  replayLoadFailed: "Couldn't load the replay.",
  noAnalyzableReplay:
    "This game was played before replays were saved, so there's nothing to analyze.",

  // --- Lifetime stat strips ---
  stripSolved: 'Solved',
  stripAttempts: 'Attempts',
  stripSolveRate: 'Solve rate',
  stripRating: 'Rating',
  stripTopPercent: (pct: number) => `Top ${pct}%`,
  stripGames: 'Games',
  stripScorePb: 'Score PB',
  stripLinesPb: 'Lines PB',
  stripReachedLevel: (level: number) => `Reached L${level}`,
  stripWins: 'Wins',
  stripLosses: 'Losses',
  stripWinRate: 'Win rate',
  stripRankedRating: 'Ranked rating',
  stripRatedCount: (games: number) => `${games} rated`,
  stripUnrated: 'Unrated',

  // --- Solo filters: one Filters button opening every group ---
  facetSourceLegend: 'Source',
  facetTypeLegend: 'Type',
  facetRecordingLegend: 'Recording',
  facetATypeLabel: 'A-Type',
  facetPracticeLabel: 'Practice',
  facetRecordedLabel: 'Recorded',
  facetNotRecordedLabel: 'Not recorded',
  facetStartLegend: 'Start level',
  facetStartLevel: (level: number) => `Level ${level}`,
  filtersButton: 'Filters',
  filtersClear: 'Clear filters',
  /** For screen readers, so they hear the number too. */
  filtersButtonLabel: (narrowed: number) =>
    narrowed === 0 ? 'Filters' : `Filters, ${narrowed} on`,

  // --- Ranked facet filters: checkbox groups above the ranked table ---
  facetResultLegend: 'Result',
  facetOpponentLegend: 'Opponent',
  facetOpponentBotLabel: 'Bot',
  facetOpponentHumanLabel: 'Human',

  // --- Deleting games ---
  selectGamesButton: 'Select games',
  selectCancelButton: 'Cancel',
  selectAllShown: 'Select all shown',
  selectClear: 'Clear',
  selectHint: 'Check the games you want to delete',
  selectCount: (n: number) => `${n} ${n === 1 ? 'game' : 'games'} selected`,
  selectCheckboxLabel: 'Select game',
  deleteButton: 'Delete',
  deleteHeading: (n: number) => (n === 1 ? 'Delete this game?' : `Delete ${n} games?`),
  deleteConfirmButton: (n: number) => (n === 1 ? 'Delete game' : `Delete ${n} games`),
  deleteCancelButton: 'Cancel',
  /** Every stat comes from the games you've kept, so deleting one changes them. */
  deleteWarning: (n: number) =>
    `${n === 1 ? 'This game and its recording are' : 'These games and their recordings are'} gone for good. If ${n === 1 ? "it's" : 'one of them is'} your personal best, you lose that too. You can't undo this.`,
  deleteGameLine: (lines: number, startLevel: number, when: string) =>
    `${lines} lines, start ${startLevel}, ${when}`,
  deleteMore: (n: number) => `and ${n} more`,
  deleteFailed: "Couldn't delete those games. They're all still there, so try again.",

  // --- Compare games / trends run ---
  compareGamesButton: 'Compare games',
  compareCancelButton: 'Cancel comparing',
  compareCheckboxLabel: 'Select for trends',
  compareCount: (n: number) => `${n} selected`,
  compareRunButton: 'Trends report',
  compareResolveFailed:
    'Trends need at least 2 games with a recording that still works. Try picking different games.',
} as const;
