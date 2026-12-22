// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type AccountSummaryDb, useAccountSummary } from './useAccountSummary.js';

function fakeDb() {
  let solvedCount = 1;
  let rating: number | null = 1600;
  let fail = false;
  const db: AccountSummaryDb = createFakeDataAccess({
    async getPlayerPuzzleSummary() {
      if (fail) throw new Error('boom');
      return { rating, solvedCount };
    },
  });
  return {
    db,
    set(next: { solvedCount?: number; rating?: number | null; fail?: boolean }) {
      if (next.solvedCount !== undefined) solvedCount = next.solvedCount;
      if (next.rating !== undefined) rating = next.rating;
      if (next.fail !== undefined) fail = next.fail;
    },
  };
}

describe('useAccountSummary', () => {
  it('loads the one-row puzzle summary on mount and refreshes on demand', async () => {
    const { db, set } = fakeDb();
    const { result } = renderHook(() => useAccountSummary(db, 'u1'));
    await waitFor(() => expect(result.current.solvedCount).toBe(1));
    expect(result.current.rating).toBe(1600);

    set({ solvedCount: 2, rating: 1650 });
    await act(() => result.current.refresh());
    expect(result.current.solvedCount).toBe(2);
    expect(result.current.rating).toBe(1650);
  });

  it('falls back to the stable ruler center for a player with no rating row', async () => {
    const { db, set } = fakeDb();
    set({ rating: null, solvedCount: 0 });
    const { result } = renderHook(() => useAccountSummary(db, 'u1'));
    await waitFor(() => expect(result.current.rating).toBe(5000));
  });

  it('a read failure leaves the last-known values in place (never blanks the UI)', async () => {
    const { db, set } = fakeDb();
    const { result } = renderHook(() => useAccountSummary(db, 'u1'));
    await waitFor(() => expect(result.current.rating).toBe(1600));

    set({ fail: true });
    await act(() => result.current.refresh());
    expect(result.current.solvedCount).toBe(1);
    expect(result.current.rating).toBe(1600);
  });
});
