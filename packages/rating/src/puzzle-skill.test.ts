/** Checks the first guess at how hard a new puzzle is. */

import { expect, it } from 'vitest';

import { predictPuzzleStartingMean, type PuzzleDifficultyPrior } from './puzzle-skill.js';

it('adds up what each part of a puzzle says about its difficulty', () => {
  const prior: PuzzleDifficultyPrior = {
    version: 'fixture-v1',
    intercept: 0.2,
    acceptCount: { mean: 2, scale: 2, weight: -0.4, missingWeight: 0.3 },
    margin: { mean: 10, scale: 5, weight: 0.5, missingWeight: -0.2 },
    tagWeights: { dig: 0.7 },
    piecePairWeights: { TI: -0.1 },
  };
  expect(
    predictPuzzleStartingMean(prior, {
      acceptCount: 4,
      margin: 15,
      tags: ['dig'],
      piece1: 'T',
      piece2: 'I',
    }),
  ).toBeCloseTo(0.9, 10);
  expect(
    predictPuzzleStartingMean(prior, {
      acceptCount: null,
      margin: null,
      tags: [],
      piece1: 'O',
      piece2: 'S',
    }),
  ).toBeCloseTo(0.3, 10);
});
