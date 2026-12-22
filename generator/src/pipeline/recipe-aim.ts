/** Checks if the bank wants another answer like this one before spending time on the engine. */

import {
  applyRestingPlacement,
  boardMetrics,
  enumerateResting,
  type Grid,
  maneuver,
  type Piece,
  type RestingPlacement,
} from '@trainer/core';

import { createRecipeIndex, isCappedRecipe, recipeForLine } from './recipe.js';

/** How many more of each kind of answer we want. */
export interface RecipeAim {
  /** Infinity for plain clean stacking. */
  headroom(recipe: string): number;
  hasRoom(recipe: string): boolean;
  /** So one run doesn't make twenty of the same thing. */
  claim(recipe: string): void;
}

export function createRecipeAim(recipes: readonly string[], cap: number | null): RecipeAim {
  const index = createRecipeIndex();
  const claimed = new Map<string, number>();
  let cursor = 0;

  const sync = (): void => {
    for (; cursor < recipes.length; cursor++) {
      const recipe = recipes[cursor];
      index.add(recipe);
      const outstanding = claimed.get(recipe) ?? 0;
      if (outstanding > 0) claimed.set(recipe, outstanding - 1);
    }
  };

  const used = (recipe: string): number => {
    sync();
    return index.count(recipe) + (claimed.get(recipe) ?? 0);
  };

  return {
    headroom: (recipe) =>
      cap === null || !isCappedRecipe(recipe) ? Infinity : Math.max(0, cap - used(recipe)),
    hasRoom: (recipe) => cap === null || !isCappedRecipe(recipe) || used(recipe) < cap,
    claim: (recipe) => {
      sync();
      claimed.set(recipe, (claimed.get(recipe) ?? 0) + 1);
    },
  };
}

export function candidateRecipes(
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: RestingPlacement,
  opts: { p2?: RestingPlacement; allowFollowUp?: (p: RestingPlacement) => boolean } = {},
): string[] {
  if (opts.p2) return [recipeForLine(board, piece1, piece2, p1, opts.p2)];
  const after = applyRestingPlacement(board, piece1, p1);
  const recipes = new Set<string>();
  for (const p2 of enumerateResting(after, piece2)) {
    if (maneuver(after, piece2, p2) !== 'hard-drop') continue;
    if (opts.allowFollowUp && !opts.allowFollowUp(p2)) continue;
    recipes.add(recipeForLine(board, piece1, piece2, p1, p2));
  }
  return [...recipes];
}

export function presumedFollowUp(board: Grid, piece: Piece): RestingPlacement | null {
  let best: RestingPlacement | null = null;
  let bestScore = Infinity;
  for (const placement of enumerateResting(board, piece)) {
    if (maneuver(board, piece, placement) !== 'hard-drop') continue;
    const after = applyRestingPlacement(board, piece, placement);
    const metrics = boardMetrics(after);
    // Holes first, then height, then how bumpy it is.
    const score = metrics.holes * 100 + metrics.maxHeight * 3 + metrics.bumpiness;
    if (score < bestScore) {
      bestScore = score;
      best = placement;
    }
  }
  return best;
}
