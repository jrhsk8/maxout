/** A player's ratings, puzzle attempts and settings. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRow, rpcRows, throwIfDbError } from './db-errors.js';
import { distinctRecent } from './matchmaking.js';
import { paginateAll } from './pagination.js';
import { asTags } from './puzzle-access.js';
import type {
  AttemptRow,
  PlayerPalSummaryRpcRow,
  PlayerPbTrendRpcRow,
  PlayerPuzzleHistoryRpcRow,
  PlayerPuzzleSummaryRpcRow,
  PlayerPuzzleTrendRpcRow,
  PlayerRecentAttemptRpcRow,
  PlayerRecentSoloGameRpcRow,
  PlayerSoloSummaryRpcRow,
  PlayerTypeAccuracyRpcRow,
  PuzzleLeaderboardRpcRow,
  PuzzleRankPercentileRpcRow,
  PuzzleSolveStatsRpcRow,
  StarStatsRpcRow,
  UserPrefsRow,
  UserRatingRow,
} from './row-types.js';
import type {
  Attempt,
  AttemptHistoryEntry,
  NewAttempt,
  NewClientError,
  PlayerProfileStats,
  PlayerPuzzleHistoryEntry,
  PlayerRatingPoint,
  PlayerRecentAttempt,
  PlayerRecentSoloGame,
  PlayerSoloSummary,
  PlayerTypeAccuracy,
  PuzzleLeaderboardEntry,
  PuzzleLeaderboardSelf,
  PuzzleRankPercentile,
  UserPrefs,
  UserRating,
} from './types.js';

/** Don't show the same puzzle again within this many. */
export const RECENT_PUZZLE_WINDOW = 200;

const PUBLIC_USER_RATING_COLUMNS = 'user_id,rating,deviation,volatility,updated_at';

function rowToUserRating(row: UserRatingRow): UserRating {
  return {
    userId: row.user_id,
    rating: row.rating,
    deviation: row.deviation,
    volatility: row.volatility,
    skill:
      row.skill_mean != null && row.skill_variance != null && row.skill_model_version != null
        ? {
            mean: row.skill_mean,
            variance: row.skill_variance,
            lastAt: row.skill_last_at,
            modelVersion: row.skill_model_version,
          }
        : null,
  };
}

function rowToAttempt(row: AttemptRow): Attempt {
  return {
    id: row.id,
    userId: row.user_id,
    puzzleId: row.puzzle_id,
    userLine: row.user_line,
    solved: row.solved,
    score: row.score ?? null,
    ratingBefore: row.rating_before,
    ratingAfter: row.rating_after,
    ratingModelVersion: row.rating_model_version,
    rated: row.rated ?? true,
    createdAt: row.created_at,
  };
}

function rowToUserPrefs(row: UserPrefsRow): UserPrefs {
  return { userId: row.user_id, bindings: row.bindings, muted: row.muted ?? false };
}

/**
 * Unwraps the single-row `player_puzzle_summary` result (absent before the caller has ever rated).
 */
function rowToPuzzleSummary(row: PlayerPuzzleSummaryRpcRow | undefined): {
  rating: number | null;
  rank: PuzzleRankPercentile | null;
  ratedCount: number;
  solved: number;
} {
  return {
    rating: row?.rating != null ? Number(row.rating) : null,
    rank:
      row?.rank != null && row.total != null
        ? { rank: Number(row.rank), total: Number(row.total) }
        : null,
    ratedCount: Number(row?.rated_count ?? 0),
    solved: Number(row?.solved ?? 0),
  };
}

function rowToPlayerTypeAccuracy(row: PlayerTypeAccuracyRpcRow): PlayerTypeAccuracy {
  return { tag: row.tag, attempts: Number(row.attempts), solved: Number(row.solved) };
}

function rowToPlayerRatingPoint(row: PlayerPuzzleTrendRpcRow): PlayerRatingPoint {
  return { ratingAfter: Number(row.rating_after), createdAt: row.created_at };
}

/** Unwraps the single-row `player_solo_summary` result (zeroed before any earned game). */
function rowToPlayerSoloSummary(row: PlayerSoloSummaryRpcRow | undefined): PlayerSoloSummary {
  return {
    best: row?.best != null ? Number(row.best) : null,
    reachedLevel: row?.reached_level ?? null,
    maxouts: Number(row?.maxouts ?? 0),
    rollovers: Number(row?.rollovers ?? 0),
    startLevel: row?.start_level ?? null,
    games: Number(row?.games ?? 0),
    lines: Number(row?.lines ?? 0),
  };
}

function rowToPbValue(row: PlayerPbTrendRpcRow): number {
  return Number(row.pb);
}

export function createPlayerAccess(client: SupabaseClient<Database>) {
  async function getPlayerPuzzleSummary(
    userId: string,
  ): Promise<{ rating: number | null; solvedCount: number }> {
    const row = rpcRow<PlayerPuzzleSummaryRpcRow>(
      'getPlayerPuzzleSummary',
      await client.rpc('player_puzzle_summary', { p_user_id: userId }),
    );
    return {
      rating: row?.rating != null ? Number(row.rating) : null,
      solvedCount: Number(row?.all_solved ?? 0),
    };
  }
  async function getUserRating(userId: string): Promise<UserRating | null> {
    const { data, error } = await client
      .from('user_ratings')
      .select(PUBLIC_USER_RATING_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getUserRating', error);
    return data ? rowToUserRating(data as UserRatingRow) : null;
  }
  async function upsertUserRating(rating: UserRating): Promise<UserRating> {
    const { data, error } = await client
      .from('user_ratings')
      .upsert(
        {
          user_id: rating.userId,
          rating: rating.rating,
          deviation: rating.deviation,
          volatility: rating.volatility,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select(PUBLIC_USER_RATING_COLUMNS)
      .single();
    throwIfDbError('upsertUserRating', error);
    return rowToUserRating(data! as UserRatingRow);
  }

  async function insertAttempt(attempt: NewAttempt): Promise<Attempt> {
    const { data, error } = await client
      .from('attempts')
      .insert({
        user_id: attempt.userId,
        puzzle_id: attempt.puzzleId,
        user_line: attempt.userLine,
        solved: attempt.solved,
        score: attempt.score ?? null,
        rating_after: attempt.ratingAfter ?? null,
        rating_model_version: attempt.ratingModelVersion ?? null,
        rated: attempt.rated ?? true,
      })
      .select('*')
      .single();
    throwIfDbError('insertAttempt', error);
    return rowToAttempt(data!);
  }

  async function getUserAttempts(userId: string): Promise<Attempt[]> {
    // Supabase stops at 1000 rows, and some players have more.
    const rows = await paginateAll<AttemptRow>(async (from, to) => {
      const { data, error } = await client
        .from('attempts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .range(from, to);
      throwIfDbError('getUserAttempts', error);
      return data ?? [];
    });
    return rows.map(rowToAttempt);
  }
  async function getUserAttemptHistory(userId: string): Promise<AttemptHistoryEntry[]> {
    // Supabase stops at 1000 rows, and some players have more.
    type JoinedRow = AttemptRow & {
      puzzles: { number: number | null; rating: number; tags: string[] | null } | null;
    };
    const rows = await paginateAll<JoinedRow>(async (from, to) => {
      const { data, error } = await client
        .from('attempts')
        .select('*, puzzles(number, rating, tags)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(from, to);
      throwIfDbError('getUserAttemptHistory', error);
      return data ?? [];
    });
    return rows.map((row) => ({
      ...rowToAttempt(row),
      number: row.puzzles?.number ?? null,
      difficulty: row.puzzles?.rating ?? null,
      // Skip types we've renamed or removed.
      tags: asTags(row.puzzles?.tags ?? []),
    }));
  }
  async function getPuzzleSolveStats(puzzleId: string): Promise<{ total: number; solved: number }> {
    // Players can't read each other's attempts, so the database does the counting.
    const row = rpcRow<PuzzleSolveStatsRpcRow>(
      'getPuzzleSolveStats',
      await client.rpc('puzzle_solve_stats', { p_puzzle_id: puzzleId }),
    );
    return { total: Number(row?.total ?? 0), solved: Number(row?.solved ?? 0) };
  }
  async function upsertStarRating(userId: string, puzzleId: string, stars: number): Promise<void> {
    const { error } = await client.from('puzzle_star_ratings').upsert(
      {
        user_id: userId,
        puzzle_id: puzzleId,
        stars,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,puzzle_id' },
    );
    throwIfDbError('upsertStarRating', error);
  }
  async function getMyStarRating(userId: string, puzzleId: string): Promise<number | null> {
    const { data, error } = await client
      .from('puzzle_star_ratings')
      .select('stars')
      .eq('user_id', userId)
      .eq('puzzle_id', puzzleId)
      .maybeSingle();
    throwIfDbError('getMyStarRating', error);
    return data ? data.stars : null;
  }
  async function getStarStats(puzzleId: string): Promise<{ avg: number; count: number }> {
    const row = rpcRow<StarStatsRpcRow>(
      'getStarStats',
      await client.rpc('puzzle_star_stats', { p_puzzle_id: puzzleId }),
    );
    return { avg: Number(row?.avg ?? 0), count: Number(row?.count ?? 0) };
  }
  async function getPuzzleRankPercentile(): Promise<PuzzleRankPercentile | null> {
    // Players can't read each other's ratings, so the database does the counting.
    const row = rpcRow<PuzzleRankPercentileRpcRow>(
      'getPuzzleRankPercentile',
      await client.rpc('puzzle_rank_percentile'),
    );
    return row ? { rank: Number(row.rank), total: Number(row.total) } : null;
  }
  async function getPlayerProfileStats(userId: string): Promise<PlayerProfileStats> {
    // Players can't read each other's rows, so these functions return only what's public.
    const [summary, accuracy, trend, solo, pb, pal] = await Promise.all([
      client.rpc('player_puzzle_summary', { p_user_id: userId }),
      client.rpc('player_type_accuracy', { p_user_id: userId }),
      client.rpc('player_puzzle_trend', { p_user_id: userId }),
      client.rpc('player_solo_summary', { p_user_id: userId }),
      client.rpc('player_pb_trend', { p_user_id: userId }),
      client.rpc('player_pal_summary', { p_user_id: userId }),
    ]);
    const s = rowToPuzzleSummary(
      rpcRow<PlayerPuzzleSummaryRpcRow>('getPlayerProfileStats', summary) ?? undefined,
    );
    const palRow = rpcRow<PlayerPalSummaryRpcRow>('getPlayerProfileStats', pal);
    return {
      puzzleRating: s.rating,
      rank: s.rank,
      ratedCount: s.ratedCount,
      solved: s.solved,
      accuracy: rpcRows<PlayerTypeAccuracyRpcRow>('getPlayerProfileStats', accuracy).map(
        rowToPlayerTypeAccuracy,
      ),
      puzzleTrend: rpcRows<PlayerPuzzleTrendRpcRow>('getPlayerProfileStats', trend).map(
        rowToPlayerRatingPoint,
      ),
      solo: rowToPlayerSoloSummary(
        rpcRow<PlayerSoloSummaryRpcRow>('getPlayerProfileStats', solo) ?? undefined,
      ),
      pbTrend: rpcRows<PlayerPbTrendRpcRow>('getPlayerProfileStats', pb).map(rowToPbValue),
      pal: {
        best: palRow?.best != null ? Number(palRow.best) : null,
        // The column says `lines`, but it's the most lines in one game.
        bestLines: palRow ? Number(palRow.lines) : 0,
        games: palRow ? Number(palRow.games) : 0,
      },
    };
  }
  async function getPlayerRecentAttempts(
    userId: string,
    limit = 10,
  ): Promise<PlayerRecentAttempt[]> {
    // Never includes their moves, because that would give the answers away.
    return rpcRows<PlayerRecentAttemptRpcRow>(
      'getPlayerRecentAttempts',
      await client.rpc('player_recent_attempts', { p_user_id: userId, p_limit: limit }),
    ).map((r) => ({
      id: r.id,
      solved: r.solved,
      ratingBefore: r.rating_before === null ? null : Number(r.rating_before),
      ratingAfter: r.rating_after === null ? null : Number(r.rating_after),
      createdAt: r.created_at,
      tags: asTags(r.tags ?? []),
    }));
  }
  async function getPlayerPuzzleHistory(
    userId: string,
    limit = 500,
  ): Promise<PlayerPuzzleHistoryEntry[]> {
    return rpcRows<PlayerPuzzleHistoryRpcRow>(
      'getPlayerPuzzleHistory',
      await client.rpc('player_puzzle_history', { p_user_id: userId, p_limit: limit }),
    ).map((r) => ({
      id: r.id,
      puzzleId: r.puzzle_id,
      number: r.number,
      difficulty: r.difficulty === null ? null : Number(r.difficulty),
      solved: r.solved,
      ratingBefore: r.rating_before === null ? null : Number(r.rating_before),
      ratingAfter: r.rating_after === null ? null : Number(r.rating_after),
      createdAt: r.created_at,
      tags: asTags(r.tags ?? []),
    }));
  }
  async function getPlayerRecentSoloGames(
    userId: string,
    limit = 10,
  ): Promise<PlayerRecentSoloGame[]> {
    return rpcRows<PlayerRecentSoloGameRpcRow>(
      'getPlayerRecentSoloGames',
      await client.rpc('player_recent_solo_games', { p_user_id: userId, p_limit: limit }),
    ).map((r) => ({
      id: r.id,
      score: Number(r.score),
      startLevel: r.start_level,
      gameType: r.game_type,
      playedAt: r.played_at,
    }));
  }
  async function getPuzzleLeaderboard(limit = 50): Promise<PuzzleLeaderboardEntry[]> {
    return rpcRows<PuzzleLeaderboardRpcRow>(
      'getPuzzleLeaderboard',
      await client.rpc('puzzle_leaderboard', { p_limit: limit }),
    ).map((r) => ({
      userId: r.user_id,
      rank: Number(r.rank),
      rating: Number(r.rating),
      solved: Number(r.solved),
      accuracy: Number(r.accuracy),
    }));
  }

  async function getPuzzleLeaderboardSelf(userId: string): Promise<PuzzleLeaderboardSelf | null> {
    const row = rpcRow<PlayerPuzzleSummaryRpcRow>(
      'getPuzzleLeaderboardSelf',
      await client.rpc('player_puzzle_summary', { p_user_id: userId }),
    );
    if (!row || row.rank == null || row.total == null || row.rating == null) return null;
    const ratedCount = Number(row.rated_count);
    return {
      userId,
      rank: Number(row.rank),
      total: Number(row.total),
      rating: Number(row.rating),
      solved: Number(row.solved),
      accuracy: ratedCount > 0 ? Number(row.solved) / ratedCount : 0,
    };
  }

  async function getRecentAttemptedPuzzleIds(
    userId: string,
    limit: number = RECENT_PUZZLE_WINDOW,
  ): Promise<string[]> {
    // Read extra and drop repeats, because one puzzle can be in there many times.
    const { data, error } = await client
      .from('attempts')
      .select('puzzle_id, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit * 5);
    throwIfDbError('getRecentAttemptedPuzzleIds', error);
    const ids = (data ?? []).map((r) => r.puzzle_id);
    return distinctRecent(ids, limit);
  }

  async function getMissPuzzleIds(userId: string): Promise<string[]> {
    const rows = await paginateAll<{ puzzle_id: string }>(async (from, to) =>
      rpcRows<{ puzzle_id: string }>(
        'getMissPuzzleIds',
        await client.rpc('player_miss_puzzle_ids', { p_user_id: userId }).range(from, to),
      ),
    );
    return rows.map((row) => row.puzzle_id);
  }
  async function getUserPrefs(userId: string): Promise<UserPrefs | null> {
    const { data, error } = await client
      .from('user_prefs')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getUserPrefs', error);
    return data ? rowToUserPrefs(data) : null;
  }
  async function upsertUserPrefs(prefs: UserPrefs): Promise<UserPrefs> {
    const { data, error } = await client
      .from('user_prefs')
      .upsert(
        {
          user_id: prefs.userId,
          bindings: prefs.bindings,
          muted: prefs.muted ?? false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select('*')
      .single();
    throwIfDbError('upsertUserPrefs', error);
    return rowToUserPrefs(data!);
  }
  async function insertClientError(report: NewClientError): Promise<void> {
    const { error } = await client.from('client_errors').insert({
      user_id: report.userId,
      message: report.message,
      stack: report.stack ?? null,
      context: report.context ?? null,
    });
    throwIfDbError('insertClientError', error);
  }

  return {
    getUserRating,
    upsertUserRating,
    insertAttempt,
    getUserAttempts,
    getPlayerPuzzleSummary,
    getUserAttemptHistory,
    insertClientError,
    getPuzzleSolveStats,
    upsertStarRating,
    getMyStarRating,
    getStarStats,
    getPuzzleRankPercentile,
    getPuzzleLeaderboard,
    getPuzzleLeaderboardSelf,
    getPlayerProfileStats,
    getPlayerRecentAttempts,
    getPlayerPuzzleHistory,
    getPlayerRecentSoloGames,
    getRecentAttemptedPuzzleIds,
    getMissPuzzleIds,
    getUserPrefs,
    upsertUserPrefs,
  };
}
