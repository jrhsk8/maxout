/**
 * Checks the key-binding model: default keys, fixed aliases, rebinding, conflict detection, and
 * sanitizing stored prefs.
 */

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_BINDINGS,
  findClashes,
  rebind,
  resolveAction,
  sanitizeBindings,
} from './keybindings.js';

describe('key bindings', () => {
  it('resolves the default keys out of the box', () => {
    expect(resolveAction(DEFAULT_BINDINGS, 'ArrowLeft')).toBe('move-left');
    expect(resolveAction(DEFAULT_BINDINGS, 'ArrowRight')).toBe('move-right');
    expect(resolveAction(DEFAULT_BINDINGS, 'z')).toBe('rotate-ccw');
    expect(resolveAction(DEFAULT_BINDINGS, 'x')).toBe('rotate-cw');
    expect(resolveAction(DEFAULT_BINDINGS, 'Enter')).toBe('confirm');
  });

  it('honors the fixed aliases: Space confirms, ArrowUp raises', () => {
    expect(resolveAction(DEFAULT_BINDINGS, ' ')).toBe('confirm');
    expect(resolveAction(DEFAULT_BINDINGS, 'ArrowUp')).toBe('move-up');
  });

  it('ignores Shift by folding single keys to lower case', () => {
    expect(resolveAction(DEFAULT_BINDINGS, 'Z')).toBe('rotate-ccw');
    expect(resolveAction(DEFAULT_BINDINGS, 'X')).toBe('rotate-cw');
  });

  it('resolves the feedback-loop keys: N is next-puzzle, R is replay', () => {
    expect(resolveAction(DEFAULT_BINDINGS, 'n')).toBe('next-puzzle');
    expect(resolveAction(DEFAULT_BINDINGS, 'r')).toBe('replay');
    // Deliberately not Enter/Space; those stay confirm so a piece-2 confirm keypress can never
    // bleed into "next".
    expect(resolveAction(DEFAULT_BINDINGS, 'Enter')).toBe('confirm');
    expect(resolveAction(DEFAULT_BINDINGS, ' ')).toBe('confirm');
  });

  it('resolves Backspace to undo out of the box', () => {
    expect(resolveAction(DEFAULT_BINDINGS, 'Backspace')).toBe('undo');
  });

  it('returns null for an unbound key', () => {
    expect(resolveAction(DEFAULT_BINDINGS, 'q')).toBeNull();
  });

  it('applies a rebind and resolves the new key', () => {
    const next = rebind(DEFAULT_BINDINGS, 'rotate-cw', 'k');
    expect(next['rotate-cw']).toBe('k');
    expect(resolveAction(next, 'k')).toBe('rotate-cw');
  });

  it('finds every key shared by more than one action', () => {
    expect(findClashes(DEFAULT_BINDINGS)).toEqual([]);
    // Shift doesn't make a different key: X and x clash.
    expect(findClashes({ ...DEFAULT_BINDINGS, 'move-left': 'X' })).toEqual([
      { key: 'x', actions: ['move-left', 'rotate-cw'] },
    ]);
    // Uncaptured pad controls never clash with each other.
    expect(findClashes({ left: null, right: null, a: 'b0', b: 'b0' })).toEqual([
      { key: 'b0', actions: ['a', 'b'] },
    ]);
  });

  it('sanitizes stored prefs by merging over defaults', () => {
    expect(sanitizeBindings({ 'rotate-cw': 'k' })['rotate-cw']).toBe('k');
    const merged = sanitizeBindings({ bogus: 'q' });
    expect(merged).toEqual(DEFAULT_BINDINGS);
    expect(sanitizeBindings(null)).toEqual(DEFAULT_BINDINGS);
  });
});
