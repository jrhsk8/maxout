/** Stops the bank from filling up with puzzles that have the same kind of answer. */

import { decodeBoard, isPiece } from '@trainer/core';
import type { NewPuzzle } from '@trainer/data';

import { DEFAULT_GENERATION_CONFIG } from './generate.js';
import { createRecipeIndex, isCappedRecipe, recipeForEntry } from './recipe.js';

/**
 * Leaves out puzzles whose kind of answer the bank already has enough of. Adds the ones it keeps to
 * `bankRecipes`, so the next batch counts them too.
 */
export function filterByRecipeCap(puzzles: NewPuzzle[], bankRecipes: string[]): NewPuzzle[] {
  const cap = DEFAULT_GENERATION_CONFIG.recipeCap;
  if (cap === null) return puzzles;
  const index = createRecipeIndex(bankRecipes);
  return puzzles.filter((puzzle) => {
    const best = puzzle.combos?.entries[0];
    if (!best || !isPiece(puzzle.piece1) || !isPiece(puzzle.piece2)) return true;
    const recipe = recipeForEntry(decodeBoard(puzzle.board), puzzle.piece1, puzzle.piece2, best);
    if (recipe === null) return true;
    if (isCappedRecipe(recipe) && index.count(recipe) >= cap) return false;
    index.add(recipe);
    bankRecipes.push(recipe);
    return true;
  });
}
