/** Plays a console opponent's board back at the right speed. The boards arrive in clumps. */

import type { CaptureEvent } from './capture-duel.js';

export const PACER_DELAY_MS = 400;

/** This far behind, skip to the newest board. */
export const PACER_MAX_LAG_MS = 1500;

/** Paced presentation of one capture side's event stream. */
export interface CapturePacer {
  /** Buffers live-delivered events (already ordered per sender). */
  push(events: readonly CaptureEvent[], nowMs: number): void;
  /** Jump to the end of a finished game. */
  adoptFinal(events: readonly CaptureEvent[], nowMs: number): void;
  /** The event to display at `nowMs`; null before anything arrived. */
  current(nowMs: number): CaptureEvent | null;
}

/** A fresh pacer; create one per capture side per match. */
export function createCapturePacer(): CapturePacer {
  const queue: CaptureEvent[] = [];
  let shownIdx = -1;
  // Lines up our clock with theirs. It only moves when we skip ahead.
  let anchor: number | null = null;

  function append(events: readonly CaptureEvent[]): void {
    for (const event of events) {
      const lastT = queue.length ? queue[queue.length - 1].t : -Infinity;
      if (event.t > lastT) queue.push(event);
    }
  }

  return {
    push(events, nowMs) {
      append(events);
      if (!queue.length) return;
      if (anchor === null) {
        anchor = nowMs - queue[0].t + PACER_DELAY_MS;
        return;
      }
      const newest = queue[queue.length - 1].t;
      if (newest - (nowMs - anchor) > PACER_MAX_LAG_MS) {
        anchor = nowMs - newest;
      }
    },
    adoptFinal(events, nowMs) {
      append(events);
      if (!queue.length) return;
      shownIdx = queue.length - 1;
      anchor = nowMs - queue[shownIdx].t;
    },
    current(nowMs) {
      if (anchor === null || !queue.length) return null;
      const display = nowMs - anchor;
      while (shownIdx + 1 < queue.length && queue[shownIdx + 1].t <= display) shownIdx += 1;
      return shownIdx >= 0 ? queue[shownIdx] : null;
    },
  };
}
