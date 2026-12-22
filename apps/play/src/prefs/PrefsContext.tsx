/** Shares your settings with the parts of the site that need them. */

import { createContext, type ReactNode, useContext, useMemo } from 'react';

import { SPEED_LENSES } from '../analysis/index.js';
import { DEFAULT_BINDINGS, type KeyBindings } from '../board/keybindings.js';
import { DEFAULT_GAME_BINDINGS, type GameBindings } from '../game/game-bindings.js';

export interface Prefs {
  bindings: KeyBindings;
  /** Clone game controls: keyboard + gamepad per NES action. */
  gameBindings: GameBindings;
  muted: boolean;
  /** On, like a real NES. Some people need the flashing off. */
  tetrisFlash: boolean;
  hzDisplay: boolean;
  analysisLens: string;
  /** Persists a new default grading lens (Profile page only). */
  changeAnalysisLens: (timeline: string) => void;
}

const DEFAULT_PREFS: Prefs = {
  bindings: DEFAULT_BINDINGS,
  gameBindings: DEFAULT_GAME_BINDINGS,
  muted: false,
  tetrisFlash: true,
  hzDisplay: false,
  analysisLens: SPEED_LENSES[0].timeline,
  changeAnalysisLens: () => {},
};

const PrefsContext = createContext<Prefs>(DEFAULT_PREFS);

export interface PrefsProviderProps {
  bindings: KeyBindings;
  gameBindings?: GameBindings;
  muted: boolean;
  tetrisFlash?: boolean;
  hzDisplay?: boolean;
  analysisLens?: string;
  changeAnalysisLens?: (timeline: string) => void;
  children: ReactNode;
}

export function PrefsProvider({
  bindings,
  gameBindings = DEFAULT_GAME_BINDINGS,
  muted,
  tetrisFlash = true,
  hzDisplay = false,
  analysisLens = SPEED_LENSES[0].timeline,
  changeAnalysisLens = () => {},
  children,
}: PrefsProviderProps) {
  const value = useMemo<Prefs>(
    () => ({
      bindings,
      gameBindings,
      muted,
      tetrisFlash,
      hzDisplay,
      analysisLens,
      changeAnalysisLens,
    }),
    [bindings, gameBindings, muted, tetrisFlash, hzDisplay, analysisLens, changeAnalysisLens],
  );
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Prefs {
  return useContext(PrefsContext);
}
