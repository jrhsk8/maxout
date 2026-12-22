/** Everything the site does with the database starts here. */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { PuzzleTag } from '@trainer/core';

import { createAdminAccess } from './admin-access.js';
import { type BotBankAccess, createBotBankAccess } from './bot-bank.js';
import type { Database } from './database.js';
import { createDuelAccess, type DuelAccess } from './duels.js';
import { createFavoritesAccess } from './favorites.js';
import type { MatchmadePuzzleRequest } from './matchmaking.js';
import { createPlayerAccess } from './player-access.js';
import { createPruneAccess, type FavoriteKey } from './prune-access.js';
import type { PuzzleScanColumn, PuzzleScanFilter, PuzzleScanRow } from './puzzle-access.js';
import { createPuzzleAccess } from './puzzle-access.js';
import { createPuzzleRatingAccess } from './puzzle-rating-access.js';
import { createPuzzleReviewAccess, type PuzzleReviewAccess } from './puzzle-review-access.js';
import { createSoloGameAccess } from './solo-games.js';
import { createSubscriptionAccess } from './subscription-access.js';

export { TABLE_PUZZLES } from './puzzle-access.js';
export type { PuzzleScanColumn, PuzzleScanFilter, PuzzleScanRow } from './puzzle-access.js';
export { RECENT_PUZZLE_WINDOW } from './player-access.js';
import type {
  Attempt,
  AttemptHistoryEntry,
  GameFavorite,
  LevelPb,
  NewAttempt,
  NewClientError,
  NewFavorite,
  NewPuzzle,
  NewSoloGame,
  PalSoloSummary,
  PlayerGrants,
  PlayerProfileStats,
  PlayerPuzzleHistoryEntry,
  PlayerRecentAttempt,
  PlayerRecentSoloGame,
  PrunableDuelResult,
  PrunableSoloGame,
  Puzzle,
  PuzzleLeaderboardEntry,
  PuzzleLeaderboardSelf,
  PuzzleRankPercentile,
  PuzzleRow,
  PuzzleSkillSettlementInput,
  PuzzleSkillSettlementResult,
  SoloGameRecord,
  SoloLeaderboardEntry,
  SoloLeaderboardSelf,
  SoloLinesBest,
  Subscription,
  UserPrefs,
  UserRating,
} from './types.js';

export const SEED_RATING = 1500;

export const SEED_DEVIATION = 350;
export const SEED_VOLATILITY = 0.06;

export function createSupabaseClient(
  url: string,
  key: string,
  options: { persistSession?: boolean } = {},
): SupabaseClient<Database> {
  const persist = options.persistSession ?? false;
  return createClient<Database>(url, key, {
    auth: { persistSession: persist, autoRefreshToken: persist },
  });
}

// Grouped by who's allowed to call them. The rules are at the bottom of schema.sql.

export interface PublicBankReads {
  getPuzzle(id: string): Promise<Puzzle | null>;
  /** Fetches a puzzle by its stable human-friendly number; null if absent. */
  getPuzzleByNumber(number: number): Promise<Puzzle | null>;
  pickPuzzleByTags(
    tags: readonly PuzzleTag[],
    opts?: { excludeIds?: readonly string[]; random?: () => number },
  ): Promise<Puzzle | null>;
  countPuzzles(): Promise<number>;
  getPuzzleSolveStats(puzzleId: string): Promise<{ total: number; solved: number }>;
  getStarStats(puzzleId: string): Promise<{ avg: number; count: number }>;
  /** Works for anyone's game, because shared links need it. */
  getSoloGame(id: string): Promise<SoloGameRecord | null>;
}

/** Only your own rows. */
export interface OwnRowAccess {
  getMatchmadePuzzle(opts: MatchmadePuzzleRequest): Promise<Puzzle | null>;
  getUserRating(userId: string): Promise<UserRating | null>;
  upsertUserRating(rating: UserRating): Promise<UserRating>;
  insertAttempt(attempt: NewAttempt): Promise<Attempt>;
  getUserAttempts(userId: string): Promise<Attempt[]>;
  getPlayerPuzzleSummary(userId: string): Promise<{ rating: number | null; solvedCount: number }>;
  getUserAttemptHistory(userId: string): Promise<AttemptHistoryEntry[]>;
  getRecentAttemptedPuzzleIds(userId: string, limit?: number): Promise<string[]>;
  /** Puzzles they've tried and never solved, oldest first. */
  getMissPuzzleIds(userId: string): Promise<string[]>;
  insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord>;
  deleteSoloGames(userId: string, ids: readonly string[]): Promise<void>;
  getUserSoloGames(userId: string): Promise<SoloGameRecord[]>;
  getSoloGameLog(id: string): Promise<string | null>;
  getPersonalBest(userId: string): Promise<number | null>;
  getPalSummary(userId: string): Promise<PalSoloSummary>;
  /** Only works for yourself. */
  getPalLevelBests(userId: string): Promise<LevelPb[]>;
  getSoloLinesBest(userId: string): Promise<SoloLinesBest | null>;
  insertClientError(report: NewClientError): Promise<void>;
  getUserPrefs(userId: string): Promise<UserPrefs | null>;
  upsertUserPrefs(prefs: UserPrefs): Promise<UserPrefs>;
  /** They can change it later. */
  upsertStarRating(userId: string, puzzleId: string, stars: number): Promise<void>;
  getMyStarRating(userId: string, puzzleId: string): Promise<number | null>;
  getPuzzleRankPercentile(): Promise<PuzzleRankPercentile | null>;
  getPlayerProfileStats(userId: string): Promise<PlayerProfileStats>;
  /** Never includes their moves, because that would give the answers away. */
  getPlayerRecentAttempts(userId: string, limit?: number): Promise<PlayerRecentAttempt[]>;
  getPlayerPuzzleHistory(userId: string, limit?: number): Promise<PlayerPuzzleHistoryEntry[]>;
  getPlayerRecentSoloGames(userId: string, limit?: number): Promise<PlayerRecentSoloGame[]>;
  /** Only works for yourself. */
  getSubscription(userId: string): Promise<Subscription | null>;
  /** Still true while Stripe is retrying a failed payment. */
  isPro(): Promise<boolean>;
  createBillingSessionUrl(
    request: { kind: 'checkout'; plan: 'monthly' | 'annual' } | { kind: 'portal' },
  ): Promise<string>;
  addFavorite(userId: string, fav: NewFavorite): Promise<GameFavorite>;
  removeFavorite(userId: string, fav: NewFavorite): Promise<void>;
  getUserFavorites(userId: string): Promise<GameFavorite[]>;
  /** This player's best run at every start level they have played. */
  getPlayerLevelPbs(userId: string): Promise<LevelPb[]>;
  /** Only saves it if it beats the one that's there. */
  upsertLevelPbClaim(
    userId: string,
    claim: { startLevel: number; score: number; lines: number; seed: string | null },
  ): Promise<void>;
}

export interface PuzzleRatingAccess {
  settlePuzzleSkillAttempt(input: PuzzleSkillSettlementInput): Promise<PuzzleSkillSettlementResult>;
}

export interface LeaderboardReads {
  getSoloLeaderboard(limit?: number, l39Only?: boolean): Promise<SoloLeaderboardEntry[]>;
  getSoloRank(userId: string, l39Only?: boolean): Promise<SoloLeaderboardSelf | null>;
  getPuzzleLeaderboard(limit?: number): Promise<PuzzleLeaderboardEntry[]>;
  getPuzzleLeaderboardSelf(userId: string): Promise<PuzzleLeaderboardSelf | null>;
}

export interface AdminAccess {
  isAdmin(): Promise<boolean>;
  /** Only admins can. */
  flagPuzzle(input: { puzzleId: string; userId: string; comment: string }): Promise<void>;
  /** Turns the puzzle off and saves the reason. */
  cullPuzzle(input: { puzzleId: string; userId: string; reason?: string }): Promise<void>;
  setPuzzleActive(puzzleId: string, active: boolean): Promise<void>;
  getPlayerGrants(userId: string): Promise<PlayerGrants>;
  setComp(userId: string, enabled: boolean): Promise<void>;
  setAdmin(userId: string, enabled: boolean): Promise<void>;
}

/** Only works with the service role key, on your own computer. */

export interface ServiceRoleAccess {
  insertPuzzle(puzzle: NewPuzzle): Promise<Puzzle>;
  insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]>;
  deleteAllPuzzles(): Promise<number>;
  scanPuzzles<C extends PuzzleScanColumn>(
    columns: readonly C[],
    filter?: PuzzleScanFilter,
  ): Promise<PuzzleScanRow<C>[]>;
  bulkUpdatePuzzles(ids: readonly string[], patch: Record<string, unknown>): Promise<number>;
  bulkSetPuzzlesActive(ids: readonly string[], active: boolean): Promise<number>;
  bulkDeletePuzzles(ids: readonly string[]): Promise<number>;
  applyPuzzlePatches(
    updates: readonly { id: string; patch: Record<string, unknown> }[],
  ): Promise<{ updated: number; failures: { id: string; message: string }[] }>;
  /** Full puzzle rows (every column, `select('*')`) by id, batched. */
  getPuzzlesByIds(ids: readonly string[]): Promise<PuzzleRow[]>;
  /** `getPuzzlesByIds`, keyed by the stable human-friendly `number` instead. */
  getPuzzlesByNumbers(numbers: readonly number[]): Promise<PuzzleRow[]>;
  getPuzzleReview: PuzzleReviewAccess['getPuzzleReview'];
  listPrunableSoloGames(): Promise<PrunableSoloGame[]>;
  listPrunableDuelResults(): Promise<PrunableDuelResult[]>;
  getAllSubscriptions(): Promise<Subscription[]>;
  listAllFavorites(): Promise<FavoriteKey[]>;
  clearSoloGameLogs(ids: readonly string[]): Promise<void>;
  clearDuelResultLogs(keys: readonly { matchId: string; userId: string }[]): Promise<void>;
}

export interface DataAccess
  extends
    PublicBankReads,
    OwnRowAccess,
    LeaderboardReads,
    PuzzleRatingAccess,
    AdminAccess,
    ServiceRoleAccess,
    DuelAccess,
    BotBankAccess {}

export function createDataAccess(client: SupabaseClient<Database>): DataAccess {
  return {
    ...createPuzzleAccess(client),
    ...createPuzzleRatingAccess(client),
    ...createPlayerAccess(client),
    ...createSoloGameAccess(client),
    ...createAdminAccess(client),
    ...createSubscriptionAccess(client),
    ...createDuelAccess(client),
    ...createBotBankAccess(client),
    ...createFavoritesAccess(client),
    ...createPruneAccess(client),
    ...createPuzzleReviewAccess(client),
  };
}
