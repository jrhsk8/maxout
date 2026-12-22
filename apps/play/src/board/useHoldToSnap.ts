/** Tap down to drop one row, hold it to drop all the way. */

import { useCallback, useEffect, useRef } from 'react';

/** Holding for this long drops the piece all the way. */
export const HOLD_TO_SNAP_MS = 250;

export interface HoldToSnapEngine {
  softDrop(): void;
  /** Snap straight down to the settle row (the hold gesture, once armed). */
  snapDown(): void;
}

export interface HoldToSnap {
  begin(): void;
  end(): void;
}

export function useHoldToSnap(engine: HoldToSnapEngine): HoldToSnap {
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const end = useCallback(() => {
    if (snapTimer.current !== null) {
      clearTimeout(snapTimer.current);
      snapTimer.current = null;
    }
  }, []);

  const begin = useCallback(() => {
    engine.softDrop();
    if (snapTimer.current !== null) return;
    snapTimer.current = setTimeout(() => {
      snapTimer.current = null;
      engine.snapDown();
    }, HOLD_TO_SNAP_MS);
  }, [engine]);

  useEffect(() => end, [end]);

  return { begin, end };
}
