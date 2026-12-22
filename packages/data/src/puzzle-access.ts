/** Loads and saves puzzles. */

import type { SupabaseClient } from '@supabase/supabase-js';

import { isPiece, isPuzzleTag, type Piece, type PuzzleTag } from '@trainer/core';

import type { Database } from './database.js';
import { rpcRow, throwIfDbError } from './db-errors.js';
import type { MatchmadePuzzleRequest } from './matchmaking.js';
import { batchedConcat, paginateAll, scanTable, sumBatched } from './pagination.js';
import type { PublicPuzzleRow, PuzzleRow } from './row-types.js';
import type { NewPuzzle, Puzzle } from './types.js';

export const TABLE_PUZZLES = 'puzzles';

export type PuzzleScanColumn = keyof PuzzleRow;

export type PuzzleScanRow<C extends PuzzleScanColumn> = Pick<PuzzleRow, C>;

export interface PuzzleScanFilter {
  /** Restrict to `active = <value>` (omit for both active and inactive rows). */
  active?: boolean;
}

function asPiece(value: string, field: string): Piece {
  if (!isPiece(value)) throw new Error(`invalid piece in ${field}: ${value}`);
  return value;
}

/** Skips types we've renamed or removed. */
export function asTags(value: readonly string[]): PuzzleTag[] {
  return value.filter(isPuzzleTag);
}

function rowToPuzzle(row: PuzzleRow | PublicPuzzleRow): Puzzle {
  // Every puzzle has these, so a missing one is broken. Throw instead of showing half a puzzle.
  if (row.number == null) throw new Error(`puzzle ${row.id} has no number`);
  if (!row.colors) throw new Error(`puzzle ${row.id} has no colors`);
  if (!row.combos || row.combos.entries.length === 0)
    throw new Error(`puzzle ${row.id} has no combo table`);
  return {
    id: row.id,
    number: row.number,
    board: row.board,
    piece1: asPiece(row.piece1, 'piece1'),
    piece2: asPiece(row.piece2, 'piece2'),
    optimalLine: row.optimal_line,
    optimalMetrics: row.optimal_metrics,
    glicko: { rating: row.rating, deviation: row.deviation, volatility: row.volatility },
    difficulty:
      'skill_mean' in row &&
      row.skill_mean != null &&
      row.skill_variance != null &&
      row.skill_model_version != null &&
      row.skill_prior_version != null
        ? {
            mean: row.skill_mean,
            variance: row.skill_variance,
            modelVersion: row.skill_model_version,
            priorVersion: row.skill_prior_version,
          }
        : null,
    colors: row.colors,
    combos: row.combos,
    tags: asTags(row.tags ?? []),
    markers: row.markers ?? [],
    acceptCount: row.accept_count ?? null,
    margin: row.margin ?? null,
  };
}

function newPuzzleToRow(puzzle: NewPuzzle): Record<string, unknown> {
  const row: Record<string, unknown> = {
    board: puzzle.board,
    piece1: puzzle.piece1,
    piece2: puzzle.piece2,
    optimal_line: puzzle.optimalLine,
    optimal_metrics: puzzle.optimalMetrics,
  };
  if (puzzle.glicko?.rating !== undefined) row.rating = puzzle.glicko.rating;
  if (puzzle.glicko?.deviation !== undefined) row.deviation = puzzle.glicko.deviation;
  if (puzzle.glicko?.volatility !== undefined) row.volatility = puzzle.glicko.volatility;
  if (puzzle.difficulty !== undefined) {
    row.skill_mean = puzzle.difficulty.mean;
    row.skill_variance = puzzle.difficulty.variance;
    row.skill_model_version = puzzle.difficulty.modelVersion;
    row.skill_prior_version = puzzle.difficulty.priorVersion;
  }
  if (puzzle.colors !== undefined) row.colors = puzzle.colors;
  if (puzzle.combos !== undefined) row.combos = puzzle.combos;
  if (puzzle.tags !== undefined) row.tags = puzzle.tags;
  if (puzzle.markers !== undefined) row.markers = puzzle.markers;
  if (puzzle.acceptCount !== undefined) row.accept_count = puzzle.acceptCount;
  if (puzzle.margin !== undefined) row.margin = puzzle.margin;
  if (puzzle.active !== undefined) row.active = puzzle.active;
  return row;
}

export function createPuzzleAccess(client: SupabaseClient<Database>) {
  async function getPuzzle(id: string): Promise<Puzzle | null> {
    const { data, error } = await client
      .from('puzzle_public_rows')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    throwIfDbError('getPuzzle', error);
    return data ? rowToPuzzle(data) : null;
  }
  async function getPuzzleByNumber(number: number): Promise<Puzzle | null> {
    const { data, error } = await client
      .from('puzzle_public_rows')
      .select('*')
      .eq('number', number)
      .maybeSingle();
    throwIfDbError('getPuzzleByNumber', error);
    return data ? rowToPuzzle(data) : null;
  }
  async function countPuzzles(): Promise<number> {
    const { count, error } = await client
      .from('puzzle_public_rows')
      .select('*', { count: 'exact', head: true });
    throwIfDbError('countPuzzles', error);
    return count ?? 0;
  }

  async function getMatchmadePuzzle(opts: MatchmadePuzzleRequest): Promise<Puzzle | null> {
    const row = rpcRow<PublicPuzzleRow>(
      'getMatchmadePuzzle',
      await client.rpc('matchmade_puzzle_skill', {
        p_user_id: opts.userId,
        p_recent_ids: opts.recentIds ?? [],
        p_recent_tags: opts.recentTags ?? [],
        p_random: (opts.random ?? Math.random)(),
      }),
    );
    return row ? rowToPuzzle(row) : null;
  }
  async function pickPuzzleByTags(
    tags: readonly PuzzleTag[],
    opts: { excludeIds?: readonly string[]; random?: () => number } = {},
  ): Promise<Puzzle | null> {
    if (tags.length === 0) return null;
    const exclude = new Set(opts.excludeIds ?? []);
    const rng = opts.random ?? Math.random;
    // Get just the ids first, then the one we pick, because whole puzzles are big.
    const ids = await paginateAll<{ id: string }>(async (from, to) => {
      const { data, error } = await client
        .from('puzzle_public_rows')
        .select('id')
        .eq('active', true)
        .overlaps('tags', tags)
        .order('id', { ascending: true })
        .range(from, to);
      throwIfDbError('pickPuzzleByTags', error);
      return (data ?? []) as { id: string }[];
    });
    const pool = ids.map((r) => r.id).filter((id) => !exclude.has(id));
    if (pool.length === 0) return null;
    return getPuzzle(pool[Math.floor(rng() * pool.length)]);
  }
  async function insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
    if (puzzles.length === 0) return [];
    const { data, error } = await client
      .from('puzzles')
      .insert(puzzles.map(newPuzzleToRow))
      .select('*');
    throwIfDbError('insertPuzzles', error);
    return (data ?? []).map(rowToPuzzle);
  }
  async function insertPuzzle(puzzle: NewPuzzle): Promise<Puzzle> {
    const [inserted] = await insertPuzzles([puzzle]);
    return inserted;
  }
  async function deleteAllPuzzles(): Promise<number> {
    // Supabase won't delete without a filter, and every row passes this one.
    const { data, error } = await client
      .from('puzzles')
      .delete()
      .not('id', 'is', null)
      .select('id');
    throwIfDbError('deleteAllPuzzles', error);
    return (data ?? []).length;
  }

  const PATCH_CONCURRENCY = 16;
  async function scanPuzzles<C extends PuzzleScanColumn>(
    columns: readonly C[],
    filter: PuzzleScanFilter = {},
  ): Promise<PuzzleScanRow<C>[]> {
    return scanTable<PuzzleRow, C>(client, 'puzzles', columns, ['id'], 'scanPuzzles', (query) =>
      filter.active !== undefined ? query.eq('active', filter.active) : query,
    );
  }
  async function bulkUpdatePuzzles(
    ids: readonly string[],
    patch: Record<string, unknown>,
  ): Promise<number> {
    return sumBatched(ids, async (batch) => {
      const { data, error } = await client
        .from('puzzles')
        .update(patch)
        .in('id', batch)
        .select('id');
      throwIfDbError('bulkUpdatePuzzles', error);
      return (data ?? []).length;
    });
  }
  async function bulkSetPuzzlesActive(ids: readonly string[], active: boolean): Promise<number> {
    return bulkUpdatePuzzles(ids, { active });
  }
  async function bulkDeletePuzzles(ids: readonly string[]): Promise<number> {
    return sumBatched(ids, async (batch) => {
      const { error, count } = await client
        .from('puzzles')
        .delete({ count: 'exact' })
        .in('id', batch);
      throwIfDbError('bulkDeletePuzzles', error);
      return count ?? 0;
    });
  }
  async function applyPuzzlePatches(
    updates: readonly { id: string; patch: Record<string, unknown> }[],
  ): Promise<{ updated: number; failures: { id: string; message: string }[] }> {
    let updated = 0;
    const failures: { id: string; message: string }[] = [];
    let next = 0;
    async function worker(): Promise<void> {
      while (next < updates.length) {
        const { id, patch } = updates[next++];
        const { error } = await client.from('puzzles').update(patch).eq('id', id);
        if (error) {
          failures.push({ id, message: error.message });
        } else {
          updated++;
        }
      }
    }
    const poolSize = Math.min(PATCH_CONCURRENCY, updates.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));
    return { updated, failures };
  }
  async function getPuzzlesByIds(ids: readonly string[]): Promise<PuzzleRow[]> {
    if (ids.length === 0) return [];
    return batchedConcat(ids, async (batch) => {
      const { data, error } = await client.from('puzzles').select('*').in('id', batch);
      throwIfDbError('getPuzzlesByIds', error);
      return data ?? [];
    });
  }
  async function getPuzzlesByNumbers(numbers: readonly number[]): Promise<PuzzleRow[]> {
    if (numbers.length === 0) return [];
    return batchedConcat(numbers, async (batch) => {
      const { data, error } = await client.from('puzzles').select('*').in('number', batch);
      throwIfDbError('getPuzzlesByNumbers', error);
      return data ?? [];
    });
  }

  return {
    getPuzzle,
    getPuzzleByNumber,
    getMatchmadePuzzle,
    pickPuzzleByTags,
    countPuzzles,
    insertPuzzle,
    insertPuzzles,
    deleteAllPuzzles,
    scanPuzzles,
    bulkUpdatePuzzles,
    bulkSetPuzzlesActive,
    bulkDeletePuzzles,
    applyPuzzlePatches,
    getPuzzlesByIds,
    getPuzzlesByNumbers,
  };
}
