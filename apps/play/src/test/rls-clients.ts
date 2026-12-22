/** Signs in test users on the real database. */

import type { SupabaseClient } from '@supabase/supabase-js';

import { createSupabaseClient, maybeSupabaseCreds } from '@trainer/data';

const anonCreds = maybeSupabaseCreds('anon');
const serviceCreds = maybeSupabaseCreds('service');

export const rlsConfigured = Boolean(anonCreds && serviceCreds);

export function rlsAdminClient(): SupabaseClient {
  return createSupabaseClient(serviceCreds!.url, serviceCreds!.key);
}

export function rlsAnonClient(): SupabaseClient {
  return createSupabaseClient(anonCreds!.url, anonCreds!.key);
}
