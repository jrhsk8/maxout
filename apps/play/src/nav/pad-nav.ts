/** Works out where a controller press should move to. */

import { AXIS_THRESHOLD, type PadLike } from '../game/gamepad.js';

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'activate' | 'back' | 'start';

const STD = { a: 0, b: 1, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;

/** Holding a direction repeats it after this initial delay (ms). */
export const REPEAT_DELAY_MS = 350;
export const REPEAT_EVERY_MS = 130;

const DIRECTIONS: ReadonlyArray<'up' | 'down' | 'left' | 'right'> = ['up', 'down', 'left', 'right'];

function directionHeld(pad: PadLike, dir: 'up' | 'down' | 'left' | 'right'): boolean {
  if (pad.buttons[STD[dir]]?.pressed) return true;
  const x = pad.axes[0] ?? 0;
  const y = pad.axes[1] ?? 0;
  switch (dir) {
    case 'left':
      return x < -AXIS_THRESHOLD;
    case 'right':
      return x > AXIS_THRESHOLD;
    case 'up':
      return y < -AXIS_THRESHOLD;
    case 'down':
      return y > AXIS_THRESHOLD;
  }
}

/** Per-pad detector state; create one per session with `createNavDetector`. */
export interface NavDetector {
  poll(pad: PadLike | null, nowMs: number): NavAction[];
  /** Ignore everything that's held down until it's let go. */
  arm(): void;
}

export function createNavDetector(): NavDetector {
  const heldSince = new Map<NavAction, number>();
  const lastRepeat = new Map<NavAction, number>();
  let pressHeld = { activate: false, back: false, start: false };
  // Ignore everything that's held down until it's let go.
  let armed = true;

  return {
    poll(pad, nowMs) {
      if (!pad) {
        heldSince.clear();
        pressHeld = { activate: false, back: false, start: false };
        return [];
      }
      const actions: NavAction[] = [];

      const held = {
        activate: Boolean(pad.buttons[STD.a]?.pressed),
        back: Boolean(pad.buttons[STD.b]?.pressed),
        start: Boolean(pad.buttons[STD.start]?.pressed),
      };
      const dirsHeld = DIRECTIONS.filter((d) => directionHeld(pad, d));

      if (armed) {
        if (!held.activate && !held.back && !held.start && dirsHeld.length === 0) {
          armed = false;
        }
        heldSince.clear();
        pressHeld = held;
        return [];
      }

      for (const key of ['activate', 'back', 'start'] as const) {
        if (held[key] && !pressHeld[key]) actions.push(key);
      }
      pressHeld = held;

      for (const dir of DIRECTIONS) {
        if (!dirsHeld.includes(dir)) {
          heldSince.delete(dir);
          lastRepeat.delete(dir);
          continue;
        }
        const since = heldSince.get(dir);
        if (since === undefined) {
          heldSince.set(dir, nowMs);
          lastRepeat.set(dir, nowMs);
          actions.push(dir);
        } else if (
          nowMs - since >= REPEAT_DELAY_MS &&
          nowMs - (lastRepeat.get(dir) ?? since) >= REPEAT_EVERY_MS
        ) {
          lastRepeat.set(dir, nowMs);
          actions.push(dir);
        }
      }
      return actions;
    },
    arm() {
      armed = true;
    },
  };
}

export interface NavRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function centerOf(r: NavRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function pickNext(
  rects: readonly NavRect[],
  from: NavRect,
  dir: 'up' | 'down' | 'left' | 'right',
): number {
  const origin = centerOf(from);
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < rects.length; i++) {
    const c = centerOf(rects[i]);
    let main: number;
    let cross: number;
    switch (dir) {
      case 'up':
        main = origin.y - c.y;
        cross = Math.abs(c.x - origin.x);
        break;
      case 'down':
        main = c.y - origin.y;
        cross = Math.abs(c.x - origin.x);
        break;
      case 'left':
        main = origin.x - c.x;
        cross = Math.abs(c.y - origin.y);
        break;
      case 'right':
        main = c.x - origin.x;
        cross = Math.abs(c.y - origin.y);
        break;
    }
    if (main <= 1) continue;
    const score = main + cross * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
