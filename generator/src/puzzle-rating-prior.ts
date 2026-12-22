/** Loads the starting difficulty guesses for new puzzles. */

import { readFileSync } from 'node:fs';

import { PUZZLE_RATING_MODEL_VERSION } from '@trainer/core';
import type { PuzzleDifficultyState } from '@trainer/data';
import {
  predictPuzzleStartingMean,
  PUZZLE_DIFFICULTY_SEED_VARIANCE,
  type PuzzleDifficultyPrior,
  type PuzzlePriorTraits,
} from '@trainer/rating';

const path = new URL('./puzzle-rating-prior.json', import.meta.url);
const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));

function isPrior(value: unknown): value is PuzzleDifficultyPrior {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.version === 'string' &&
    typeof record.intercept === 'number' &&
    record.acceptCount !== null &&
    typeof record.acceptCount === 'object' &&
    record.margin !== null &&
    typeof record.margin === 'object' &&
    record.tagWeights !== null &&
    typeof record.tagWeights === 'object' &&
    record.piecePairWeights !== null &&
    typeof record.piecePairWeights === 'object'
  );
}

if (!isPrior(parsed)) throw new Error('generator puzzle-rating prior is invalid');

export const PUZZLE_DIFFICULTY_PRIOR = parsed;

export function generatedPuzzleDifficulty(traits: PuzzlePriorTraits): PuzzleDifficultyState {
  return {
    mean: predictPuzzleStartingMean(PUZZLE_DIFFICULTY_PRIOR, traits),
    variance: PUZZLE_DIFFICULTY_SEED_VARIANCE,
    modelVersion: PUZZLE_RATING_MODEL_VERSION,
    priorVersion: PUZZLE_DIFFICULTY_PRIOR.version,
  };
}
