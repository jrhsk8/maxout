/** Loads a player's settings and saves changes as they make them. */

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { DataAccess } from '@trainer/data';

import { SPEED_LENSES } from '../analysis/index.js';
import { DEFAULT_BINDINGS, type KeyBindings } from '../board/index.js';
import {
  DEFAULT_PAD_BINDINGS,
  type GameBindings,
  gameBindingsFrom,
  gameKeyPrefsFrom,
  type PadBindings,
  padFromPrefs,
  padPrefsFrom,
  unifiedBindingsFromPrefs,
} from '../game/game-bindings.js';
import { runAlive } from '../hooks/alive-load.js';

export type UserPrefsDb = Pick<DataAccess, 'getUserPrefs' | 'upsertUserPrefs'>;

export interface UseUserPrefsResult {
  bindings: KeyBindings;
  gameBindings: GameBindings;
  muted: boolean;
  tetrisFlash: boolean;
  /** The default Analysis grading lens, a lens `timeline` string. */
  analysisLens: string;
  hzDisplay: boolean;
  changeBindings: (next: KeyBindings) => void;
  changePadBindings: (next: PadBindings) => void;
  changeMuted: (next: boolean) => void;
  changeTetrisFlash: (next: boolean) => void;
  changeHzDisplay: (next: boolean) => void;
  changeAnalysisLens: (timeline: string) => void;
}

/** If saving fails, their choices still work until they leave. */
export function useUserPrefs(db: UserPrefsDb, userId: string): UseUserPrefsResult {
  const [bindings, setBindings] = useState<KeyBindings>(DEFAULT_BINDINGS);
  const [pad, setPad] = useState<PadBindings>(DEFAULT_PAD_BINDINGS);
  const [muted, setMuted] = useState<boolean>(false); // sound on by default
  const [rawBindings, setRawBindings] = useState<Record<string, string>>({});

  // Load the player's saved prefs once on sign-in; fall back to defaults.
  useEffect(
    () =>
      runAlive(async (isAlive) => {
        const prefs = await db.getUserPrefs(userId);
        if (!isAlive()) return;
        setRawBindings(prefs?.bindings ?? {});
        setBindings(unifiedBindingsFromPrefs(prefs?.bindings));
        setPad(padFromPrefs(prefs?.bindings));
        setMuted(prefs?.muted ?? false);
      }),
    [db, userId],
  );

  const persist = useCallback(
    (raw: Record<string, string>, nextMuted: boolean) => {
      void db.upsertUserPrefs({ userId, bindings: raw, muted: nextMuted }).catch(() => {
        // It didn't save, but it still works until they leave.
      });
    },
    [db, userId],
  );

  const setRawFlag = useCallback(
    (patch: Record<string, string>) => {
      const raw = { ...rawBindings, ...patch };
      setRawBindings(raw);
      persist(raw, muted);
    },
    [persist, rawBindings, muted],
  );

  const changeBindings = useCallback(
    (next: KeyBindings) => {
      setBindings(next);
      setRawFlag({ ...next, ...gameKeyPrefsFrom(next) });
    },
    [setRawFlag],
  );

  const changePadBindings = useCallback(
    (next: PadBindings) => {
      setPad(next);
      setRawFlag(padPrefsFrom(next));
    },
    [setRawFlag],
  );

  const changeMuted = useCallback(
    (next: boolean) => {
      setMuted(next);
      persist(rawBindings, next);
    },
    [persist, rawBindings],
  );

  // Stored with the key bindings, because that column was already there.
  const analysisLens = rawBindings['analysis:lens'] ?? SPEED_LENSES[0].timeline;

  const changeAnalysisLens = useCallback(
    (timeline: string) => {
      setRawFlag({ 'analysis:lens': timeline });
    },
    [setRawFlag],
  );

  const tetrisFlash = rawBindings['display:tetris-flash'] !== 'off';

  const changeTetrisFlash = useCallback(
    (next: boolean) => {
      setRawFlag({ 'display:tetris-flash': next ? 'on' : 'off' });
    },
    [setRawFlag],
  );

  // Off unless they've turned it on.
  const hzDisplay = rawBindings['display:hz-display'] === 'on';

  const changeHzDisplay = useCallback(
    (next: boolean) => {
      setRawFlag({ 'display:hz-display': next ? 'on' : 'off' });
    },
    [setRawFlag],
  );

  const gameBindings = useMemo(() => gameBindingsFrom(bindings, pad), [bindings, pad]);

  return {
    bindings,
    gameBindings,
    muted,
    tetrisFlash,
    hzDisplay,
    analysisLens,
    changeBindings,
    changePadBindings,
    changeMuted,
    changeTetrisFlash,
    changeHzDisplay,
    changeAnalysisLens,
  };
}
