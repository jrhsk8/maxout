/** Puzzles with the pocket inside the stack. */

import { applyRestingPlacement, isPiece, type Piece, pieceCells, PIECES } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { carveOGap } from '../../banks/o-gap.js';
import { type BuriedPocket, constructBuried } from '../../buried-pocket.js';
import { DAS_SPEED_TIMELINE, optimalPlyIsReachableKind } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { maneuverSweepRejection } from '../../pipeline/prescreen.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { candidateRecipes, presumedFollowUp } from '../../pipeline/recipe-aim.js';
import type { GenerationFamily } from '../production-runtime.js';
import {
  choose,
  familyPolicyIdentity,
  FamilyRecipeState,
  isObject,
  isRecipeEvidence,
  type RecipeEvidence,
} from './shared.js';

const O_SHARE = 0.02;
const SETUP_FRAMING_SHARE = 1 / 3;
const O_REFILL_SHARE = 0.01;
const O_FIRST_BANK_CAP = 6;
const NON_O_PIECES = PIECES.filter((piece) => piece !== 'O');

export interface BuriedFamilyEvidence extends RecipeEvidence {
  framing: 'first' | 'setup';
  maneuverPiece: Piece;
  oFirst: boolean;
}

export const BURIED_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 6,
  maxBumpiness: 45,
  varietyLane: { maxHoles: 6, maxBumpiness: 45, fraction: 1 },
};

export const BURIED_FAMILY_POLICY_ID = familyPolicyIdentity('buried', BURIED_GENERATION_CONFIG, {
  oShare: O_SHARE,
  setupFramingShare: SETUP_FRAMING_SHARE,
  oRefillShare: O_REFILL_SHARE,
  oFirstBankCap: O_FIRST_BANK_CAP,
});

function pocketFootprint(pocket: BuriedPocket): Set<number> {
  const seat = pieceCells(
    pocket.piece,
    pocket.placement.rotation,
    pocket.placement.row,
    pocket.placement.col,
  );
  const keys = new Set<number>();
  for (const [row, col] of seat) {
    for (let rowOffset = -2; rowOffset <= 2; rowOffset++) {
      for (let colOffset = -2; colOffset <= 2; colOffset++) {
        const candidateRow = row + rowOffset;
        const candidateCol = col + colOffset;
        if (candidateRow >= 0 && candidateRow < 20 && candidateCol >= 0 && candidateCol < 10) {
          keys.add(candidateRow * 10 + candidateCol);
        }
      }
    }
  }
  return keys;
}

export function createBuriedFamily(): GenerationFamily<BuriedFamilyEvidence> {
  const recipes = new FamilyRecipeState(BURIED_GENERATION_CONFIG);
  let oFirstCount = 0;
  return {
    name: 'buried',
    identity: BURIED_FAMILY_POLICY_ID,
    config: BURIED_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    naturalBoardMaxFloating: 8,
    isEvidence(value): value is BuriedFamilyEvidence {
      return (
        isObject(value) &&
        ['first', 'setup'].includes(String(value.framing)) &&
        isPiece(value.maneuverPiece) &&
        typeof value.oFirst === 'boolean' &&
        isRecipeEvidence(value)
      );
    },
    construct({ index, random, engine }) {
      const requestedPiece = random() < O_SHARE ? 'O' : NON_O_PIECES[index % NON_O_PIECES.length]!;
      const pocket = constructBuried(requestedPiece, random);
      if (!pocket) return { kind: 'rejected', reason: 'construction-null' };

      if (random() < SETUP_FRAMING_SHARE) {
        if (oFirstCount < O_FIRST_BANK_CAP && random() < O_REFILL_SHARE) {
          const carved = carveOGap(pocket.board, pocketFootprint(pocket));
          if (carved) {
            return {
              board: carved.board0,
              piece1: 'O',
              piece2: pocket.piece,
              familyEvidence: {
                framing: 'setup',
                maneuverPiece: pocket.piece,
                oFirst: true,
                possibleRecipes: candidateRecipes(
                  carved.board0,
                  'O',
                  pocket.piece,
                  carved.oPlacement,
                  {
                    p2: pocket.placement,
                  },
                ),
                likelyRecipe: recipeForLine(
                  carved.board0,
                  'O',
                  pocket.piece,
                  carved.oPlacement,
                  pocket.placement,
                ),
              },
            };
          }
        } else {
          const firstPiece =
            random() < O_SHARE && oFirstCount < O_FIRST_BANK_CAP
              ? ('O' as const)
              : choose(NON_O_PIECES, random);
          if (firstPiece !== pocket.piece) {
            return {
              board: pocket.board,
              piece1: firstPiece,
              piece2: pocket.piece,
              familyEvidence: {
                framing: 'setup',
                maneuverPiece: pocket.piece,
                oFirst: firstPiece === 'O',
                possibleRecipes: [],
                likelyRecipe: null,
              },
            };
          }
        }
      }

      if (pocket.piece === 'O' && oFirstCount >= O_FIRST_BANK_CAP) {
        return { kind: 'rejected', reason: 'o-first-cap' };
      }
      const piece2 = choose(PIECES, random);
      const after = applyRestingPlacement(pocket.board, pocket.piece, pocket.placement);
      const follow = presumedFollowUp(after, piece2);
      return {
        board: pocket.board,
        piece1: pocket.piece,
        piece2,
        preScreen: () =>
          maneuverSweepRejection(
            engine,
            pocket.board,
            pocket.piece,
            piece2,
            pocket.placement,
            BURIED_GENERATION_CONFIG.valuationTimeline,
          ),
        familyEvidence: {
          framing: 'first',
          maneuverPiece: pocket.piece,
          oFirst: pocket.piece === 'O',
          possibleRecipes: candidateRecipes(pocket.board, pocket.piece, piece2, pocket.placement),
          likelyRecipe: follow
            ? recipeForLine(pocket.board, pocket.piece, piece2, pocket.placement, follow)
            : null,
        },
      };
    },
    precheck(evidence) {
      if (evidence.oFirst && oFirstCount >= O_FIRST_BANK_CAP) return 'o-first-cap';
      return recipes.precheck(evidence);
    },
    toStoredPuzzle(puzzle) {
      return { ...puzzle, markers: ['buried'] };
    },
    acceptsStoredWinner(puzzle: NewPuzzle, evidence) {
      const tags = puzzle.tags ?? [];
      if (!tags.some((tag) => tag === 'tuck' || tag === 'spin' || tag === 'spintuck')) {
        return 'optimal-not-maneuver';
      }
      const ply = evidence.framing === 'setup' ? 'p2' : 'p1';
      if (evidence.maneuverPiece !== (ply === 'p1' ? puzzle.piece1 : puzzle.piece2)) {
        return 'maneuver-piece-mismatch';
      }
      return optimalPlyIsReachableKind(puzzle, ply, ['tuck', 'spin'])
        ? null
        : 'not-input-reachable';
    },
    claim(evidence) {
      if (evidence.oFirst) oFirstCount++;
      recipes.claim(evidence);
    },
    reset(bank, claimed) {
      oFirstCount = bank.familyState.buried.oFirst;
      recipes.reset(bank, claimed);
      for (const evidence of claimed) if (evidence.oFirst) oFirstCount++;
    },
  };
}
