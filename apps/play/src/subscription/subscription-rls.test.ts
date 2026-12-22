/** Live RLS integration test dark entitlement plumbing. */

import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';

import { createDataAccess } from '@trainer/data';

import { rlsAdminClient, rlsAnonClient, rlsConfigured } from '../test/rls-clients.js';

const admin: SupabaseClient | null = rlsConfigured ? rlsAdminClient() : null;
const createdUserIds: string[] = [];

afterAll(async () => {
  if (!admin) return;
  for (const id of createdUserIds) {
    await admin.from('subscriptions').delete().eq('user_id', id);
    await admin.auth.admin.deleteUser(id);
  }
});

async function makeSignedInUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `subscription-${Date.now()}-${createdUserIds.length}@example.test`;
  const password = 'Test-pw-123456';
  const created = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user!.id;
  createdUserIds.push(userId);
  const client = rlsAnonClient();
  const signin = await client.auth.signInWithPassword({ email, password });
  if (signin.error) throw new Error(signin.error.message);
  return { client, userId };
}

describe.skipIf(!rlsConfigured)('Subscription entitlement RLS (live Supabase)', () => {
  it('a normal player reads no subscription row and is_premium() is false', async () => {
    const { client, userId } = await makeSignedInUser();
    const db = createDataAccess(client);
    expect(await db.getSubscription(userId)).toBeNull();
    expect(await db.isPro()).toBe(false);
  });

  it("the manual comp data step (the owner's exact one-liner) flips is_premium() to true, and revoking flips it back", async () => {
    const { client, userId } = await makeSignedInUser();
    const db = createDataAccess(client);
    expect(await db.isPro()).toBe(false);

    const { error: compError } = await admin!
      .from('subscriptions')
      .insert({ user_id: userId, provider: 'comp', status: 'comped' });
    expect(compError).toBeNull();

    expect(await db.isPro()).toBe(true);
    const subscription = await db.getSubscription(userId);
    expect(subscription).not.toBeNull();
    expect(subscription!.status).toBe('comped');
    expect(subscription!.provider).toBe('comp');

    const { error: clientWrite } = await client
      .from('subscriptions')
      .update({ status: 'active' })
      .eq('user_id', userId);
    expect(clientWrite).toBeNull();
    const stillComped = await db.getSubscription(userId);
    expect(stillComped!.status).toBe('comped');

    const { error: revokeError } = await admin!
      .from('subscriptions')
      .delete()
      .eq('user_id', userId)
      .eq('provider', 'comp');
    expect(revokeError).toBeNull();
    expect(await db.isPro()).toBe(false);
    expect(await db.getSubscription(userId)).toBeNull();
  });

  it("a player cannot read another player's subscription row", async () => {
    const a = await makeSignedInUser();
    const b = await makeSignedInUser();
    const { error: compError } = await admin!
      .from('subscriptions')
      .insert({ user_id: a.userId, provider: 'comp', status: 'comped' });
    expect(compError).toBeNull();

    const bDb = createDataAccess(b.client);
    // Own-row RLS filters out A's row for B's session; the read returns null rather than erroring.
    expect(await bDb.getSubscription(a.userId)).toBeNull();
    // is_premium is self-keyed by auth.uid, so B's own call still reads false even though A is
    // comped.
    expect(await bDb.isPro()).toBe(false);
  });
});
