/** Favorite games and per-level bests. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRows, throwIfDbError } from './db-errors.js';
import type { GameFavoriteRow, PlayerLevelPbsRpcRow } from './row-types.js';
import type { GameFavorite, LevelPb, NewFavorite } from './types.js';

export class FavoritesFullError extends Error {
  constructor(userId: string) {
    super(`addFavorite failed: favorites full for user ${userId}`);
    this.name = 'FavoritesFullError';
  }
}

function rowToFavorite(row: GameFavoriteRow): GameFavorite {
  return {
    id: row.id,
    soloGameId: row.solo_game_id,
    duelMatchId: row.duel_match_id,
    createdAt: row.created_at,
  };
}

export function createFavoritesAccess(client: SupabaseClient<Database>) {
  async function addFavorite(userId: string, fav: NewFavorite): Promise<GameFavorite> {
    const { data, error } = await client
      .from('game_favorites')
      .insert({
        user_id: userId,
        solo_game_id: 'soloGameId' in fav ? fav.soloGameId : null,
        duel_match_id: 'duelMatchId' in fav ? fav.duelMatchId : null,
      })
      .select('*')
      .single();
    if (error) {
      // The database sends exactly this message when they already have 3.
      if (error.message.includes('favorites_full')) throw new FavoritesFullError(userId);
      throwIfDbError('addFavorite', error);
    }
    return rowToFavorite(data!);
  }

  async function removeFavorite(userId: string, fav: NewFavorite): Promise<void> {
    let query = client.from('game_favorites').delete().eq('user_id', userId);
    query =
      'soloGameId' in fav
        ? query.eq('solo_game_id', fav.soloGameId)
        : query.eq('duel_match_id', fav.duelMatchId);
    const { error } = await query;
    throwIfDbError('removeFavorite', error);
  }

  async function getUserFavorites(userId: string): Promise<GameFavorite[]> {
    const { data, error } = await client
      .from('game_favorites')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    throwIfDbError('getUserFavorites', error);
    return (data ?? []).map(rowToFavorite);
  }

  async function getPlayerLevelPbs(userId: string): Promise<LevelPb[]> {
    return rpcRows<PlayerLevelPbsRpcRow>(
      'getPlayerLevelPbs',
      await client.rpc('player_level_pbs', { p_user_id: userId }),
    ).map((r) => ({
      startLevel: r.start_level,
      score: Number(r.score),
      lines: r.lines,
    }));
  }

  async function upsertLevelPbClaim(
    userId: string,
    claim: { startLevel: number; score: number; lines: number; seed: string | null },
  ): Promise<void> {
    const { data: existingRow, error: readError } = await client
      .from('solo_level_pbs')
      .select('score')
      .eq('user_id', userId)
      .eq('start_level', claim.startLevel)
      .maybeSingle();
    throwIfDbError('upsertLevelPbClaim', readError);
    // Never replace a better score.
    if (existingRow && Number(existingRow.score) >= claim.score) return;
    const { error } = await client.from('solo_level_pbs').upsert({
      user_id: userId,
      start_level: claim.startLevel,
      score: claim.score,
      lines: claim.lines,
      seed: claim.seed,
    });
    throwIfDbError('upsertLevelPbClaim', error);
  }

  return {
    addFavorite,
    removeFavorite,
    getUserFavorites,
    getPlayerLevelPbs,
    upsertLevelPbClaim,
  };
}
