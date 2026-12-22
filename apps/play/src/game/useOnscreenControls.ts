/** Decides if the touch buttons show. */

import { useCallback, useEffect, useState } from 'react';

import { useMediaQuery } from '../useMediaQuery.js';

const STORAGE_KEY = 'maxout:onscreen-controls';

/** Null means show them when there's a touch screen and no controller. */
export type OnscreenOverride = 'on' | 'off' | null;

function readOverride(): OnscreenOverride {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'on' || value === 'off' ? value : null;
  } catch {
    return null;
  }
}

function writeOverride(next: OnscreenOverride): void {
  try {
    if (next === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage disabled (private mode): the choice still holds in memory.
  }
}

/** Whether any gamepad is connected right now (absent API reads as none). */
function gamepadPresent(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  return [...navigator.getGamepads()].some((pad) => pad !== null);
}

export interface OnscreenControls {
  available: boolean;
  visible: boolean;
  /** The remembered choice, or null while following the auto rule. */
  override: OnscreenOverride;
  setOverride(next: OnscreenOverride): void;
  toggle(): void;
}

export function useOnscreenControls(): OnscreenControls {
  const coarse = useMediaQuery('(pointer: coarse)');
  const [override, setOverrideState] = useState<OnscreenOverride>(() => readOverride());
  const [gamepad, setGamepad] = useState<boolean>(() => gamepadPresent());

  useEffect(() => {
    const onConnect = () => setGamepad(true);
    const onDisconnect = () => setGamepad(gamepadPresent());
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  const setOverride = useCallback((next: OnscreenOverride) => {
    setOverrideState(next);
    writeOverride(next);
  }, []);

  const available = coarse;
  const visible = override === 'on' ? true : override === 'off' ? false : available && !gamepad;

  const toggle = useCallback(() => setOverride(visible ? 'off' : 'on'), [setOverride, visible]);

  return { available, visible, override, setOverride, toggle };
}
