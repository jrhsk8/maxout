/**
 * Checks admin-only access to curation writes against a live Supabase project: only a verified,
 * non-anonymous, allowlisted email may flag or cull a puzzle.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { fromAny } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

describe.skipIf(!rlsConfigured)('Admin = email-allowlisted curator RLS (live Supabase)', () => {
  // Never read when rlsConfigured is false: the whole describe block is skipped.
  const admin = rlsConfigured ? rlsAdminClient() : fromAny<SupabaseClient, null>(null);

  async function makeUser(allowlist: boolean) {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const email = `rls-${stamp}@example.com`;
    const password = `Pw-${stamp}-aA1`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    expect(error).toBeNull();
    const userId = data.user!.id;
    if (allowlist) {
      const { error: ae } = await admin.from('admin_emails').insert({ email, note: 'test' });
      expect(ae).toBeNull();
    }
    const client = rlsAnonClient();
    const { error: se } = await client.auth.signInWithPassword({ email, password });
    expect(se).toBeNull();
    return { email, userId, client };
  }

  async function cleanup(email: string, userId: string) {
    await admin.from('puzzle_flags').delete().eq('user_id', userId);
    await admin.from('admin_emails').delete().eq('email', email);
    await admin.auth.admin.deleteUser(userId);
  }

  async function aPuzzle(client: SupabaseClient) {
    const { data } = await client.from('puzzles').select('id, active').eq('active', true).limit(1);
    return data?.[0] as { id: string; active: boolean } | undefined;
  }

  it(
    'allows an allowlisted, verified, non-anon admin to flag and cull',
    { timeout: 30000 },
    async () => {
      const { email, userId, client } = await makeUser(true);
      let puzzleId: string | undefined;
      try {
        const db = createDataAccess(client);
        expect(await db.isAdmin()).toBe(true);

        const puzzle = await aPuzzle(admin);
        expect(puzzle).toBeDefined();

        puzzleId = puzzle!.id;
        await db.flagPuzzle({ puzzleId: puzzle!.id, userId, comment: 'admin test flag' });
        await db.cullPuzzle({ puzzleId: puzzle!.id, userId });
        const { data: after } = await admin
          .from('puzzles')
          .select('active')
          .eq('id', puzzle!.id)
          .single();
        expect((after as { active: boolean }).active).toBe(false);
      } finally {
        // This is a real puzzle, so it always gets turned back on.
        if (puzzleId) await admin.from('puzzles').update({ active: true }).eq('id', puzzleId);
        await cleanup(email, userId);
      }
    },
  );

  it('denies a verified email that is not on the allowlist', { timeout: 30000 }, async () => {
    const { email, userId, client } = await makeUser(false);
    try {
      const db = createDataAccess(client);
      expect(await db.isAdmin()).toBe(false);

      const puzzle = await aPuzzle(client);
      if (puzzle) {
        await expect(
          db.flagPuzzle({ puzzleId: puzzle.id, userId, comment: 'nope' }),
        ).rejects.toThrow();
        await expect(db.cullPuzzle({ puzzleId: puzzle.id, userId })).rejects.toThrow();
        // A non-admin update affects zero rows, so the puzzle stays live.
        await db.setPuzzleActive(puzzle.id, false);
        const { data: still } = await admin
          .from('puzzles')
          .select('active')
          .eq('id', puzzle.id)
          .single();
        expect((still as { active: boolean }).active).toBe(true);
      }
    } finally {
      await cleanup(email, userId);
    }
  });

  it('denies an anonymous session', { timeout: 30000 }, async () => {
    const client = rlsAnonClient();
    const { data, error } = await client.auth.signInAnonymously();
    expect(error).toBeNull();
    const userId = data.user!.id;
    try {
      const db = createDataAccess(client);
      expect(await db.isAdmin()).toBe(false);
      const { data: puzzles } = await client.from('puzzles').select('id').limit(1);
      const puzzle = puzzles?.[0] as { id: string } | undefined;
      if (puzzle) {
        await expect(
          db.flagPuzzle({ puzzleId: puzzle.id, userId, comment: 'nope' }),
        ).rejects.toThrow();
      }
    } finally {
      await admin.auth.admin.deleteUser(userId);
      await client.auth.signOut();
    }
  });
});
