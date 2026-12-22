/**
 * Turns Pro on and off when Stripe says so. Stripe can send events out of order, so it always asks
 * Stripe for the current status.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  parseStripeEvent,
  parseStripeSubscription,
  type SubscriptionState,
  verifyStripeSignature,
  webhookPlan,
} from '../_shared/billing.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const payload = await req.text();
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const secretKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secret || !secretKey) return new Response('billing not configured', { status: 500 });

  const valid = await verifyStripeSignature(payload, req.headers.get('stripe-signature'), secret);
  if (!valid) return new Response('bad signature', { status: 400 });

  let event;
  try {
    event = parseStripeEvent(payload);
  } catch {
    return new Response('not a stripe event', { status: 400 });
  }

  // Write the event down before doing anything. If it's already there, Stripe sent it twice, so say
  // thanks and stop.
  const claim = await db.from('billing_events').insert({ id: event.eventId, type: event.kind });
  if (claim.error) {
    if (claim.error.code === '23505') return new Response('already processed', { status: 200 });
    return new Response('event ledger write failed', { status: 500 });
  }

  // A post-claim failure must not strand the event.
  const failEvent = async (body: string): Promise<Response> => {
    await db.from('billing_events').delete().eq('id', event.eventId);
    return new Response(body, { status: 500 });
  };

  // These events don't say which player it is, so look it up by the subscription and then by the
  // customer.
  let knownUserId: string | null = null;
  if (event.kind === 'subscription_update') {
    const bySub = await db
      .from('subscriptions')
      .select('user_id')
      .eq('provider_subscription_id', event.subscriptionId)
      .maybeSingle();
    if (bySub.error) return failEvent('subscription lookup failed');
    knownUserId = bySub.data?.user_id ?? null;
    if (knownUserId === null) {
      const byCustomer = await db
        .from('subscriptions')
        .select('user_id')
        .eq('provider_customer_id', event.customerId)
        .maybeSingle();
      if (byCustomer.error) return failEvent('customer lookup failed');
      knownUserId = byCustomer.data?.user_id ?? null;
    }
  }

  // The subscription as it stands now, not as the event described it.
  let live: SubscriptionState | null = null;
  if (event.kind !== 'ignored') {
    const response = await fetch(
      `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(event.subscriptionId)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } },
    );
    if (!response.ok) return failEvent('subscription fetch failed');
    try {
      live = parseStripeSubscription(await response.text());
    } catch {
      return failEvent('subscription fetch unreadable');
    }
  }

  const plan = webhookPlan(event, knownUserId, live);
  if (plan.action === 'skip') return new Response(plan.reason, { status: 200 });

  const upsert = await db
    .from('subscriptions')
    .upsert(
      { user_id: plan.userId, ...plan.row, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (upsert.error) return failEvent('subscription write failed');
  return new Response('ok', { status: 200 });
});
