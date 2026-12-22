/** Small family-policy helpers shared by production puzzle constructors. */
import type { Grid } from '@trainer/core';

import { type RandomSource } from '../../banks/rand.js';
import { type GenerationConfig } from '../../pipeline/generate.js';
import { createRecipeAim, type RecipeAim } from '../../pipeline/recipe-aim.js';
import type { GenerationBankSnapshotPayload } from '../bank-snapshot.js';
import { generationIdentity } from '../identity.js';

export interface RecipeEvidence {
  possibleRecipes: string[];
  likelyRecipe: string | null;
}

export function isRecipeEvidence(value: unknown): value is RecipeEvidence {
  return (
    isObject(value) &&
    isStrings(value.possibleRecipes) &&
    (value.likelyRecipe === null || typeof value.likelyRecipe === 'string')
  );
}

export class FamilyRecipeState {
  private aim: RecipeAim;

  constructor(private readonly config: GenerationConfig) {
    this.aim = createRecipeAim([], config.recipeCap);
  }

  /** Rejects only when every plausible answer shape is already full. */
  precheck(evidence: RecipeEvidence): string | null {
    if (evidence.possibleRecipes.length === 0) return null;
    return evidence.possibleRecipes.some((recipe) => this.aim.hasRoom(recipe))
      ? null
      : 'recipe-full';
  }

  /** Reserves the likely shape after ordered admission. */
  claim(evidence: RecipeEvidence): void {
    if (evidence.likelyRecipe !== null) this.aim.claim(evidence.likelyRecipe);
  }

  reset(bank: GenerationBankSnapshotPayload, claimed: readonly RecipeEvidence[]): void {
    this.aim = createRecipeAim(bank.recipes, this.config.recipeCap);
    for (const evidence of claimed) this.claim(evidence);
  }
}

export function familyPolicyIdentity(
  name: string,
  config: GenerationConfig,
  policy: Record<string, unknown>,
): string {
  return generationIdentity({ version: 1, name, config, policy });
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isGrid(value: unknown): value is Grid {
  return (
    Array.isArray(value) &&
    value.length === 20 &&
    value.every(
      (row) =>
        Array.isArray(row) && row.length === 10 && row.every((cell) => cell === 0 || cell === 1),
    )
  );
}

export function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function choose<T>(items: readonly T[], random: RandomSource): T {
  return items[Math.floor(random() * items.length)]!;
}
