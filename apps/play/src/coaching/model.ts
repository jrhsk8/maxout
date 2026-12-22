/** The coaching report's types and the numbers it's tuned with. */

import { type Grid, ORIENTATIONS, type Piece, type RestingPlacement } from '@trainer/core';
import { GYM_HZ } from '@trainer/game';

import { NOTABLE_LOSS, SEVERE_LOSS } from '../analysis/index.js';

export const I_VERTICAL_ROTATION = ORIENTATIONS.I.length - 1;

export const TIER_FLOOR = 10;
export const TIER_NOTABLE = NOTABLE_LOSS;
export const TIER_WAY = SEVERE_LOSS;

/** How many pieces after reaching 19 count as the transition. */
export const TRANSITION_WINDOW = 20;

/** A stack this high is trouble. */
export const DANGER_HEIGHT = 15;

export const HIGH_STACK = 10;

/**
 * The well is wherever it has been for most of the last 15 pieces. If it keeps moving, don't judge
 * it.
 */
export const WELL_WINDOW = 15;
export const WELL_VOTES = 6;

/** Waiting this many frames to start moving is late. */
export const LATE_DLY = 6;

/** The same way Gym counts taps. */
export const TAP_GAP_FRAMES = 16;
export const TAP_SEQ_CAP = 16;
export const NTSC_HZ = GYM_HZ;

export const LINE_CLEAR_FRAMES = 20;

/** Give up after this many pieces. */
export const ESCAPE_CAP = 25;

/** Study boards never number fewer than this. */
export const STUDY_MIN_BOARDS = 3;

export const READY_19_HZ = 10;
export const READY_29_HZ = 15;
export const READY_SHARE = 0.6;
export const READY_QUALITY_DRIFT = TIER_FLOOR;
export const READY_MIN_PLACEMENTS = 200;
export const YARDSTICK_LINES = 130;

/** A loss this big means the game was already lost, so leave it out of averages. */
export const LOSS_CAP = 100000;

export const TREND_GAMES_SHARE = 0.5;
export const TREND_MIN_INSTANCES = 5;
export const TREND_MIN_BODY = 6;
export const TREND_MARGIN = 0.25;

/** The declared speed lenses: the engine timeline per lens. */
export const LENSES = [
  { name: 'das 10hz', hz: 10, timeline: 'X.....' },
  { name: 'tap 10hz', hz: 10, timeline: 'X.....' },
  { name: 'tap 12hz', hz: 12, timeline: 'X....' },
  { name: 'tap 15hz', hz: 15, timeline: 'X...' },
  { name: 'roll 15hz', hz: 15, timeline: 'X...' },
  { name: 'roll 20hz', hz: 20, timeline: 'X..' },
  { name: 'roll 24hz', hz: 24, timeline: 'X..X.' },
  { name: 'roll 30hz', hz: 30, timeline: 'X.' },
] as const;

export type Lens = (typeof LENSES)[number];

export interface CoachPlacement {
  index: number;
  boardBefore: Grid;
  piece: Piece;
  nextPiece: Piece | null;
  level: number;
  lines: number;
  score: number;
  boardAfter: Grid;
  scoreAfter: number;
  spawnT: number;
  gapBefore?: string;
}

export type Category =
  | 'covered the well'
  | 'missed tetris'
  | 'unnecessary burn'
  | 'avoidable hole'
  | 'built a dependency'
  | 'missed tuck or spin'
  | 'better shape';

/** Which habit to talk about first. */
export const HEADLINE_ORDER: Category[] = [
  'missed tuck or spin',
  'covered the well',
  'missed tetris',
  'unnecessary burn',
  'avoidable hole',
  'built a dependency',
  'better shape',
];

/** Null for a loss too small to matter. */
export type Tier = 'slight' | 'notable' | 'way';

export interface GradedPlacement {
  placement: CoachPlacement;
  boardBefore: Grid;
  boardAfterPlayer: Grid;
  playerLanding: RestingPlacement | null;
  playerCleared: number;
  bestLanding: RestingPlacement | null;
  boardAfterBest: Grid | null;
  bestCleared: number;
  loss: number | null;
  lossCapped: boolean;
  gradeNote: string | null;
  tier: Tier | null;
  categories: Category[];
  wellKill: 'roofed' | 'filled' | null;
  attribution: 'fingers' | 'choice' | 'unattributed' | null;
  attributionWhy: string | null;
  /** The engine topped out here too, so don't count it as a habit. */
  scrambled: boolean;
}

export interface EscapeIncident {
  pieceIndex: number;
  kind: string;
  playerPieces: number | null;
  enginePieces: number | null;
  /** The engine got the same pieces and topped out too, so nothing could have saved it. */
  engineToppedOut: boolean;
}

/** One measured tap sequence: same direction, Gym's sequence math applied. */
export interface Burst {
  direction: 'left' | 'right';
  taps: number;
  hz: number;
}

export interface PieceExecution {
  index: number;
  presses: { t: number; direction: 'left' | 'right' }[];
  bursts: Burst[];
  /** What Gym showed. More exact than what we work out from the video. */
  displayHz: number | null;
  /** The piece's longest tap sequence, from the TAP counter cell. */
  maxTap: number;
  dly: number | null;
  /** Milliseconds from the last input to the window's end: idle tail. */
  idleTailMs: number;
}
