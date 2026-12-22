/**
 * Checks the router's leave guard: while a live match holds the address, any move away asks first.
 */
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { placeRoute, useRoute } from './useRoute.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the leave guard', () => {
  it('declining the confirm cancels a navigation; confirming drops and moves', () => {
    const confirm = vi.spyOn(window, 'confirm');
    const onLeave = vi.fn();
    window.history.replaceState(null, '', '/match/abcd');
    const { result } = renderHook(() => useRoute());
    act(() => result.current.setLeaveGuard({ message: 'Leave the match?', onLeave }));

    confirm.mockReturnValueOnce(false);
    act(() => result.current.navigate(placeRoute('solo')));
    expect(window.location.pathname).toBe('/match/abcd');
    expect(onLeave).not.toHaveBeenCalled();

    confirm.mockReturnValueOnce(true);
    act(() => result.current.navigate(placeRoute('solo')));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/solo');
  });

  it('a declined back button is undone by re-pushing the guarded address', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onLeave = vi.fn();
    window.history.replaceState(null, '', '/match/abcd');
    const { result } = renderHook(() => useRoute());
    act(() => result.current.setLeaveGuard({ message: 'Leave the match?', onLeave }));

    act(() => {
      window.history.replaceState(null, '', '/ranked');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(confirm).toHaveBeenCalled();
    expect(onLeave).not.toHaveBeenCalled();
    await waitFor(() => expect(window.location.pathname).toBe('/match/abcd'));
    expect(result.current.route).toEqual({ kind: 'match', id: 'abcd' });
  });

  it('a confirmed back drops the match and follows the address', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onLeave = vi.fn();
    window.history.replaceState(null, '', '/match/abcd');
    const { result } = renderHook(() => useRoute());
    act(() => result.current.setLeaveGuard({ message: 'Leave the match?', onLeave }));

    act(() => {
      window.history.replaceState(null, '', '/ranked');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(onLeave).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.route).toEqual(placeRoute('duels')));
    expect(window.location.pathname).toBe('/ranked');
  });
});
