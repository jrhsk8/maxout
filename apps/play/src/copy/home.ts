/** Text for Home. */

import { plural } from './shared.js';

export const homeCopy = {
  // --- The visitor's page ---
  heroTitle: 'Stack like a pro.',
  heroSubtitle: 'Play real NES Tetris in your browser, then see exactly which pieces cost you.',
  playNowButton: 'Play now',
  tryPuzzleButton: 'Try a puzzle',
  // Only shows at 5 people or more, except to admins.
  liveNow: (n: number) => `${plural(n, 'player')} online now`,

  // --- The returning player's page ---
  welcomeBack: 'Welcome back',
  statPbLabel: 'Personal best',
  statRatingLabel: 'Ranked rating',
  statSolvedLabel: 'Puzzles solved',
  coachEyebrow: (score: number) => `From your ${score.toLocaleString()} game`,
  coachUnread: 'See which pieces cost you the most.',
  analyzeItButton: 'Analyze it',
  recentGamesLabel: 'Your recent games',
  gameLine: (startLevel: number, type: string | null, playedAt: string) =>
    [
      `Level ${startLevel}`,
      type,
      new Date(playedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    ]
      .filter(Boolean)
      .join(' · '),
  analyzeButton: 'Analyze',
  analyzeGameAria: (score: number) => `Analyze the ${score.toLocaleString()} game`,
  playSoloButton: 'Play solo',

  // --- Mode cards ---
  soloBlurb: 'Full games from any start level.',
  soloCta: 'Play solo →',
  duelsBlurb: 'Same piece sets, ranked or unrated.',
  duelsCta: 'Find a match →',
  puzzlesBlurb: 'Find the best spot for two pieces.',
  puzzlesCta: 'Solve one →',
} as const;
