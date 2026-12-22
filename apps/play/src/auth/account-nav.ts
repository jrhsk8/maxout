/** The sections in the top bar and the tabs in Puzzles. */

import { accountCopy } from '../copy/account.js';
import { MODE_WORDS } from '../copy/shared.js';

export const SECTION_DEFS = [
  { section: 'solo', label: MODE_WORDS.solo },
  { section: 'duels', label: accountCopy.sectionDuels },
  { section: 'puzzles', label: MODE_WORDS.puzzles },
  { section: 'history', label: accountCopy.sectionHistory },
  { section: 'leaderboard', label: accountCopy.sectionLeaderboard },
] as const;

export type Section = (typeof SECTION_DEFS)[number]['section'];

export const PUZZLE_TAB_DEFS = [
  { tab: 'play', label: accountCopy.tabPlay },
  { tab: 'drill', label: accountCopy.tabDrill },
  { tab: 'review', label: accountCopy.tabReviewMisses },
] as const;

export type PuzzleTab = (typeof PUZZLE_TAB_DEFS)[number]['tab'];

export type View =
  | 'home'
  | Section
  | 'controls'
  | 'profile'
  | 'about'
  | 'help'
  | 'console'
  | 'signup'
  | 'pro'
  | 'reset'
  | 'privacy'
  | 'terms';
