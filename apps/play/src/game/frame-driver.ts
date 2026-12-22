/** Runs a game at the right speed, and decides if it keeps going when the tab is hidden. */

import { FRAME_MS } from './draw.js';

/** If the page freezes, the game only catches up this much. */
const FOREGROUND_CLAMP_MS = 100;

/** How often it runs while the tab is hidden. */
const BACKGROUND_TICK_MS = 250;

/** Skip anything longer than this. The game is over by then. */
const MAX_BATCH_MS = 600_000;

export interface FrameDriver {
  stop(): void;
}

export function startBackgroundAwareLoop(
  onTick: (hidden: boolean) => void,
  onBackgroundReturn?: (hiddenMs: number) => void,
  backgroundTickMs = BACKGROUND_TICK_MS,
): FrameDriver {
  let raf = 0;
  let interval: ReturnType<typeof setInterval> | null = null;
  let hiddenAt: number | null = null;

  const loop = () => {
    onTick(false);
    raf = requestAnimationFrame(loop);
  };

  const onVisibility = () => {
    if (document.hidden) {
      if (interval !== null) return;
      cancelAnimationFrame(raf);
      hiddenAt = performance.now();
      interval = setInterval(() => onTick(true), backgroundTickMs);
    } else {
      if (interval === null && hiddenAt === null) return;
      if (interval !== null) clearInterval(interval);
      interval = null;
      // Catch up on the time the tab was hidden. The normal limit would skip most of it.
      onTick(true);
      if (hiddenAt !== null) onBackgroundReturn?.(performance.now() - hiddenAt);
      hiddenAt = null;
      raf = requestAnimationFrame(loop);
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  if (document.hidden) {
    hiddenAt = performance.now();
    interval = setInterval(() => onTick(true), backgroundTickMs);
  } else {
    raf = requestAnimationFrame(loop);
  }

  return {
    stop() {
      cancelAnimationFrame(raf);
      if (interval !== null) clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

/** If the page freezes for a moment, the game doesn't speed up to catch up. */
export function startFrameDriver(opts: {
  step: () => void;
  present: (hidden: boolean) => void;
  onBackgroundReturn?: (hiddenMs: number) => void;
  background?: 'run' | 'pause';
  /** The game's frame period in milliseconds; defaults to the NTSC hardware rate. */
  frameMs?: number;
}): FrameDriver {
  const frameMs = opts.frameMs ?? FRAME_MS;
  let carry = 0;
  let last = performance.now();

  const advance = (clampMs: number) => {
    const nowMs = performance.now();
    carry += nowMs - last;
    last = nowMs;
    if (carry > clampMs) carry = clampMs;
    while (carry >= frameMs) {
      opts.step();
      carry -= frameMs;
    }
  };

  return startBackgroundAwareLoop((hidden) => {
    if (hidden && opts.background === 'pause') {
      // Pick up where it stopped.
      last = performance.now();
      carry = 0;
      return;
    }
    advance(hidden ? MAX_BATCH_MS : FOREGROUND_CLAMP_MS);
    opts.present(hidden);
  }, opts.onBackgroundReturn);
}
