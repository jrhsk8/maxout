/** Turns keys and controller buttons into NES buttons. */

import { BUTTON } from '@trainer/game';

import {
  DEFAULT_BINDINGS,
  type KeyBindings,
  normalizeKey,
  type RebindableAction,
  sanitizeBindings,
} from '../board/index.js';
import { soloCopy } from '../copy/solo.js';

export type GameAction = 'left' | 'right' | 'down' | 'a' | 'b';

export const GAME_ACTIONS: ReadonlyArray<{ action: GameAction; label: string }> = [
  { action: 'left', label: soloCopy.actionMoveLeftLabel },
  { action: 'right', label: soloCopy.actionMoveRightLabel },
  { action: 'down', label: soloCopy.actionSoftDropLabel },
  { action: 'a', label: soloCopy.actionRotateCwLabel },
  { action: 'b', label: soloCopy.actionRotateCcwLabel },
];

export const ACTION_BUTTON: Record<GameAction, number> = {
  left: BUTTON.LEFT,
  right: BUTTON.RIGHT,
  down: BUTTON.DOWN,
  a: BUTTON.A,
  b: BUTTON.B,
};

export const GAME_TO_PLACEMENT: Record<GameAction, RebindableAction> = {
  left: 'move-left',
  right: 'move-right',
  down: 'soft-drop',
  a: 'rotate-cw',
  b: 'rotate-ccw',
};

export const PLACEMENT_TO_GAME: Partial<Record<RebindableAction, GameAction>> = Object.fromEntries(
  (Object.entries(GAME_TO_PLACEMENT) as [GameAction, RebindableAction][]).map(
    ([game, placement]) => [placement, game],
  ),
);

/** Captured gamepad controls per game action (null = not captured). */
export type PadBindings = Record<GameAction, string | null>;

export interface GameBindings {
  keys: Record<GameAction, string>;
  pad: PadBindings;
}

export const DEFAULT_PAD_BINDINGS: PadBindings = {
  left: null,
  right: null,
  down: null,
  a: null,
  b: null,
};

/** Out-of-the-box: the unified defaults (arrows + X/Z); no pad captures. */
export const DEFAULT_GAME_BINDINGS: GameBindings = {
  keys: {
    left: DEFAULT_BINDINGS['move-left'],
    right: DEFAULT_BINDINGS['move-right'],
    down: DEFAULT_BINDINGS['soft-drop'],
    a: DEFAULT_BINDINGS['rotate-cw'],
    b: DEFAULT_BINDINGS['rotate-ccw'],
  },
  pad: DEFAULT_PAD_BINDINGS,
};

/** Older versions of the site saved the game's keys separately. */
const KEY_PREFIX = 'game:';
const PAD_PREFIX = 'pad:';

const PAD_CONTROL = /^(b\d{1,2}|a\d{1,2}[+-])$/;

/** If there's an old saved key, it wins. */
export function unifiedBindingsFromPrefs(raw: Record<string, string> | undefined): KeyBindings {
  const unified = sanitizeBindings(raw);
  if (!raw) return unified;
  for (const { action } of GAME_ACTIONS) {
    const key = raw[KEY_PREFIX + action];
    if (typeof key === 'string' && key.length > 0) {
      unified[GAME_TO_PLACEMENT[action]] = normalizeKey(key);
    }
  }
  return unified;
}

export function padFromPrefs(raw: Record<string, string> | undefined): PadBindings {
  const pad: PadBindings = { ...DEFAULT_PAD_BINDINGS };
  if (!raw) return pad;
  for (const { action } of GAME_ACTIONS) {
    const control = raw[PAD_PREFIX + action];
    if (typeof control === 'string' && PAD_CONTROL.test(control)) pad[action] = control;
  }
  return pad;
}

export function gameBindingsFrom(unified: KeyBindings, pad: PadBindings): GameBindings {
  return {
    keys: {
      left: unified['move-left'],
      right: unified['move-right'],
      down: unified['soft-drop'],
      a: unified['rotate-cw'],
      b: unified['rotate-ccw'],
    },
    pad: { ...pad },
  };
}

export function gameKeyPrefsFrom(unified: KeyBindings): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { action } of GAME_ACTIONS) {
    out[KEY_PREFIX + action] = unified[GAME_TO_PLACEMENT[action]];
  }
  return out;
}

export function padPrefsFrom(pad: PadBindings): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { action } of GAME_ACTIONS) {
    const control = pad[action];
    if (control) out[PAD_PREFIX + action] = control;
  }
  return out;
}

/** The NES button bit a keyboard key asserts under `bindings`, or 0. */
export function keyButton(bindings: GameBindings, key: string): number {
  const k = normalizeKey(key);
  for (const { action } of GAME_ACTIONS) {
    if (normalizeKey(bindings.keys[action]) === k) return ACTION_BUTTON[action];
  }
  return 0;
}

export function padControlLabel(control: string | null): string {
  if (!control) return '-';
  if (control.startsWith('b')) return soloCopy.padButtonLabel(control.slice(1));
  const direction = control.endsWith('+') ? '+' : '−';
  return soloCopy.padAxisLabel(control.slice(1, -1), direction);
}
