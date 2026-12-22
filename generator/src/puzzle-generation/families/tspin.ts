/** T-spins. */

import type { NewPuzzle } from '@trainer/data';

import { constructTSpinDouble, coreVerify } from '../../banks/spin-seed-gen.js';
import { DAS_SPEED_TIMELINE } from '../../pipeline/combo.js';
import { DEFAULT_GENERATION_CONFIG, type GenerationConfig } from '../../pipeline/generate.js';
import { recipeForLine } from '../../pipeline/recipe.js';
import { createRecipeAim, type RecipeAim } from '../../pipeline/recipe-aim.js';
import { generationIdentity } from '../identity.js';
import type { GenerationFamily } from '../production-runtime.js';

const PER_COLUMN_CAP = 4;

export interface TSpinFamilyEvidence {
  slotCol: number;
  recipe: string;
}

export const TSPIN_GENERATION_CONFIG: GenerationConfig = {
  ...DEFAULT_GENERATION_CONFIG,
  valuationTimeline: DAS_SPEED_TIMELINE,
  maxHoles: 2,
  maxBumpiness: 20,
  varietyLane: { maxHoles: 2, maxBumpiness: 26, fraction: 1 },
};

export const TSPIN_FAMILY_POLICY_ID = generationIdentity({
  version: 1,
  perColumnCap: PER_COLUMN_CAP,
  config: TSPIN_GENERATION_CONFIG,
});

export function createTSpinFamily(): GenerationFamily<TSpinFamilyEvidence> {
  let perColumn = new Map<number, number>();
  let aim: RecipeAim = createRecipeAim([], TSPIN_GENERATION_CONFIG.recipeCap);
  return {
    name: 'tspin',
    identity: TSPIN_FAMILY_POLICY_ID,
    config: TSPIN_GENERATION_CONFIG,
    consensus: { kind: 'strict' },
    isEvidence(value): value is TSpinFamilyEvidence {
      return (
        value !== null &&
        typeof value === 'object' &&
        'slotCol' in value &&
        typeof value.slotCol === 'number' &&
        'recipe' in value &&
        typeof value.recipe === 'string'
      );
    },
    construct({ random }) {
      const construction = constructTSpinDouble({ random });
      if (!construction) return { kind: 'rejected', reason: 'construction-null' };
      const verified = coreVerify(construction);
      if (!verified) return { kind: 'rejected', reason: 'core-invalid' };
      return {
        board: verified.board,
        piece1: verified.piece1,
        piece2: verified.piece2,
        familyEvidence: {
          slotCol: verified.slotCol,
          recipe: recipeForLine(
            verified.board,
            verified.piece1,
            verified.piece2,
            verified.p1,
            verified.p2,
          ),
        },
      };
    },
    precheck(evidence) {
      if ((perColumn.get(evidence.slotCol) ?? 0) >= PER_COLUMN_CAP) return 'column-full';
      return aim.hasRoom(evidence.recipe) ? null : 'recipe-full';
    },
    acceptsStoredWinner(puzzle: NewPuzzle) {
      return (puzzle.tags ?? []).includes('spin') ? null : 'optimal-not-spin';
    },
    claim(evidence) {
      perColumn.set(evidence.slotCol, (perColumn.get(evidence.slotCol) ?? 0) + 1);
      aim.claim(evidence.recipe);
    },
    reset(bank, claimed) {
      perColumn = new Map();
      aim = createRecipeAim(bank.recipes, TSPIN_GENERATION_CONFIG.recipeCap);
      for (const evidence of claimed) {
        perColumn.set(evidence.slotCol, (perColumn.get(evidence.slotCol) ?? 0) + 1);
        aim.claim(evidence.recipe);
      }
    },
  };
}
