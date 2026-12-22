/** Whether a player has Pro, and the links to Stripe. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';
import type { Subscription, SubscriptionRow } from './types.js';

export function rowToSubscription(row: SubscriptionRow): Subscription {
  return {
    userId: row.user_id,
    provider: row.provider,
    providerCustomerId: row.provider_customer_id,
    providerSubscriptionId: row.provider_subscription_id,
    status: row.status,
    currentPeriodEnd: row.current_period_end,
    cancelAt: row.cancel_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSubscriptionAccess(client: SupabaseClient<Database>) {
  async function getSubscription(userId: string): Promise<Subscription | null> {
    const { data, error } = await client
      .from('subscriptions')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getSubscription', error);
    return data ? rowToSubscription(data) : null;
  }
  async function createBillingSessionUrl(
    request: { kind: 'checkout'; plan: 'monthly' | 'annual' } | { kind: 'portal' },
  ): Promise<string> {
    const { data, error } = await client.functions.invoke('billing-session', { body: request });
    if (error) throw new Error(`billing-session: ${error.message}`);
    const url = (data as { url?: unknown } | null)?.url;
    if (typeof url !== 'string') throw new Error('billing-session: no url in response');
    return url;
  }
  async function isPro(): Promise<boolean> {
    // The database already knows who's asking.
    const { data, error } = await client.rpc('is_premium');
    throwIfDbError('isPro', error);
    return data === true;
  }
  return { getSubscription, isPro, createBillingSessionUrl };
}
