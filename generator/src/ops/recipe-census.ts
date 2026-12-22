/** Lists each kind of answer and how many puzzles share it. */

import { decodeBoard } from '@trainer/core';

import { asPiece, createOpsDataAccess, loadRepoEnv } from '../gen-harness.js';
import { DEFAULT_GENERATION_CONFIG } from '../pipeline/generate.js';
import { createRecipeIndex, isCappedRecipe, recipeForEntry } from '../pipeline/recipe.js';

async function main(): Promise<void> {
  loadRepoEnv();
  const { db } = createOpsDataAccess('prefer-service');
  const cap = DEFAULT_GENERATION_CONFIG.recipeCap;

  const rows = await db.scanPuzzles(['number', 'board', 'piece1', 'piece2', 'combos'], {
    active: true,
  });
  console.log(`scanned ${rows.length} active puzzles`);

  const index = createRecipeIndex();
  const numbersByRecipe = new Map<string, number[]>();
  const unclassifiable: number[] = [];
  for (const row of rows) {
    const rank1 = row.combos?.entries[0];
    const recipe = rank1
      ? recipeForEntry(
          decodeBoard(row.board),
          asPiece(row.piece1, `on puzzle with board ${row.board}`),
          asPiece(row.piece2, `on puzzle with board ${row.board}`),
          rank1,
        )
      : null;
    if (recipe === null) {
      unclassifiable.push(row.number ?? -1);
      continue;
    }
    index.add(recipe);
    const list = numbersByRecipe.get(recipe);
    if (list) list.push(row.number ?? -1);
    else numbersByRecipe.set(recipe, [row.number ?? -1]);
  }

  const census = [...index.census().entries()].sort((a, b) => b[1] - a[1]);
  console.log(`\n=== recipe census (${census.length} classes, cap ${cap ?? 'off'}) ===`);
  for (const [recipe, count] of census) {
    const marker = !isCappedRecipe(recipe)
      ? '  (uncapped: plain stacking)'
      : cap !== null && count >= cap
        ? '  << AT/OVER CAP'
        : '';
    console.log(`  ${String(count).padStart(4)}  ${recipe}${marker}`);
  }

  if (cap !== null) {
    const overCap = census.filter(([recipe, count]) => isCappedRecipe(recipe) && count > cap);
    console.log(`\nclasses over the cap (${overCap.length}):`);
    for (const [recipe, count] of overCap) {
      const numbers = (numbersByRecipe.get(recipe) ?? []).sort((a, b) => a - b);
      console.log(`  ${recipe}: ${count} puzzles`);
      for (let i = 0; i < numbers.length; i += 20)
        console.log('    ' + numbers.slice(i, i + 20).join(', '));
    }
  }

  if (unclassifiable.length > 0) {
    console.log(
      `\nunclassifiable rows (no combo table or unreconstructable rank-1): ${unclassifiable.length}`,
    );
    console.log('  ' + unclassifiable.sort((a, b) => a - b).join(', '));
  }
  console.log(`\nread-only census complete — no writes performed.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
