/** Turns a board into a finished puzzle, or says why it isn't one. */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  CORRECT_SCORE_THRESHOLD,
  encodeBoard,
  encodeColors,
  type Grid,
  isODoubletuck,
  type Line,
  tagPuzzle,
  wellColumns,
} from '@trainer/core';
import { type NewPuzzle, SEED_DEVIATION } from '@trainer/data';

import { generatedPuzzleDifficulty } from '../puzzle-rating-prior.js';
import { passesGeometricPrefilter } from '../quality/filters.js';
import type { Candidate } from '../selfplay/board-source.js';
import {
  boardHealth,
  type ComboContext,
  type ComboEngine,
  DAS_SPEED_TIMELINE,
  isReachablePlacement,
  normalizeCombos,
  normalizedScores,
  rank1QualityReason,
  rankCombosBySanity,
  type ScoredCombo,
  sweepCombos,
} from './combo.js';
import { deeperConfirmBest, type DeeperConfirmConfig, DEFAULT_DEEPER_CONFIRM } from './deeper.js';
import { difficultyFromScores, lineClearsTetris, NEUTRAL_PUZZLE_SEED } from './difficulty.js';
import { type HuntMarker, isTrapTable } from './hunt.js';
import { recipeForLine } from './recipe.js';
import {
  type ContestResolverConfig,
  DEFAULT_CONTEST_RESOLVER,
  resolveContestedBest,
} from './resolver.js';
import { unreachableWellAtSpeed } from './well-access.js';

export type GeneratorEngine = ComboEngine;

/** Which cleanliness lane a candidate's start board falls in. */
export type BoardLane = 'strict' | 'variety';

/** Lets some boards be a little messier, so they don't all look the same. */
export interface VarietyLane {
  /** Looser hole ceiling for variety-lane boards (at least the strict `maxHoles`). */
  maxHoles: number;
  /** Looser bumpiness ceiling for variety-lane boards (at least the strict `maxBumpiness`). */
  maxBumpiness: number;
  /** 0 to 1. */
  fraction: number;
}

export interface GenerationConfig {
  topK: number;
  healthFloor: number;
  /** Strict-clean geometric pre-filter, the default accept. */
  maxHoles: number;
  maxBumpiness: number;
  varietyLane: VarietyLane | null;
  maxStartHeight: number;
  valuationTimeline: string;
  /** Two boards this close with the same pieces are copies. */
  dedupMaxHamming: number;
  deeperConfirm: DeeperConfirmConfig | null;
  /**
   * When two first moves are close, play the game out from both and take the one that scores more.
   */
  contestResolver: ContestResolverConfig | null;
  /** No more than this many with the same kind of answer. */
  recipeCap: number | null;
  /** Keep puzzles where looking ahead changes the answer, instead of dropping them. */
  keepLookaheadQuirks: boolean;
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  topK: 30,
  // Only fails when some piece doesn't fit at all.
  healthFloor: -1_000_000,
  maxHoles: 1,
  maxBumpiness: 12,
  varietyLane: { maxHoles: 2, maxBumpiness: 20, fraction: 0.2 },
  // The board is 20 tall, so this is close to topping out.
  maxStartHeight: 12,
  valuationTimeline: DAS_SPEED_TIMELINE,
  // At 4, some puzzles that were clearly the same got through.
  dedupMaxHamming: 6,
  deeperConfirm: DEFAULT_DEEPER_CONFIRM,
  contestResolver: DEFAULT_CONTEST_RESOLVER,
  recipeCap: 20,
  // Normal runs reject eval-only quirks; only hunt runs keep them.
  keepLookaheadQuirks: false,
};

export type AssemblyResult =
  | {
      ok: true;
      puzzle: NewPuzzle;
      lane: BoardLane;
      tetris: boolean;
      recipe: string;
      markers: HuntMarker[];
    }
  | { ok: false; reason: string; stage: AssemblyStageName };

export type AssemblyStageName = 'preScreen' | 'sweep' | 'resolver';

/** Times assembly work without coupling the pipeline to a benchmark implementation. */
export interface AssemblyStageObserver {
  measure<T>(stage: AssemblyStageName, operation: () => T | Promise<T>): Promise<T>;
}

type SweepStageResult = { ok: false; reason: string } | { ok: true; ranked: ScoredCombo[] };

async function measureAssemblyStage<T>(
  observer: AssemblyStageObserver | undefined,
  stage: AssemblyStageName,
  operation: () => T | Promise<T>,
): Promise<T> {
  return observer ? observer.measure(stage, operation) : operation();
}

export function classifyLane(board: Grid, config: GenerationConfig): BoardLane {
  const m = boardMetrics(board);
  return m.holes <= config.maxHoles && m.bumpiness <= config.maxBumpiness ? 'strict' : 'variety';
}

export async function assemblePuzzle(
  engine: GeneratorEngine,
  candidate: Candidate,
  config: GenerationConfig = DEFAULT_GENERATION_CONFIG,
  observer?: AssemblyStageObserver,
): Promise<AssemblyResult> {
  const { board, currentPiece, nextPiece, level, lines } = candidate;

  const preScreenReason = await measureAssemblyStage(observer, 'preScreen', async () => {
    // Every piece adds 4 cells and every line removes 10, so an odd number can't happen.
    const filledCells = cellCount(board);
    if (filledCells % 2 !== 0) return 'malformed-board';

    // Drop the obviously bad ones first, because asking the engine is slow.
    const lane = config.varietyLane;
    const acceptHoles = lane ? Math.max(config.maxHoles, lane.maxHoles) : config.maxHoles;
    const acceptBumpiness = lane
      ? Math.max(config.maxBumpiness, lane.maxBumpiness)
      : config.maxBumpiness;
    if (!passesGeometricPrefilter(board, acceptHoles, acceptBumpiness)) {
      return 'geometry-prefilter';
    }

    // The engine picks strange answers on tall boards.
    const startHeights = boardMetrics(board).columnHeights;
    if (Math.max(...startHeights) > config.maxStartHeight) return 'start-too-tall';

    // The well is always on the right.
    if (wellColumns(board).some((c) => c <= 2)) return 'off-meta-well';

    const health = await boardHealth(engine, board, level, lines, config.valuationTimeline);
    if (health < config.healthFloor) return 'board-health-floor';

    // A longbar has to fit in every well at DAS speed. Otherwise the puzzle is different for slow
    // and fast players.
    return (await unreachableWellAtSpeed(engine, board, level, lines)) !== null
      ? 'well-unreachable-at-speed'
      : null;
  });
  if (preScreenReason !== null) {
    return { ok: false, reason: preScreenReason, stage: 'preScreen' };
  }

  const ctx: ComboContext = { board, piece1: currentPiece, piece2: nextPiece, level, lines };

  const sweepResult = await measureAssemblyStage(
    observer,
    'sweep',
    async (): Promise<SweepStageResult> => {
      const sweepStats = { rollSpeedFallbacks: 0 };
      const combos = await sweepCombos(engine, ctx, config.valuationTimeline, sweepStats);
      if (sweepStats.rollSpeedFallbacks > 0) {
        console.info(`  roll-speed fallback valued ${sweepStats.rollSpeedFallbacks} placement(s)`);
      }
      if (combos.length === 0) return { ok: false, reason: 'no-rateable-combos' };

      // Drop it if a cleaner answer was right there.
      const qualityReason = rank1QualityReason(combos[0], combos);
      if (qualityReason) return { ok: false, reason: qualityReason };

      // The best answer can't be messier than another one.
      return { ok: true, ranked: rankCombosBySanity(combos) };
    },
  );
  if (!sweepResult.ok) {
    return { ok: false, reason: sweepResult.reason, stage: 'sweep' };
  }
  const { ranked } = sweepResult;

  const markers: HuntMarker[] = [];

  // Look further ahead and see if the best answer is still the best.
  let best = ranked[0];
  let ordered: readonly ScoredCombo[] = ranked;
  if (config.deeperConfirm) {
    const decision = await measureAssemblyStage(observer, 'resolver', () =>
      deeperConfirmBest(engine, ctx, ranked, config.valuationTimeline, config.deeperConfirm!),
    );
    if (decision.kind === 'reject') {
      const huntable = decision.reason === 'deeper-quirk' || decision.reason === 'eval-inversion';
      if (!(config.keepLookaheadQuirks && huntable)) {
        return { ok: false, reason: decision.reason, stage: 'resolver' };
      }
      markers.push('lookahead');
    }
    if (decision.kind === 'reranked') {
      // Promote the deeper-confirmed combo to rank-1.
      const maxValue = Math.max(...ranked.map((c) => c.value));
      best = { ...decision.best, value: maxValue };
      ordered = [best, ...ranked.filter((c) => c !== decision.best)];
      if (!markers.includes('lookahead')) markers.push('lookahead');
    }
  }

  if (config.contestResolver) {
    const decision = await measureAssemblyStage(observer, 'resolver', () =>
      resolveContestedBest(engine, ctx, ordered, config.valuationTimeline, config.contestResolver!),
    );
    if (decision.kind === 'crowned') {
      const maxValue = Math.max(...ordered.map((c) => c.value));
      const crowned = { ...decision.best, value: maxValue };
      ordered = [crowned, ...ordered.filter((c) => c !== decision.best)];
      best = crowned;
      if (!markers.includes('lookahead')) markers.push('lookahead');
    }
  }

  // An O can't rotate, so on DAS it can't get two columns under an overhang.
  if (currentPiece === 'O' || nextPiece === 'O') {
    const usesDoubletuck = (c: ScoredCombo): boolean => {
      if (currentPiece === 'O' && isODoubletuck(board, c.p1)) return true;
      return (
        nextPiece === 'O' && isODoubletuck(applyRestingPlacement(board, currentPiece, c.p1), c.p2)
      );
    };
    const top = ordered.filter((c) => c.value === best.value);
    if (top.some(usesDoubletuck)) {
      const realBest = top.find((c) => !usesDoubletuck(c));
      if (!realBest) {
        return { ok: false, reason: 'o-doubletuck-only-best', stage: 'resolver' };
      }
      if (usesDoubletuck(best)) {
        ordered = [realBest, ...ordered.filter((c) => c !== realBest)];
        best = realBest;
      }
    }
  }

  // They have to be able to do it with the puzzle controls.
  const boardAfter1 = applyRestingPlacement(board, currentPiece, best.p1);
  const reachable =
    isReachablePlacement(board, currentPiece, best.p1) &&
    isReachablePlacement(boardAfter1, nextPiece, best.p2);
  if (!reachable) return { ok: false, reason: 'optimal-unreachable', stage: 'resolver' };

  // The answer can't leave a well that only fast hands could use.
  if (
    (await measureAssemblyStage(observer, 'resolver', () =>
      unreachableWellAtSpeed(engine, best.board2, level, lines),
    )) !== null
  ) {
    return { ok: false, reason: 'well-unreachable-at-speed', stage: 'resolver' };
  }

  // Normalize to 0-100, derive difficulty and seed rating, and build the table.
  const scores = normalizedScores(ordered);
  const difficulty = difficultyFromScores(scores);
  // If a passing answer gets a tetris, it's easy.
  const tetris = ordered.some(
    (c, i) =>
      scores[i] >= CORRECT_SCORE_THRESHOLD &&
      lineClearsTetris(board, currentPiece, nextPiece, c.p1, c.p2),
  );
  const table = normalizeCombos(ordered, config.topK);
  const optimalLine: Line = [
    { rotation: best.p1.rotation, col: best.p1.col },
    { rotation: best.p2.rotation, col: best.p2.col },
  ];

  const tags = tagPuzzle(board, currentPiece, nextPiece, table.entries[0], table);

  // If every normal drop fails, it's a trap.
  if (isTrapTable(board, currentPiece, nextPiece, ordered, scores)) markers.push('trap');

  return {
    ok: true,
    lane: classifyLane(board, config),
    tetris,
    recipe: recipeForLine(board, currentPiece, nextPiece, best.p1, best.p2),
    markers,
    puzzle: {
      board: encodeBoard(board),
      piece1: currentPiece,
      piece2: nextPiece,
      optimalLine,
      optimalMetrics: boardMetrics(best.board2),
      colors: encodeColors(candidate.colors),
      combos: table,
      tags,
      acceptCount: difficulty.acceptCount,
      margin: difficulty.margin,
      markers,
      difficulty: generatedPuzzleDifficulty({
        acceptCount: difficulty.acceptCount,
        margin: difficulty.margin,
        tags,
        piece1: currentPiece,
        piece2: nextPiece,
      }),
      // The old rating. The one that counts is above.
      glicko: { rating: NEUTRAL_PUZZLE_SEED, deviation: SEED_DEVIATION },
    },
  };
}

export {
  generateBank,
  type GenerateBankDeps,
  type GenerateBankOptions,
  type BankResult,
} from './generate-bank.js';
