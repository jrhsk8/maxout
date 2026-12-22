/** Text for profiles and calling cards. */

import type { CardAccentKey, CardStatKey } from '@trainer/data';

import type { CardStatMode } from '../identity/calling-card.js';

export const profileCopy = {
  anonymousUsername: 'Anonymous',
  startLevelLine: (level: number) => `Level ${level} starter`,
  identityNudge: 'Sign up to change your avatar and calling card.',
  joinedLine: (formattedDate: string) => `Joined ${formattedDate}`,

  // --- Admin-view toggle ---
  adminViewLabel: 'Admin view',
  toggleOn: 'On',
  toggleOff: 'Off',

  // --- Identity meta ---
  ratedAndRankedLine: (ratedCount: number, rankedCount: number) =>
    `${ratedCount} rated puzzles · ${rankedCount} ranked games`,
  // This is only the puzzle rank, so say so.
  rankLabel: 'Puzzles rank',
  topPercentLine: (pct: number) => `Top ${pct}% by puzzles rating`,

  // --- Headline stat cards ---
  puzzlesRatingLabel: 'Puzzles rating',
  ratedPuzzlesHint: (n: number) => `${n} rated puzzles`,
  rankedRatingLabel: 'Ranked rating',
  winsLossesHint: (wins: number, losses: number) => `${wins}W · ${losses}L`,
  noRankedGamesYet: 'No ranked games yet',
  personalBestLabel: 'Personal best',
  reachedLevelHint: (level: number) => `Reached level ${level}`,
  noFinishedGamesYet: 'No finished games yet',
  soloTag: 'SOLO',
  // Only shows once they've played a PAL game.
  palBestScoreLabel: 'PAL best score',
  palBestLinesLabel: 'PAL best lines',

  // --- Accuracy panel ---
  noAttemptsForeign: 'No rated puzzles yet.',
  noAttemptsOwn: 'No rated puzzles yet. Play some to see which types you miss.',
  lastNPuzzlesHint: (n: number) => `last ${n} puzzles`,
  focusNextLabel: 'Work on these',
  drillTheseButton: 'Drill these',

  // --- Playstyle panel ---
  playstyleLabel: 'Playstyle',
  customPlaystyleOption: 'Custom (set in Analysis)',
  playstyleHint:
    'How you move pieces. Analysis grades your games for this unless you change it there.',

  // --- Recent activity panel ---
  recentActivityTitle: 'Recent activity',
  seeAllButton: 'See all',
  activityEmpty: 'Nothing here yet.',
  pbBadge: 'PB',
  regionLabel: 'profile',
} as const;

export const callingCardCopy = {
  // --- Trigger + studio frame ---
  editAria: 'Customize your calling card',
  studioTitle: 'Customize your calling card',
  previewTitle: 'Preview',
  previewCaption: 'This is what other players see.',
  closeAria: 'Close',
  saveButton: 'Save calling card',

  // --- Stat slots ---
  statsLabel: 'Stats',
  slotAria: (n: number) => `Card slot ${n}`,
  leadMark: '★',
  leadAria: 'Lead stat',
  moveUpAria: (n: number) => `Move slot ${n} up`,
  moveDownAria: (n: number) => `Move slot ${n} down`,
  slotsHint: 'Slot 1 is the big number. Move stats up or down to change it.',

  // --- Accent (Pro) ---
  accentLabel: 'Card color',
  accentLockCaption: 'Card colors come with Pro. The three stats are free.',
  accentSwatchAria: (name: string) => `${name} card color`,

  // --- Picker groups (by mode) ---
  groupLabel: { solo: 'Solo', ranked: 'Ranked', puzzles: 'Puzzles' } as Record<
    CardStatMode,
    string
  >,

  // Every one says its mode, because a closed dropdown only shows this text.
  statOption: {
    'solo.reachedLevel': 'Solo level reached',
    'solo.maxouts': 'Solo maxouts',
    'solo.rollovers': 'Solo rollovers',
    'solo.bestScore': 'Solo best score',
    'solo.games': 'Solo games played',
    'solo.lines': 'Solo lines cleared',
    'solo.startLevel': 'Solo start level',
    'ranked.rating': 'Ranked rating',
    'ranked.record': 'Ranked wins-losses',
    'ranked.games': 'Ranked games played',
    'puzzles.rating': 'Puzzles rating',
    'puzzles.solved': 'Puzzles solved',
    'puzzles.rank': 'Puzzles rank',
    'puzzles.accuracy': 'Puzzles accuracy',
  } as Record<CardStatKey, string>,

  // --- Accent swatch names ---
  accentName: {
    clay: 'Clay',
    blue: 'Blue',
    teal: 'Teal',
    orange: 'Orange',
    lavender: 'Lavender',
  } as Record<CardAccentKey, string>,
} as const;
