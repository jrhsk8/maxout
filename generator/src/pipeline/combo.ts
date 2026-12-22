/** Rates every pair of placements for a puzzle. */

import {
  applyRestingPlacement,
  boardKey,
  boardMetrics,
  classifyComboLine,
  CORRECT_SCORE_THRESHOLD,
  decodeBoard,
  enumerateResting,
  type Grid,
  type ManeuverKind,
  type Piece,
  PIECES,
  type RestingPlacement,
} from '@trainer/core';
import type { ComboEntry, ComboTable, NewPuzzle } from '@trainer/data';

import {
  type EngineMove,
  type MoveQuery,
  type RateMoveOptions,
  type RateMoveResult,
  StackRabbitRefusalError,
  StackRabbitTransientError,
} from '../engine/index.js';

/**
 * Only "player move not found" means no. A timeout doesn't, and mixing them up once cost us 17 good
 * puzzles.
 */
export function isEngineRefusal(error: unknown): boolean {
  if (error instanceof StackRabbitRefusalError) {
    return error.message.includes('player move not found');
  }
  return (
    error instanceof Error &&
    !(error instanceof StackRabbitTransientError) &&
    error.message.includes('player move not found')
  );
}

export interface ComboEngine {
  getBestMove(query: MoveQuery): Promise<EngineMove | null>;
  rateMove(
    query: MoveQuery,
    playerBoardAfter: Grid,
    options?: RateMoveOptions,
  ): Promise<RateMoveResult>;
}

export interface ComboContext {
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  level: number;
  lines: number;
}

export interface ScoredCombo {
  p1: RestingPlacement;
  p2: RestingPlacement;
  /** Raw engine value (the second move's rate-move `playerValue`). */
  value: number;
  /** The board after both placements (line clears included). */
  board2: Grid;
  boardKey: string;
}

/** How good the board is if the worst piece comes next. */
export async function boardHealth(
  engine: ComboEngine,
  board: Grid,
  level: number,
  lines: number,
  timeline: string,
): Promise<number> {
  let min = Number.POSITIVE_INFINITY;
  for (const piece of PIECES) {
    const move = await engine.getBestMove({
      board,
      currentPiece: piece,
      nextPiece: null,
      level,
      lines,
      inputFrameTimeline: timeline,
    });
    const value = move?.totalValue ?? Number.NaN;
    if (!Number.isFinite(value)) return Number.NEGATIVE_INFINITY;
    if (value < min) min = value;
  }
  return Number.isFinite(min) ? min : Number.NEGATIVE_INFINITY;
}

/** Holding DAS at level 18. */
export const DAS_SPEED_TIMELINE = 'X.....';

/** 30Hz. */
export const ROLL_SPEED_TIMELINE = 'X.';

export interface SweepStats {
  rollSpeedFallbacks: number;
}

/** Tries every pair of placements, tucks and spins included, and rates them all. */
export async function sweepCombos(
  engine: ComboEngine,
  ctx: ComboContext,
  timeline: string,
  stats?: SweepStats,
): Promise<ScoredCombo[]> {
  const { board, piece1, piece2, level, lines } = ctx;
  const byOutcome = new Map<string, ScoredCombo>();
  const refused: ScoredCombo[] = [];

  for (const p1 of enumerateResting(board, piece1)) {
    const board1 = applyRestingPlacement(board, piece1, p1);
    const query2: MoveQuery = {
      board: board1,
      currentPiece: piece2,
      nextPiece: null,
      level,
      lines,
      inputFrameTimeline: timeline,
    };
    for (const p2 of enumerateResting(board1, piece2)) {
      const board2 = applyRestingPlacement(board1, piece2, p2);
      let value: number | null = null;
      // Only a real no goes on to the next step. A timeout has to stop here.
      try {
        value = (await engine.rateMove(query2, board2)).playerValue;
      } catch (error) {
        if (!isEngineRefusal(error)) throw error;
        if (timeline !== ROLL_SPEED_TIMELINE) {
          try {
            value = (
              await engine.rateMove({ ...query2, inputFrameTimeline: ROLL_SPEED_TIMELINE }, board2)
            ).playerValue;
            if (stats) stats.rollSpeedFallbacks += 1;
          } catch (rollError) {
            if (!isEngineRefusal(rollError)) throw rollError;
            value = null;
          }
        }
      }
      const key = boardKey(board2);
      if (value == null || !Number.isFinite(value)) {
        // The engine can't get there at any speed.
        refused.push({ p1, p2, value: Number.NaN, board2, boardKey: key });
        continue;
      }
      const existing = byOutcome.get(key);
      if (!existing || value > existing.value) {
        byOutcome.set(key, { p1, p2, value, board2, boardKey: key });
      }
    }
  }

  const combos = [...byOutcome.values()];
  // The engine won't rate some of them, so guess from the ones it did that leave a similar board.
  if (combos.length > 0 && refused.length > 0) {
    const rated = combos.map((c) => ({ clean: comboCleanliness(c), value: c.value }));
    const floor = Math.min(...combos.map((c) => c.value)) - CORRECT_GAP_MARGIN;
    for (const r of refused) {
      if (byOutcome.has(r.boardKey)) continue;
      const clean = comboCleanliness(r);
      let anchored: number | null = null;
      for (const s of rated) {
        if (clean.holes <= s.clean.holes && clean.maxHeight <= s.clean.maxHeight) {
          anchored = Math.max(anchored ?? Number.NEGATIVE_INFINITY, s.value);
        }
      }
      const entry = { ...r, value: anchored ?? floor };
      byOutcome.set(r.boardKey, entry);
      combos.push(entry);
    }
  }
  combos.sort((a, b) => b.value - a.value);
  return combos;
}

/** How many points of score each point of the engine's is worth. */
export const SCORE_SLOPE = 0.625;

/** How far behind the best answer still passes. */
export const CORRECT_GAP_MARGIN = (100 - CORRECT_SCORE_THRESHOLD) / SCORE_SLOPE;

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, score));
}

/** 100 is the best answer, and it goes down from there. */
export function normalizedScores(combos: readonly ScoredCombo[]): number[] {
  if (combos.length === 0) return [];
  const rank1Value = combos[0].value;
  return combos.map((c) => clampScore(100 - SCORE_SLOPE * (rank1Value - c.value)));
}

export function normalizeCombos(combos: readonly ScoredCombo[], topK: number): ComboTable {
  if (combos.length === 0) return { entries: [], total: 0 };
  const scores = normalizedScores(combos);
  // A cleaner answer can rank above one the engine likes more, so keep the numbers from going back
  // up.
  let ceiling = Number.POSITIVE_INFINITY;
  const entries: ComboEntry[] = combos.slice(0, topK).map((c, i) => {
    const score = Math.min(scores[i], ceiling);
    ceiling = score;
    return {
      rot1: c.p1.rotation,
      col1: c.p1.col,
      rot2: c.p2.rotation,
      col2: c.p2.col,
      score,
      boardKey: c.boardKey,
    };
  });
  return { entries, total: combos.length };
}

/** Cleanliness of a combo's resulting board: holes and the tallest column. */
export interface ComboCleanliness {
  holes: number;
  maxHeight: number;
}

/** Holes + tallest column of a combo's resulting board. */
export function comboCleanliness(combo: ScoredCombo): ComboCleanliness {
  const m = boardMetrics(combo.board2);
  return { holes: m.holes, maxHeight: m.maxHeight };
}

/** Fewer holes and not taller. */
export function holesDominate(a: ComboCleanliness, b: ComboCleanliness): boolean {
  return a.holes < b.holes && a.maxHeight <= b.maxHeight;
}

function heapPush(
  heap: number[],
  node: number,
  higherPriority: (a: number, b: number) => boolean,
): void {
  heap.push(node);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!higherPriority(heap[i], heap[parent])) break;
    [heap[i], heap[parent]] = [heap[parent], heap[i]];
    i = parent;
  }
}

function heapPop(heap: number[], higherPriority: (a: number, b: number) => boolean): number {
  const top = heap[0];
  const last = heap.pop() as number;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      let best = i;
      if (l < heap.length && higherPriority(heap[l], heap[best])) best = l;
      if (r < heap.length && higherPriority(heap[r], heap[best])) best = r;
      if (best === i) break;
      [heap[i], heap[best]] = [heap[best], heap[i]];
      i = best;
    }
  }
  return top;
}

/** By the engine's score, except that a messier board never ranks above a cleaner one. */
export function rankCombosBySanity(combos: readonly ScoredCombo[]): ScoredCombo[] {
  const n = combos.length;
  if (n <= 1) return [...combos];
  const clean = combos.map(comboCleanliness);
  // Place an answer only after everything cleaner than it.
  const domCount = new Array<number>(n).fill(0);
  const dominates: number[][] = Array.from({ length: n }, () => []);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (i !== j && holesDominate(clean[j], clean[i])) {
        domCount[i]++;
        dominates[j].push(i);
      }
    }
  }
  // The higher score first. If they tie, the one we found first.
  const higherPriority = (a: number, b: number): boolean =>
    combos[a].value > combos[b].value || (combos[a].value === combos[b].value && a < b);
  const heap: number[] = [];
  for (let i = 0; i < n; i++) if (domCount[i] === 0) heapPush(heap, i, higherPriority);

  const order: number[] = [];
  for (let k = 0; k < n; k++) {
    const pick = heapPop(heap, higherPriority);
    order.push(pick);
    for (const i of dominates[pick]) if (--domCount[i] === 0) heapPush(heap, i, higherPriority);
  }
  return order.map((i) => combos[i]);
}

export interface Rank1QualityConfig {
  /** Reject when a no-taller alternative has at least this many FEWER holes. */
  holeMargin: number;
  /** A rank-1 column at least this tall is a candidate "tower". */
  towerMinHeight: number;
  towerHeightMargin: number;
}

export const DEFAULT_RANK1_QUALITY: Rank1QualityConfig = {
  holeMargin: 3,
  towerMinHeight: 12,
  towerHeightMargin: 4,
};

/**
 * Null when it's fine. Otherwise why the engine's best answer is worse than something it passed
 * over.
 */
export function rank1QualityReason(
  best: ScoredCombo,
  combos: readonly ScoredCombo[],
  config: Rank1QualityConfig = DEFAULT_RANK1_QUALITY,
): string | null {
  const cb = comboCleanliness(best);
  const others = combos.filter((c) => c !== best).map(comboCleanliness);
  if (others.some((c) => c.maxHeight <= cb.maxHeight && cb.holes - c.holes >= config.holeMargin)) {
    return 'rank1-holey';
  }
  if (
    cb.maxHeight >= config.towerMinHeight &&
    others.some((c) => c.maxHeight <= cb.maxHeight - config.towerHeightMargin)
  ) {
    return 'rank1-tower';
  }
  return null;
}

export function isReachablePlacement(
  board: Grid,
  piece: Piece,
  placement: RestingPlacement,
): boolean {
  return enumerateResting(board, piece).some(
    (p) => p.rotation === placement.rotation && p.row === placement.row && p.col === placement.col,
  );
}

export function optimalPlyIsReachableKind(
  puzzle: Pick<NewPuzzle, 'board' | 'piece1' | 'piece2' | 'combos'>,
  ply: 'p1' | 'p2',
  acceptedKinds: readonly ManeuverKind[],
): boolean {
  const entry = puzzle.combos?.entries?.[0];
  if (!entry) return false;
  const board0 = decodeBoard(puzzle.board);
  const plies = classifyComboLine(board0, puzzle.piece1, puzzle.piece2, entry);
  if (!plies) return false;
  const { kind, reachable } = plies[ply];
  return acceptedKinds.includes(kind) && reachable;
}

export { CORRECT_SCORE_THRESHOLD };
