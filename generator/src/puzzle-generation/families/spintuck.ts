/** Spintucks. */

import {
  applyRestingPlacement,
  isBuildableStartBoard,
  isPiece,
  type Piece,
  PIECES,
} from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { DAS_SPEED_TIMELINE } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { maneuverSweepRejection } from '../../pipeline/prescreen.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { candidateRecipes, presumedFollowUp } from '../../pipeline/recipe-aim.js';
import { constructSpintuckBoard, findSpintuck } from '../../spintuck-board.js';
import type { GenerationFamily } from '../production-runtime.js';
import {
  choose,
  familyPolicyIdentity,
  FamilyRecipeState,
  isObject,
  isRecipeEvidence,
  type RecipeEvidence,
} from './shared.js';

export interface SpintuckFamilyEvidence extends RecipeEvidence {
  piece: Piece;
  dig: boolean;
}

export const SPINTUCK_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 8,
  maxBumpiness: 50,
  varietyLane: { maxHoles: 8, maxBumpiness: 50, fraction: 1 },
};

export const SPINTUCK_FAMILY_POLICY_ID = familyPolicyIdentity(
  'spintuck',
  SPINTUCK_GENERATION_CONFIG,
  { framing: 'p1', naturalBoardMaxFloating: 6 },
);

export function createSpintuckFamily(): GenerationFamily<SpintuckFamilyEvidence> {
  const recipes = new FamilyRecipeState(SPINTUCK_GENERATION_CONFIG);
  return {
    name: 'spintuck',
    identity: SPINTUCK_FAMILY_POLICY_ID,
    config: SPINTUCK_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    naturalBoardMaxFloating: 6,
    isEvidence(value): value is SpintuckFamilyEvidence {
      return (
        isObject(value) &&
        isPiece(value.piece) &&
        typeof value.dig === 'boolean' &&
        isRecipeEvidence(value)
      );
    },
    construct({ random, engine }) {
      const board = constructSpintuckBoard(random);
      if (!isBuildableStartBoard(board))
        return { kind: 'rejected', reason: 'construction-invalid' };
      const spintuck = findSpintuck(board, random);
      if (!spintuck) return { kind: 'rejected', reason: 'construction-null' };
      const piece2 = choose(PIECES, random);
      const follow = presumedFollowUp(
        applyRestingPlacement(board, spintuck.piece, spintuck.placement),
        piece2,
      );
      return {
        board,
        piece1: spintuck.piece,
        piece2,
        preScreen: () =>
          maneuverSweepRejection(
            engine,
            board,
            spintuck.piece,
            piece2,
            spintuck.placement,
            SPINTUCK_GENERATION_CONFIG.valuationTimeline,
          ),
        familyEvidence: {
          piece: spintuck.piece,
          dig: spintuck.dig,
          possibleRecipes: candidateRecipes(board, spintuck.piece, piece2, spintuck.placement),
          likelyRecipe: follow
            ? recipeForLine(board, spintuck.piece, piece2, spintuck.placement, follow)
            : null,
        },
      };
    },
    precheck: (evidence) => recipes.precheck(evidence),
    acceptsStoredWinner(puzzle: NewPuzzle) {
      return (puzzle.tags ?? []).includes('spintuck') ? null : 'optimal-not-spintuck';
    },
    claim: (evidence) => recipes.claim(evidence),
    reset: (bank, claimed) => recipes.reset(bank, claimed),
  };
}
