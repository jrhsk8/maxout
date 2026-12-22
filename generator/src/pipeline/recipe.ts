/**
 * Sorts puzzles by the kind of answer they have. Two of the same kind feel like the same puzzle on
 * different boards.
 */

import {
  COLS,
  columnHeights,
  type ComboEntry,
  type Grid,
  isSpintuck,
  maneuver,
  type Piece,
  pieceCells,
  replayLine,
  restingLineForEntry,
  type RestingPlacement,
  ROWS,
  wellColumns,
} from '@trainer/core';

export type PlyKind = 'hard-drop' | 'tuck' | 'spintuck' | 'spin';

/** It's a spintuck if you can only get there at 19 speed by rotating at the last second. */
function plyKind(grid: Grid, piece: Piece, p: RestingPlacement): PlyKind {
  const kind = maneuver(grid, piece, p);
  if (kind === 'tuck' && isSpintuck(grid, piece, p)) return 'spintuck';
  return kind;
}

/** One ply's pocket geometry: where the piece seats relative to the stack. */
interface PocketGeometry {
  /** Distinct columns the resting piece occupies (1-4). */
  span: number;
  depth: number;
  roofed: boolean;
}

function pocketGeometry(grid: Grid, piece: Piece, p: RestingPlacement): PocketGeometry {
  const cells = pieceCells(piece, p.rotation, p.row, p.col);
  const cols = cells.map(([, c]) => c);
  const minCol = Math.min(...cols);
  const maxCol = Math.max(...cols);
  const span = new Set(cols).size;
  const roofed = cells.some(([r, c]) => {
    for (let above = r - 1; above >= 0; above--) if (grid[above][c]) return true;
    return false;
  });
  // Compared to the taller side, because that's what makes it feel deep.
  const heights = columnHeights(grid);
  const adjacentTops: number[] = [];
  if (minCol > 0) adjacentTops.push(ROWS - heights[minCol - 1]);
  if (maxCol < COLS - 1) adjacentTops.push(ROWS - heights[maxCol + 1]);
  const pieceTop = Math.min(...cells.map(([r]) => r));
  const depth = adjacentTops.length === 0 ? 0 : Math.max(0, pieceTop - Math.min(...adjacentTops));
  return { span, depth, roofed };
}

type WellRelation = 'keeps-well' | 'fills-well' | 'digs-beside' | 'clears' | 'no-well';

export function recipeForLine(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  p1: RestingPlacement,
  p2: RestingPlacement,
): string {
  const { board1, cleared1, cleared2 } = replayLine(board0, piece1, piece2, p1, p2);
  const kind1 = plyKind(board0, piece1, p1);
  const kind2 = plyKind(board1, piece2, p2);
  const pocket1 = pocketGeometry(board0, piece1, p1);
  const pocket2 = pocketGeometry(board1, piece2, p2);
  const pocket =
    kind1 !== 'hard-drop'
      ? pocket1
      : kind2 !== 'hard-drop'
        ? pocket2
        : pocket2.depth > pocket1.depth
          ? pocket2
          : pocket1;
  const depthLabel = pocket.depth >= 3 ? '3plus' : String(pocket.depth);

  const wells = wellColumns(board0);
  let well: WellRelation;
  if (wells.length === 0) {
    well = cleared1 + cleared2 > 0 ? 'clears' : 'no-well';
  } else {
    const wellSet = new Set(wells);
    // Clearing a row doesn't move columns, so this works after the first piece clears.
    const landsInWell = [
      ...pieceCells(piece1, p1.rotation, p1.row, p1.col),
      ...pieceCells(piece2, p2.rotation, p2.row, p2.col),
    ].some(([, c]) => wellSet.has(c));
    well = landsInWell ? 'fills-well' : cleared1 + cleared2 > 0 ? 'digs-beside' : 'keeps-well';
  }

  return `${kind1}+${kind2}|span${pocket.span}-depth${depthLabel}-${pocket.roofed ? 'roofed' : 'open'}|${well}`;
}

export function isCappedRecipe(recipe: string): boolean {
  if (!recipe.startsWith('hard-drop+hard-drop|')) return true;
  return !(recipe.endsWith('|no-well') || recipe.endsWith('|keeps-well'));
}

export function recipeForEntry(
  board0: Grid,
  piece1: Piece,
  piece2: Piece,
  entry: ComboEntry,
): string | null {
  const line = restingLineForEntry(board0, piece1, piece2, entry);
  if (!line) return null;
  return recipeForLine(board0, piece1, piece2, line.p1, line.p2);
}

export interface RecipeIndex {
  count(recipe: string): number;
  add(recipe: string): void;
  census(): ReadonlyMap<string, number>;
}

export function createRecipeIndex(seed: Iterable<string> = []): RecipeIndex {
  const counts = new Map<string, number>();
  const add = (recipe: string): void => {
    counts.set(recipe, (counts.get(recipe) ?? 0) + 1);
  };
  for (const recipe of seed) add(recipe);
  return { add, count: (recipe) => counts.get(recipe) ?? 0, census: () => counts };
}
