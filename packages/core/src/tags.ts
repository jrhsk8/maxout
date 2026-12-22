/** Works out a puzzle's types from its best answer. */

import { COLS, decodeBoard, type Grid, ROWS } from './board.js';
import { type ComboEntry, type ComboTable, CORRECT_SCORE_THRESHOLD } from './combo.js';
import { lockAndClear, replayLine, restingLineForEntry } from './combo-replay.js';
import { isSpintuck, maneuver } from './maneuver.js';
import { columnHeights, holes } from './metrics.js';
import { ORIENTATIONS, type Piece } from './pieces.js';
import { enumerateResting, hardDropRow, pieceCells, type RestingPlacement } from './placement.js';

export const ALL_PUZZLE_TAGS = [
  'burn',
  'tetris',
  'tetris-ready',
  'tuck',
  'spin',
  'spintuck',
  't-spin',
  's-spin',
  'z-spin',
  'l-spin',
  'j-spin',
  'clean-stacking',
  'dig',
  'well-maintenance',
  'no-accommodation',
  'avoid-i-dependency',
  'avoid-s-dependency',
  'avoid-z-dependency',
  'avoid-j-dependency',
  'avoid-l-dependency',
] as const;

export type PuzzleTag = (typeof ALL_PUZZLE_TAGS)[number];

const I_VERTICAL_ROTATION = ORIENTATIONS.I.length - 1;

export function isPuzzleTag(value: unknown): value is PuzzleTag {
  return typeof value === 'string' && (ALL_PUZZLE_TAGS as readonly string[]).includes(value);
}

export const AVOID_DEPENDENCY_TAG: Record<Piece, PuzzleTag | null> = {
  I: 'avoid-i-dependency',
  S: 'avoid-s-dependency',
  Z: 'avoid-z-dependency',
  J: 'avoid-j-dependency',
  L: 'avoid-l-dependency',
  O: null,
  T: null,
};

export const SPIN_TAG: Record<Piece, PuzzleTag | null> = {
  T: 't-spin',
  S: 's-spin',
  Z: 'z-spin',
  L: 'l-spin',
  J: 'j-spin',
  I: null,
  O: null,
};

/** How much deeper than its neighbors a column has to be to count as a well. */
export const WELL_DEPTH = 3;

export function wellColumns(grid: Grid, minDepth = WELL_DEPTH): number[] {
  const h = columnHeights(grid);
  const wells: number[] = [];
  for (let c = 0; c < COLS; c++) {
    const neighbours: number[] = [];
    if (c > 0) neighbours.push(h[c - 1]);
    if (c < COLS - 1) neighbours.push(h[c + 1]);
    if (neighbours.every((nh) => nh - h[c] >= minDepth)) wells.push(c);
  }
  return wells;
}

/** Whether a longbar could clear four right now. */
export function tetrisReady(grid: Grid): boolean {
  return enumerateResting(grid, 'I')
    .filter((p) => p.rotation === I_VERTICAL_ROTATION)
    .some((p) => lockAndClear(grid, 'I', p).cleared === 4);
}

export function tetrisReadyWellAt(grid: Grid, col: number): boolean {
  return enumerateResting(grid, 'I')
    .filter((p) => p.rotation === I_VERTICAL_ROTATION && p.col === col)
    .some((p) => lockAndClear(grid, 'I', p).cleared === 4);
}

/** The best answer keeps the well open and another tempting one covers it. */
function isWellMaintenance(start: Grid, combos: ComboTable): boolean {
  const wells = wellColumns(start);
  if (wells.length !== 1) return false;
  const well = wells[0];
  if (!tetrisReadyWellAt(start, well)) return false;

  const rank1 = combos.entries[0];
  if (!rank1?.boardKey) return false;
  const after = decodeBoard(rank1.boardKey);
  if (!wellColumns(after).includes(well) || !tetrisReadyWellAt(after, well)) return false;

  for (const alt of trapBandAlternatives(combos, combos.entries.length)) {
    const altBoard = decodeBoard(alt.boardKey);
    if (!wellColumns(altBoard).includes(well) || !tetrisReadyWellAt(altBoard, well)) return true;
  }
  return false;
}

// --- No accommodation ---

export function hasNoAccommodation(grid: Grid, piece: Piece): boolean {
  const before = holes(grid);
  const placements = enumerateResting(grid, piece);
  if (placements.length === 0) return false; // topped out is unfair, not waste
  return placements.every((p) => holes(lockAndClear(grid, piece, p).board) > before);
}

// --- Single-piece dependencies and avoid-piece contrast tags ---

/** A spot only one piece fits. */
export interface Dependency {
  piece: Piece;
  col: number;
}

const DEP_CANDIDATES: readonly Piece[] = ['S', 'Z', 'J', 'L'];
/** A 1-wide vertical well this deep (or deeper) is an I-dependency. */
export const I_WELL_MIN_DEPTH = 3;

/** No new hole and no lines cleared. */
function isCleanFill(grid: Grid, piece: Piece, placement: RestingPlacement): boolean {
  const before = holes(grid);
  const { cleared, board } = lockAndClear(grid, piece, placement);
  if (cleared > 0) return false;
  return holes(board) <= before;
}

function coversCell(piece: Piece, placement: RestingPlacement, r: number, c: number): boolean {
  return pieceCells(piece, placement.rotation, placement.row, placement.col).some(
    ([pr, pc]) => pr === r && pc === c,
  );
}

function fittersForCell(grid: Grid, r: number, c: number): Piece[] {
  const out: Piece[] = [];
  for (const piece of DEP_CANDIDATES) {
    let fits = false;
    for (let rot = 0; rot < ORIENTATIONS[piece].length && !fits; rot++) {
      for (let col = 0; col < COLS; col++) {
        const row = hardDropRow(grid, piece, rot, col);
        if (row === null) continue;
        const pl = { rotation: rot, row, col };
        if (coversCell(piece, pl, r, c) && isCleanFill(grid, piece, pl)) {
          fits = true;
          break;
        }
      }
    }
    if (fits) out.push(piece);
  }
  return out;
}

export function singlePieceDependencies(grid: Grid): Dependency[] {
  const h = columnHeights(grid);
  const deps: Dependency[] = [];
  for (let c = 0; c < COLS; c++) {
    if (h[c] >= ROWS) continue;
    const leftH = c > 0 ? h[c - 1] : Infinity;
    const rightH = c < COLS - 1 ? h[c + 1] : Infinity;
    const notchRow = ROWS - h[c] - 1;

    if (Math.min(leftH, rightH) - h[c] >= I_WELL_MIN_DEPTH) {
      const vert = ORIENTATIONS.I.length - 1;
      const row = hardDropRow(grid, 'I', vert, c);
      if (row !== null && isCleanFill(grid, 'I', { rotation: vert, row, col: c })) {
        deps.push({ piece: 'I', col: c });
      }
      continue; // I is reserved for wells; never test S/Z/J/L on a well column
    }

    // Ignore small dips against the wall.
    if (c === 0 || c === COLS - 1) continue;
    if (h[c] >= leftH && h[c] >= rightH) continue;
    const fitters = fittersForCell(grid, notchRow, c);
    if (fitters.length === 1) deps.push({ piece: fitters[0], col: c });
  }
  return deps;
}

function avoidTagsFor(grid: Grid): Set<PuzzleTag> {
  const tags = new Set<PuzzleTag>();
  for (const dep of singlePieceDependencies(grid)) {
    const tag = AVOID_DEPENDENCY_TAG[dep.piece];
    if (tag) tags.add(tag);
  }
  return tags;
}

/** Close enough to the best answer to be tempting. */
export const TRAP_BAND_MIN = 90;
/** At or above this it passes, so it isn't a trap. */
export const TRAP_BAND_MAX = CORRECT_SCORE_THRESHOLD;
/** Nobody is tempted by the fourth best. */
export const TRAP_MAX_RANK = 3;

function trapBandAlternatives(
  combos: ComboTable,
  maxRank: number,
): (ComboEntry & { boardKey: string })[] {
  const alts: (ComboEntry & { boardKey: string })[] = [];
  for (let i = 1; i < maxRank && i < combos.entries.length; i++) {
    const alt = combos.entries[i];
    if (!alt.boardKey) continue;
    if (alt.score < TRAP_BAND_MIN || alt.score >= TRAP_BAND_MAX) continue;
    alts.push(alt as ComboEntry & { boardKey: string });
  }
  return alts;
}

/** The best answer leaves no spot that needs one piece, and a tempting one does. */
function avoidDependencyTags(combos: ComboTable): Set<PuzzleTag> {
  const tags = new Set<PuzzleTag>();
  const rank1 = combos.entries[0];
  if (!rank1 || !rank1.boardKey) return tags;
  // Rank-1 must be clean/flexible.
  if (singlePieceDependencies(decodeBoard(rank1.boardKey)).length > 0) return tags;
  for (const alt of trapBandAlternatives(combos, TRAP_MAX_RANK)) {
    for (const tag of avoidTagsFor(decodeBoard(alt.boardKey))) tags.add(tag);
  }
  return tags;
}

/** Tags a puzzle by its optimal (rank-1) line. */
export function tagPuzzle(
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  rank1: ComboEntry,
  combos?: ComboTable,
): PuzzleTag[] {
  const line = restingLineForEntry(board, piece1, piece2, rank1);
  const tags =
    line === null
      ? // We couldn't work out the best answer, but some types only need
        // the stored scores, so carry on.
        new Set<PuzzleTag>()
      : lineTags(board, piece1, piece2, line.p1, line.p2);

  if (combos) {
    for (const tag of avoidDependencyTags(combos)) tags.add(tag);
    if (isWellMaintenance(board, combos)) tags.add('well-maintenance');
  }

  return [...tags];
}

function lineTags(
  start: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: RestingPlacement,
  p2: RestingPlacement,
): Set<PuzzleTag> {
  const { board1, after, cleared1, cleared2 } = replayLine(start, piece1, piece2, p1, p2);
  const linesCleared = cleared1 + cleared2;
  const holesStart = holes(start);
  const holesAfter = holes(after);

  const tags = new Set<PuzzleTag>();

  if (cleared1 === 4 || cleared2 === 4) {
    tags.add('tetris');
  } else if (linesCleared >= 1 && linesCleared <= 3) {
    tags.add('burn');
  }

  // The answer has to get it ready. Starting out ready doesn't count.
  if (!tetrisReady(start) && tetrisReady(after)) tags.add('tetris-ready');

  for (const [piece, grid, pl] of [
    [piece1, start, p1],
    [piece2, board1, p2],
  ] as const) {
    const m = maneuver(grid, piece, pl);
    if (m === 'tuck') {
      tags.add('tuck');
      // A spintuck counts as a tuck and a spin too.
      if (isSpintuck(grid, piece, pl)) {
        tags.add('spintuck');
        tags.add('spin');
        const spinTag = SPIN_TAG[piece];
        if (spinTag) tags.add(spinTag);
      }
    } else if (m === 'spin') {
      tags.add('spin');
      const spinTag = SPIN_TAG[piece];
      if (spinTag) tags.add(spinTag);
    }
  }

  if (linesCleared === 0 && holesAfter === holesStart) tags.add('clean-stacking');

  if (linesCleared >= 1 && holesAfter < holesStart) tags.add('dig');

  // The first piece doesn't fit anywhere clean, so the best answer is the least bad one.
  if (hasNoAccommodation(start, piece1)) tags.add('no-accommodation');

  return tags;
}

// --- Headline type for anti-streak de-clustering ---

export const DOMINANT_TAG_PRIORITY: readonly PuzzleTag[] = [
  'spintuck',
  't-spin',
  's-spin',
  'z-spin',
  'l-spin',
  'j-spin',
  'spin',
  'tuck',
  'no-accommodation',
  'dig',
  'tetris',
  'burn',
  'tetris-ready',
  'well-maintenance',
  'clean-stacking',
  'avoid-i-dependency',
  'avoid-s-dependency',
  'avoid-z-dependency',
  'avoid-j-dependency',
  'avoid-l-dependency',
];

/** The one type a puzzle counts as, so you don't get the same kind over and over. */
export function dominantTag(tags: readonly PuzzleTag[]): PuzzleTag | 'plain' {
  for (const t of DOMINANT_TAG_PRIORITY) if (tags.includes(t)) return t;
  return 'plain';
}
