/** Loads the bank once at the start of a run, so it can't change partway through. */

import { decodeBoard, isPiece } from '@trainer/core';
import type { DataAccess } from '@trainer/data';

import { asPiece } from '../gen-harness.js';
import { answerSeat } from '../pipeline/consensus.js';
import type { BankKey } from '../pipeline/dedup.js';
import { recipeForEntry } from '../pipeline/recipe.js';
import { generationIdentity } from './identity.js';
import type { GenerationBankSnapshot } from './model.js';

type GenerationBankDb = Pick<DataAccess, 'scanPuzzles'>;

export interface GenerationBankSnapshotPayload {
  schemaVersion: 1;
  keys: BankKey[];
  recipes: string[];
  familyState: {
    buried: { oFirst: number };
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isBankKey(value: unknown): value is BankKey {
  return (
    isObject(value) &&
    isPiece(value.piece1) &&
    isPiece(value.piece2) &&
    Array.isArray(value.board) &&
    value.board.length === 20 &&
    value.board.every(
      (row) =>
        Array.isArray(row) && row.length === 10 && row.every((cell) => cell === 0 || cell === 1),
    ) &&
    (value.seatPiece === undefined || isPiece(value.seatPiece)) &&
    (value.seat === undefined ||
      (Array.isArray(value.seat) &&
        value.seat.every(
          (cell) =>
            Array.isArray(cell) &&
            cell.length === 2 &&
            Number.isInteger(cell[0]) &&
            cell[0] >= 0 &&
            cell[0] < 20 &&
            Number.isInteger(cell[1]) &&
            cell[1] >= 0 &&
            cell[1] < 10,
        )))
  );
}

export function isGenerationBankSnapshotPayload(
  value: unknown,
): value is GenerationBankSnapshotPayload {
  return (
    isObject(value) &&
    value.schemaVersion === 1 &&
    Array.isArray(value.keys) &&
    value.keys.every(isBankKey) &&
    Array.isArray(value.recipes) &&
    value.recipes.every((recipe) => typeof recipe === 'string') &&
    isObject(value.familyState) &&
    isObject(value.familyState.buried) &&
    Number.isSafeInteger(value.familyState.buried.oFirst) &&
    Number(value.familyState.buried.oFirst) >= 0
  );
}

export async function loadGenerationBankSnapshot(
  db: GenerationBankDb,
): Promise<GenerationBankSnapshot> {
  const rows = await db.scanPuzzles(
    ['board', 'piece1', 'piece2', 'optimal_line', 'combos', 'markers'],
    { active: true },
  );
  const keys: BankKey[] = [];
  const recipes: string[] = [];
  let buriedOFirst = 0;
  for (const row of rows) {
    const piece1 = asPiece(row.piece1, `on puzzle with board ${row.board}`);
    const piece2 = asPiece(row.piece2, `on puzzle with board ${row.board}`);
    const board = decodeBoard(row.board);
    if (piece1 === 'O' && (row.markers ?? []).includes('buried')) buriedOFirst++;
    const seat = answerSeat({
      board: row.board,
      piece1,
      piece2,
      optimalLine: row.optimal_line,
      combos: row.combos,
    });
    keys.push({ board, piece1, piece2, seat: seat?.cells, seatPiece: seat?.piece });
    const rank1 = row.combos?.entries[0];
    if (rank1) {
      const recipe = recipeForEntry(board, piece1, piece2, rank1);
      if (recipe !== null) recipes.push(recipe);
    }
  }
  keys.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  recipes.sort();
  const payload: GenerationBankSnapshotPayload = {
    schemaVersion: 1,
    keys,
    recipes,
    familyState: { buried: { oFirst: buriedOFirst } },
  };
  return { identity: generationIdentity(payload), payload };
}
