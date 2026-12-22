/** Checks the tap-vs-hold soft-drop state machine. */

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HOLD_TO_SNAP_MS, type HoldToSnapEngine, useHoldToSnap } from './useHoldToSnap.js';

afterEach(() => vi.useRealTimers());

function fakeEngine(): HoldToSnapEngine & {
  softDrop: ReturnType<typeof vi.fn>;
  snapDown: ReturnType<typeof vi.fn>;
} {
  return { softDrop: vi.fn(), snapDown: vi.fn() };
}

describe('useHoldToSnap', () => {
  it('a tap (begin then end before the delay) drops exactly one row, no snap', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const { result } = renderHook(() => useHoldToSnap(engine));

    act(() => result.current.begin());
    expect(engine.softDrop).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => result.current.end());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(engine.snapDown).not.toHaveBeenCalled();
  });

  it('a hold past HOLD_TO_SNAP_MS snaps to the settle row', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const { result } = renderHook(() => useHoldToSnap(engine));

    act(() => result.current.begin());
    expect(engine.softDrop).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(HOLD_TO_SNAP_MS + 50);
    });
    expect(engine.snapDown).toHaveBeenCalledTimes(1);

    act(() => result.current.end()); // release after the snap already fired: a no-op
    expect(engine.snapDown).toHaveBeenCalledTimes(1);
  });

  it('cleans up its timer on unmount so no late snap fires', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const { result, unmount } = renderHook(() => useHoldToSnap(engine));

    act(() => result.current.begin());
    unmount();
    act(() => {
      vi.advanceTimersByTime(HOLD_TO_SNAP_MS + 50);
    });
    expect(engine.snapDown).not.toHaveBeenCalled();
  });
});
