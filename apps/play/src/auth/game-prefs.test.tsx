// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { UserPrefs } from '@trainer/data';

import { DEFAULT_BINDINGS } from '../board/index.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { type UserPrefsDb, useUserPrefs } from './useUserPrefs.js';

function fakeDb(stored: Record<string, string>) {
  const upserts: Record<string, string>[] = [];
  const db: UserPrefsDb = createFakeDataAccess({
    async getUserPrefs(userId: string): Promise<UserPrefs | null> {
      return { userId, bindings: stored, muted: false };
    },
    async upsertUserPrefs(prefs: UserPrefs): Promise<UserPrefs> {
      upserts.push(prefs.bindings);
      return prefs;
    },
  });
  return { db, upserts };
}

describe('useUserPrefs unified bindings', () => {
  it('legacy game keys win the shared actions on load; puzzle keys keep the rest', async () => {
    const { db } = fakeDb({
      'move-left': 'a',
      'rotate-cw': 'x',
      'game:a': 'k',
      'next-puzzle': 'm', // puzzle-only action: untouched by migration
      'pad:a': 'b5',
    });
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.bindings['rotate-cw']).toBe('k'));
    expect(result.current.bindings['move-left']).toBe('a');
    expect(result.current.bindings['next-puzzle']).toBe('m');
    expect(result.current.gameBindings.keys.a).toBe('k');
    expect(result.current.gameBindings.keys.left).toBe('a');
    expect(result.current.gameBindings.pad.a).toBe('b5');
  });

  it('a keyboard rebind drives both surfaces, mirrors game:*, and preserves pad:*', async () => {
    const { db, upserts } = fakeDb({ 'game:a': 'k', 'pad:left': 'a0-' });
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.bindings['rotate-cw']).toBe('k'));

    act(() => result.current.changeBindings({ ...DEFAULT_BINDINGS, 'rotate-cw': 'q' }));

    expect(result.current.bindings['rotate-cw']).toBe('q');
    expect(result.current.gameBindings.keys.a).toBe('q');

    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0]['rotate-cw']).toBe('q');
    expect(upserts[0]['game:a']).toBe('q');
    expect(upserts[0]['pad:left']).toBe('a0-');
  });

  it('a controller capture preserves keyboard entries', async () => {
    const { db, upserts } = fakeDb({ 'move-left': 'q' });
    const { result } = renderHook(() => useUserPrefs(db, 'u1'));
    await waitFor(() => expect(result.current.bindings['move-left']).toBe('q'));

    act(() => result.current.changePadBindings({ ...result.current.gameBindings.pad, a: 'b7' }));

    expect(result.current.gameBindings.pad.a).toBe('b7');
    await waitFor(() => expect(upserts).toHaveLength(1));
    expect(upserts[0]['pad:a']).toBe('b7');
    expect(upserts[0]['move-left']).toBe('q');
  });
});
