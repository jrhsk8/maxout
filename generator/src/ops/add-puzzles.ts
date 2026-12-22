/**
 * Adds a batch to the site after someone has looked at the preview.
 *
 *   npx tsx generator/src/ops/add-puzzles.ts --from <preview.json> [--skip 3,7] [--apply]
 *
 * `--skip` leaves out the bad ones, by their number on the preview page. Nothing is saved
 * without `--apply`.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { decodeBoard, PUZZLE_RATING_MODEL_VERSION } from '@trainer/core';
import type { DataAccess, NewPuzzle } from '@trainer/data';

import { asPiece, createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';
import { answerSeat } from '../pipeline/consensus.js';
import { isNearDuplicate, seatDupKey } from '../pipeline/dedup.js';
import { DEFAULT_GENERATION_CONFIG } from '../pipeline/generate.js';
import { filterByRecipeCap } from '../pipeline/recipe-cap.js';
import {
  type GenerationBankSnapshotPayload,
  loadGenerationBankSnapshot,
} from '../puzzle-generation/bank-snapshot.js';
import { PUZZLE_DIFFICULTY_PRIOR } from '../puzzle-rating-prior.js';

export interface Batch {
  adding: NewPuzzle[];
  leftOut: { number: number; why: string }[];
}

export function pickPuzzles(
  preview: readonly NewPuzzle[],
  bank: GenerationBankSnapshotPayload,
  skip: readonly number[] = [],
): Batch {
  const keys = [...bank.keys];
  const recipes = [...bank.recipes];
  const adding: NewPuzzle[] = [];
  const leftOut: Batch['leftOut'] = [];
  for (const [index, puzzle] of preview.entries()) {
    const number = index + 1;
    const leave = (why: string) => leftOut.push({ number, why });
    if (skip.includes(number)) {
      leave('skipped');
      continue;
    }
    // One puzzle without these stops everyone from getting puzzles at all.
    if (
      puzzle.difficulty?.modelVersion !== PUZZLE_RATING_MODEL_VERSION ||
      puzzle.difficulty.priorVersion !== PUZZLE_DIFFICULTY_PRIOR.version
    ) {
      leave('made with old rating settings');
      continue;
    }
    const [piece1, piece2] = [asPiece(puzzle.piece1), asPiece(puzzle.piece2)];
    const seat = answerSeat({ ...puzzle, piece1, piece2 });
    const key = seatDupKey(decodeBoard(puzzle.board), piece1, piece2, seat);
    if (isNearDuplicate(key, keys, DEFAULT_GENERATION_CONFIG.dedupMaxHamming)) {
      leave('too close to one we have');
      continue;
    }
    if (filterByRecipeCap([puzzle], recipes).length === 0) {
      leave('enough puzzles have this kind of answer');
      continue;
    }
    keys.push(key);
    adding.push(puzzle);
  }
  return { adding, leftOut };
}

export async function addPuzzles(
  db: Pick<DataAccess, 'scanPuzzles' | 'insertPuzzles'>,
  preview: readonly NewPuzzle[],
  options: { skip?: readonly number[]; apply: boolean },
): Promise<Batch & { numbers: (number | null)[] }> {
  const bank = await loadGenerationBankSnapshot(db);
  const batch = pickPuzzles(preview, bank.payload as GenerationBankSnapshotPayload, options.skip);
  const saved =
    options.apply && batch.adding.length > 0 ? await db.insertPuzzles(batch.adding) : [];
  return { ...batch, numbers: saved.map((puzzle) => puzzle.number) };
}

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    from: { type: 'string' },
    skip: { type: 'string', default: '' },
    apply: { type: 'boolean' },
  });
  if (!cli.from) throw new Error('--from <preview.json> is required');
  const skip = cli.skip.split(',').filter(Boolean).map(Number);
  if (skip.some((n) => !Number.isInteger(n))) throw new Error(`can't read --skip ${cli.skip}`);

  const preview = JSON.parse(readFileSync(cli.from, 'utf8')) as NewPuzzle[];
  loadRepoEnv();
  const { db } = createOpsDataAccess('service');
  const { adding, leftOut, numbers } = await addPuzzles(db, preview, { skip, apply: cli.apply });
  for (const { number, why } of leftOut) console.log(`left out ${number}: ${why}`);
  if (cli.apply) console.log(`added ${numbers.length}: ${numbers.map((n) => `#${n}`).join(', ')}`);
  else console.log(`would add ${adding.length} of ${preview.length}. Run it with --apply to save.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
