/**
 * Checks the browser game controls: the pure model that makes a USB NES adapter bindable, and the
 * keyboard path that replaces the playgrounds' hardcoded keys.
 */

import { describe, expect, it } from 'vitest';

import { BUTTON } from '@trainer/game';

import { DEFAULT_BINDINGS } from '../board/index.js';
import {
  DEFAULT_GAME_BINDINGS,
  DEFAULT_PAD_BINDINGS,
  type GameBindings,
  gameBindingsFrom,
  keyButton,
  padControlLabel,
  padFromPrefs,
  padPrefsFrom,
  unifiedBindingsFromPrefs,
} from './game-bindings.js';
import { detectNewPress, padByte, type PadLike, snapshotPad } from './gamepad.js';

const pad = (overrides: Partial<PadLike> = {}): PadLike => ({
  buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  axes: [0, 0],
  ...overrides,
});

const press = (indices: number[], axes: number[] = [0, 0]): PadLike => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: indices.includes(i) })),
  axes,
});

describe('unified bindings through the prefs map', () => {
  it('legacy game:* keys win their shared action; pad entries load, ignoring garbage', () => {
    const raw = {
      'move-left': 'q',
      'rotate-cw': 'x',
      'game:a': 'k',
      'pad:a': 'b3',
      'pad:down': 'garbage!!',
    };
    const unified = unifiedBindingsFromPrefs(raw);
    expect(unified['move-left']).toBe('q');
    expect(unified['rotate-cw']).toBe('k');
    const game = gameBindingsFrom(unified, padFromPrefs(raw));
    expect(game.keys.left).toBe('q');
    expect(game.keys.a).toBe('k');
    expect(game.pad.a).toBe('b3');
    expect(game.pad.down).toBeNull();
  });

  it('defaults every entry when prefs are absent', () => {
    expect(unifiedBindingsFromPrefs(undefined)).toEqual(DEFAULT_BINDINGS);
    expect(gameBindingsFrom(unifiedBindingsFromPrefs(undefined), padFromPrefs(undefined))).toEqual(
      DEFAULT_GAME_BINDINGS,
    );
  });

  it('pad captures round-trip through pad:* entries', () => {
    const pad = { ...DEFAULT_PAD_BINDINGS, a: 'b5', left: 'a0-' };
    expect(padFromPrefs(padPrefsFrom(pad))).toEqual(pad);
  });
});

describe('keyButton', () => {
  it('maps default keys to NES bits, shift-insensitively', () => {
    expect(keyButton(DEFAULT_GAME_BINDINGS, 'ArrowLeft')).toBe(BUTTON.LEFT);
    expect(keyButton(DEFAULT_GAME_BINDINGS, 'X')).toBe(BUTTON.A);
    expect(keyButton(DEFAULT_GAME_BINDINGS, 'z')).toBe(BUTTON.B);
    expect(keyButton(DEFAULT_GAME_BINDINGS, 'q')).toBe(0);
  });
});

describe('padByte', () => {
  it('reads an unconfigured standard-mapping pad via the fallback profile', () => {
    // D-pad left (button 14) + face button 0 (A).
    expect(padByte(press([14, 0]), DEFAULT_GAME_BINDINGS)).toBe(BUTTON.LEFT | BUTTON.A);
    expect(padByte(pad({ axes: [0.9, 0.9] }), DEFAULT_GAME_BINDINGS)).toBe(
      BUTTON.RIGHT | BUTTON.DOWN,
    );
  });

  it('captured bindings beat the fallback — the NES-adapter case', () => {
    // An adapter reporting A on button 5 and the d-pad on axis 0 only.
    const bindings: GameBindings = {
      ...DEFAULT_GAME_BINDINGS,
      pad: { left: 'a0-', right: 'a0+', down: 'a1+', a: 'b5', b: 'b4' },
    };
    expect(padByte(press([5], [-0.9, 0]), bindings)).toBe(BUTTON.LEFT | BUTTON.A);
    // Button 0 (which the fallback would read as A) does nothing once A is captured elsewhere.
    expect(padByte(press([0]), bindings)).toBe(0);
  });
});

describe('detectNewPress (controller binding capture)', () => {
  it('detects a button edge, not a held level', () => {
    const idle = snapshotPad(pad());
    expect(detectNewPress(press([5]), idle)).toBe('b5');
    const held = snapshotPad(press([5]));
    expect(detectNewPress(press([5]), held)).toBeNull();
  });

  it('detects an axis deflection edge with direction', () => {
    const idle = snapshotPad(pad());
    expect(detectNewPress(pad({ axes: [-0.9, 0] }), idle)).toBe('a0-');
    expect(detectNewPress(pad({ axes: [0, 0.9] }), idle)).toBe('a1+');
    const deflected = snapshotPad(pad({ axes: [-0.9, 0] }));
    expect(detectNewPress(pad({ axes: [-0.9, 0] }), deflected)).toBeNull();
  });

  it('labels captured controls readably', () => {
    expect(padControlLabel('b5')).toBe('Button 5');
    expect(padControlLabel('a0-')).toBe('Axis 0 −');
    expect(padControlLabel(null)).toBe('-');
  });
});
