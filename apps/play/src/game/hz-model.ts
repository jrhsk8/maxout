/** Measures tap speed the way Gym does, from our own button presses. */

import { BUTTON, GYM_HZ, GYM_PAL_HZ, type NesRegion } from '@trainer/game';

/** What Gym's display shows. */
export interface HzReadout {
  /** Null until you've tapped more than once. Gym shows 00.00 then. */
  hz: number | null;
  tap: number;
  /**
   * How long until your first tap, in frames. Negative if you pressed before the piece could move.
   */
  dly: number | null;
  dir: 'left' | 'right' | null;
  held: {
    left: boolean;
    right: boolean;
    down: boolean;
    up: boolean;
    a: boolean;
    b: boolean;
    start: boolean;
    select: boolean;
  };
}

/** Measured frames between same-direction taps before the sequence breaks. */
const SEQ_GAP_FRAMES = 16;

/** Gym starts over on the 16th tap. */
const SEQ_TAP_CAP = 15;

const DLY_CAP = 15;

/** A press this many frames early still counts as your first tap. */
const EARLY_PRESS_WINDOW = 3;

export interface HzTracker {
  /** Advance one frame; returns what the display shows after it. */
  frame(buttons: number, underControl: boolean, spawnCount: number): HzReadout;
}

export function createHzTracker(region: NesRegion = 'ntsc'): HzTracker {
  const displayHz = region === 'pal' ? GYM_PAL_HZ : GYM_HZ;
  let prevButtons = 0;
  let prevControl = false;
  let lastSpawnCount = -1;

  // Only counts frames where you control the piece, so a lock in the middle splits the taps in two.
  let seqDir: 'left' | 'right' | null = null;
  let seqTaps = 0;
  let seqFrames = 0;
  let gapFrames = 0;

  let latchedHz: number | null = null;
  let dir: 'left' | 'right' | null = null;

  // Per-piece first-input delay: live count until the first tap freezes it.
  let dly: number | null = null;
  let dlyLive = 0;
  let dlyFrozen = false;

  let earlyPress: { direction: 'left' | 'right'; age: number } | null = null;

  function tap(direction: 'left' | 'right'): void {
    if (
      seqTaps > 0 &&
      (direction !== seqDir || gapFrames >= SEQ_GAP_FRAMES || seqTaps >= SEQ_TAP_CAP)
    ) {
      seqTaps = 0;
      seqFrames = 0;
    }
    seqTaps++;
    seqDir = direction;
    dir = direction;
    if (seqTaps === 1) {
      seqFrames = 0;
    } else if (seqFrames > 0) {
      latchedHz = (displayHz * (seqTaps - 1)) / seqFrames;
    }
    gapFrames = 0;
    if (!dlyFrozen) {
      dly = Math.min(dlyLive, DLY_CAP);
      dlyFrozen = true;
    }
  }

  return {
    frame(buttons, underControl, spawnCount): HzReadout {
      const newLeft = (buttons & BUTTON.LEFT) !== 0 && (prevButtons & BUTTON.LEFT) === 0;
      const newRight = (buttons & BUTTON.RIGHT) !== 0 && (prevButtons & BUTTON.RIGHT) === 0;
      // Gym ignores both at once.
      const pressed: 'left' | 'right' | null =
        newLeft && newRight ? null : newLeft ? 'left' : newRight ? 'right' : null;

      if (spawnCount !== lastSpawnCount) {
        lastSpawnCount = spawnCount;
        seqTaps = 0;
        seqFrames = 0;
        gapFrames = 0;
        dly = null;
        dlyLive = 0;
        dlyFrozen = false;
      }

      if (underControl && !prevControl && earlyPress && earlyPress.age <= EARLY_PRESS_WINDOW) {
        tap(earlyPress.direction);
        dly = -earlyPress.age;
        earlyPress = null;
      }

      if (underControl) {
        // Count the tap's own frame, so taps six frames apart are six and not five.
        if (seqTaps > 0) {
          seqFrames++;
          gapFrames++;
        }
        if (pressed) tap(pressed);
        else if (!dlyFrozen) {
          dly = dlyLive;
          dlyLive = Math.min(dlyLive + 1, DLY_CAP);
        }
        earlyPress = null;
      } else if (pressed) {
        earlyPress = { direction: pressed, age: 0 };
      } else if (earlyPress) {
        earlyPress.age++;
        if (earlyPress.age > EARLY_PRESS_WINDOW) earlyPress = null;
      }

      prevButtons = buttons;
      prevControl = underControl;
      return {
        hz: latchedHz,
        tap: seqTaps,
        dly,
        dir,
        held: {
          left: (buttons & BUTTON.LEFT) !== 0,
          right: (buttons & BUTTON.RIGHT) !== 0,
          down: (buttons & BUTTON.DOWN) !== 0,
          up: (buttons & BUTTON.UP) !== 0,
          a: (buttons & BUTTON.A) !== 0,
          b: (buttons & BUTTON.B) !== 0,
          start: (buttons & BUTTON.START) !== 0,
          select: (buttons & BUTTON.SELECT) !== 0,
        },
      };
    },
  };
}
