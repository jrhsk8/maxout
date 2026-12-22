/** Adds a batch to a made-up bank and checks what goes in. */

import { beforeAll, describe, expect, it } from 'vitest';

import type { NewPuzzle, Puzzle } from '@trainer/data';

import { stampPuzzle } from '../pipeline/test-support.js';
import { buildSampleBank } from '../sample-bank/sample-bank.js';
import { addPuzzles } from './add-puzzles.js';

let made: NewPuzzle[];

beforeAll(async () => {
  made = await buildSampleBank(4, 11);
}, 60_000);

function bankWith(puzzles: NewPuzzle[]) {
  const saved = [...puzzles];
  return {
    saved,
    db: {
      scanPuzzles: async () =>
        saved.map((p) => ({
          ...p,
          optimal_line: p.optimalLine,
          markers: p.markers ?? [],
        })) as never,
      insertPuzzles: async (batch: NewPuzzle[]): Promise<Puzzle[]> => {
        saved.push(...batch);
        return batch.map(stampPuzzle);
      },
    },
  };
}

describe('adding a batch', () => {
  it('adds what was picked and leaves out the rest', async () => {
    const { db, saved } = bankWith([made[0]]);
    const old = { ...made[2], difficulty: undefined };
    const result = await addPuzzles(db, [made[0], made[1], old, made[3]], {
      skip: [4],
      apply: true,
    });
    expect(result.leftOut).toEqual([
      { number: 1, why: 'too close to one we have' },
      { number: 3, why: 'made with old rating settings' },
      { number: 4, why: 'skipped' },
    ]);
    expect(saved).toEqual([made[0], made[1]]);
  });

  it('adds nothing the second time', async () => {
    const { db, saved } = bankWith([]);
    await addPuzzles(db, made, { apply: true });
    const again = await addPuzzles(db, made, { apply: true });
    expect(again.adding).toEqual([]);
    expect(saved).toHaveLength(4);
  });

  it('saves nothing without --apply', async () => {
    const { db, saved } = bankWith([]);
    const result = await addPuzzles(db, made, { apply: false });
    expect(result.adding).toHaveLength(4);
    expect(saved).toEqual([]);
  });
});
