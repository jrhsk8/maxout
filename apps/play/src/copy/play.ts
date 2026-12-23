/** Text for puzzles. */

import { BINDABLE_CONTROLS_HINT } from './shared.js';

export const playCopy = {
  // --- PlayScreen shell ---
  playScreenLabel: 'play screen',
  ratingRailLabel: 'rating rail',

  // --- Puzzle title + share ---
  puzzleNumber: (number: number) => `Puzzle #${number}`,
  shareLinkLabel: (number: number) => `Copy a shareable link to puzzle ${number}`,
  share: 'Share',
  copied: 'Copied!',

  // --- Ready screen (shown before the first puzzle of a session) ---
  readyKicker: 'Puzzles',
  readyTitle: 'Ready when you are.',
  readyHint: 'No timer, and no next piece for the second one. 97 or better solves it.',
  readyStart: 'Start',

  // --- Review misses: its own ready hint and zero-miss state ---
  reviewKicker: 'Review misses',
  reviewReadyHint: 'Oldest first. Solve one to clear it.',
  reviewEmptyTitle: 'No misses yet',
  reviewEmptyBody: 'Puzzles you miss on the Play tab show up here.',

  // --- Puzzle loader notices ---
  loadFailed: (detail: string) => `Couldn't load a puzzle: ${detail}`,
  loadFailedFallback: "Couldn't load a puzzle",
  loadingPuzzle: 'Loading puzzle…',
  noMissesToReview: "You don't have any misses left to review.",
  noDrillMatches: "There aren't any puzzles of those types.",
  emptyBank: "There aren't any puzzles yet.",

  // --- Session flank + phases ---
  controlsHint: BINDABLE_CONTROLS_HINT,
  nextPieceRailLabel: 'next piece',
  /** The piece's letter goes after this in bold. */
  placeThe: 'Place the',
  /** For the second piece, where there's no next piece. */
  noNextPiece: '(no next piece)',
  undoFirstPiece: 'Undo first piece',

  // --- Next-piece box ---
  nextPieceBoxLabel: 'next piece box',
  next: 'Next',
  nextPieceCell: (piece: string) => `next piece ${piece}`,

  // --- Board ---
  boardLabel: 'board',

  // --- Placement controls (also the Controls panel's action labels) ---
  placementInputLabel: 'placement input',
  boardDragSurfaceLabel: 'board drag surface',
  placementControlsLabel: 'placement controls',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  rotateCcw: 'Rotate counter-clockwise',
  rotateCw: 'Rotate clockwise',
  moveUp: 'Move up',
  softDrop: 'Soft drop',
  confirmPlacement: 'Confirm placement',
  confirm: 'Confirm',
  nextPuzzleAction: 'Next puzzle',
  replayAction: 'Replay',
} as const;
