/**
 * Skips without live Supabase credentials; when they ARE present this doubles as the live
 * verification of every server-side rule the panel relies on.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { fromAny } from '@total-typescript/shoehorn';
import { afterAll, describe, expect, it } from 'vitest';

import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

describe.skipIf(!rlsConfigured)('In-site role grants RLS (live Supabase)', () => {
  // Never read when rlsConfigured is false: the whole describe block is skipped.
  const admin = rlsConfigured ? rlsAdminClient() : fromAny<SupabaseClient, null>(null);
  const created: { email: string; userId: string }[] = [];

  afterAll(async () => {
    for (const { email, userId } of created) {
      await admin.from('subscriptions').delete().eq('user_id', userId);
      await admin.from('admin_emails').delete().eq('email', email);
      await admin.auth.admin.deleteUser(userId);
    }
  });

  /** Create a user (verified by default), optionally allowlisting their email. */
  async function makeUser(opts: { allowlist?: boolean; verified?: boolean } = {}) {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const email = `grants-${stamp}@example.com`;
    const password = `Pw-${stamp}-aA1`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: opts.verified ?? true,
    });
    expect(error).toBeNull();
    const userId = data.user!.id;
    created.push({ email, userId });
    if (opts.allowlist) {
      const { error: ae } = await admin.from('admin_emails').insert({ email, note: 'test' });
      expect(ae).toBeNull();
    }
    const client = rlsAnonClient();
    if (opts.verified ?? true) {
      const { error: se } = await client.auth.signInWithPassword({ email, password });
      expect(se).toBeNull();
    }
    return { email, userId, client };
  }

  it('a verified non-admin caller is refused with a raise, and nothing lands', async () => {
    const caller = await makeUser();
    const target = await makeUser();
    const db = createDataAccess(caller.client);

    await expect(db.getPlayerGrants(target.userId)).rejects.toThrow();
    await expect(db.setComp(target.userId, true)).rejects.toThrow();
    await expect(db.setAdmin(target.userId, true)).rejects.toThrow();

    const { data: subs } = await admin
      .from('subscriptions')
      .select('user_id')
      .eq('user_id', target.userId);
    expect(subs).toEqual([]);
    const { data: allow } = await admin
      .from('admin_emails')
      .select('email')
      .eq('email', target.email);
    expect(allow).toEqual([]);
  });

  it('an admin grants and revokes Pro comp, and the target feels it via is_premium()', async () => {
    const granter = await makeUser({ allowlist: true });
    const target = await makeUser();
    const adminDb = createDataAccess(granter.client);
    const targetDb = createDataAccess(target.client);

    expect(await targetDb.isPro()).toBe(false);
    await adminDb.setComp(target.userId, true);
    expect(await targetDb.isPro()).toBe(true);
    expect((await adminDb.getPlayerGrants(target.userId)).isPro).toBe(true);

    await adminDb.setComp(target.userId, false);
    expect(await targetDb.isPro()).toBe(false);
    expect((await adminDb.getPlayerGrants(target.userId)).isPro).toBe(false);
  });

  it('an admin grants and revokes admin for a verified target, and the target feels it via isAdmin()', async () => {
    const granter = await makeUser({ allowlist: true });
    const target = await makeUser();
    const adminDb = createDataAccess(granter.client);
    const targetDb = createDataAccess(target.client);

    expect(await targetDb.isAdmin()).toBe(false);
    await adminDb.setAdmin(target.userId, true);
    // The allowlist row lands immediately; the target's own isAdmin reads it through their existing
    // session.
    expect(await targetDb.isAdmin()).toBe(true);
    const granted = await adminDb.getPlayerGrants(target.userId);
    expect(granted.admin).toBe(true);
    expect(granted.ownerAdmin).toBe(false);

    await adminDb.setAdmin(target.userId, false);
    expect(await targetDb.isAdmin()).toBe(false);
    expect((await adminDb.getPlayerGrants(target.userId)).admin).toBe(false);
  });

  it('an unverified target cannot be made admin, and the panel read says so up front', async () => {
    const granter = await makeUser({ allowlist: true });
    const target = await makeUser({ verified: false });
    const adminDb = createDataAccess(granter.client);

    expect((await adminDb.getPlayerGrants(target.userId)).adminEligible).toBe(false);
    await expect(adminDb.setAdmin(target.userId, true)).rejects.toThrow();
    const { data: allow } = await admin
      .from('admin_emails')
      .select('email')
      .eq('email', target.email);
    expect(allow).toEqual([]);
  });

  it("the seeded-owner shape (note = 'owner') refuses revocation from the site", async () => {
    const granter = await makeUser({ allowlist: true });
    // A pretend owner, so the real one is never touched.
    const owner = await makeUser();
    const { error: seed } = await admin
      .from('admin_emails')
      .insert({ email: owner.email, note: 'owner' });
    expect(seed).toBeNull();
    const adminDb = createDataAccess(granter.client);

    const grants = await adminDb.getPlayerGrants(owner.userId);
    expect(grants.admin).toBe(true);
    expect(grants.ownerAdmin).toBe(true);

    await expect(adminDb.setAdmin(owner.userId, false)).rejects.toThrow();
    const { data: still } = await admin
      .from('admin_emails')
      .select('email')
      .eq('email', owner.email);
    expect(still).toHaveLength(1);
  });
});
