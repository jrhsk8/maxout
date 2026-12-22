/** Checks the recipe classifier and the per-recipe cap. */
import { describe, expect, it } from 'vitest';

import {
  applyPlacement,
  comboOutcomeKey,
  emptyBoard,
  emptyColorGrid,
  type Grid,
} from '@trainer/core';
import type { NewPuzzle, Puzzle } from '@trainer/data';

import type { EngineMove, MoveQuery, RateMoveResult } from '../engine/client.js';
import type { BoardSource, Candidate } from '../selfplay/board-source.js';
import { generateBank, type GeneratorEngine } from './generate.js';
import { createRecipeIndex, isCappedRecipe, recipeForEntry, recipeForLine } from './recipe.js';

// --- Boards with known answer shapes ---

/** A 9-wide floor `rows` tall: flat clean stacking with no full row and no well. */
function floor9(rows: number): Grid {
  const board = emptyBoard();
  for (let r = 20 - rows; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

/**
 * `floor9` of 2 plus a 2x2 bump at `col`..`col+1`: same answer shape, a far-past-Hamming different
 * board.
 */
function bumpedFloor(col: number): Grid {
  const board = floor9(2);
  for (let r = 16; r < 18; r++) for (let c = col; c < col + 2; c++) board[r][c] = 1;
  return board;
}

/** A canon right well: columns 0-8 filled four rows deep, column 9 open. */
function wellBoard(): Grid {
  const board = emptyBoard();
  for (let r = 16; r < 20; r++) for (let c = 0; c < 9; c++) board[r][c] = 1;
  return board;
}

function digBoard(): Grid {
  const board = emptyBoard();
  for (const c of [0, 1, 2, 3, 6, 7, 8, 9]) board[19][c] = 1;
  for (let r = 16; r < 19; r++) for (const c of [0, 1, 2, 3, 6, 7, 8]) board[r][c] = 1;
  return board;
}

/** `digBoard` with columns 0-2 raised to the given heights. */
function digVariant(heights: [number, number, number]): Grid {
  const board = digBoard();
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 20; r++) board[r][c] = r >= 20 - heights[c] ? 1 : 0;
  }
  return board;
}

function flatClearBoard(): Grid {
  const board = emptyBoard();
  for (const c of [0, 1, 2, 3, 6, 7, 8, 9]) board[19][c] = 1;
  return board;
}

/** A roofed side pocket an O must tuck into. */
function tuckBoard(): Grid {
  const board = emptyBoard();
  for (let r = 16; r < 20; r++) board[r][0] = 1;
  board[16][1] = 1;
  board[16][2] = 1;
  for (let c = 1; c < 9; c++) board[19][c] = 1;
  return board;
}

describe('recipeForLine', () => {
  it('classifies plain clean stacking: hard drops, flat seat, no well', () => {
    const recipe = recipeForLine(
      floor9(2),
      'O',
      'O',
      { rotation: 0, row: 16, col: 0 },
      { rotation: 0, row: 16, col: 2 },
    );
    expect(recipe).toBe('hard-drop+hard-drop|span2-depth0-open|no-well');
  });

  it('gives the same class to the same answer shape on a different board', () => {
    const flat = recipeForLine(
      floor9(2),
      'O',
      'O',
      { rotation: 0, row: 16, col: 0 },
      { rotation: 0, row: 16, col: 2 },
    );
    const bumped = recipeForLine(
      bumpedFloor(4),
      'O',
      'O',
      { rotation: 0, row: 16, col: 0 },
      { rotation: 0, row: 16, col: 2 },
    );
    expect(bumped).toBe(flat);
  });

  it('classifies a roofed tuck pocket', () => {
    const recipe = recipeForLine(
      tuckBoard(),
      'O',
      'O',
      // The O slides left under the roof into columns 1-2, rows 17-18.
      { rotation: 0, row: 17, col: 1 },
      { rotation: 0, row: 17, col: 5 },
    );
    expect(recipe).toBe('tuck+hard-drop|span2-depth1-roofed|no-well');
  });

  it('reads keeps-well when the line neither touches nor clears beside the well', () => {
    const recipe = recipeForLine(
      wellBoard(),
      'O',
      'O',
      { rotation: 0, row: 14, col: 0 },
      { rotation: 0, row: 14, col: 2 },
    );
    expect(recipe).toBe('hard-drop+hard-drop|span2-depth0-open|keeps-well');
  });

  it('reads fills-well when a piece lands in the well column', () => {
    const recipe = recipeForLine(
      digBoard(),
      'I',
      'O',
      // Vertical I onto the row-19 cell in the well column.
      { rotation: 1, row: 15, col: 9 },
      { rotation: 0, row: 18, col: 4 },
    );
    expect(recipe).toContain('|fills-well');
  });

  it('reads digs-beside when the line clears without touching the well column', () => {
    const recipe = recipeForLine(
      digBoard(),
      'O',
      'O',
      // O into the row-19 gap: completes the row, well column untouched.
      { rotation: 0, row: 18, col: 4 },
      { rotation: 0, row: 17, col: 4 },
    );
    expect(recipe).toBe('hard-drop+hard-drop|span2-depth2-open|digs-beside');
  });

  it('reads clears (not no-well) when a well-less line clears', () => {
    const recipe = recipeForLine(
      flatClearBoard(),
      'O',
      'O',
      { rotation: 0, row: 18, col: 4 },
      // Ply 2 rests on the ply-1 cells that survived the clear.
      { rotation: 0, row: 17, col: 4 },
    );
    expect(recipe).toBe('hard-drop+hard-drop|span2-depth0-open|clears');
  });
});

describe('isCappedRecipe', () => {
  it('caps every distinctive shape and exempts plain no-clear stacking', () => {
    expect(isCappedRecipe('hard-drop+hard-drop|span2-depth0-open|no-well')).toBe(false);
    expect(isCappedRecipe('hard-drop+hard-drop|span2-depth0-open|keeps-well')).toBe(false);
    expect(isCappedRecipe('hard-drop+hard-drop|span2-depth2-open|digs-beside')).toBe(true);
    expect(isCappedRecipe('hard-drop+hard-drop|span2-depth0-open|clears')).toBe(true);
    expect(isCappedRecipe('hard-drop+hard-drop|span1-depth1-open|fills-well')).toBe(true);
    expect(isCappedRecipe('tuck+hard-drop|span2-depth1-roofed|no-well')).toBe(true);
    expect(isCappedRecipe('hard-drop+spin|span3-depth3plus-roofed|no-well')).toBe(true);
  });
});

describe('recipeForEntry', () => {
  it('classifies a stored rank-1 entry identically to its resting line', () => {
    const board = wellBoard();
    const key = comboOutcomeKey(board, 'O', 'O', [
      { rotation: 0, col: 0 },
      { rotation: 0, col: 2 },
    ]);
    const fromEntry = recipeForEntry(board, 'O', 'O', {
      rot1: 0,
      col1: 0,
      rot2: 0,
      col2: 2,
      score: 100,
      boardKey: key,
    });
    expect(fromEntry).toBe('hard-drop+hard-drop|span2-depth0-open|keeps-well');
  });
});

describe('createRecipeIndex', () => {
  it('counts seeded and added recipes and exposes the census', () => {
    const index = createRecipeIndex(['a', 'a', 'b']);
    expect(index.count('a')).toBe(2);
    index.add('a');
    index.add('c');
    expect(index.count('a')).toBe(3);
    expect(index.count('missing')).toBe(0);
    expect([...index.census().entries()].sort()).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 1],
    ]);
  });
});

// --- generateBank cap enforcement (deterministic doubles, no engine) ---

class FixedSource implements BoardSource {
  private i = 0;
  constructor(private readonly candidates: Candidate[]) {}
  async next(): Promise<Candidate | null> {
    return this.i < this.candidates.length ? this.candidates[this.i++] : null;
  }
}

function clearEngine(): GeneratorEngine {
  return {
    async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
      return {
        rotation: 0,
        x: 0,
        y: 0,
        board: applyPlacement(query.board, query.currentPiece, { rotation: 0, col: 0 }),
        totalValue: 100,
      };
    },
    async rateMove(_query: MoveQuery, after: Grid): Promise<RateMoveResult> {
      let cells = 0;
      for (let r = 0; r < after.length; r++)
        for (let c = 0; c < after[r].length; c++) if (after[r][c]) cells++;
      return { playerValue: -cells, bestValue: 0 };
    },
  };
}

function recordingDb() {
  const stored: NewPuzzle[] = [];
  const db = {
    async insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
      stored.push(...puzzles);
      return puzzles.map((p, i) => ({
        id: `id-${i}`,
        number: i + 1,
        ...p,
        glicko: { rating: p.glicko?.rating ?? 1500, deviation: 350, volatility: 0.06 },
        colors: p.colors ?? '',
        combos: p.combos ?? { entries: [], total: 0 },
        tags: p.tags ?? [],
        markers: p.markers ?? [],
        acceptCount: p.acceptCount ?? null,
        margin: p.margin ?? null,
      }));
    },
  };
  return { db, stored };
}

function candidateOn(board: Grid): Candidate {
  return {
    board,
    colors: emptyColorGrid(),
    currentPiece: 'O',
    nextPiece: 'O',
    level: 18,
    lines: 0,
  };
}

const DIG_FAMILY = [digVariant([5, 4, 4]), digVariant([5, 5, 5]), digVariant([3, 4, 4])];

describe('generateBank per-recipe cap', () => {
  it('stops a family at the cap: same-recipe survivors past it are rejected', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource(DIG_FAMILY.map(candidateOn)),
        engine: clearEngine(),
        db,
      },
      { targetCount: 3, maxCandidates: 10, config: { recipeCap: 2, dedupMaxHamming: 0 } },
    );

    expect(stored).toHaveLength(2);
    const capRejections = Object.entries(result.rejections).filter(([k]) =>
      k.startsWith('recipe-full:'),
    );
    expect(capRejections).toHaveLength(1);
    expect(capRejections[0][1]).toBe(1);
  });

  it('counts the existing bank: a recipe already at the cap admits nothing', async () => {
    const learn = await generateBank(
      {
        source: new FixedSource(DIG_FAMILY.slice(0, 2).map(candidateOn)),
        engine: clearEngine(),
        db: recordingDb().db,
      },
      { targetCount: 2, maxCandidates: 10, config: { recipeCap: 1, dedupMaxHamming: 0 } },
    );
    const learned = Object.keys(learn.rejections).find((k) => k.startsWith('recipe-full:'));
    expect(learned).toBeDefined();
    const recipe = learned!.slice('recipe-full:'.length);
    expect(isCappedRecipe(recipe)).toBe(true);

    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([candidateOn(DIG_FAMILY[0])]),
        engine: clearEngine(),
        db,
        existingRecipes: [recipe],
      },
      { targetCount: 1, maxCandidates: 10, config: { recipeCap: 1, dedupMaxHamming: 0 } },
    );

    expect(stored).toHaveLength(0);
    expect(result.rejections[`recipe-full:${recipe}`]).toBe(1);
  });

  it('never caps plain no-clear stacking: the exempt family all admits', async () => {
    const { db, stored } = recordingDb();
    const result = await generateBank(
      {
        source: new FixedSource([floor9(2), floor9(4), floor9(6)].map(candidateOn)),
        engine: clearEngine(),
        db,
      },
      { targetCount: 3, maxCandidates: 10, config: { recipeCap: 1, dedupMaxHamming: 0 } },
    );
    expect(stored).toHaveLength(3);
    expect(Object.keys(result.rejections).some((k) => k.startsWith('recipe-full:'))).toBe(false);
  });

  it('recipeCap null disables the cap', async () => {
    const { db, stored } = recordingDb();
    await generateBank(
      {
        source: new FixedSource(DIG_FAMILY.map(candidateOn)),
        engine: clearEngine(),
        db,
      },
      { targetCount: 3, maxCandidates: 10, config: { recipeCap: null, dedupMaxHamming: 0 } },
    );
    expect(stored).toHaveLength(3);
  });
});
