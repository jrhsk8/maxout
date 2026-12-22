/**
 * Checks the puzzle read boundary: stored tags narrow to the known set, and matchmaking crosses
 * Supabase exactly once with the complete selection state.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import { ALL_PUZZLE_TAGS } from '@trainer/core';

import type { Database } from './database.js';
import { asTags, createPuzzleAccess } from './puzzle-access.js';
import type { PuzzleRow } from './row-types.js';
import type { NewPuzzle } from './types.js';

describe('asTags (row-boundary tag validation)', () => {
  it('keeps known tags and drops unknown ones, preserving order', () => {
    expect(asTags(['tuck', 'bogus', 'spin', 'not-a-tag'])).toEqual(['tuck', 'spin']);
  });

  it('accepts every tag in the closed set unchanged', () => {
    expect(asTags([...ALL_PUZZLE_TAGS])).toEqual([...ALL_PUZZLE_TAGS]);
  });

  it('returns an empty array for all-unknown or empty input, never throwing', () => {
    expect(asTags(['nope', 'legacy-tag'])).toEqual([]);
    expect(asTags([])).toEqual([]);
  });
});

describe('getMatchmadePuzzle (one-row RPC boundary)', () => {
  it('sends the selection state once and maps the chosen RPC row', async () => {
    const row: PuzzleRow = {
      id: '00000000-0000-0000-0000-000000000003',
      number: 42,
      board: '0'.repeat(200),
      piece1: 'T',
      piece2: 'I',
      optimal_line: [
        { rotation: 0, col: 3 },
        { rotation: 0, col: 3 },
      ],
      optimal_metrics: {
        columnHeights: Array<number>(10).fill(0),
        aggregateHeight: 0,
        maxHeight: 0,
        bumpiness: 0,
        holes: 0,
      },
      rating: 1400,
      deviation: 100,
      volatility: 0.06,
      skill_mean: null,
      skill_variance: null,
      skill_model_version: null,
      skill_prior_version: null,
      created_at: '2026-08-03T00:00:00.000Z',
      colors: '0'.repeat(200),
      combos: {
        entries: [{ rot1: 0, col1: 3, rot2: 0, col2: 3, score: 100 }],
        total: 1,
      },
      tags: ['tuck'],
      markers: [],
      accept_count: 1,
      margin: 10,
      active: true,
    };
    const {
      skill_mean: _skillMean,
      skill_variance: _skillVariance,
      skill_model_version: _skillModelVersion,
      skill_prior_version: _skillPriorVersion,
      ...publicRow
    } = row;
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const client = fromPartial<SupabaseClient<Database>>({
      async rpc(name: string, args?: Record<string, unknown>) {
        calls.push({ name, args: args ?? {} });
        return { data: [publicRow], error: null };
      },
    });
    const access = createPuzzleAccess(client);

    await expect(
      access.getMatchmadePuzzle({
        userId: '00000000-0000-0000-0000-000000000004',
        recentIds: ['00000000-0000-0000-0000-000000000001'],
        recentTags: ['tuck', 'plain'],
        random: () => 0.25,
      }),
    ).resolves.toMatchObject({
      id: '00000000-0000-0000-0000-000000000003',
      number: 42,
      tags: ['tuck'],
      difficulty: null,
    });

    expect(calls).toEqual([
      {
        name: 'matchmade_puzzle_skill',
        args: {
          p_user_id: '00000000-0000-0000-0000-000000000004',
          p_recent_ids: ['00000000-0000-0000-0000-000000000001'],
          p_recent_tags: ['tuck', 'plain'],
          p_random: 0.25,
        },
      },
    ]);
  });
});

describe('insertPuzzles', () => {
  it('adds a puzzle turned off when asked, and leaves it to the database otherwise', async () => {
    const sent: Record<string, unknown>[] = [];
    const client = fromPartial<SupabaseClient<Database>>({
      from: () => ({
        insert: (rows: Record<string, unknown>[]) => {
          sent.push(...rows);
          return { select: async () => ({ data: [], error: null }) };
        },
      }),
    });
    const puzzle = fromPartial<NewPuzzle>({ board: '0'.repeat(200), piece1: 'T', piece2: 'L' });

    await createPuzzleAccess(client).insertPuzzles([{ ...puzzle, active: false }, puzzle]);

    expect(sent[0].active).toBe(false);
    expect(sent[1]).not.toHaveProperty('active');
  });
});
