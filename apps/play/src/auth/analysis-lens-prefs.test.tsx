// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { UserPrefs } from '@trainer/data';

import { SPEED_LENSES } from '../analysis/index.js';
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

describe('useUserPrefs analysis lens', () => {
  it('defaults to DAS with no stored key', async () => {
    const { result } = renderHook(() => useUserPrefs(fakeDb({}), 'u1'));
    await waitFor(() => expect(result.current.analysisLens).toBe(SPEED_LENSES[0].timeline));
  });

  it('loads a saved lens and round-trips a change through the db', async () => {
    const upserts: UserPrefs[] = [];
    const db = fakeDb({ 'analysis:lens': 'X.' }, (p) => upserts.push(p));
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.analysisLens).toBe('X.'));

    act(() => result.current.changeAnalysisLens('X...'));
    expect(result.current.analysisLens).toBe('X...');

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].bindings['analysis:lens']).toBe('X...');
  });

  it('merges the lens without dropping other bindings', async () => {
    const upserts: UserPrefs[] = [];
    const db = fakeDb({ 'move-left': 'q', 'pad:a': 'b5' }, (p) => upserts.push(p));
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.bindings['move-left']).toBe('q'));

    act(() => result.current.changeAnalysisLens('X..'));

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0].bindings['analysis:lens']).toBe('X..');
    expect(upserts[0].bindings['move-left']).toBe('q');
    expect(upserts[0].bindings['pad:a']).toBe('b5');
  });

  it('keeps the in-memory lens when the persist fails', async () => {
    const db: UserPrefsDb = createFakeDataAccess({
      async getUserPrefs(userId) {
        return { userId, bindings: {}, muted: false };
      },
      async upsertUserPrefs() {
        throw new Error('write failed');
      },
    });
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.analysisLens).toBe(SPEED_LENSES[0].timeline));

    act(() => result.current.changeAnalysisLens('X.'));
    expect(result.current.analysisLens).toBe('X.');
  });
});
