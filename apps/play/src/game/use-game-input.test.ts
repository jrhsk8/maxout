/**
 * Checks the live-input hook's three sources folding into one controller byte: keyboard events,
 * polled pads, and the on-screen touch buttons.
 */

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BUTTON } from '@trainer/game';

import { DEFAULT_GAME_BINDINGS } from './game-bindings.js';
import { useGameInput } from './useGameInput.js';

const RECT_KEYS = ['screenX', 'screenY', 'outerWidth', 'outerHeight'] as const;

function setWindowRect(rect: Partial<Record<(typeof RECT_KEYS)[number], number>>) {
  for (const [key, value] of Object.entries(rect)) {
    Object.defineProperty(window, key, { value, configurable: true });
  }
}

afterEach(() => {
  for (const key of RECT_KEYS) Reflect.deleteProperty(window, key);
});

describe('useGameInput touch source', () => {
  it('press sets a held bit and release clears it, OR-ing into read()', () => {
    const { result } = renderHook(() => useGameInput(DEFAULT_GAME_BINDINGS));
    expect(result.current.read()).toBe(0);

    act(() => result.current.press(BUTTON.LEFT));
    expect(result.current.read()).toBe(BUTTON.LEFT);

    act(() => result.current.press(BUTTON.A));
    expect(result.current.read()).toBe(BUTTON.LEFT | BUTTON.A);

    act(() => result.current.release(BUTTON.LEFT));
    expect(result.current.read()).toBe(BUTTON.A);

    act(() => result.current.releaseAll());
    expect(result.current.read()).toBe(0);
  });

  it('folds a held key together with a held touch button', () => {
    const { result } = renderHook(() => useGameInput(DEFAULT_GAME_BINDINGS));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      result.current.press(BUTTON.A);
    });
    expect(result.current.read()).toBe(BUTTON.LEFT | BUTTON.A);

    act(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' })));
    expect(result.current.read()).toBe(BUTTON.A);
  });

  it('moving the window releases held keys, since a keyup during the drag never arrives', () => {
    const { result } = renderHook(() => useGameInput(DEFAULT_GAME_BINDINGS));
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })));
    expect(result.current.read()).toBe(BUTTON.LEFT);
    expect(result.current.read()).toBe(BUTTON.LEFT);

    setWindowRect({ screenX: 40, screenY: 20 });
    expect(result.current.read()).toBe(0);

    // A key pressed after the drag holds as normal.
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })));
    expect(result.current.read()).toBe(BUTTON.RIGHT);
    expect(result.current.read()).toBe(BUTTON.RIGHT);

    setWindowRect({ outerWidth: 777 });
    expect(result.current.read()).toBe(0);
  });

  it('a focus loss releases stuck touch buttons too', () => {
    const { result } = renderHook(() => useGameInput(DEFAULT_GAME_BINDINGS));
    act(() => result.current.press(BUTTON.DOWN));
    expect(result.current.read()).toBe(BUTTON.DOWN);
    act(() => window.dispatchEvent(new Event('blur')));
    expect(result.current.read()).toBe(0);
  });
});
