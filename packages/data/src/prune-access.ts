/** What the replay cleanup script reads and writes. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';
import { batchedConcat, paginateAll } from './pagination.js';
import type { DuelResultRow, GameFavoriteRow, SoloGameRow } from './row-types.js';
import { rowToSubscription } from './subscription-access.js';
import type { PrunableDuelResult, PrunableSoloGame, Subscription } from './types.js';

export interface FavoriteKey {
  userId: string;
  soloGameId: string | null;
  duelMatchId: string | null;
}

export function createPruneAccess(client: SupabaseClient<Database>) {
  async function listPrunableSoloGames(): Promise<PrunableSoloGame[]> {
    const rows = await paginateAll<
      Pick<SoloGameRow, 'id' | 'user_id' | 'start_level' | 'score' | 'lines' | 'played_at'>
    >(async (from, to) => {
      const { data, error } = await client
        .from('solo_games')
        .select('id, user_id, start_level, score, lines, played_at')
        .not('inputs_gz', 'is', null)
        .order('played_at', { ascending: true })
        .range(from, to);
      throwIfDbError('listPrunableSoloGames', error);
      return data ?? [];
    });
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      startLevel: r.start_level,
      score: r.score,
      lines: r.lines,
      playedAt: r.played_at,
    }));
  }

  async function listPrunableDuelResults(): Promise<PrunableDuelResult[]> {
    const rows = await paginateAll<
      Pick<DuelResultRow, 'match_id' | 'user_id' | 'score' | 'lines' | 'created_at'>
    >(async (from, to) => {
      const { data, error } = await client
        .from('duel_results')
        .select('match_id, user_id, score, lines, created_at')
        .or('inputs.not.is.null,inputs_gz.not.is.null')
        .order('created_at', { ascending: true })
        .range(from, to);
      throwIfDbError('listPrunableDuelResults', error);
      return data ?? [];
    });
    // The start level is on the match, so it takes a second read.
    const matchIds = [...new Set(rows.map((r) => r.match_id))];
    const matchRows = await batchedConcat(matchIds, async (batch) => {
      const { data, error } = await client
        .from('duel_matches')
        .select('id, start_level')
        .in('id', batch);
      throwIfDbError('listPrunableDuelResults', error);
      return data ?? [];
    });
    const levelByMatch = new Map<string, number>();
    for (const m of matchRows) levelByMatch.set(m.id, m.start_level);
    return rows.map((r) => ({
      matchId: r.match_id,
      userId: r.user_id,
      startLevel: levelByMatch.get(r.match_id) ?? 0,
      score: r.score,
      lines: r.lines,
      createdAt: r.created_at,
    }));
  }

  /** Every subscription row, for the per-user grace decision. */
  async function getAllSubscriptions(): Promise<Subscription[]> {
    const { data, error } = await client.from('subscriptions').select('*');
    throwIfDbError('getAllSubscriptions', error);
    return (data ?? []).map(rowToSubscription);
  }

  async function listAllFavorites(): Promise<FavoriteKey[]> {
    const rows = await paginateAll<
      Pick<GameFavoriteRow, 'user_id' | 'solo_game_id' | 'duel_match_id'>
    >(async (from, to) => {
      const { data, error } = await client
        .from('game_favorites')
        .select('user_id, solo_game_id, duel_match_id')
        .order('created_at', { ascending: true })
        .range(from, to);
      throwIfDbError('listAllFavorites', error);
      return data ?? [];
    });
    return rows.map((r) => ({
      userId: r.user_id,
      soloGameId: r.solo_game_id,
      duelMatchId: r.duel_match_id,
    }));
  }

  async function clearSoloGameLogs(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await client
      .from('solo_games')
      .update({ inputs_gz: null, recording: null })
      .in('id', [...ids]);
    throwIfDbError('clearSoloGameLogs', error);
  }

  const CLEAR_LOGS_CONCURRENCY = 16;
  async function clearDuelResultLogs(
    keys: readonly { matchId: string; userId: string }[],
  ): Promise<void> {
    let next = 0;
    async function worker(): Promise<void> {
      while (next < keys.length) {
        const key = keys[next++];
        const { error } = await client
          .from('duel_results')
          .update({ inputs: null, inputs_gz: null })
          .eq('match_id', key.matchId)
          .eq('user_id', key.userId);
        throwIfDbError('clearDuelResultLogs', error);
      }
    }
    const poolSize = Math.min(CLEAR_LOGS_CONCURRENCY, keys.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));
  }

  return {
    listPrunableSoloGames,
    listPrunableDuelResults,
    getAllSubscriptions,
    listAllFavorites,
    clearSoloGameLogs,
    clearDuelResultLogs,
  };
}
