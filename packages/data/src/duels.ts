/**
 * Matches, results and ranked ratings. Each player marks their own row when they've checked the
 * other's game, because they can't write to anyone else's.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRow, rpcRows, throwIfDbError } from './db-errors.js';
import { createDuelIdentityAccess, type DuelIdentityAccess } from './duel-identity.js';
import { parseDuelFormat } from './duel-set.js';
import { gunzipText, gzipText } from './gz.js';
import { batchedConcat } from './pagination.js';
import type { PlayerDuelRecordRpcRow, PlayerDuelRecordsRpcRow } from './row-types.js';
import type {
  DuelConfig,
  DuelLeaderboardEntry,
  DuelMatch,
  DuelMatchRecord,
  DuelMatchRow,
  DuelRating,
  DuelRatingRow,
  DuelResult,
  DuelResultRow,
  DuelSet,
  DuelSetRecord,
  DuelSetRow,
  Glicko,
  NewDuelMatch,
  NewDuelResult,
  NewDuelSet,
  PlayerDuelRecord,
} from './types.js';

export type DuelOutcome = 'win' | 'loss' | 'draw' | 'pending' | 'void' | 'abandoned';

/** Matches stop at 49. Solo games don't. */
export const DUEL_CAP_LEVEL = 49;

/** `duelOutcomeFor`'s view of a match record from one player's side. */
export interface DuelOutcomeView {
  opponentId: string;
  mine: DuelResult | null;
  theirs: DuelResult | null;
  verified: boolean;
  outcome: DuelOutcome;
  /** Both input logs exist, so the theater can replay the match. */
  replayable: boolean;
}

/** After this long without the other result, the match doesn't count. */
export const PENDING_VOID_AFTER_MS = 60 * 60 * 1000;

/** Whose side to show it from. Someone who wasn't in it sees player A's. */
export function duelViewerRef(
  match: { playerA: string; playerB: string },
  viewerId: string,
): string {
  return viewerId === match.playerA || viewerId === match.playerB ? viewerId : match.playerA;
}

/**
 * Who won, from what's saved. schema.sql has the same thing in duel_outcome, so change them
 * together.
 */
export function duelOutcomeFor(
  record: DuelMatchRecord,
  userId: string,
  now: number = Date.now(),
): DuelOutcomeView {
  const { match, results } = record;
  const opponentId = match.playerA === userId ? match.playerB : match.playerA;
  const mine = results.find((r) => r.userId === userId) ?? null;
  const theirs = results.find((r) => r.userId === opponentId) ?? null;

  const settle = (outcome: DuelOutcome): DuelOutcome =>
    outcome === 'pending' && now - Date.parse(match.createdAt) > PENDING_VOID_AFTER_MS
      ? 'void'
      : outcome;

  const mineAbandoned = mine?.endReason === 'abandoned';
  const theirsAbandoned = theirs?.endReason === 'abandoned';
  if (mineAbandoned && theirsAbandoned) {
    return { opponentId, mine, theirs, verified: false, outcome: 'abandoned', replayable: false };
  }
  if (mineAbandoned || theirsAbandoned) {
    const outcome: DuelOutcome = mineAbandoned ? 'loss' : 'win';
    return { opponentId, mine, theirs, verified: false, outcome, replayable: false };
  }

  if (match.botKey !== null && match.botScore !== null) {
    const verified = mine !== null;
    const outcome: DuelOutcome = settle(
      !mine
        ? 'pending'
        : mine.score > match.botScore
          ? 'win'
          : mine.score < match.botScore
            ? 'loss'
            : 'draw',
    );
    return { opponentId, mine, theirs: null, verified, outcome, replayable: mine !== null };
  }

  const verified = Boolean(mine?.verifiedOpponent && theirs?.verifiedOpponent);
  const outcome: DuelOutcome = settle(
    !mine || !theirs
      ? 'pending'
      : !verified
        ? 'void'
        : mine.score > theirs.score
          ? 'win'
          : mine.score < theirs.score
            ? 'loss'
            : 'draw',
  );
  return { opponentId, mine, theirs, verified, outcome, replayable: Boolean(mine && theirs) };
}

/** How many recent seeds to avoid when picking a new one. */
export const RECENT_SEED_WINDOW = 20;

/** How many of a player's past duel seeds a bot serve avoids. */
export const PLAYED_SEED_LIMIT = 1000;

export interface DuelAccess extends DuelIdentityAccess {
  /** If the row is missing, everything is off. */
  getDuelConfig(): Promise<DuelConfig>;
  getDuelRating(userId: string): Promise<DuelRating | null>;
  /** Moves the rating and marks the game as rated together, so it can't happen twice. */
  applyDuelRating(matchId: string, userId: string, rating: Glicko): Promise<boolean>;
  insertDuelMatch(match: NewDuelMatch): Promise<void>;
  insertDuelSet(set: NewDuelSet): Promise<void>;
  /** Updates a set's denormalized win counts / status. */
  updateDuelSet(
    id: string,
    patch: { aWins?: number; bWins?: number; status?: DuelSet['status'] },
  ): Promise<void>;
  /** A set with its games joined; null if unknown. */
  getDuelSet(id: string): Promise<DuelSetRecord | null>;
  /** This player's best-of-N sets, newest first, with games joined. */
  getUserDuelSets(userId: string, limit?: number): Promise<DuelSetRecord[]>;
  /** A match with whatever results have been submitted; null if unknown. */
  getDuelMatch(id: string): Promise<DuelMatchRecord | null>;
  /** Submit this player's side of a duel when their game ends. */
  insertDuelResult(result: NewDuelResult): Promise<void>;
  updateDuelResult(
    matchId: string,
    userId: string,
    patch: { verifiedOpponent?: boolean; ratingAfter?: number },
  ): Promise<void>;
  /** This player's duel matches, newest first, with submitted results joined. */
  getUserDuelMatches(userId: string, limit?: number): Promise<DuelMatchRecord[]>;
  /** Newest first, without the replays. */
  getBotDuelMatches(botKey: string, limit?: number): Promise<DuelMatchRecord[]>;
  getPlayerDuelRecord(userId: string): Promise<PlayerDuelRecord>;
  getRecentDuelSeeds(userId: string, limit?: number): Promise<string[]>;
  getDuelLeaderboard(limit?: number): Promise<DuelLeaderboardEntry[]>;
  getDuelSelfRank(
    userId: string,
  ): Promise<{ rank: number; total: number; rating: number; games: number } | null>;
}

function rowToDuelRating(row: DuelRatingRow): DuelRating {
  return {
    userId: row.user_id,
    rating: row.rating,
    deviation: row.deviation,
    volatility: row.volatility,
    games: row.games,
  };
}

function rowToDuelMatch(row: DuelMatchRow): DuelMatch {
  return {
    id: row.id,
    seed: row.seed,
    startLevel: row.start_level,
    capLevel: row.cap_level,
    source: row.source === 'console' ? 'console' : 'clone',
    playerA: row.player_a,
    playerB: row.player_b,
    ratings: {
      a: { rating: row.a_rating, deviation: row.a_deviation, volatility: row.a_volatility },
      b: { rating: row.b_rating, deviation: row.b_deviation, volatility: row.b_volatility },
    },
    rated: row.rated ?? true,
    region: row.region === 'pal' ? 'pal' : 'ntsc',
    botKey: row.bot_key ?? null,
    botGameId: row.bot_game_id ?? null,
    botScore: row.bot_score ?? null,
    setId: row.set_id ?? null,
    gameNumber: row.game_number ?? 1,
    createdAt: row.created_at,
  };
}

function rowToDuelSet(row: DuelSetRow): DuelSet {
  return {
    id: row.id,
    format: parseDuelFormat(row.format),
    playerA: row.player_a,
    playerB: row.player_b,
    aWins: row.a_wins,
    bWins: row.b_wins,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function rowToDuelResult(row: DuelResultRow): Promise<DuelResult> {
  return {
    matchId: row.match_id,
    userId: row.user_id,
    // Old games aren't gzipped.
    inputs: row.inputs_gz != null ? await gunzipText(row.inputs_gz) : (row.inputs ?? ''),
    score: row.score,
    lines: row.lines,
    level: row.level,
    endReason: row.end_reason,
    source: row.source === 'capture' ? 'capture' : 'clone',
    verifiedOpponent: row.verified_opponent,
    ratingAfter: row.rating_after,
    relay: row.relay ?? null,
    createdAt: row.created_at,
  };
}

function participantOr(userId: string): string {
  return `player_a.eq.${userId},player_b.eq.${userId}`;
}

export function createDuelAccess(client: SupabaseClient<Database>): DuelAccess {
  const identity = createDuelIdentityAccess(client);

  async function getDuelConfig(): Promise<DuelConfig> {
    const { data, error } = await client
      .from('duel_config')
      .select('allow_guest_ranked')
      .maybeSingle();
    throwIfDbError('getDuelConfig', error);
    return { allowGuestRanked: data?.allow_guest_ranked ?? false };
  }

  async function getDuelRating(userId: string): Promise<DuelRating | null> {
    const { data, error } = await client
      .from('duel_ratings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getDuelRating', error);
    return data ? rowToDuelRating(data) : null;
  }

  async function applyDuelRating(
    matchId: string,
    userId: string,
    rating: Glicko,
  ): Promise<boolean> {
    const { data, error } = await client.rpc('record_duel_rating', {
      p_match_id: matchId,
      p_user_id: userId,
      p_rating: rating.rating,
      p_deviation: rating.deviation,
      p_volatility: rating.volatility,
    });
    throwIfDbError('applyDuelRating', error);
    return data === true;
  }

  async function insertDuelMatch(match: NewDuelMatch): Promise<void> {
    const { error } = await client.from('duel_matches').insert({
      id: match.id,
      seed: match.seed,
      start_level: match.startLevel,
      cap_level: match.capLevel ?? DUEL_CAP_LEVEL,
      source: match.source ?? 'clone',
      player_a: match.playerA,
      player_b: match.playerB,
      a_rating: match.ratings.a.rating,
      a_deviation: match.ratings.a.deviation,
      a_volatility: match.ratings.a.volatility,
      b_rating: match.ratings.b.rating,
      b_deviation: match.ratings.b.deviation,
      b_volatility: match.ratings.b.volatility,
      rated: match.rated ?? true,
      // Leave it out for NTSC, because an older database doesn't have this column.
      ...(match.region === 'pal' ? { region: 'pal' } : {}),
      ...(match.botKey !== undefined
        ? { bot_key: match.botKey, bot_game_id: match.botGameId, bot_score: match.botScore }
        : {}),
      ...(match.setId !== undefined ? { set_id: match.setId } : {}),
      ...(match.gameNumber !== undefined ? { game_number: match.gameNumber } : {}),
    });
    throwIfDbError('insertDuelMatch', error);
  }

  async function insertDuelSet(set: NewDuelSet): Promise<void> {
    const { error } = await client.from('duel_sets').insert({
      id: set.id,
      format: set.format,
      player_a: set.playerA,
      player_b: set.playerB,
    });
    throwIfDbError('insertDuelSet', error);
  }

  /** Update a set's denormalized win counts and status. */
  async function updateDuelSet(
    id: string,
    patch: { aWins?: number; bWins?: number; status?: DuelSet['status'] },
  ): Promise<void> {
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.aWins !== undefined) row.a_wins = patch.aWins;
    if (patch.bWins !== undefined) row.b_wins = patch.bWins;
    if (patch.status !== undefined) row.status = patch.status;
    const { error } = await client.from('duel_sets').update(row).eq('id', id);
    throwIfDbError('updateDuelSet', error);
  }

  async function getDuelSet(id: string): Promise<DuelSetRecord | null> {
    const { data, error } = await client.from('duel_sets').select('*').eq('id', id).maybeSingle();
    throwIfDbError('getDuelSet', error);
    if (!data) return null;
    const games = await gamesForSets([id]);
    return { set: rowToDuelSet(data), games: games.get(id) ?? [] };
  }

  async function gamesForSets(setIds: readonly string[]): Promise<Map<string, DuelMatchRecord[]>> {
    if (setIds.length === 0) return new Map();
    const { data, error } = await client
      .from('duel_matches')
      .select('*')
      .in('set_id', setIds)
      .order('game_number', { ascending: false });
    throwIfDbError('getDuelSet games', error);
    const records = await toMatchRecords(data ?? []);
    const bySet = new Map<string, DuelMatchRecord[]>();
    for (const record of records) {
      if (!record.match.setId) continue;
      const list = bySet.get(record.match.setId) ?? [];
      list.push(record);
      bySet.set(record.match.setId, list);
    }
    return bySet;
  }

  /** This player's best-of-N sets, newest first, with their games joined. */
  async function getUserDuelSets(userId: string, limit = 50): Promise<DuelSetRecord[]> {
    const { data, error } = await client
      .from('duel_sets')
      .select('*')
      .or(participantOr(userId))
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfDbError('getUserDuelSets', error);
    const sets = (data ?? []).map(rowToDuelSet);
    const games = await gamesForSets(sets.map((s) => s.id));
    return sets.map((set) => ({ set, games: games.get(set.id) ?? [] }));
  }

  async function fetchResults(matchIds: readonly string[]): Promise<Map<string, DuelResult[]>> {
    if (matchIds.length === 0) return new Map();
    const { data, error } = await client.from('duel_results').select('*').in('match_id', matchIds);
    throwIfDbError('getDuelMatch results', error);
    const byMatch = new Map<string, DuelResult[]>();
    for (const result of await Promise.all((data ?? []).map(rowToDuelResult))) {
      const list = byMatch.get(result.matchId) ?? [];
      list.push(result);
      byMatch.set(result.matchId, list);
    }
    return byMatch;
  }

  async function toMatchRecords(rows: readonly DuelMatchRow[]): Promise<DuelMatchRecord[]> {
    const matches = rows.map(rowToDuelMatch);
    const results = await fetchResults(matches.map((m) => m.id));
    return matches.map((match) => ({ match, results: results.get(match.id) ?? [] }));
  }

  async function getDuelMatch(id: string): Promise<DuelMatchRecord | null> {
    const { data, error } = await client
      .from('duel_matches')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    throwIfDbError('getDuelMatch', error);
    if (!data) return null;
    const results = await fetchResults([id]);
    return { match: rowToDuelMatch(data), results: results.get(id) ?? [] };
  }

  async function insertDuelResult(result: NewDuelResult): Promise<void> {
    // The plain column is only for old games.
    const inputsGz = await gzipText(result.inputs);
    const { error } = await client.from('duel_results').insert({
      match_id: result.matchId,
      user_id: result.userId,
      inputs_gz: inputsGz,
      score: result.score,
      lines: result.lines,
      level: result.level,
      end_reason: result.endReason,
      source: result.source ?? 'clone',
      ...(result.relay !== undefined ? { relay: result.relay } : {}),
    });
    throwIfDbError('insertDuelResult', error);
  }

  async function updateDuelResult(
    matchId: string,
    userId: string,
    patch: { verifiedOpponent?: boolean; ratingAfter?: number },
  ): Promise<void> {
    const row: Record<string, unknown> = {};
    if (patch.verifiedOpponent !== undefined) row.verified_opponent = patch.verifiedOpponent;
    if (patch.ratingAfter !== undefined) row.rating_after = patch.ratingAfter;
    if (Object.keys(row).length === 0) return;
    const { error } = await client
      .from('duel_results')
      .update(row)
      .eq('match_id', matchId)
      .eq('user_id', userId);
    throwIfDbError('updateDuelResult', error);
  }

  async function getUserDuelMatches(userId: string, limit = 50): Promise<DuelMatchRecord[]> {
    const { data, error } = await client
      .from('duel_matches')
      .select('*')
      .or(participantOr(userId))
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfDbError('getUserDuelMatches', error);
    return toMatchRecords(data ?? []);
  }

  async function getBotDuelMatches(botKey: string, limit = 1000): Promise<DuelMatchRecord[]> {
    const { data, error } = await client
      .from('duel_matches')
      .select('*')
      .eq('bot_key', botKey)
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfDbError('getBotDuelMatches', error);
    const matches = (data ?? []).map(rowToDuelMatch);
    // Replays are big, so leave them out of the list.
    const rows = await batchedConcat(
      matches.map((m) => m.id),
      async (ids) => {
        const results = await client
          .from('duel_results')
          .select(
            'match_id, user_id, score, lines, level, end_reason, source, verified_opponent, rating_after, created_at',
          )
          .in('match_id', ids);
        throwIfDbError('getBotDuelMatches results', results.error);
        return (results.data ?? []) as DuelResultRow[];
      },
    );
    const results = await Promise.all(rows.map(rowToDuelResult));
    return matches.map((match) => ({
      match,
      results: results.filter((r) => r.matchId === match.id),
    }));
  }

  async function getPlayerDuelRecord(userId: string): Promise<PlayerDuelRecord> {
    const row = rpcRow<PlayerDuelRecordRpcRow>(
      'getPlayerDuelRecord',
      await client.rpc('player_duel_record', { p_user_id: userId }),
    );
    return {
      wins: Number(row?.wins ?? 0),
      losses: Number(row?.losses ?? 0),
      pending: Number(row?.pending ?? 0),
    };
  }

  async function getRecentDuelSeeds(userId: string, limit = RECENT_SEED_WINDOW): Promise<string[]> {
    const { data, error } = await client
      .from('duel_matches')
      .select('seed, created_at')
      .or(participantOr(userId))
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfDbError('getRecentDuelSeeds', error);
    return (data ?? []).map((r) => r.seed);
  }

  async function getDuelLeaderboard(limit = 50): Promise<DuelLeaderboardEntry[]> {
    const { data, error } = await client
      .from('duel_ratings')
      .select('*')
      .order('rating', { ascending: false })
      .limit(limit);
    throwIfDbError('getDuelLeaderboard', error);
    const ratings = (data ?? []).map(rowToDuelRating);
    const userIds = ratings.map((r) => r.userId);
    const [usernames, tags, profiles, records] = await Promise.all([
      identity.getUsernames(userIds),
      identity.getPlayerTags(userIds),
      identity.getPlayerProfiles(userIds),
      client.rpc('player_duel_records', { p_user_ids: userIds }),
    ]);
    const wl = new Map(
      rpcRows<PlayerDuelRecordsRpcRow>('getDuelLeaderboard', records).map((r) => [
        r.user_id,
        { wins: Number(r.wins), losses: Number(r.losses) },
      ]),
    );
    return ratings.map((r) => ({
      userId: r.userId,
      username: usernames.get(r.userId) ?? '(unknown)',
      rating: r.rating,
      games: r.games,
      wins: wl.get(r.userId)?.wins ?? 0,
      losses: wl.get(r.userId)?.losses ?? 0,
      tags: tags.get(r.userId) ?? [],
      country: profiles.get(r.userId)?.country ?? null,
    }));
  }

  async function getDuelSelfRank(
    userId: string,
  ): Promise<{ rank: number; total: number; rating: number; games: number } | null> {
    const mine = await client
      .from('duel_ratings')
      .select('rating, games')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getDuelSelfRank', mine.error);
    if (!mine.data) return null;
    const myRow = mine.data;
    const [better, total] = await Promise.all([
      client
        .from('duel_ratings')
        .select('*', { count: 'exact', head: true })
        .gt('rating', myRow.rating),
      client.from('duel_ratings').select('*', { count: 'exact', head: true }),
    ]);
    throwIfDbError('getDuelSelfRank', better.error);
    throwIfDbError('getDuelSelfRank', total.error);
    return {
      rank: (better.count ?? 0) + 1,
      total: total.count ?? 0,
      rating: myRow.rating,
      games: myRow.games,
    };
  }

  return {
    ...identity,
    getDuelConfig,
    getDuelRating,
    applyDuelRating,
    insertDuelMatch,
    insertDuelSet,
    updateDuelSet,
    getDuelSet,
    getUserDuelSets,
    getDuelMatch,
    insertDuelResult,
    updateDuelResult,
    getUserDuelMatches,
    getBotDuelMatches,
    getPlayerDuelRecord,
    getRecentDuelSeeds,
    getDuelLeaderboard,
    getDuelSelfRank,
  };
}
