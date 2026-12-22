/** Reads more than 1000 rows. Supabase stops there without saying so. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';

const PAGE_SIZE = 1000;

/** Pages a Supabase query past the 1000-row cap. */
export async function paginateAll<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await fetchPage(from, from + PAGE_SIZE - 1);
    out.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return out;
}

/** Batch size for `.in('id', …)` reads, comfortably under any URL/row limit. */
export const BULK_BATCH = 200;

export async function batchedConcat<T, R>(
  ids: readonly T[],
  run: (batch: T[]) => Promise<R[]>,
): Promise<R[]> {
  const rows: R[] = [];
  for (let i = 0; i < ids.length; i += BULK_BATCH) {
    rows.push(...(await run(ids.slice(i, i + BULK_BATCH))));
  }
  return rows;
}

export async function sumBatched<T>(
  ids: readonly T[],
  run: (batch: T[]) => Promise<number>,
): Promise<number> {
  let total = 0;
  for (let i = 0; i < ids.length; i += BULK_BATCH) {
    total += await run(ids.slice(i, i + BULK_BATCH));
  }
  return total;
}

interface ScanFilterQuery<Self> {
  eq(column: string, value: unknown): Self;
}

export async function scanTable<Row extends object, C extends keyof Row & string>(
  client: SupabaseClient<Database>,
  table: keyof Database['public']['Tables'],
  columns: readonly C[],
  order: readonly string[],
  label: string,
  filter?: <Q extends ScanFilterQuery<Q>>(query: Q) => Q,
): Promise<Pick<Row, C>[]> {
  const select = columns.join(', ');
  return paginateAll<Pick<Row, C>>(async (from, to) => {
    let query = client.from(table).select(select);
    for (const column of order) {
      query = query.order(column, { ascending: true });
    }
    query = query.range(from, to);
    if (filter) query = filter(query);
    const { data, error } = await query;
    throwIfDbError(label, error);
    return (data ?? []) as unknown as Pick<Row, C>[];
  });
}
