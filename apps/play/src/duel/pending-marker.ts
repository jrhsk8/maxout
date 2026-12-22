/** Notes that a match is going on, so it can still be recorded if the page dies. */

import type { Glicko, NewDuelResult } from '@trainer/data';
import type { NesGameSnapshot } from '@trainer/game';

import type { DuelSource } from './capture-duel.js';
import type { DuelSessionState } from './duel-session.js';

export const PENDING_MATCH_KEY = 'duel-pending-match';

/**
 * What reconciling an interrupted or unrecorded match needs. It's saved in the browser, so an older
 * page may have written it. `opponentHandle` is their username.
 */
export interface PendingDuelMarker {
  matchId: string;
  opponentHandle: string;
  startLevel: number;
  rated: boolean;
  source: DuelSource;
  score: number;
  lines: number;
  level: number;
  /** The game finished but didn't save, so this is how it really ended. */
  endReason?: 'topout' | 'capped';
  /** Whether this side verified the opponent's log clean before the page died. */
  verifiedOpponent?: boolean;
  /** True once play began (phase 'playing' or later). */
  started?: boolean;
  /** Both ratings from before the game, so a loss can still be worked out. */
  ratings?: { me: Glicko; opponent: Glicko };
}

export type PendingMarkerAction =
  | { kind: 'write'; marker: PendingDuelMarker }
  | { kind: 'clear' }
  | { kind: 'none' };

export interface MarkerStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export function loadPendingMarker(storage: MarkerStorage): PendingDuelMarker | null {
  try {
    const raw = storage.getItem(PENDING_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingDuelMarker;
    return parsed.matchId ? parsed : null;
  } catch {
    return null;
  }
}

/** The trace `duel_results` row that repairs a marker's match. */
export function resultRowFromMarker(marker: PendingDuelMarker, userId: string): NewDuelResult {
  return {
    matchId: marker.matchId,
    userId,
    inputs: '',
    score: marker.score,
    lines: marker.lines,
    level: marker.level,
    endReason: marker.endReason ?? 'abandoned',
    source: marker.source,
  };
}

export function pendingMarkerAction(
  ui: DuelSessionState,
  me: NesGameSnapshot | null,
  userId: string,
): PendingMarkerAction {
  const live =
    ui.phase === 'starting' || ui.phase === 'playing' || ui.phase === 'awaiting-opponent';
  const ratings = ui.match
    ? ui.match.playerA === userId
      ? { me: ui.match.ratings.a, opponent: ui.match.ratings.b }
      : { me: ui.match.ratings.b, opponent: ui.match.ratings.a }
    : undefined;
  if (live) {
    if (!ui.match?.persisted) return { kind: 'none' };
    return {
      kind: 'write',
      marker: {
        matchId: ui.match.matchId,
        opponentHandle: ui.opponent?.username ?? 'opponent',
        startLevel: ui.match.startLevel,
        rated: ui.match.rated,
        source: ui.mySource,
        score: me?.score ?? 0,
        lines: me?.lines ?? 0,
        level: me?.level ?? ui.match.startLevel,
        started: ui.phase !== 'starting',
        ratings,
      },
    };
  }
  if (ui.phase === 'complete' && ui.match?.persisted && ui.verdict?.recorded === false) {
    return {
      kind: 'write',
      marker: {
        matchId: ui.match.matchId,
        opponentHandle: ui.opponent?.username ?? 'opponent',
        startLevel: ui.match.startLevel,
        rated: ui.match.rated,
        source: ui.mySource,
        score: ui.verdict.myScore,
        lines: me?.lines ?? 0,
        level: me?.level ?? ui.match.startLevel,
        endReason:
          me?.endReason === 'capped' || ui.myCapture?.endReason === 'capped' ? 'capped' : 'topout',
        verifiedOpponent: ui.verdict.outcome !== 'void',
        started: true,
        ratings,
      },
    };
  }
  if (ui.phase === 'complete' || ui.phase === 'error') return { kind: 'clear' };
  return { kind: 'none' };
}
