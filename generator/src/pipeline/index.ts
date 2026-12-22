export { CANONICAL_LEVEL, CANONICAL_LINES } from './constants.js';
export {
  assemblePuzzle,
  classifyLane,
  generateBank,
  DEFAULT_GENERATION_CONFIG,
} from './generate.js';
export type {
  GeneratorEngine,
  GenerationConfig,
  VarietyLane,
  BoardLane,
  AssemblyResult,
  GenerateBankDeps,
  GenerateBankOptions,
  BankResult,
} from './generate.js';
export {
  sweepCombos,
  normalizeCombos,
  normalizedScores,
  rankCombosBySanity,
  boardHealth,
  isReachablePlacement,
  optimalPlyIsReachableKind,
  DAS_SPEED_TIMELINE,
  ROLL_SPEED_TIMELINE,
  type ComboContext,
  type ComboEngine,
  type ScoredCombo,
  type SweepStats,
} from './combo.js';
export {
  compareCombosDeeper,
  DEFAULT_DEEPER_CONFIRM,
  type DeeperConfirmConfig,
  type ExplicitDeeperComparison,
} from './deeper.js';
export {
  compareContestedLines,
  DEFAULT_CONTEST_RESOLVER,
  type ContestResolverConfig,
  type ExplicitContestResult,
  type PlayoutMover,
} from './resolver.js';
export {
  difficultyFromScores,
  bandFor,
  NEUTRAL_PUZZLE_SEED,
  HARD_MAX_ACCEPTS,
  EASY_MIN_ACCEPTS,
  VERY_EASY_MIN_ACCEPTS,
  DIFFICULTY_BANDS,
  lineClearsTetris,
  restingLineForEntry,
  type Difficulty,
  type DifficultyOptions,
  type DifficultyBand,
} from './difficulty.js';
export { syntheticCandidate, syntheticColors } from './synthetic-candidate.js';
export { boardHamming, isNearDuplicate, type BankKey } from './dedup.js';
export {
  recipeForLine,
  recipeForEntry,
  createRecipeIndex,
  isCappedRecipe,
  type PlyKind,
  type RecipeIndex,
} from './recipe.js';
export { isTrapTable, type HuntMarker } from './hunt.js';
export { unreachableWellAtSpeed } from './well-access.js';
export {
  consensusKeys,
  filterByConsensus,
  betaTetrisJudge,
  type ConsensusPuzzle,
  type ConsensusKeyRow,
  type ConsensusJudge,
  type ConsensusVerdict,
  type ConsensusReason,
  type ConsensusResult,
} from './consensus.js';
