/** J and L spins that clear lines. */

import { isPiece, isPuzzleTag, type Piece, type PuzzleTag } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { constructForcedSpin } from '../../forced-spin.js';
import { DAS_SPEED_TIMELINE, optimalPlyIsReachableKind } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { candidateRecipes } from '../../pipeline/recipe-aim.js';
import type { GenerationFamily } from '../production-runtime.js';
import {
  familyPolicyIdentity,
  FamilyRecipeState,
  isObject,
  isRecipeEvidence,
  type RecipeEvidence,
} from './shared.js';

const SPIN_PIECES: readonly Piece[] = ['J', 'L'];
const PER_COLUMN_CAP = 8;

export interface ForcedSpinFamilyEvidence extends RecipeEvidence {
  framing: 'spin-first' | 'spin-second';
  spinPiece: Piece;
  tag: PuzzleTag;
  slotCol: number;
}

export const FORCED_SPIN_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 2,
  maxBumpiness: 20,
  varietyLane: { maxHoles: 2, maxBumpiness: 26, fraction: 1 },
};

export const FORCED_SPIN_FAMILY_POLICY_ID = familyPolicyIdentity(
  'forcedspin',
  FORCED_SPIN_GENERATION_CONFIG,
  { pieces: SPIN_PIECES, perColumnCap: PER_COLUMN_CAP },
);

function columnKey(evidence: ForcedSpinFamilyEvidence): string {
  return `${evidence.spinPiece}:${evidence.slotCol}`;
}

export function createForcedSpinFamily(): GenerationFamily<ForcedSpinFamilyEvidence> {
  const recipes = new FamilyRecipeState(FORCED_SPIN_GENERATION_CONFIG);
  let perColumn = new Map<string, number>();
  return {
    name: 'forcedspin',
    identity: FORCED_SPIN_FAMILY_POLICY_ID,
    config: FORCED_SPIN_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is ForcedSpinFamilyEvidence {
      return (
        isObject(value) &&
        ['spin-first', 'spin-second'].includes(String(value.framing)) &&
        isPiece(value.spinPiece) &&
        isPuzzleTag(value.tag) &&
        Number.isSafeInteger(value.slotCol) &&
        isRecipeEvidence(value)
      );
    },
    construct({ index, random }) {
      const spin = constructForcedSpin(SPIN_PIECES[index % SPIN_PIECES.length]!, { random });
      if (!spin) return { kind: 'rejected', reason: 'construction-null' };
      return {
        board: spin.board,
        piece1: spin.piece1,
        piece2: spin.piece2,
        familyEvidence: {
          framing: spin.framing,
          spinPiece: spin.spinPiece,
          tag: spin.tag,
          slotCol: spin.slotCol,
          possibleRecipes: candidateRecipes(spin.board, spin.piece1, spin.piece2, spin.p1, {
            p2: spin.framing === 'spin-second' ? spin.p2 : undefined,
          }),
          likelyRecipe: recipeForLine(spin.board, spin.piece1, spin.piece2, spin.p1, spin.p2),
        },
      };
    },
    precheck(evidence) {
      if ((perColumn.get(columnKey(evidence)) ?? 0) >= PER_COLUMN_CAP) return 'column-full';
      return recipes.precheck(evidence);
    },
    acceptsStoredWinner(puzzle: NewPuzzle, evidence) {
      if (!(puzzle.tags ?? []).includes(evidence.tag)) return 'optimal-not-this-spin';
      const ply = evidence.framing === 'spin-first' ? 'p1' : 'p2';
      if (evidence.spinPiece !== (ply === 'p1' ? puzzle.piece1 : puzzle.piece2)) {
        return 'spin-piece-mismatch';
      }
      return optimalPlyIsReachableKind(puzzle, ply, ['spin']) ? null : 'not-input-reachable';
    },
    claim(evidence) {
      perColumn.set(columnKey(evidence), (perColumn.get(columnKey(evidence)) ?? 0) + 1);
      recipes.claim(evidence);
    },
    reset(bank, claimed) {
      perColumn = new Map();
      recipes.reset(bank, claimed);
      for (const evidence of claimed) {
        perColumn.set(columnKey(evidence), (perColumn.get(columnKey(evidence)) ?? 0) + 1);
      }
    },
  };
}
