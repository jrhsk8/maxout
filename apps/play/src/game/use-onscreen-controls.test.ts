/**
 * Checks the touch-control visibility rule: shown on a coarse pointer, auto-hidden when a gamepad
 * connects, and forced on/off by a remembered explicit choice.
 */

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useOnscreenControls } from './useOnscreenControls.js';

function stubPointer(coarse: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('coarse') ? coarse : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function stubGamepads(pads: unknown[]) {
  (navigator as unknown as { getGamepads: () => unknown[] }).getGamepads = () => pads;
}

afterEach(() => {
  localStorage.clear();
  delete (navigator as unknown as { getGamepads?: unknown }).getGamepads;
  // @ts-expect-error restoring the jsdom default (absent matchMedia)
  delete window.matchMedia;
});

describe('useOnscreenControls', () => {
  it('shows on a coarse pointer with no gamepad and no saved choice', () => {
    stubPointer(true);
    stubGamepads([]);
    const { result } = renderHook(() => useOnscreenControls());
    expect(result.current.available).toBe(true);
    expect(result.current.visible).toBe(true);
    expect(result.current.override).toBeNull();
  });

  it('is unavailable and hidden on a fine pointer (desktop)', () => {
    stubPointer(false);
    stubGamepads([]);
    const { result } = renderHook(() => useOnscreenControls());
    expect(result.current.available).toBe(false);
    expect(result.current.visible).toBe(false);
  });

  it('auto-hides when a gamepad connects, and restores when it disconnects', () => {
    stubPointer(true);
    stubGamepads([]);
    const { result } = renderHook(() => useOnscreenControls());
    expect(result.current.visible).toBe(true);

    act(() => window.dispatchEvent(new Event('gamepadconnected')));
    expect(result.current.visible).toBe(false);

    stubGamepads([]);
    act(() => window.dispatchEvent(new Event('gamepaddisconnected')));
    expect(result.current.visible).toBe(true);
  });

  it('an explicit "on" wins over the gamepad auto-hide', () => {
    stubPointer(true);
    stubGamepads([{}]);
    const { result } = renderHook(() => useOnscreenControls());
    expect(result.current.visible).toBe(false);

    act(() => result.current.setOverride('on'));
    expect(result.current.visible).toBe(true);
    expect(localStorage.getItem('maxout:onscreen-controls')).toBe('on');
  });

  it('toggle flips visibility and remembers the choice across mounts', () => {
    stubPointer(true);
    stubGamepads([]);
    const first = renderHook(() => useOnscreenControls());
    expect(first.result.current.visible).toBe(true);
    act(() => first.result.current.toggle());
    expect(first.result.current.visible).toBe(false);
    expect(localStorage.getItem('maxout:onscreen-controls')).toBe('off');

    const second = renderHook(() => useOnscreenControls());
    expect(second.result.current.visible).toBe(false);
    expect(second.result.current.override).toBe('off');
  });
});
