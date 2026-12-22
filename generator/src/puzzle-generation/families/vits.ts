/**
 * Upright longbars tucked into a covered pocket. BetaTetris is held to a looser bar here because
 * these don't clear a line.
 */

import {
  applyRestingPlacement,
  boardMetrics,
  cellCount,
  decodeBoard,
  enumerateResting,
  type Grid,
  lockAndClear,
  maneuver,
  ORIENTATIONS,
  type Piece,
  pieceCells,
  restingLineForEntry,
} from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { ROLL_SPEED_TIMELINE } from '../../pipeline/combo.js';
import { boardHamming } from '../../pipeline/dedup.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { candidateRecipes } from '../../pipeline/recipe-aim.js';
import { constructVitsBoard, presumedSetupDrop, WELL_COL } from '../../vits-board.js';
import type { GenerationFamily } from '../production-runtime.js';
import {
  choose,
  familyPolicyIdentity,
  FamilyRecipeState,
  isGrid,
  isObject,
  isRecipeEvidence,
  type RecipeEvidence,
} from './shared.js';

const BATCH_MIN_HAMMING = 8;
const VERTICAL_I = ORIENTATIONS.I.length - 1;
const SETUP_PIECES: readonly Piece[] = ['J', 'L', 'T'];

export interface VitsFamilyEvidence extends RecipeEvidence {
  board: Grid;
}

export const VITS_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: ROLL_SPEED_TIMELINE,
  maxHoles: 8,
  maxBumpiness: 60,
  varietyLane: { maxHoles: 8, maxBumpiness: 60, fraction: 1 },
  deeperConfirm: null,
};

export const VITS_FAMILY_POLICY_ID = familyPolicyIdentity('vits', VITS_GENERATION_CONFIG, {
  batchMinHamming: BATCH_MIN_HAMMING,
  consensusMaxRank: 3,
  setupPieces: SETUP_PIECES,
});

function tetrisReady(board: Grid): boolean {
  return enumerateResting(board, 'I')
    .filter((placement) => placement.rotation === VERTICAL_I)
    .some(
      (placement) =>
        (cellCount(board) + 4 - cellCount(applyRestingPlacement(board, 'I', placement))) / 10 === 4,
    );
}

function vitsWinner(puzzle: NewPuzzle): boolean {
  const entry = puzzle.combos?.entries[0];
  if (!entry) return false;
  const board = decodeBoard(puzzle.board);
  const line = restingLineForEntry(board, puzzle.piece1, puzzle.piece2, entry);
  if (!line || puzzle.piece1 !== 'I' || line.p1.rotation !== VERTICAL_I) return false;
  const afterI = lockAndClear(board, 'I', line.p1);
  const afterSetup = lockAndClear(afterI.board, puzzle.piece2, line.p2);
  return (
    afterI.cleared + afterSetup.cleared === 0 &&
    maneuver(board, 'I', line.p1) === 'tuck' &&
    boardMetrics(afterI.board).holes < boardMetrics(board).holes &&
    !tetrisReady(board) &&
    tetrisReady(afterI.board)
  );
}

export function createVitsFamily(): GenerationFamily<VitsFamilyEvidence> {
  const recipes = new FamilyRecipeState(VITS_GENERATION_CONFIG);
  let claimedBoards: Grid[] = [];
  return {
    name: 'vits',
    identity: VITS_FAMILY_POLICY_ID,
    config: VITS_GENERATION_CONFIG,
    consensus: { kind: 'relaxed-rank', maxRank: 3 },
    isEvidence(value): value is VitsFamilyEvidence {
      return isObject(value) && isGrid(value.board) && isRecipeEvidence(value);
    },
    construct({ random }) {
      const built = constructVitsBoard(random);
      if (!built) return { kind: 'rejected', reason: 'construction-null' };
      const setup = choose(SETUP_PIECES, random);
      const after = applyRestingPlacement(built.board, 'I', built.tuck);
      const follow = presumedSetupDrop(after, setup);
      return {
        board: built.board,
        piece1: 'I',
        piece2: setup,
        familyEvidence: {
          board: built.board,
          possibleRecipes: candidateRecipes(built.board, 'I', setup, built.tuck, {
            allowFollowUp: (placement) =>
              pieceCells(setup, placement.rotation, placement.row, placement.col).every(
                ([, col]) => col < WELL_COL,
              ),
          }),
          likelyRecipe: follow ? recipeForLine(built.board, 'I', setup, built.tuck, follow) : null,
        },
      };
    },
    precheck(evidence) {
      if (claimedBoards.some((board) => boardHamming(board, evidence.board) <= BATCH_MIN_HAMMING)) {
        return 'batch-near-duplicate';
      }
      return recipes.precheck(evidence);
    },
    acceptsStoredWinner: (puzzle) => (vitsWinner(puzzle) ? null : 'optimal-not-vits'),
    claim(evidence) {
      claimedBoards.push(evidence.board);
      recipes.claim(evidence);
    },
    reset(bank, claimed) {
      claimedBoards = claimed.map((evidence) => evidence.board);
      recipes.reset(bank, claimed);
    },
  };
}
