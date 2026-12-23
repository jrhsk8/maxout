/** Sorts out a match that was cut off by a refresh or a crash. */

import { useEffect, useRef, useState } from 'react';

import type { NesGameSnapshot } from '@trainer/game';

import { duelCopy } from '../copy/duel.js';
import {
  type DuelDb,
  type DuelSessionState,
  insertAbandonResult,
  type SavedBotMatch,
} from './duel-session.js';
import {
  loadPendingMarker,
  PENDING_MATCH_KEY,
  pendingMarkerAction,
  resultRowFromMarker,
} from './pending-marker.js';

export const BOT_MATCH_KEY = 'duel-active-bot-match';

export function loadSavedBotMatch(): SavedBotMatch | null {
  try {
    const raw = localStorage.getItem(BOT_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedBotMatch;
    return parsed.matchId && parsed.seed && parsed.personaKey ? parsed : null;
  } catch {
    return null;
  }
}

export type DuelRecoveryDb = Pick<
  DuelDb,
  'insertDuelResult' | 'updateDuelResult' | 'getDuelRating' | 'applyDuelRating'
>;

export interface DuelRecovery {
  resumable: SavedBotMatch | null;
  abandonNotice: string | null;
  dismissAbandonNotice(): void;
  abandonResumable(saved: SavedBotMatch): void;
  /** Drops both keys and the resume offer; the screen's reset path. */
  clearAll(): void;
}

export function useDuelRecovery(opts: {
  ui: DuelSessionState | null;
  db: DuelRecoveryDb;
  userId: string;
  mySnapshot: (ui: DuelSessionState) => NesGameSnapshot | null;
}): DuelRecovery {
  const { ui, db, userId, mySnapshot } = opts;

  // The console keeps playing if the page reloads, so save what we need to pick the match back up.
  const [resumable, setResumable] = useState<SavedBotMatch | null>(() =>
    typeof localStorage === 'undefined' ? null : loadSavedBotMatch(),
  );
  useEffect(() => {
    if (!ui || typeof localStorage === 'undefined') return;
    try {
      if (
        ui.savedBotMatch &&
        (ui.phase === 'starting' || ui.phase === 'playing' || ui.phase === 'awaiting-opponent')
      ) {
        localStorage.setItem(BOT_MATCH_KEY, JSON.stringify(ui.savedBotMatch));
      } else if (ui.phase === 'complete' || ui.phase === 'error') {
        localStorage.removeItem(BOT_MATCH_KEY);
        setResumable(null);
      }
    } catch {
      // If the browser won't save it, a reload loses the match.
    }
  }, [ui]);

  // While a match is on, keep a note of it in the browser. Only write when something changed.
  const lastMarkerRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ui || typeof localStorage === 'undefined') return;
    const action = pendingMarkerAction(ui, mySnapshot(ui), userId);
    try {
      if (action.kind === 'write') {
        const encoded = JSON.stringify(action.marker);
        if (encoded !== lastMarkerRef.current) {
          lastMarkerRef.current = encoded;
          localStorage.setItem(PENDING_MATCH_KEY, encoded);
        }
      } else if (action.kind === 'clear') {
        localStorage.removeItem(PENDING_MATCH_KEY);
        lastMarkerRef.current = null;
      }
    } catch {
      // If the browser won't save it, a reload loses the match.
    }
    // mySnapshot is intentionally read fresh per ui change, not a dep: a new getter identity per
    // render must not rewrite an unchanged marker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui]);

  // The page closed during a match. Save the missing result and tell the player.
  const [abandonNotice, setAbandonNotice] = useState<string | null>(null);
  const reconciledRef = useRef(false);
  useEffect(() => {
    if (reconciledRef.current || typeof localStorage === 'undefined') return;
    reconciledRef.current = true;
    const marker = loadPendingMarker(localStorage);
    if (!marker) return;
    if (loadSavedBotMatch()?.matchId === marker.matchId) return;
    void (async () => {
      try {
        // Leaving a ranked match after it started is a loss.
        const ratesLoss = await insertAbandonResult(db, {
          matchId: marker.matchId,
          userId,
          rated: marker.rated && !marker.endReason,
          started: Boolean(marker.started),
          ratings: marker.ratings,
          resultFields: resultRowFromMarker(marker, userId),
        });
        if (marker.endReason && marker.verifiedOpponent) {
          await db
            .updateDuelResult(marker.matchId, userId, { verifiedOpponent: true })
            // eslint-disable-next-line no-console -- best-effort diagnostic: the verify flag is repaired again on the next visit.
            .catch((e) => console.error('pending duel verify-flag repair failed:', e));
        }
        localStorage.removeItem(PENDING_MATCH_KEY);
        setAbandonNotice(
          marker.endReason
            ? duelCopy.recoveredNotice(marker.rated ? 'ranked' : 'unrated', marker.opponentHandle)
            : ratesLoss
              ? duelCopy.lossRecordedNotice(marker.opponentHandle)
              : duelCopy.abandonedNotice(
                  marker.rated ? 'ranked' : 'unrated',
                  marker.opponentHandle,
                ),
        );
      } catch (e) {
        if (/duplicate key|23505/i.test(e instanceof Error ? e.message : '')) {
          localStorage.removeItem(PENDING_MATCH_KEY);
        } else {
          // eslint-disable-next-line no-console -- best-effort diagnostic on the leave-marker-and-retry path.
          console.error('pending duel reconciliation failed:', e);
        }
      }
    })();
  }, [db, userId]);

  return {
    resumable,
    abandonNotice,
    dismissAbandonNotice: () => setAbandonNotice(null),
    abandonResumable: (saved: SavedBotMatch) => {
      const marker = loadPendingMarker(localStorage);
      const known = marker?.matchId === saved.matchId ? marker : null;
      void (async () => {
        try {
          await insertAbandonResult(db, {
            matchId: saved.matchId,
            userId,
            rated: saved.rated,
            started: Boolean(known?.started),
            ratings: { me: saved.myGlicko, opponent: saved.personaGlicko },
            resultFields: {
              matchId: saved.matchId,
              userId,
              inputs: '',
              score: known?.score ?? 0,
              lines: known?.lines ?? 0,
              level: known?.level ?? saved.startLevel,
              endReason: 'abandoned',
              source: 'capture',
            },
          });
        } catch (e) {
          // eslint-disable-next-line no-console -- best-effort diagnostic: a missed abandon write voids through the opponent grace timer.
          console.error('duel abandon write failed:', e);
        }
      })();
    },
    clearAll: () => {
      try {
        localStorage.removeItem(BOT_MATCH_KEY);
        localStorage.removeItem(PENDING_MATCH_KEY);
        lastMarkerRef.current = null;
      } catch {
        // Best-effort cleanup.
      }
      setResumable(null);
    },
  };
}
