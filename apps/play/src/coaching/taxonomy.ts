/** Names each mistake, and decides if it was a bad decision or a misdrop. */

import {
  encodeBoard,
  enumerateResting,
  type Grid,
  hasNoAccommodation,
  holes,
  lockAndClear,
  maneuver,
  type Piece,
  type RestingPlacement,
  ROWS,
  singlePieceDependencies,
  wellColumns,
} from '@trainer/core';

import {
  type Category,
  type EscapeIncident,
  type GradedPlacement,
  HEADLINE_ORDER,
  I_VERTICAL_ROTATION,
  LATE_DLY,
  type Lens,
  LINE_CLEAR_FRAMES,
  NTSC_HZ,
  type PieceExecution,
  TIER_FLOOR,
  TIER_NOTABLE,
  TIER_WAY,
  WELL_VOTES,
  WELL_WINDOW,
} from './model.js';

/** Null if no move gets from one board to the other. */
export function fitLanding(
  before: Grid,
  piece: Piece,
  after: Grid,
): { landing: RestingPlacement; cleared: number } | null {
  const target = encodeBoard(after);
  for (const landing of enumerateResting(before, piece)) {
    const result = lockAndClear(before, piece, landing);
    if (encodeBoard(result.board) === target) return { landing, cleared: result.cleared };
  }
  return null;
}

export function tetrisReady(grid: Grid): boolean {
  return enumerateResting(grid, 'I')
    .filter((p) => p.rotation === I_VERTICAL_ROTATION)
    .some((p) => lockAndClear(grid, 'I', p).cleared === 4);
}

/** Null when it keeps moving. */
export function inferredWell(grids: Grid[], i: number): number | null {
  const votes = new Map<number, number>();
  for (let k = Math.max(0, i - WELL_WINDOW + 1); k <= i; k++) {
    const wells = wellColumns(grids[k]);
    if (wells.length === 1) votes.set(wells[0], (votes.get(wells[0]) ?? 0) + 1);
  }
  let bestCol: number | null = null;
  let bestVotes = 0;
  for (const [col, n] of votes) {
    if (n > bestVotes) {
      bestCol = col;
      bestVotes = n;
    }
  }
  return bestVotes >= WELL_VOTES ? bestCol : null;
}

function hasEmptyBelow(grid: Grid, col: number, fromRow: number): boolean {
  for (let r = fromRow + 1; r < ROWS; r++) if (!grid[r][col]) return true;
  return false;
}

/** Open, covered, or filled in. */
export function wellState(grid: Grid, well: number): 'open' | 'roofed' | 'filled' {
  for (let r = 0; r < ROWS; r++) {
    if (grid[r][well]) return hasEmptyBelow(grid, well, r) ? 'roofed' : 'filled';
  }
  return 'open';
}

function depKey(d: { piece: Piece; col: number }): string {
  return `${d.piece}@${d.col}`;
}

export function categorize(g: GradedPlacement, well: number | null): void {
  if (
    g.loss === null ||
    g.loss < TIER_FLOOR ||
    !g.playerLanding ||
    !g.bestLanding ||
    !g.boardAfterBest
  )
    return;
  g.tier = g.loss >= TIER_WAY ? 'way' : g.loss >= TIER_NOTABLE ? 'notable' : 'slight';
  const before = g.boardBefore;
  const cats: Category[] = [];

  // Clearing a tetris fills the well for a moment. That isn't covering it.
  if (well !== null && wellColumns(before).includes(well) && g.playerCleared < 4) {
    const playerWell = wellState(g.boardAfterPlayer, well);
    const bestWell = wellState(g.boardAfterBest, well);
    if (playerWell !== 'open' && bestWell === 'open') {
      cats.push('covered the well');
      g.wellKill = playerWell === 'roofed' ? 'roofed' : 'filled';
    }
  }
  if (g.bestCleared === 4 && g.playerCleared < 4) cats.push('missed tetris');
  if (g.bestCleared === 0 && g.playerCleared >= 1 && g.playerCleared <= 3)
    cats.push('unnecessary burn');
  if (
    holes(g.boardAfterPlayer) > holes(before) &&
    holes(g.boardAfterBest) <= holes(before) &&
    !hasNoAccommodation(before, g.placement.piece)
  ) {
    cats.push('avoidable hole');
  }
  {
    const beforeDeps = new Set(singlePieceDependencies(before).map(depKey));
    const playerNew = singlePieceDependencies(g.boardAfterPlayer).filter(
      (d) => !beforeDeps.has(depKey(d)),
    );
    const bestNew = singlePieceDependencies(g.boardAfterBest).filter(
      (d) => !beforeDeps.has(depKey(d)),
    );
    const wellSafe = playerNew.filter((d) => d.col !== well);
    if (wellSafe.length > 0 && bestNew.length === 0) cats.push('built a dependency');
  }
  {
    const kind = maneuver(before, g.placement.piece, g.bestLanding);
    if (kind !== 'hard-drop') cats.push('missed tuck or spin');
  }
  if (cats.length === 0) cats.push('better shape');
  g.categories = cats;
}

export function headline(categories: Category[]): Category {
  for (const c of HEADLINE_ORDER) if (categories.includes(c)) return c;
  return 'better shape';
}

/** This long after the last press means there was time left. */
const SETTLED_TAIL_MS = 333;

/** The better spot was further in the direction they were already going. */
function stoppedShort(exec: PieceExecution, travel: number): boolean {
  const last = exec.presses[exec.presses.length - 1];
  if (!last) return false;
  return last.direction === 'right' ? travel > 0 : travel < 0;
}

export function attribute(g: GradedPlacement, exec: PieceExecution, lens: Lens): void {
  if (g.tier === null || !g.playerLanding || !g.bestLanding) return;
  const travel = g.bestLanding.col - g.playerLanding.col;
  if (travel === 0) {
    // It went to the right column, so moving it wasn't the problem.
    g.attribution = 'choice';
    g.attributionWhy = "same column, so taps weren't the difference";
    return;
  }
  const clearMs = g.playerCleared > 0 ? (LINE_CLEAR_FRAMES * 1000) / NTSC_HZ : 0;
  if (exec.idleTailMs - clearMs >= SETTLED_TAIL_MS) {
    g.attribution = 'choice';
    g.attributionWhy = 'you were done moving with time to spare';
    return;
  }
  if (exec.displayHz !== null && exec.displayHz < lens.hz - 1 && stoppedShort(exec, travel)) {
    g.attribution = 'fingers';
    g.attributionWhy = `the piece stopped short, and you tapped at ${exec.displayHz.toFixed(1)}hz instead of ${lens.hz}hz`;
    return;
  }
  // A late first tap doesn't prove it was their hands.
  g.attribution = 'unattributed';
  g.attributionWhy =
    exec.dly !== null && exec.dly >= LATE_DLY
      ? `you started moving ${exec.dly} frames after the piece spawned, but that doesn't prove it was a misdrop`
      : 'it could have been either';
}

/** From where the engine topped out too, until they got out or the game ended. */
export function markScramble(
  graded: readonly GradedPlacement[],
  escapes: readonly EscapeIncident[],
): void {
  const ranges = escapes
    .filter((e) => e.engineToppedOut)
    .map((e) => ({
      from: e.pieceIndex,
      to: e.playerPieces !== null ? e.pieceIndex + e.playerPieces - 1 : Number.MAX_SAFE_INTEGER,
    }));
  for (const g of graded) {
    g.scrambled = ranges.some((r) => g.placement.index >= r.from && g.placement.index <= r.to);
  }
}
