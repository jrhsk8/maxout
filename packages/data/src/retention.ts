/** Decides which replays on free accounts are old enough to remove. */

import type { SubscriptionStatus } from './types.js';

export const FREE_REPLAY_WINDOW_DAYS = 30;

/** How long a lapsed subscription's history survives before the free window applies. */
export const LAPSE_GRACE_DAYS = 30;

export const FREE_FAVORITES_CAP = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RetentionSubscription {
  status: SubscriptionStatus;
  /** Used when `cancelAt` is empty. */
  currentPeriodEnd: string | Date | null;
  /** When a scheduled cancellation took effect, or null; the preferred lapse date. */
  cancelAt: string | Date | null;
}

export interface PlayerPbSummary {
  byLevel: Map<number, number>;
  bestLines: number;
}

export interface ProtectableRow {
  userId: string;
  startLevel: number;
  score: number;
  lines: number;
}

export function isProtectedRow(
  row: ProtectableRow,
  favorited: boolean,
  pb: PlayerPbSummary | undefined,
): boolean {
  if (favorited) return true;
  if (!pb) return false;
  const levelBest = pb.byLevel.get(row.startLevel);
  return (levelBest !== undefined && row.score >= levelBest) || row.lines >= pb.bestLines;
}

/** The minimal row shape `shouldPrune` reads: only its age matters. */
export interface RetentionRow {
  createdAt: string | Date;
  protected?: boolean;
}

function toMs(value: string | Date | null): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function shouldPrune(
  row: RetentionRow,
  subscription: RetentionSubscription | null,
  now: Date = new Date(),
): boolean {
  // Favorites and bests are always kept.
  if (row.protected) return false;
  const rowMs = toMs(row.createdAt);
  // If the date is missing or broken, keep it. This can't be undone.
  if (rowMs == null) return false;
  const nowMs = now.getTime();

  if (subscription && subscription.status !== 'canceled') {
    // Active / trialing / past_due / comped: full access, never prune.
    return false;
  }
  if (subscription) {
    const lapseMs = toMs(subscription.cancelAt) ?? toMs(subscription.currentPeriodEnd) ?? nowMs;
    const graceDeadlineMs = lapseMs + LAPSE_GRACE_DAYS * DAY_MS;
    if (nowMs <= graceDeadlineMs) return false;
  }

  // Free players keep replays for 30 days from the game.
  return nowMs - rowMs > FREE_REPLAY_WINDOW_DAYS * DAY_MS;
}
