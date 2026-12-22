/** What the database returns. */

import type { Line } from '@trainer/core';
import type { BoardMetrics } from '@trainer/core';
import type { ComboTable } from '@trainer/core';
import type { Piece } from '@trainer/core';
import type { Placement } from '@trainer/core';

import type {
  BotGameEndReason,
  DuelEndReason,
  DuelSetStatus,
  PlayerTag,
  SubscriptionStatus,
} from './types.js';

export interface PuzzleRow {
  id: string;
  number: number | null;
  board: string;
  piece1: string;
  piece2: string;
  optimal_line: Line;
  optimal_metrics: BoardMetrics;
  rating: number;
  deviation: number;
  volatility: number;
  skill_mean: number | null;
  skill_variance: number | null;
  skill_model_version: string | null;
  skill_prior_version: string | null;
  created_at: string;
  colors: string | null;
  combos: ComboTable | null;
  /** Puzzle type-tags; `text[]` defaulting to `{}` (never null). */
  tags: string[];
  markers: string[];
  accept_count: number | null;
  margin: number | null;
  /** Soft-delete flag: `false` once culled. */
  active: boolean;
}

export type PublicPuzzleRow = Omit<
  PuzzleRow,
  'skill_mean' | 'skill_variance' | 'skill_model_version' | 'skill_prior_version'
>;

/** Postgres row shape for a user's persisted rating. */
export interface UserRatingRow {
  user_id: string;
  rating: number;
  deviation: number;
  volatility: number;
  skill_mean: number | null;
  skill_variance: number | null;
  skill_last_at: string | null;
  skill_model_version: string | null;
  updated_at: string;
}

export interface AttemptRow {
  id: string;
  user_id: string;
  puzzle_id: string;
  user_line: readonly Placement[];
  solved: boolean;
  score: number | null;
  rating_before: number | null;
  rating_after: number | null;
  rating_model_version: string | null;
  rated: boolean;
  created_at: string;
}

export interface PuzzleRatingModelRow {
  singleton: boolean;
  active_version: string;
  prior_version: string;
  updated_at: string;
}

export interface PuzzleSkillSettlementRpcRow {
  attempt_id: string;
  created_at: string;
  rating_before: number;
  rating_after: number;
}

export interface SoloGameRow {
  id: string;
  user_id: string;
  start_level: number;
  score: number;
  lines: number;
  level: number;
  seed: string | null;
  source: string;
  backfilled: boolean;
  test_game: boolean;
  game_type: string | null;
  inputs_gz: string | null;
  /** The stored recording's kind: 'replay', 'stub', or null. */
  recording: string | null;
  played_at: string;
}

/** Postgres row shape for a user's persisted preferences. */
export interface UserPrefsRow {
  user_id: string;
  bindings: Record<string, string>;
  muted: boolean;
  updated_at: string;
}

/** Postgres row shape for a player's claimed public handle. */
export interface UserHandleRow {
  user_id: string;
  handle: string;
  created_at: string;
}

export interface PlayerTagRow {
  user_id: string;
  tag: PlayerTag;
  granted_at: string;
  granted_by: string | null;
}

/** Postgres row shape for a player's chosen visual identity. */
export interface PlayerProfileRow {
  user_id: string;
  avatar_piece: Piece | null;
  avatar_rotation: number | null;
  avatar_level: number | null;
  avatar_scale: number | null;
  glitch_level: number | null;
  country: string | null;
  card_slot_1: string | null;
  card_slot_2: string | null;
  card_slot_3: string | null;
  /** The Pro card accent; a CARD_ACCENT_KEYS value or null. */
  card_accent: string | null;
  updated_at: string;
}

/** Postgres row shape for a player's duel-pool rating. */
export interface DuelRatingRow {
  user_id: string;
  rating: number;
  deviation: number;
  volatility: number;
  games: number;
  updated_at: string;
}

export interface DuelMatchRow {
  id: string;
  seed: string;
  start_level: number;
  cap_level: number;
  source: string;
  player_a: string;
  player_b: string;
  a_rating: number;
  a_deviation: number;
  a_volatility: number;
  b_rating: number;
  b_deviation: number;
  b_volatility: number;
  rated: boolean;
  /** Cartridge region both engines ran: 'ntsc' or 'pal'. */
  region: string;
  bot_key: string | null;
  bot_game_id: string | null;
  bot_score: number | null;
  set_id: string | null;
  game_number: number;
  created_at: string;
}

export interface DuelSetRow {
  id: string;
  format: string;
  player_a: string;
  player_b: string;
  a_wins: number;
  b_wins: number;
  // The database only allows these four.
  status: DuelSetStatus;
  created_at: string;
  updated_at: string;
}

export interface BotPersonaRow {
  key: string;
  name: string;
  rating: number;
  deviation: number;
  volatility: number;
  home_levels: number[];
  params: unknown;
  model_version: number;
  country: string | null;
  avatar_piece: Piece | null;
  avatar_rotation: number | null;
  avatar_level: number | null;
  anchor_rating: number | null;
  updated_at: string;
}

export interface BotGameRow {
  id: string;
  persona_key: string;
  seed: string;
  start_level: number;
  inputs_gz: string;
  score: number;
  lines: number;
  level: number;
  end_reason: BotGameEndReason;
  model_version: number;
  created_at: string;
}

/** Postgres row shape for one player's submitted side of a duel. */
export interface DuelResultRow {
  match_id: string;
  user_id: string;
  inputs: string | null;
  inputs_gz: string | null;
  score: number;
  lines: number;
  level: number;
  end_reason: DuelEndReason;
  source: string;
  verified_opponent: boolean;
  rating_after: number | null;
  relay: 'peer' | 'supabase' | null;
  created_at: string;
}

/** Postgres row shape for a player's subscription. */
export interface SubscriptionRow {
  user_id: string;
  provider: string;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  status: SubscriptionStatus;
  current_period_end: string | null;
  cancel_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Postgres row shape for the admin email allowlist, `is_admin`'s backing table. */
export interface AdminEmailRow {
  email: string;
  note: string | null;
  created_at: string;
}

export interface PuzzleFlagRow {
  id: string;
  puzzle_id: string;
  user_id: string;
  action: 'flag' | 'cull';
  comment: string | null;
  created_at: string;
}

export interface PuzzleStarRatingRow {
  user_id: string;
  puzzle_id: string;
  stars: number;
  created_at: string;
  updated_at: string;
}

export interface DuelConfigRow {
  id: boolean;
  allow_guest_ranked: boolean;
}

export interface ClientErrorRow {
  id: string;
  user_id: string | null;
  message: string;
  stack: string | null;
  context: string | null;
  created_at: string;
}

/** Exactly one of `solo_game_id` and `duel_match_id` is set. */
export interface GameFavoriteRow {
  id: string;
  user_id: string;
  solo_game_id: string | null;
  duel_match_id: string | null;
  created_at: string;
}

/** Only bests that came from a browser. */
export interface SoloLevelPbRow {
  user_id: string;
  start_level: number;
  score: number;
  lines: number;
  seed: string | null;
  updated_at: string;
}

// What each database function returns.

export interface PlayerPuzzleSummaryRpcRow {
  rating: number | null;
  rank: number | null;
  total: number | null;
  rated_count: number;
  solved: number;
  all_attempt_count: number;
  all_solved: number;
}

export interface PuzzleSolveStatsRpcRow {
  total: number;
  solved: number;
}

export interface StarStatsRpcRow {
  avg: number;
  count: number;
}

export interface PuzzleRankPercentileRpcRow {
  rank: number;
  total: number;
}

export interface PlayerTypeAccuracyRpcRow {
  tag: string;
  attempts: number;
  solved: number;
}

/** RPC row from `player_puzzle_trend`: one row per rated attempt, oldest first. */
export interface PlayerPuzzleTrendRpcRow {
  rating_after: number;
  created_at: string;
}

export interface PlayerSoloSummaryRpcRow {
  best: number | null;
  reached_level: number | null;
  maxouts: number;
  rollovers: number;
  start_level: number | null;
  games: number;
  lines: number;
}

export interface PlayerPalSummaryRpcRow {
  best: number | null;
  lines: number;
  games: number;
}

/** RPC row from `player_pb_trend`: one row per point on the personal-best climb. */
export interface PlayerPbTrendRpcRow {
  pb: number;
  played_at: string;
}

/** RPC row from `player_recent_attempts`: one public recent-attempt event, newest first. */
export interface PlayerRecentAttemptRpcRow {
  id: string;
  solved: boolean;
  rating_before: number | null;
  rating_after: number | null;
  created_at: string;
  tags: string[] | null;
}

/** RPC row from `player_puzzle_history`: one public metadata-only attempt row, newest first. */
export interface PlayerPuzzleHistoryRpcRow {
  id: string;
  puzzle_id: string;
  number: number | null;
  difficulty: number | null;
  solved: boolean;
  rating_before: number | null;
  rating_after: number | null;
  created_at: string;
  tags: string[] | null;
}

/** RPC row from `player_recent_solo_games`: one public recent solo game, newest first. */
export interface PlayerRecentSoloGameRpcRow {
  id: string;
  score: number;
  start_level: number;
  game_type: string | null;
  played_at: string;
}

export interface PlayerDuelRecordsRpcRow {
  user_id: string;
  wins: number;
  losses: number;
}

export interface PlayerDuelRecordRpcRow {
  wins: number;
  losses: number;
  pending: number;
}

/** RPC row from `puzzle_leaderboard`: one ranked row per call, best rating first. */
export interface PuzzleLeaderboardRpcRow {
  rank: number;
  user_id: string;
  rating: number;
  solved: number;
  accuracy: number;
}

/** RPC row from `solo_leaderboard`: one ranked row per call, best score first. */
export interface SoloLeaderboardRpcRow {
  rank: number;
  user_id: string;
  best: number;
  maxouts: number;
  rollovers: number;
  lines: number;
  games: number;
}

export interface SoloLinesBestRpcRow {
  lines: number;
  level: number;
}

export interface SoloRankRpcRow {
  rank: number;
  total: number;
  best: number;
  maxouts: number;
  rollovers: number;
  lines: number;
  games: number;
}

export interface PlayerLevelPbsRpcRow {
  start_level: number;
  score: number | string;
  lines: number;
}
