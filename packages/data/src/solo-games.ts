/** Solo games and personal bests. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRow, rpcRows, throwIfDbError } from './db-errors.js';
import { paginateAll } from './pagination.js';
import type {
  PlayerPalSummaryRpcRow,
  SoloLeaderboardRpcRow,
  SoloLinesBestRpcRow,
  SoloRankRpcRow,
} from './row-types.js';
import type {
  LevelPb,
  NewSoloGame,
  PalSoloSummary,
  SoloGameRecord,
  SoloGameRow,
  SoloLeaderboardEntry,
  SoloLeaderboardSelf,
  SoloLinesBest,
} from './types.js';

export function createSoloGameAccess(client: SupabaseClient<Database>) {
  function rowToSoloGame(row: Omit<SoloGameRow, 'inputs_gz'>): SoloGameRecord {
    return {
      id: row.id,
      userId: row.user_id,
      startLevel: row.start_level,
      score: row.score,
      lines: row.lines,
      level: row.level,
      seed: row.seed,
      source: row.source === 'console' || row.source === 'video' ? row.source : 'clone',
      backfilled: row.backfilled,
      testGame: row.test_game ?? false,
      gameType: row.game_type ?? null,
      // Only the two stamped kinds read back; anything else means unstamped.
      recording: row.recording === 'replay' || row.recording === 'stub' ? row.recording : null,
      playedAt: row.played_at,
    };
  }
  async function insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord> {
    const { data, error } = await client
      .from('solo_games')
      .insert({
        user_id: game.userId,
        start_level: game.startLevel,
        score: game.score,
        lines: game.lines,
        level: game.level,
        seed: game.seed,
        source: game.source ?? 'clone',
        backfilled: game.backfilled ?? false,
        test_game: game.testGame ?? false,
        ...(game.gameType !== undefined ? { game_type: game.gameType } : {}),
        ...(game.inputsGz !== undefined ? { inputs_gz: game.inputsGz } : {}),
        ...(game.recording !== undefined ? { recording: game.recording } : {}),
      })
      .select('*')
      .single();
    throwIfDbError('insertSoloGame', error);
    return rowToSoloGame(data!);
  }
  async function deleteSoloGames(userId: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await client
      .from('solo_games')
      .delete()
      .eq('user_id', userId)
      .in('id', [...ids]);
    throwIfDbError('deleteSoloGames', error);
  }
  async function getSoloGame(id: string): Promise<SoloGameRecord | null> {
    const { data, error } = await client
      .from('solo_games')
      .select(
        'id, user_id, start_level, score, lines, level, seed, source, backfilled, test_game, game_type, recording, played_at',
      )
      .eq('id', id)
      .maybeSingle();
    throwIfDbError('getSoloGame', error);
    return data ? rowToSoloGame(data) : null;
  }
  async function getSoloGameLog(id: string): Promise<string | null> {
    const { data, error } = await client
      .from('solo_games')
      .select('inputs_gz')
      .eq('id', id)
      .maybeSingle();
    throwIfDbError('getSoloGameLog', error);
    return data?.inputs_gz ?? null;
  }
  async function getUserSoloGames(userId: string): Promise<SoloGameRecord[]> {
    const rows = await paginateAll<Omit<SoloGameRow, 'inputs_gz'>>(async (from, to) => {
      const { data, error } = await client
        .from('solo_games')
        // Leave out the replay, because it's big. getSoloGameLog gets one when it's needed.
        .select(
          'id, user_id, start_level, score, lines, level, seed, source, backfilled, test_game, game_type, recording, played_at',
        )
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .range(from, to);
      throwIfDbError('getUserSoloGames', error);
      return data ?? [];
    });
    return rows.map(rowToSoloGame);
  }
  async function getPersonalBest(userId: string): Promise<number | null> {
    const [solo, duel] = await Promise.all([
      client
        .from('solo_games')
        .select('score')
        .eq('user_id', userId)
        // Test games and Gym modes never count as a best.
        .eq('test_game', false)
        .is('game_type', null)
        .order('score', { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from('duel_results')
        .select('score')
        .eq('user_id', userId)
        .order('score', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    throwIfDbError('getPersonalBest', solo.error);
    throwIfDbError('getPersonalBest', duel.error);
    const scores = [solo.data?.score, duel.data?.score].filter(
      (s): s is number => typeof s === 'number',
    );
    return scores.length ? Math.max(...scores) : null;
  }
  async function getPalSummary(userId: string): Promise<PalSoloSummary> {
    const row = rpcRow<PlayerPalSummaryRpcRow>(
      'getPalSummary',
      await client.rpc('player_pal_summary', { p_user_id: userId }),
    );
    return {
      best: row?.best != null ? Number(row.best) : null,
      // The column says `lines`, but it's the most lines in one game.
      bestLines: row ? Number(row.lines) : 0,
      games: row ? Number(row.games) : 0,
    };
  }

  /** Only works for yourself. */
  async function getPalLevelBests(userId: string): Promise<LevelPb[]> {
    const { data, error } = await client
      .from('solo_games')
      .select('start_level, score, lines')
      .eq('user_id', userId)
      .eq('test_game', false)
      .eq('game_type', 'pal');
    throwIfDbError('getPalLevelBests', error);
    const best = new Map<number, LevelPb>();
    for (const row of data ?? []) {
      const cur = best.get(row.start_level);
      if (!cur || row.score > cur.score) {
        best.set(row.start_level, {
          startLevel: row.start_level,
          score: row.score,
          lines: row.lines,
        });
      }
    }
    return [...best.values()].sort((a, b) => a.startLevel - b.startLevel);
  }

  async function getSoloLinesBest(userId: string): Promise<SoloLinesBest | null> {
    const row = rpcRow<SoloLinesBestRpcRow>(
      'getSoloLinesBest',
      await client.rpc('player_solo_lines_best', { p_user_id: userId }),
    );
    return row ? { lines: Number(row.lines), level: Number(row.level) } : null;
  }

  async function getSoloLeaderboard(limit = 50, l39Only = false): Promise<SoloLeaderboardEntry[]> {
    return rpcRows<SoloLeaderboardRpcRow>(
      'getSoloLeaderboard',
      await client.rpc('solo_leaderboard', { p_limit: limit, p_l39_only: l39Only }),
    ).map((r) => ({
      userId: r.user_id,
      rank: Number(r.rank),
      best: Number(r.best),
      maxouts: Number(r.maxouts),
      rollovers: Number(r.rollovers),
      lines: r.lines,
      games: Number(r.games),
    }));
  }

  async function getSoloRank(userId: string, l39Only = false): Promise<SoloLeaderboardSelf | null> {
    const row = rpcRow<SoloRankRpcRow>(
      'getSoloRank',
      await client.rpc('player_solo_rank', { p_user_id: userId, p_l39_only: l39Only }),
    );
    return row
      ? {
          userId,
          rank: Number(row.rank),
          total: Number(row.total),
          best: Number(row.best),
          maxouts: Number(row.maxouts),
          rollovers: Number(row.rollovers),
          lines: row.lines,
          games: Number(row.games),
        }
      : null;
  }

  return {
    insertSoloGame,
    deleteSoloGames,
    getUserSoloGames,
    getSoloGame,
    getSoloGameLog,
    getPersonalBest,
    getPalSummary,
    getPalLevelBests,
    getSoloLinesBest,
    getSoloLeaderboard,
    getSoloRank,
  };
}
