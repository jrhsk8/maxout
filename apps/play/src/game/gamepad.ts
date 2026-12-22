/**
 * Gamepad reading for the clone. Controllers reach the browser through the Gamepad API
 * (`navigator.getGamepads`, polled, since there are no events for button state), whatever the
 * OS-level backend (XInput, DirectInput, generic HID).
 */

import {
  ACTION_BUTTON,
  GAME_ACTIONS,
  type GameAction,
  type GameBindings,
} from './game-bindings.js';

export interface PadLike {
  buttons: ReadonlyArray<{ pressed: boolean; value?: number }>;
  axes: ReadonlyArray<number>;
}

export const AXIS_THRESHOLD = 0.5;

const STD = { up: 12, down: 13, left: 14, right: 15, a: 0, b: 1 } as const;

function pressed(pad: PadLike, index: number): boolean {
  return Boolean(pad.buttons[index]?.pressed);
}

export function controlActive(pad: PadLike, control: string): boolean {
  if (control.startsWith('b')) return pressed(pad, Number(control.slice(1)));
  const axis = pad.axes[Number(control.slice(1, -1))] ?? 0;
  return control.endsWith('+') ? axis > AXIS_THRESHOLD : axis < -AXIS_THRESHOLD;
}

/** For buttons they haven't set. The d-pad or stick, and the first two buttons. */
function fallbackActive(pad: PadLike, action: GameAction): boolean {
  switch (action) {
    case 'left':
      return pressed(pad, STD.left) || (pad.axes[0] ?? 0) < -AXIS_THRESHOLD;
    case 'right':
      return pressed(pad, STD.right) || (pad.axes[0] ?? 0) > AXIS_THRESHOLD;
    case 'down':
      return pressed(pad, STD.down) || (pad.axes[1] ?? 0) > AXIS_THRESHOLD;
    case 'a':
      return pressed(pad, STD.a);
    case 'b':
      return pressed(pad, STD.b);
  }
}

export function padByte(pad: PadLike, bindings: GameBindings): number {
  let byte = 0;
  for (const { action } of GAME_ACTIONS) {
    const control = bindings.pad[action];
    const active = control ? controlActive(pad, control) : fallbackActive(pad, action);
    if (active) byte |= ACTION_BUTTON[action];
  }
  return byte;
}

/** Snapshot of a pad's raw controls, for edge-detecting a capture press. */
export interface PadSnapshot {
  buttons: boolean[];
  axes: number[];
}

export function snapshotPad(pad: PadLike): PadSnapshot {
  return {
    buttons: pad.buttons.map((b) => Boolean(b.pressed)),
    axes: [...pad.axes],
  };
}

/** `b` is a button and `a` is a stick direction. Null if nothing was pressed. */
export function detectNewPress(pad: PadLike, prev: PadSnapshot): string | null {
  for (let i = 0; i < pad.buttons.length; i++) {
    if (pad.buttons[i]?.pressed && !prev.buttons[i]) return `b${i}`;
  }
  for (let i = 0; i < pad.axes.length; i++) {
    const now = pad.axes[i] ?? 0;
    const before = prev.axes[i] ?? 0;
    if (now > AXIS_THRESHOLD && before <= AXIS_THRESHOLD) return `a${i}+`;
    if (now < -AXIS_THRESHOLD && before >= -AXIS_THRESHOLD) return `a${i}-`;
  }
  return null;
}

export function connectedPads(): PadLike[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  return [...navigator.getGamepads()].filter((pad): pad is Gamepad => pad !== null);
}

export function readPads(bindings: GameBindings): number {
  let byte = 0;
  for (const pad of connectedPads()) byte |= padByte(pad, bindings);
  return byte;
}
