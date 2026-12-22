/** Runs a whole batch of puzzle making. */

import type { DataAccess, NewPuzzle, Puzzle } from '@trainer/data';

import type { BoardSource, Candidate } from '../selfplay/board-source.js';
import { type ConsensusJudge, filterByConsensus } from './consensus.js';
import { type BankKey, createDedupIndex } from './dedup.js';
import { bandFor, DIFFICULTY_BANDS, type DifficultyBand } from './difficulty.js';
import {
  assemblePuzzle,
  type AssemblyResult,
  type BoardLane,
  DEFAULT_GENERATION_CONFIG,
  type GenerationConfig,
  type GeneratorEngine,
} from './generate.js';
import { createRecipeIndex, isCappedRecipe } from './recipe.js';

export interface GenerateBankDeps {
  source: BoardSource;
  engine: GeneratorEngine;
  db: Pick<DataAccess, 'insertPuzzles'> & Partial<Pick<DataAccess, 'deleteAllPuzzles'>>;
  /** Starts the engine again if it crashes. */
  recoverEngine?: () => Promise<boolean>;
  existingKeys?: BankKey[];
  existingRecipes?: readonly string[];
  /** If it can't judge a puzzle, the puzzle is dropped. */
  consensusJudge?: ConsensusJudge;
}

/** How many StackRabbit survivors to accumulate before running one BetaTetris consensus batch. */
const CONSENSUS_BATCH = 16;

export interface GenerateBankOptions {
  targetCount: number;
  bandQuotas?: Partial<Record<DifficultyBand, number>>;
  /** Most get rejected. */
  maxCandidates: number;
  config?: Partial<GenerationConfig>;
  /** Deletes every puzzle and every attempt first. */
  replace?: boolean;
  /** Only keep the ones that turned out to be a trap or need looking ahead. */
  requireMarkers?: boolean;
  /** Optional progress callback (one line per event). */
  onProgress?: (message: string) => void;
}

export interface BankResult {
  stored: Puzzle[];
  candidatesTried: number;
  rejections: Record<string, number>;
  /** Survivors stored per difficulty band: the realized easy-to-hard spread. */
  byBand: Record<DifficultyBand, number>;
  /** Survivors stored per cleanliness lane: strict-clean versus variety. */
  byLane: Record<BoardLane, number>;
}

export async function generateBank(
  deps: GenerateBankDeps,
  options: GenerateBankOptions,
): Promise<BankResult> {
  const config = { ...DEFAULT_GENERATION_CONFIG, ...options.config };
  const onProgress = options.onProgress ?? (() => {});
  const judge = deps.consensusJudge;
  const survivors: NewPuzzle[] = [];
  // StackRabbit survivors awaiting a BetaTetris consensus batch; empty without a judge.
  const pending: NewPuzzle[] = [];
  const rejections: Record<string, number> = {};
  const byBand: Record<DifficultyBand, number> = { 'very-easy': 0, easy: 0, medium: 0, hard: 0 };
  const byLane: Record<BoardLane, number> = { strict: 0, variety: 0 };
  const laneByPuzzle = new Map<NewPuzzle, BoardLane>();
  const tetrisByPuzzle = new Map<NewPuzzle, boolean>();
  const recipeByPuzzle = new Map<NewPuzzle, string>();
  const recipeIndex = createRecipeIndex(deps.existingRecipes ?? []);
  const recipeFull = (recipe: string): boolean =>
    config.recipeCap !== null &&
    isCappedRecipe(recipe) &&
    recipeIndex.count(recipe) >= config.recipeCap;
  const dedupIndex = createDedupIndex(deps.existingKeys ?? []);
  let candidatesTried = 0;

  // Either a number for each difficulty or one total.
  const quotas = options.bandQuotas;
  const target = quotas
    ? DIFFICULTY_BANDS.reduce((sum, b) => sum + (quotas[b] ?? 0), 0)
    : options.targetCount;
  const quotaFor = (band: DifficultyBand) => quotas?.[band] ?? 0;
  const bandsFilled = () => DIFFICULTY_BANDS.every((b) => byBand[b] >= quotaFor(b));
  const done = () => (quotas ? bandsFilled() : survivors.length >= target);

  // Only some of them can be messier boards.
  const varietyCap = config.varietyLane ? Math.round(target * config.varietyLane.fraction) : null;
  const varietyFull = (lane: BoardLane) =>
    lane === 'variety' && varietyCap !== null && byLane.variety >= varietyCap;

  // Save as we go, so a crash doesn't lose everything.
  const stored: Puzzle[] = [];
  const persist = async (fresh: readonly NewPuzzle[]): Promise<void> => {
    if (fresh.length === 0 || options.replace) return;
    stored.push(...(await deps.db.insertPuzzles([...fresh])));
  };

  // Check again here, because the second opinion can drop some and make room.
  const admit = (puzzle: NewPuzzle): boolean => {
    const lane = laneByPuzzle.get(puzzle) ?? 'strict';
    if (varietyFull(lane)) {
      rejections['variety-lane-full'] = (rejections['variety-lane-full'] ?? 0) + 1;
      return false;
    }
    const band = bandFor(puzzle.acceptCount ?? 0, { tetris: tetrisByPuzzle.get(puzzle) ?? false });
    if (quotas && byBand[band] >= quotaFor(band)) {
      rejections[`band-full:${band}`] = (rejections[`band-full:${band}`] ?? 0) + 1;
      return false;
    }
    const recipe = recipeByPuzzle.get(puzzle);
    if (recipe !== undefined) {
      if (recipeFull(recipe)) {
        rejections[`recipe-full:${recipe}`] = (rejections[`recipe-full:${recipe}`] ?? 0) + 1;
        return false;
      }
      recipeIndex.add(recipe);
    }
    survivors.push(puzzle);
    byBand[band]++;
    byLane[lane]++;
    return true;
  };

  const flushConsensus = async (): Promise<void> => {
    if (!judge || pending.length === 0) return;
    const batch = pending.splice(0, pending.length);
    const result = await filterByConsensus(batch, judge);
    for (const { reason } of result.dropped) {
      rejections[`consensus:${reason}`] = (rejections[`consensus:${reason}`] ?? 0) + 1;
    }
    const admitted: NewPuzzle[] = [];
    for (const puzzle of result.kept) if (admit(puzzle)) admitted.push(puzzle);
    await persist(admitted);
    onProgress(
      `consensus batch: kept ${result.kept.length}/${batch.length} ` +
        `(admitted ${admitted.length}, bt-errors ${result.btErrors}); ` +
        `bank ${survivors.length}/${target} ` +
        `[very-easy ${byBand['very-easy']} / easy ${byBand.easy} / medium ${byBand.medium} / hard ${byBand.hard}]`,
    );
  };

  // The engine crashes on some boards. That can't end the whole run.
  let consecutiveEngineErrors = 0;
  const MAX_CONSECUTIVE_ENGINE_ERRORS = 20;

  while (!done() && candidatesTried < options.maxCandidates) {
    let result: AssemblyResult;
    let candidate: Candidate;
    try {
      const next = await deps.source.next();
      if (!next) break;
      candidate = next;
      candidatesTried++;
      result = await assemblePuzzle(deps.engine, candidate, config);
      consecutiveEngineErrors = 0;
    } catch (e) {
      consecutiveEngineErrors++;
      rejections['engine-error'] = (rejections['engine-error'] ?? 0) + 1;
      onProgress(
        `engine error (${consecutiveEngineErrors} consecutive): ${e instanceof Error ? e.message : e}`,
      );
      if (consecutiveEngineErrors > MAX_CONSECUTIVE_ENGINE_ERRORS) break;
      if (deps.recoverEngine && !(await deps.recoverEngine())) break;
      continue;
    }
    if (!result.ok) {
      rejections[result.reason] = (rejections[result.reason] ?? 0) + 1;
      continue;
    }

    if (options.requireMarkers && result.markers.length === 0) {
      rejections['not-hunted'] = (rejections['not-hunted'] ?? 0) + 1;
      continue;
    }

    laneByPuzzle.set(result.puzzle, result.lane);
    tetrisByPuzzle.set(result.puzzle, result.tetris);
    recipeByPuzzle.set(result.puzzle, result.recipe);
    if (varietyFull(result.lane)) {
      rejections['variety-lane-full'] = (rejections['variety-lane-full'] ?? 0) + 1;
      continue;
    }

    if (recipeFull(result.recipe)) {
      rejections[`recipe-full:${result.recipe}`] =
        (rejections[`recipe-full:${result.recipe}`] ?? 0) + 1;
      continue;
    }

    const band = bandFor(result.puzzle.acceptCount ?? 0, { tetris: result.tetris });
    if (!judge && quotas && byBand[band] >= quotaFor(band)) {
      rejections[`band-full:${band}`] = (rejections[`band-full:${band}`] ?? 0) + 1;
      continue;
    }

    const key: BankKey = {
      piece1: candidate.currentPiece,
      piece2: candidate.nextPiece,
      board: candidate.board,
    };
    if (dedupIndex.isNearDuplicate(key, config.dedupMaxHamming)) {
      rejections['duplicate'] = (rejections['duplicate'] ?? 0) + 1;
      continue;
    }
    dedupIndex.add(key);

    if (judge) {
      pending.push(result.puzzle);
      if (pending.length >= CONSENSUS_BATCH) await flushConsensus();
    } else {
      if (admit(result.puzzle)) await persist([result.puzzle]);
      onProgress(
        `accepted ${survivors.length}/${target} [${band}] ` +
          `(very-easy ${byBand['very-easy']} / easy ${byBand.easy} / medium ${byBand.medium} / hard ${byBand.hard}; ` +
          `after ${candidatesTried} tried)`,
      );
    }
  }
  await flushConsensus();

  if (options.replace) {
    if (!deps.db.deleteAllPuzzles) {
      throw new Error('replace requested but deps.db.deleteAllPuzzles is unavailable');
    }
    const removed = await deps.db.deleteAllPuzzles();
    onProgress(`replaced: deleted ${removed} existing puzzles (attempts cascade)`);
    // Everything gets saved at the end here, after the old ones are deleted.
    stored.push(...(await deps.db.insertPuzzles(survivors)));
  }
  onProgress(
    `stored ${stored.length} puzzles ` +
      `(very-easy ${byBand['very-easy']} / easy ${byBand.easy} / medium ${byBand.medium} / hard ${byBand.hard}; ` +
      `strict ${byLane.strict} / variety ${byLane.variety})`,
  );
  return { stored, candidatesTried, rejections, byBand, byLane };
}
