/** The types the site and the generator share. */

import type { Line } from '@trainer/core';
import type { BoardMetrics } from '@trainer/core';
import type { Piece } from '@trainer/core';
import type { Placement } from '@trainer/core';
import type { ComboTable } from '@trainer/core';
import type { PuzzleTag } from '@trainer/core';

export type { ComboEntry, ComboTable } from '@trainer/core';
export type { PuzzleTag } from '@trainer/core';

/** Glicko-2 rating triple carried by both players and puzzles. */
export interface Glicko {
  rating: number;
  deviation: number;
  volatility: number;
}

export interface PlayerPuzzleSkillState {
  mean: number;
  variance: number;
  lastAt: string | null;
  modelVersion: string;
}

export interface PuzzleDifficultyState {
  mean: number;
  variance: number;
  modelVersion: string;
  priorVersion: string;
}

export interface Puzzle {
  id: string;
  number: number;
  /** 200-char board encoding (see the @trainer/core board model). */
  board: string;
  piece1: Piece;
  piece2: Piece;
  optimalLine: Line;
  optimalMetrics: BoardMetrics;
  glicko: Glicko;
  /** Precise replacement-model state; null before the atomic cutover. */
  difficulty?: PuzzleDifficultyState | null;
  /** '0' is empty. '1', '2' and '3' are the level's three colors. */
  colors: string;
  combos: ComboTable;
  tags: PuzzleTag[];
  /** Why the puzzle search kept this one. */
  markers: string[];
  /** How many answers pass, and how far ahead the best one is. */
  acceptCount: number | null;
  margin: number | null;
}

/** The fields needed to create a puzzle (id and rating default server-side). */
export interface NewPuzzle {
  board: string;
  piece1: Piece;
  piece2: Piece;
  optimalLine: Line;
  optimalMetrics: BoardMetrics;
  /** Optional seed rating; defaults to the flat seed if omitted. */
  glicko?: Partial<Glicko>;
  difficulty?: PuzzleDifficultyState;
  colors?: string;
  combos?: ComboTable;
  /** Puzzle type-tags; omitting defaults to `[]`. */
  tags?: PuzzleTag[];
  markers?: string[];
  acceptCount?: number;
  margin?: number;
  /** False adds it turned off, so nobody gets it. */
  active?: boolean;
}

export interface UserRating extends Glicko {
  userId: string;
  /** Precise replacement-model state; null before the atomic cutover. */
  skill?: PlayerPuzzleSkillState | null;
}

export interface Attempt {
  id: string;
  userId: string;
  puzzleId: string;
  userLine: readonly Placement[];
  solved: boolean;
  /** Null when the move wasn't in the puzzle's list. */
  score: number | null;
  ratingBefore?: number | null;
  /** The player's rating immediately after this attempt (the trend point). */
  ratingAfter: number | null;
  ratingModelVersion?: string | null;
  /** False for shared links and review. */
  rated: boolean;
  createdAt: string;
}

/** 'video' is a game read from a recording. */
export type SoloGameSource = 'clone' | 'console' | 'video';

export type SoloRecordingKind = 'replay' | 'stub';

export interface SoloGameRecord {
  id: string;
  userId: string;
  startLevel: number;
  score: number;
  lines: number;
  level: number;
  /** Null for console games, because the console picked it. */
  seed: string | null;
  source: SoloGameSource;
  backfilled: boolean;
  /** A bot game put in someone's history to look at. It never counts as a best. */
  testGame: boolean;
  /** A Gym mode, like 'floor:4'. */
  gameType: string | null;
  recording: SoloRecordingKind | null;
  playedAt: string;
}

export type NewSoloGame = Omit<
  SoloGameRecord,
  'id' | 'playedAt' | 'backfilled' | 'source' | 'testGame' | 'gameType' | 'recording'
> & {
  backfilled?: boolean;
  source?: SoloGameSource;
  /** Defaults to false; only the lab death-investigation script sets it. */
  testGame?: boolean;
  /** Omitted for ordinary play; present only for a Gym practice-mode game. */
  gameType?: string;
  /** The replay, gzipped. */
  inputsGz?: string;
  /** 'stub' means we only have the score. */
  recording?: SoloRecordingKind;
};

export interface NewClientError {
  userId: string | null;
  message: string;
  stack?: string;
  /** Where it happened: the app view / url fragment, never query secrets. */
  context?: string;
}

export const SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'past_due',
  'canceled',
  'comped',
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface Subscription {
  userId: string;
  provider: string;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  status: SubscriptionStatus;
  /** The paid period's current end, or null (a comp grant has none). */
  currentPeriodEnd: string | null;
  /** When a scheduled cancellation takes effect, or null if none is scheduled. */
  cancelAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrunableSoloGame {
  id: string;
  userId: string;
  startLevel: number;
  score: number;
  lines: number;
  playedAt: string;
}

export interface PrunableDuelResult {
  matchId: string;
  userId: string;
  startLevel: number;
  score: number;
  lines: number;
  createdAt: string;
}

export interface PlayerGrants {
  isPro: boolean;
  admin: boolean;
  adminEligible: boolean;
  ownerAdmin: boolean;
}

/** A user's persisted preferences. */
export interface UserPrefs {
  userId: string;
  bindings: Record<string, string>;
  muted?: boolean;
}

/** An attempt enriched with its puzzle's current rating, for the History view. */
export interface AttemptHistoryEntry extends Attempt {
  difficulty: number | null;
  /** The attempted puzzle's stable, human-friendly number. */
  number: number | null;
  /** The attempted puzzle's type-tags, joined for per-type accuracy stats. */
  tags: PuzzleTag[];
}

export interface NewAttempt {
  userId: string;
  puzzleId: string;
  userLine: readonly Placement[];
  solved: boolean;
  /** The attempt's 0-100 combo quality score; omit or null when unranked. */
  score?: number | null;
  /** The player's rating after this attempt, for the rating history chart. */
  ratingAfter?: number;
  ratingModelVersion?: string;
  /** False records the attempt without a rating move; omitted = rated. */
  rated?: boolean;
}

/** Sending the same one twice only counts once. */
export interface PuzzleSkillSettlementInput {
  attemptId: string;
  modelVersion: string;
  userId: string;
  puzzleId: string;
  userLine: readonly Placement[];
  solved: boolean;
  score: number | null;
}

export interface PuzzleSkillSettlementResult {
  attemptId: string;
  createdAt: string;
  ratingBefore: number;
  ratingAfter: number;
}

// --- Ranked duels ---

/** Changing this row takes effect right away. */
export interface DuelConfig {
  allowGuestRanked: boolean;
}

export interface PuzzleRankPercentile {
  rank: number;
  total: number;
}

/** One puzzle type's solve accuracy for a player (public-profile aggregate). */
export interface PlayerTypeAccuracy {
  tag: string;
  attempts: number;
  solved: number;
}

export interface PlayerRatingPoint {
  ratingAfter: number;
  createdAt: string;
}

/** A player's solo bests, for their profile. */
export interface PlayerSoloSummary {
  best: number | null;
  reachedLevel: number | null;
  maxouts: number;
  /** Earned games at or past 1,600,000, the rollover line. */
  rollovers: number;
  startLevel: number | null;
  /** Earned-game count (test games excluded); the History Solo strip's Games. */
  games: number;
  lines: number;
}

/** Their best game by lines, so it has the level too. */
export interface SoloLinesBest {
  lines: number;
  level: number;
}

export interface PlayerDuelRecord {
  wins: number;
  losses: number;
  pending: number;
}

export interface PlayerProfileStats {
  /** The target's puzzle (stacking) rating, or null before they have rated. */
  puzzleRating: number | null;
  rank: PuzzleRankPercentile | null;
  ratedCount: number;
  solved: number;
  /** Per-type solve accuracy, one row per puzzle tag they have attempted. */
  accuracy: PlayerTypeAccuracy[];
  /** The puzzle-rating trend series (value + time), oldest first. */
  puzzleTrend: PlayerRatingPoint[];
  solo: PlayerSoloSummary;
  /** The personal-best climb: the running-max solo score series, oldest first. */
  pbTrend: number[];
  pal: PalSoloSummary;
}

/** One public recent-attempt event for another player's activity feed. */
export interface PlayerRecentAttempt {
  id: string;
  solved: boolean;
  ratingBefore?: number | null;
  ratingAfter: number | null;
  createdAt: string;
  tags: PuzzleTag[];
}

export interface PlayerPuzzleHistoryEntry {
  id: string;
  puzzleId: string;
  number: number | null;
  difficulty: number | null;
  solved: boolean;
  ratingBefore?: number | null;
  ratingAfter: number | null;
  createdAt: string;
  tags: PuzzleTag[];
}

/** One public recent solo game for another player's activity feed. */
export interface PlayerRecentSoloGame {
  id: string;
  score: number;
  startLevel: number;
  /** The Gym practice-mode code ('crunch:15'), or null for ordinary play. */
  gameType: string | null;
  playedAt: string;
}

export interface ClaimedUsername {
  userId: string;
  username: string;
  createdAt: string;
}

/** schema.sql has the same list, so change both. */
export const PLAYER_TAGS = ['paid', 'developer', 'ctm-winner', 'ctwc-winner'] as const;

export type PlayerTag = (typeof PLAYER_TAGS)[number];

/** Levels 138 to 191, where the game reads colors from the wrong place. */
export const GLITCH_LEVEL_MIN = 138;
export const GLITCH_LEVEL_MAX = 191;

/** `glitchLevel` only shows while they have Pro. */
export interface PlayerProfile {
  userId: string;
  piece: Piece | null;
  rotation: number | null;
  level: number | null;
  scale: number | null;
  glitchLevel: number | null;
  country: string | null;
  cardSlots: readonly (CardStatKey | null)[] | null;
  /** The Pro-only card accent, or null for the plain ground. */
  cardAccent: CardAccentKey | null;
}

export const CARD_STAT_KEYS = [
  'solo.reachedLevel',
  'solo.maxouts',
  'solo.rollovers',
  'solo.bestScore',
  'solo.games',
  'solo.lines',
  'solo.startLevel',
  'ranked.rating',
  'ranked.record',
  'ranked.games',
  'puzzles.rating',
  'puzzles.solved',
  'puzzles.rank',
  'puzzles.accuracy',
] as const;

export type CardStatKey = (typeof CARD_STAT_KEYS)[number];

export function isCardStatKey(value: unknown): value is CardStatKey {
  return typeof value === 'string' && (CARD_STAT_KEYS as readonly string[]).includes(value);
}

export const CARD_ACCENT_KEYS = ['clay', 'blue', 'teal', 'orange', 'lavender'] as const;

export type CardAccentKey = (typeof CARD_ACCENT_KEYS)[number];

export function isCardAccentKey(value: unknown): value is CardAccentKey {
  return typeof value === 'string' && (CARD_ACCENT_KEYS as readonly string[]).includes(value);
}

export type DuelMatchSource = 'clone' | 'console';

/** How one player's duel side was played. */
export type DuelResultSource = 'clone' | 'capture';

/** Separate from the puzzle rating, because playing a match is a different skill. */
export interface DuelRating extends Glicko {
  userId: string;
  games: number;
}

export type DuelEndReason = 'topout' | 'capped' | 'abandoned';

export type DuelFinishReason = Exclude<DuelEndReason, 'abandoned'>;

export interface DuelMatch {
  id: string;
  /** 6-hex-digit Gym RNG seed (e.g. "CAFE01"), same for both sides. */
  seed: string;
  startLevel: number;
  /** Matches end at this level as 'capped' (49; solo play is uncapped). */
  capLevel: number;
  /** Where the game was played: 'clone' (the in-app engine) or 'console'. */
  source: DuelMatchSource;
  playerA: string;
  playerB: string;
  ratings: { a: Glicko; b: Glicko };
  /** False for casual challenge-link matches: recorded, not rated. */
  rated: boolean;
  region: 'ntsc' | 'pal';
  botKey: string | null;
  botGameId: string | null;
  botScore: number | null;
  setId: string | null;
  gameNumber: number;
  createdAt: string;
}

export interface NewDuelMatch {
  /** Client-generated (crypto.randomUUID) so both sides know it pre-insert. */
  id: string;
  seed: string;
  startLevel: number;
  playerA: string;
  playerB: string;
  ratings: { a: Glicko; b: Glicko };
  capLevel?: number;
  source?: DuelMatchSource;
  /** Defaults true; false for casual challenge matches. */
  rated?: boolean;
  /** Defaults 'ntsc'; 'pal' for a friendly PAL challenge. */
  region?: 'ntsc' | 'pal';
  botKey?: string;
  botGameId?: string;
  botScore?: number;
  setId?: string;
  gameNumber?: number;
}

export type DuelFormat = 'bo1' | 'bo3' | 'bo5' | 'bo7';

/** A player's queue-time format preference: 'any' pairs with either. */
export type DuelFormatChoice = DuelFormat | 'any';

export type DuelSetStatus = 'live' | 'complete' | 'abandoned' | 'voided';

export interface DuelSet {
  id: string;
  format: DuelFormat;
  playerA: string;
  playerB: string;
  aWins: number;
  bWins: number;
  status: DuelSetStatus;
  createdAt: string;
  updatedAt: string;
}

export interface NewDuelSet {
  id: string;
  format: DuelFormat;
  playerA: string;
  playerB: string;
}

/** A set joined with its games (newest game first), for history. */
export interface DuelSetRecord {
  set: DuelSet;
  games: DuelMatchRecord[];
}

export interface DuelResult {
  matchId: string;
  userId: string;
  inputs: string;
  score: number;
  lines: number;
  level: number;
  endReason: DuelEndReason;
  /** For 'capture', `inputs` is what we read off the screen. */
  source: DuelResultSource;
  verifiedOpponent: boolean;
  /** This player's duel rating after the game; null until rated. */
  ratingAfter: number | null;
  /** How the two browsers talked: straight to each other, or through Supabase. */
  relay?: 'peer' | 'supabase' | null;
  createdAt: string;
}

export interface NewDuelResult {
  matchId: string;
  userId: string;
  inputs: string;
  score: number;
  lines: number;
  level: number;
  endReason: DuelEndReason;
  /** Defaults 'clone'; 'capture' marks `inputs` as an event stream. */
  source?: DuelResultSource;
  relay?: 'peer' | 'supabase';
}

export interface DuelMatchRecord {
  match: DuelMatch;
  results: DuelResult[];
}

export interface DuelLeaderboardEntry {
  userId: string;
  username: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  tags: PlayerTag[];
  /** The player's opted-in country (alpha-2), or null for no flag. */
  country: string | null;
}

export interface SoloLeaderboardEntry {
  userId: string;
  rank: number;
  best: number;
  maxouts: number;
  rollovers: number;
  lines: number;
  games: number;
}

export interface SoloLeaderboardSelf {
  userId: string;
  rank: number;
  total: number;
  best: number;
  maxouts: number;
  rollovers: number;
  lines: number;
  games: number;
}

export interface PuzzleLeaderboardEntry {
  userId: string;
  rank: number;
  rating: number;
  solved: number;
  accuracy: number;
}

export interface PuzzleLeaderboardSelf {
  userId: string;
  rank: number;
  total: number;
  rating: number;
  solved: number;
  accuracy: number;
}

export type BotGameEndReason = 'topout' | 'capped' | 'maxframes';

/** The settings a bot plays with. `player-model.ts` in the generator says what each one does. */
export interface BotParams {
  speed?: { das?: boolean; tapFrames?: number; reactionFrames?: readonly [number, number] };
  quirks?: {
    quickTap?: boolean;
    centerWell?: boolean;
    burnShy?: boolean;
    tallStacker?: boolean;
    hesitator?: boolean;
    leftLean?: boolean;
    pureTetris?: unknown;
  };
  baseErrorRate?: number;
  tuckSkill?: number;
  recoveryFactor?: number;
  perGameVolatility?: number;
}

export interface BotPersonaRecord extends Glicko {
  key: string;
  name: string;
  /** Start levels this persona has banked games at (subset of 6/9/12/15/18/19). */
  homeLevels: number[];
  modelVersion: number;
  /** Set once by hand, so a bot never changes its look. */
  country: string | null;
  avatarPiece: Piece | null;
  avatarRotation: number | null;
  avatarLevel: number | null;
  /** The rating it started with. We compare `rating` to it. */
  anchorRating: number | null;
  params?: BotParams;
}

export interface BotGameRecord {
  id: string;
  personaKey: string;
  seed: string;
  startLevel: number;
  inputsGz: string;
  score: number;
  lines: number;
  level: number;
  endReason: BotGameEndReason;
  modelVersion: number;
  createdAt: string;
}

/** `BotGameRecord` without the input log: the serve pick works on these. */
export type BotGameMeta = Omit<BotGameRecord, 'inputsGz'>;

export interface NewBotPersona extends Omit<
  BotPersonaRecord,
  | 'homeLevels'
  | 'country'
  | 'avatarPiece'
  | 'avatarRotation'
  | 'avatarLevel'
  | 'anchorRating'
  | 'params'
> {
  homeLevels: readonly number[];
  params: unknown;
}

export type NewBotGame = Omit<BotGameRecord, 'id' | 'createdAt'>;

// --- Favorites and per-level PBs ---

export interface GameFavorite {
  id: string;
  soloGameId: string | null;
  duelMatchId: string | null;
  createdAt: string;
}

export type NewFavorite = { soloGameId: string } | { duelMatchId: string };

export interface LevelPb {
  startLevel: number;
  score: number;
  lines: number;
}

/** Never mixed with NTSC. */
export interface PalSoloSummary {
  best: number | null;
  bestLines: number;
  games: number;
}

export type {
  PuzzleRow,
  UserRatingRow,
  AttemptRow,
  SoloGameRow,
  UserPrefsRow,
  UserHandleRow,
  PlayerTagRow,
  PlayerProfileRow,
  DuelRatingRow,
  DuelMatchRow,
  DuelSetRow,
  BotPersonaRow,
  BotGameRow,
  DuelResultRow,
  SubscriptionRow,
  GameFavoriteRow,
  SoloLevelPbRow,
} from './row-types.js';
