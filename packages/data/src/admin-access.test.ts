/** Checks that the admin panel reads the database's answer right. */

import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';

import { createAdminAccess } from './admin-access.js';
import type { Database } from './database.js';

it('reads who has Pro and who is an admin', async () => {
  const row = { premium: true, admin: false, admin_eligible: true, owner_admin: false };
  const client = { rpc: async () => ({ data: [row], error: null }) };
  const admin = createAdminAccess(client as unknown as SupabaseClient<Database>);
  expect(await admin.getPlayerGrants('someone')).toEqual({
    isPro: true,
    admin: false,
    adminEligible: true,
    ownerAdmin: false,
  });
});
