/** The controls and how they get changed. */

import { playCopy } from '../copy/play.js';

export type Action =
  | 'move-left'
  | 'move-right'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'soft-drop'
  | 'move-up'
  | 'confirm'
  | 'undo'
  | 'next-puzzle'
  | 'replay';

export const ACTIONS: ReadonlyArray<{ action: RebindableAction; label: string }> = [
  { action: 'move-left', label: playCopy.moveLeft },
  { action: 'move-right', label: playCopy.moveRight },
  { action: 'rotate-ccw', label: playCopy.rotateCcw },
  { action: 'rotate-cw', label: playCopy.rotateCw },
  { action: 'soft-drop', label: playCopy.softDrop },
  { action: 'confirm', label: playCopy.confirmPlacement },
  { action: 'undo', label: playCopy.undoFirstPiece },
  // Not Enter or Space, or confirming the second piece could skip to the next puzzle.
  { action: 'next-puzzle', label: playCopy.nextPuzzleAction },
  { action: 'replay', label: playCopy.replayAction },
];

export type RebindableAction = Exclude<Action, 'move-up'>;

/** A primary key per rebindable action (value is a normalized `KeyboardEvent.key`). */
export type KeyBindings = Record<RebindableAction, string>;

export const DEFAULT_BINDINGS: KeyBindings = {
  'move-left': 'ArrowLeft',
  'move-right': 'ArrowRight',
  'rotate-ccw': 'z',
  'rotate-cw': 'x',
  'soft-drop': 'ArrowDown',
  confirm: 'Enter',
  undo: 'Backspace',
  'next-puzzle': 'n',
  replay: 'r',
};

/** These only work if the key isn't used for something else. */
const ALIASES: Readonly<Record<string, Action>> = {
  ' ': 'confirm',
  ArrowUp: 'move-up',
};

/** So Shift doesn't change which key it is. */
export function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export function resolveAction(bindings: KeyBindings, key: string): Action | null {
  const k = normalizeKey(key);
  const direct = (Object.keys(bindings) as RebindableAction[]).find(
    (action) => normalizeKey(bindings[action]) === k,
  );
  if (direct) return direct;
  return ALIASES[k] ?? null;
}

export interface Clash<A extends string> {
  key: string;
  actions: A[];
}

/** An empty one never counts. */
export function findClashes<A extends string>(bindings: Record<A, string | null>): Clash<A>[] {
  const byKey = new Map<string, A[]>();
  for (const action of Object.keys(bindings) as A[]) {
    const key = bindings[action];
    if (key === null) continue;
    const k = normalizeKey(key);
    byKey.set(k, [...(byKey.get(k) ?? []), action]);
  }
  return [...byKey]
    .filter(([, actions]) => actions.length > 1)
    .map(([key, actions]) => ({ key, actions }));
}

export function rebind(bindings: KeyBindings, action: RebindableAction, key: string): KeyBindings {
  return { ...bindings, [action]: normalizeKey(key) };
}

/** Skips anything we don't know. */
export function sanitizeBindings(raw: unknown): KeyBindings {
  const merged: KeyBindings = { ...DEFAULT_BINDINGS };
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    for (const { action } of ACTIONS) {
      const value = record[action];
      if (typeof value === 'string' && value.length > 0) merged[action] = normalizeKey(value);
    }
  }
  return merged;
}

export function keyLabel(key: string): string {
  switch (key) {
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case ' ':
      return 'Space';
    case 'Enter':
      return 'Enter';
    default:
      return key.length === 1 ? key.toUpperCase() : key;
  }
}
