/**
 * Where puzzle ratings start. The rest of the math runs in the database, in
 * `settle_puzzle_skill_attempt`.
 */

import type { Piece, PuzzleTag } from '@trainer/core';

/** What a new player's puzzle rating shows. */
export const PUZZLE_RATING_CENTER = 5000;

/** How unsure we are about a new puzzle's difficulty. */
export const PUZZLE_DIFFICULTY_SEED_VARIANCE = 1.2;

export interface PuzzlePriorNumericFeature {
  mean: number;
  scale: number;
  weight: number;
  missingWeight: number;
}

export interface PuzzleDifficultyPrior {
  version: string;
  intercept: number;
  acceptCount: PuzzlePriorNumericFeature;
  margin: PuzzlePriorNumericFeature;
  tagWeights: Readonly<Partial<Record<PuzzleTag, number>>>;
  piecePairWeights: Readonly<Partial<Record<`${Piece}${Piece}`, number>>>;
}

/** Puzzle traits available before the crowd supplies any response evidence. */
export interface PuzzlePriorTraits {
  acceptCount: number | null;
  margin: number | null;
  tags: readonly PuzzleTag[];
  piece1: Piece;
  piece2: Piece;
}

function numericPriorContribution(
  value: number | null,
  feature: PuzzlePriorNumericFeature,
): number {
  if (value === null) return feature.missingWeight;
  const scale = feature.scale === 0 ? 1 : feature.scale;
  return ((value - feature.mean) / scale) * feature.weight;
}

/** Predicts an unseen puzzle's starting mean from the versioned offline prior. */
export function predictPuzzleStartingMean(
  prior: PuzzleDifficultyPrior,
  traits: PuzzlePriorTraits,
): number {
  const tagContribution = traits.tags.reduce(
    (total, tag) => total + (prior.tagWeights[tag] ?? 0),
    0,
  );
  const pairContribution = prior.piecePairWeights[`${traits.piece1}${traits.piece2}`] ?? 0;
  return (
    prior.intercept +
    numericPriorContribution(traits.acceptCount, prior.acceptCount) +
    numericPriorContribution(traits.margin, prior.margin) +
    tagContribution +
    pairContribution
  );
}
