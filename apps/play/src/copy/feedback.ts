/** Text for the screen after a puzzle. */

import { plural } from './shared.js';

export const feedbackCopy = {
  // --- Result rail ---
  resultRailLabel: 'result',
  drillNote: 'Drill: unrated practice',
  // For shared links and review.
  notRatedNote: "This one isn't rated. Only puzzles from the Play tab change your rating.",
  ratingChange: (before: number, after: number, delta: string) =>
    `Rating: ${before} → ${after} (${delta})`,
  ratingUnavailable: 'Rating unavailable',
  puzzleRating: (rating: number) => `Puzzle ${rating}`,
  communityCorrect: (pct: number, total: number) => `${pct}% (${total})`,
  correctSuffix: 'correct',
  nextPuzzle: 'Next puzzle',
  replay: 'Replay',
  tooLowToRank: 'Too low to rank',

  // --- Combo list ---
  topCombos: (total: number) => `Top combos · ${total} ranked`,
  more: (hiddenCount: number) => `More (${hiddenCount})`,
  you: 'You',
  yourMove: 'Your move',
  yourMoveScore: (ordinal: string, score: string) => `${ordinal} · ${score}`,
  yourMoveUnranked: 'Too low to rank',

  // --- Star rating ---
  starPrompt: 'How fun was this puzzle?',
  starAriaLabel: (n: number) => plural(n, 'star'),
  starCommunity: (avg: string, count: number) => `${avg} ★ (${count})`,
  starSignUpNudge: 'Sign up to rate this puzzle.',
} as const;
