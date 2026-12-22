// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { UserPrefs } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type UserPrefsDb, useUserPrefs } from './useUserPrefs.js';

afterEach(() => cleanup());

function fakeDb(
  stored: Record<string, string>,
  upsert: (prefs: UserPrefs) => void = () => {},
): UserPrefsDb {
  return createFakeDataAccess({
    async getUserPrefs(userId: string): Promise<UserPrefs | null> {
      return { userId, bindings: stored, muted: false };
    },
    async upsertUserPrefs(prefs: UserPrefs): Promise<UserPrefs> {
      upsert(prefs);
      return prefs;
    },
  });
}

describe('useUserPrefs tetris flash', () => {
  it('defaults to on (flash enabled) with no stored key', async () => {
    const { result } = renderHook(() => useUserPrefs(fakeDb({}), 'u1'));
    await waitFor(() => expect(result.current.tetrisFlash).toBe(true));
  });

  it('loads a stored off value and round-trips a change through the db', async () => {
    const upserts: UserPrefs[] = [];
    const db = fakeDb({ 'display:tetris-flash': 'off' }, (p) => upserts.push(p));
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.tetrisFlash).toBe(false));

    act(() => result.current.changeTetrisFlash(true));
    expect(result.current.tetrisFlash).toBe(true);

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].bindings['display:tetris-flash']).toBe('on');
  });

  it('merges the flash pref without dropping other bindings', async () => {
    const upserts: UserPrefs[] = [];
    const db = fakeDb({ 'move-left': 'q', 'pad:a': 'b5' }, (p) => upserts.push(p));
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.bindings['move-left']).toBe('q'));

    act(() => result.current.changeTetrisFlash(false));

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].bindings['display:tetris-flash']).toBe('off');
    expect(upserts[0].bindings['move-left']).toBe('q');
    expect(upserts[0].bindings['pad:a']).toBe('b5');
  });

  it('keeps the in-memory value when the persist fails', async () => {
    const db: UserPrefsDb = createFakeDataAccess({
      async getUserPrefs(userId) {
        return { userId, bindings: {}, muted: false };
      },
      async upsertUserPrefs() {
        throw new Error('write failed');
      },
    });
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.tetrisFlash).toBe(true));

    act(() => result.current.changeTetrisFlash(false));
    expect(result.current.tetrisFlash).toBe(false);
  });
});
