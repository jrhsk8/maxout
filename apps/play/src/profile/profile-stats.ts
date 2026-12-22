/** Works out the numbers on your own profile. */

import type { PuzzleTag } from '@trainer/core';
import { isPuzzleTag } from '@trainer/core';
import {
  type DuelMatchRecord,
  duelOutcomeFor,
  type PlayerProfileStats,
  type PuzzleRankPercentile,
} from '@trainer/data';

import type { ActivityRow } from '../history/timeline.js';
import { recentActivity } from '../history/timeline.js';
import type { CardStats } from '../identity/calling-card.js';
import { perTypeStats, type TagStat } from '../tags/tag-stats.js';
import type { ProfileData } from './useProfileData.js';

export const MAXOUT_SCORE = 999999;

/** Gym's Classic score display wraps to zeros here. */
export const ROLLOVER_SCORE = 1_600_000;

/** Never less than 1, so nobody sees "Top 0%". */
export function topPercentile(rank: PuzzleRankPercentile | null | undefined): number | null {
  if (!rank || rank.total <= 0) return null;
  return Math.max(1, Math.round((rank.rank / rank.total) * 100));
}

/** Ten games is recent without jumping around too much. */
export const RECENT_RATING_WINDOW = 10;

export interface SoloStatGame {
  startLevel: number;
  level: number;
  score: number;
  lines: number;
  testGame: boolean;
  playedAt: string;
}

export interface RatingPoint {
  ratingAfter: number | null;
  createdAt: string;
}

function earned<T extends { testGame: boolean }>(games: readonly T[]): T[] {
  return games.filter((g) => !g.testGame);
}

export function mostCommonStartLevel(games: readonly SoloStatGame[]): number | null {
  const real = earned(games);
  if (real.length === 0) return null;
  const counts = new Map<number, number>();
  for (const g of real) counts.set(g.startLevel, (counts.get(g.startLevel) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = -1;
  for (const [level, count] of counts) {
    if (count > bestCount || (count === bestCount && (best === null || level < best))) {
      best = level;
      bestCount = count;
    }
  }
  return best;
}

/** Topping out on the level you started at doesn't count. */
export function maxLevelReached(games: readonly SoloStatGame[]): number | null {
  const advanced = earned(games).filter((g) => g.level > g.startLevel);
  if (advanced.length === 0) return null;
  return advanced.reduce((max, g) => Math.max(max, g.level), 0);
}

export function maxoutCount(games: readonly SoloStatGame[]): number {
  return earned(games).filter((g) => g.score >= MAXOUT_SCORE).length;
}

export function rolloverCount(games: readonly SoloStatGame[]): number {
  return earned(games).filter((g) => g.score >= ROLLOVER_SCORE).length;
}

/** The player's earned-game count (lab test games excluded); a calling-card stat. */
export function soloGamesPlayed(games: readonly SoloStatGame[]): number {
  return earned(games).length;
}

export function linesCleared(games: readonly SoloStatGame[]): number {
  return earned(games).reduce((sum, g) => sum + g.lines, 0);
}

export function puzzleRatingSeries(points: readonly RatingPoint[]): number[] {
  return points
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((p) => p.ratingAfter)
    .filter((r): r is number => r !== null);
}

export function duelRatingSeries(matches: readonly DuelMatchRecord[], userId: string): number[] {
  return matches
    .slice()
    .sort((a, b) => a.match.createdAt.localeCompare(b.match.createdAt))
    .map((m) => duelOutcomeFor(m, userId).mine?.ratingAfter ?? null)
    .filter((r): r is number => r !== null);
}

/** Their best so far after each game. */
export function personalBestSeries(games: readonly SoloStatGame[]): number[] {
  const real = earned(games)
    .slice()
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  let max = 0;
  return real.map((g) => {
    max = Math.max(max, g.score);
    return max;
  });
}

export function recentRatingDelta(
  series: readonly number[],
  window: number = RECENT_RATING_WINDOW,
): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1];
  const prevIndex = Math.max(0, series.length - 1 - window);
  return last - series[prevIndex];
}

export interface ProfileViewModel {
  /** Per-tag solve accuracy, weakest first (foreign: the public aggregate; own: perTypeStats). */
  accuracy: TagStat[];
  puzzleSeries: number[];
  duelSeries: number[];
  /** The personal-best climb series, oldest to newest. */
  pbSeries: number[];
  startLevel: number | null;
  reachedLevel: number | null;
  /** Earned maxout count, or the foreign aggregate's. */
  maxouts: number;
  /** Earned rollover count, or the foreign aggregate's. */
  rollovers: number;
  ratedCount: number;
  effPuzzleRating: number | null;
  effPersonalBest: number | null;
  wins: number;
  losses: number;
  solved: number;
  cardStats: CardStats;
  /** PAL bests: best score, best single-game lines, game count. */
  palSummary: { best: number | null; bestLines: number; games: number };
  focusTags: PuzzleTag[];
  activity: ActivityRow[];
  rank: PuzzleRankPercentile | null;
  /** The "Top N%" line computed from `rank`. */
  topPercent: number | null;
}

export interface ProfileViewModelInput {
  /** Another player's public aggregates; absent means "this is my own profile". */
  foreign?: PlayerProfileStats;
  /** The viewer's own loaded rows (empty and unused when `foreign` is set). */
  data: ProfileData;
  userId: string;
  /** The viewer's own puzzle rating, authoritative from the account summary. */
  puzzleRating: number;
  duelRating: number | null;
  /** The viewer's own personal best, authoritative from the account summary. */
  personalBest: number | null;
}

export function buildProfileViewModel({
  foreign,
  data,
  userId,
  puzzleRating,
  duelRating,
  personalBest,
}: ProfileViewModelInput): ProfileViewModel {
  // For someone else, only what's public.
  const accuracy: TagStat[] = foreign
    ? foreign.accuracy
        .filter((a) => isPuzzleTag(a.tag))
        .map((a) => ({
          tag: a.tag as PuzzleTag,
          attempts: a.attempts,
          solved: a.solved,
          solveRate: a.attempts > 0 ? a.solved / a.attempts : 0,
        }))
        .sort((x, y) => x.solveRate - y.solveRate || y.attempts - x.attempts)
    : perTypeStats(data.attempts);
  const puzzleSeries = foreign
    ? puzzleRatingSeries(foreign.puzzleTrend)
    : puzzleRatingSeries(data.attempts);
  const duelSeries = duelRatingSeries(data.duels, userId);
  const pbSeries = foreign ? foreign.pbTrend : personalBestSeries(data.solo);
  const startLevel = foreign ? foreign.solo.startLevel : mostCommonStartLevel(data.solo);
  const reachedLevel = foreign ? foreign.solo.reachedLevel : maxLevelReached(data.solo);
  const maxouts = foreign ? foreign.solo.maxouts : maxoutCount(data.solo);
  const rollovers = foreign ? foreign.solo.rollovers : rolloverCount(data.solo);
  const ratedCount = foreign ? foreign.ratedCount : data.attempts.length;
  const effPuzzleRating = foreign ? foreign.puzzleRating : puzzleRating;
  const effPersonalBest = foreign ? foreign.solo.best : personalBest;

  let wins = 0;
  let losses = 0;
  for (const d of data.duels) {
    const outcome = duelOutcomeFor(d, userId).outcome;
    if (outcome === 'win') wins++;
    else if (outcome === 'loss') losses++;
  }

  const solved = foreign ? foreign.solved : data.attempts.filter((a) => a.solved).length;
  const cardStats: CardStats = {
    solo: {
      reachedLevel,
      maxouts,
      rollovers,
      best: effPersonalBest,
      games: foreign ? foreign.solo.games : soloGamesPlayed(data.solo),
      lines: foreign ? foreign.solo.lines : linesCleared(data.solo),
      startLevel,
    },
    ranked: { rating: duelRating, wins, losses, games: wins + losses },
    puzzles: {
      rating: effPuzzleRating,
      solved,
      rank: foreign ? foreign.rank : data.rank,
      ratedCount,
    },
  };

  // Never mixed with NTSC.
  const palGames = data.solo.filter((g) => !g.testGame && g.gameType === 'pal');
  const palSummary = foreign
    ? foreign.pal
    : {
        best: palGames.length ? Math.max(...palGames.map((g) => g.score)) : null,
        // The best single game, not a total. Someone once read the total as their best.
        bestLines: palGames.length ? Math.max(...palGames.map((g) => g.lines)) : 0,
        games: palGames.length,
      };

  const focusTags = accuracy.slice(0, 2).map((s) => s.tag);
  const activity = recentActivity(
    foreign
      ? { attempts: data.publicAttempts, solo: data.publicSolo, duels: data.duels, userId }
      : { attempts: data.attempts, solo: data.solo, duels: data.duels, userId },
    5,
    effPersonalBest,
  );

  const rank = foreign ? foreign.rank : data.rank;
  const topPercent = topPercentile(rank);

  return {
    accuracy,
    puzzleSeries,
    duelSeries,
    pbSeries,
    startLevel,
    reachedLevel,
    maxouts,
    rollovers,
    ratedCount,
    effPuzzleRating,
    effPersonalBest,
    wins,
    losses,
    solved,
    cardStats,
    palSummary,
    focusTags,
    activity,
    rank,
    topPercent,
  };
}
