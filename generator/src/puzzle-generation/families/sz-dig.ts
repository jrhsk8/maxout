/** S and Z spins that dig. */

import { isPiece, isPuzzleTag, type Piece, type PuzzleTag } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { DAS_SPEED_TIMELINE, optimalPlyIsReachableKind } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { maneuverSweepRejection } from '../../pipeline/prescreen.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { candidateRecipes } from '../../pipeline/recipe-aim.js';
import { constructSZDigSpin, digLine } from '../../sz-dig-board.js';
import type { GenerationFamily } from '../production-runtime.js';
import {
  familyPolicyIdentity,
  FamilyRecipeState,
  isObject,
  isRecipeEvidence,
  type RecipeEvidence,
} from './shared.js';

export interface SZDigFamilyEvidence extends RecipeEvidence {
  framing: 'dig-first' | 'dig-second';
  digPiece: Piece;
  tag: PuzzleTag;
}

export const SZDIG_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 5,
  maxBumpiness: 40,
  varietyLane: { maxHoles: 5, maxBumpiness: 40, fraction: 1 },
};

export const SZDIG_FAMILY_POLICY_ID = familyPolicyIdentity('szdig', SZDIG_GENERATION_CONFIG, {
  digPieces: ['S', 'Z'],
});

export function createSZDigFamily(): GenerationFamily<SZDigFamilyEvidence> {
  const recipes = new FamilyRecipeState(SZDIG_GENERATION_CONFIG);
  return {
    name: 'szdig',
    identity: SZDIG_FAMILY_POLICY_ID,
    config: SZDIG_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is SZDigFamilyEvidence {
      return (
        isObject(value) &&
        ['dig-first', 'dig-second'].includes(String(value.framing)) &&
        isPiece(value.digPiece) &&
        isPuzzleTag(value.tag) &&
        isRecipeEvidence(value)
      );
    },
    construct({ random, engine }) {
      const dig = constructSZDigSpin(random);
      if (!dig) return { kind: 'rejected', reason: 'construction-null' };
      const line = digLine(dig);
      return {
        board: dig.board,
        piece1: dig.piece1,
        piece2: dig.piece2,
        ...(dig.framing === 'dig-first'
          ? {
              preScreen: () =>
                maneuverSweepRejection(
                  engine,
                  dig.board,
                  dig.piece1,
                  dig.piece2,
                  dig.placement,
                  SZDIG_GENERATION_CONFIG.valuationTimeline,
                ),
            }
          : {}),
        familyEvidence: {
          framing: dig.framing,
          digPiece: dig.digPiece,
          tag: dig.tag,
          possibleRecipes: candidateRecipes(dig.board, dig.piece1, dig.piece2, line.p1, {
            p2: dig.framing === 'dig-second' ? line.p2 : undefined,
          }),
          likelyRecipe: recipeForLine(dig.board, dig.piece1, dig.piece2, line.p1, line.p2),
        },
      };
    },
    precheck: (evidence) => recipes.precheck(evidence),
    acceptsStoredWinner(puzzle: NewPuzzle, evidence) {
      if (!(puzzle.tags ?? []).includes(evidence.tag)) return 'optimal-not-this-spin';
      const ply = evidence.framing === 'dig-first' ? 'p1' : 'p2';
      if (evidence.digPiece !== (ply === 'p1' ? puzzle.piece1 : puzzle.piece2)) {
        return 'dig-piece-mismatch';
      }
      return optimalPlyIsReachableKind(puzzle, ply, ['spin']) ? null : 'not-input-reachable';
    },
    claim: (evidence) => recipes.claim(evidence),
    reset: (bank, claimed) => recipes.reset(bank, claimed),
  };
}
