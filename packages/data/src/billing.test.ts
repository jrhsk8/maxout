/**
 * The billing core: Stripe webhook signature verification, event parsing, and the pure upsert plan
 * the webhook edge function executes.
 */

import { describe, expect, it } from 'vitest';

import {
  isEntitledStatus,
  parseStripeEvent,
  parseStripeSubscription,
  STRIPE_SIGNATURE_TOLERANCE_SECONDS,
  type SubscriptionState,
  verifyStripeSignature,
  webhookPlan,
} from './billing.js';

const SECRET = 'not-a-real-secret';

async function sign(payload: string, timestampSeconds: number, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${timestampSeconds}.${payload}`),
  );
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `t=${timestampSeconds},v1=${hex}`;
}

function checkoutCompleted(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'evt_checkout_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_1',
        object: 'checkout.session',
        mode: 'subscription',
        client_reference_id: 'user-uuid-1',
        customer: 'cus_1',
        subscription: 'sub_1',
        ...overrides,
      },
    },
  });
}

function subscriptionEvent(
  type: string,
  overrides: Record<string, unknown> = {},
  eventId = 'evt_sub_1',
): string {
  return JSON.stringify({
    id: eventId,
    type,
    data: {
      object: {
        id: 'sub_1',
        object: 'subscription',
        customer: 'cus_1',
        status: 'active',
        current_period_end: 1783000000,
        cancel_at: null,
        cancel_at_period_end: false,
        ...overrides,
      },
    },
  });
}

function liveSubscription(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'sub_1',
    object: 'subscription',
    customer: 'cus_1',
    status: 'active',
    current_period_end: 1783000000,
    cancel_at: null,
    cancel_at_period_end: false,
    ...overrides,
  });
}

function live(overrides: Record<string, unknown> = {}): SubscriptionState {
  return parseStripeSubscription(liveSubscription(overrides));
}

describe('verifyStripeSignature', () => {
  it('accepts a correctly signed payload inside the tolerance window', async () => {
    const payload = checkoutCompleted();
    const now = 1_760_000_000;
    const header = await sign(payload, now - 10);
    expect(await verifyStripeSignature(payload, header, SECRET, now * 1000)).toBe(true);
  });

  it('rejects a payload signed with the wrong secret', async () => {
    const payload = checkoutCompleted();
    const now = 1_760_000_000;
    const header = await sign(payload, now, 'whsec_wrong');
    expect(await verifyStripeSignature(payload, header, SECRET, now * 1000)).toBe(false);
  });

  it('rejects a tampered payload', async () => {
    const payload = checkoutCompleted();
    const now = 1_760_000_000;
    const header = await sign(payload, now);
    const tampered = payload.replace('user-uuid-1', 'user-uuid-2');
    expect(await verifyStripeSignature(tampered, header, SECRET, now * 1000)).toBe(false);
  });

  it('rejects a stale timestamp outside the tolerance window (replay defense)', async () => {
    const payload = checkoutCompleted();
    const now = 1_760_000_000;
    const stale = now - STRIPE_SIGNATURE_TOLERANCE_SECONDS - 1;
    const header = await sign(payload, stale);
    expect(await verifyStripeSignature(payload, header, SECRET, now * 1000)).toBe(false);
  });

  it('rejects a missing or malformed header', async () => {
    const payload = checkoutCompleted();
    const now = 1_760_000_000;
    expect(await verifyStripeSignature(payload, null, SECRET, now * 1000)).toBe(false);
    expect(await verifyStripeSignature(payload, 'not-a-header', SECRET, now * 1000)).toBe(false);
    expect(await verifyStripeSignature(payload, 't=123', SECRET, now * 1000)).toBe(false);
  });
});

describe('parseStripeEvent', () => {
  it('parses checkout.session.completed into the uid-to-customer binding', () => {
    const event = parseStripeEvent(checkoutCompleted());
    expect(event).toEqual({
      kind: 'checkout_completed',
      eventId: 'evt_checkout_1',
      userId: 'user-uuid-1',
      customerId: 'cus_1',
      subscriptionId: 'sub_1',
    });
  });

  it('ignores a checkout session with no client_reference_id (no uid to bind)', () => {
    const event = parseStripeEvent(checkoutCompleted({ client_reference_id: null }));
    expect(event.kind).toBe('ignored');
  });

  it('ignores a non-subscription checkout (a one-off payment is not an entitlement)', () => {
    const event = parseStripeEvent(checkoutCompleted({ mode: 'payment' }));
    expect(event.kind).toBe('ignored');
  });

  it('parses an active subscription update with its period end as an ISO timestamp', () => {
    const event = parseStripeEvent(subscriptionEvent('customer.subscription.updated'));
    expect(event).toEqual({
      kind: 'subscription_update',
      eventId: 'evt_sub_1',
      customerId: 'cus_1',
      subscriptionId: 'sub_1',
      status: 'active',
      currentPeriodEnd: new Date(1783000000 * 1000).toISOString(),
      cancelAt: null,
    });
  });

  it('maps trialing and past_due straight through', () => {
    for (const status of ['trialing', 'past_due'] as const) {
      const event = parseStripeEvent(
        subscriptionEvent('customer.subscription.updated', { status }),
      );
      expect(event.kind).toBe('subscription_update');
      if (event.kind === 'subscription_update') expect(event.status).toBe(status);
    }
  });

  it('maps canceled, unpaid, and paused to canceled (all mean lapsed access)', () => {
    for (const status of ['canceled', 'unpaid', 'paused'] as const) {
      const event = parseStripeEvent(
        subscriptionEvent('customer.subscription.deleted', { status }),
      );
      expect(event.kind).toBe('subscription_update');
      if (event.kind === 'subscription_update') expect(event.status).toBe('canceled');
    }
  });

  it('ignores incomplete statuses (checkout never finished, no access ever granted)', () => {
    for (const status of ['incomplete', 'incomplete_expired'] as const) {
      const event = parseStripeEvent(
        subscriptionEvent('customer.subscription.updated', { status }),
      );
      expect(event.kind).toBe('ignored');
    }
  });

  it('carries a scheduled cancel-at-period-end as the cancelAt timestamp', () => {
    const event = parseStripeEvent(
      subscriptionEvent('customer.subscription.updated', {
        cancel_at_period_end: true,
        cancel_at: 1783000000,
      }),
    );
    expect(event.kind).toBe('subscription_update');
    if (event.kind === 'subscription_update') {
      expect(event.cancelAt).toBe(new Date(1783000000 * 1000).toISOString());
    }
  });

  it('falls back to current_period_end when cancel_at_period_end is set without cancel_at', () => {
    const event = parseStripeEvent(
      subscriptionEvent('customer.subscription.updated', { cancel_at_period_end: true }),
    );
    expect(event.kind).toBe('subscription_update');
    if (event.kind === 'subscription_update') {
      expect(event.cancelAt).toBe(new Date(1783000000 * 1000).toISOString());
    }
  });

  it('ignores unrelated event types without throwing', () => {
    const event = parseStripeEvent(
      JSON.stringify({ id: 'evt_x', type: 'invoice.paid', data: { object: { id: 'in_1' } } }),
    );
    expect(event).toEqual({ kind: 'ignored', eventId: 'evt_x', type: 'invoice.paid' });
  });

  it('throws on malformed JSON or a shapeless body (broken contract, not a normal outcome)', () => {
    expect(() => parseStripeEvent('not json')).toThrow();
    expect(() => parseStripeEvent(JSON.stringify({ hello: 'world' }))).toThrow();
  });
});

describe('parseStripeSubscription', () => {
  it('reads the current status, period end, and cancel date of a fetched subscription', () => {
    expect(live({ status: 'past_due', cancel_at: 1784000000 })).toEqual({
      subscriptionId: 'sub_1',
      customerId: 'cus_1',
      status: 'past_due',
      currentPeriodEnd: new Date(1783000000 * 1000).toISOString(),
      cancelAt: new Date(1784000000 * 1000).toISOString(),
    });
  });

  it('reads an incomplete subscription as no status (it never granted access)', () => {
    expect(live({ status: 'incomplete' }).status).toBeNull();
  });

  it('throws on a body that is not a subscription', () => {
    expect(() => parseStripeSubscription(JSON.stringify({ error: { message: 'nope' } }))).toThrow();
  });
});

describe('isEntitledStatus', () => {
  it('counts trialing, active, past_due, and comped as having Pro, and nothing else', () => {
    expect(['trialing', 'active', 'past_due', 'comped'].every(isEntitledStatus)).toBe(true);
    expect(['canceled', 'incomplete', null, undefined].some(isEntitledStatus)).toBe(false);
  });
});

describe('webhookPlan', () => {
  it('create: checkout completion upserts the full live row keyed by the checkout uid', () => {
    const event = parseStripeEvent(checkoutCompleted());
    const plan = webhookPlan(event, null, live({ status: 'trialing' }));
    expect(plan).toEqual({
      action: 'upsert',
      userId: 'user-uuid-1',
      row: {
        provider: 'stripe',
        provider_customer_id: 'cus_1',
        provider_subscription_id: 'sub_1',
        status: 'trialing',
        current_period_end: new Date(1783000000 * 1000).toISOString(),
        cancel_at: null,
      },
    });
  });

  it('renew / reactivate: a subscription update for a known member refreshes status and period', () => {
    const event = parseStripeEvent(subscriptionEvent('customer.subscription.updated'));
    const plan = webhookPlan(event, 'user-uuid-1', live());
    expect(plan).toEqual({
      action: 'upsert',
      userId: 'user-uuid-1',
      row: {
        provider: 'stripe',
        provider_customer_id: 'cus_1',
        provider_subscription_id: 'sub_1',
        status: 'active',
        current_period_end: new Date(1783000000 * 1000).toISOString(),
        cancel_at: null,
      },
    });
  });

  it('cancel: a deletion event writes canceled so the grace clock can start', () => {
    const event = parseStripeEvent(
      subscriptionEvent('customer.subscription.deleted', { status: 'canceled' }),
    );
    const plan = webhookPlan(event, 'user-uuid-1', live({ status: 'canceled' }));
    expect(plan.action).toBe('upsert');
    if (plan.action === 'upsert') expect(plan.row.status).toBe('canceled');
  });

  it('past_due: the member keeps access while the provider retries payment', () => {
    const event = parseStripeEvent(
      subscriptionEvent('customer.subscription.updated', { status: 'past_due' }),
    );
    const plan = webhookPlan(event, 'user-uuid-1', live({ status: 'past_due' }));
    expect(plan.action).toBe('upsert');
    if (plan.action === 'upsert') expect(plan.row.status).toBe('past_due');
  });

  it('out of order: a late "active" event after a cancel writes the live canceled state', () => {
    const late = parseStripeEvent(
      subscriptionEvent('customer.subscription.updated', { status: 'active' }, 'evt_old'),
    );
    const plan = webhookPlan(late, 'user-uuid-1', live({ status: 'canceled' }));
    expect(plan.action).toBe('upsert');
    if (plan.action === 'upsert') expect(plan.row.status).toBe('canceled');
  });

  it('out of order: a late checkout completion after a cancel does not hand back Pro', () => {
    const late = parseStripeEvent(checkoutCompleted());
    const plan = webhookPlan(late, null, live({ status: 'canceled' }));
    expect(plan.action).toBe('upsert');
    if (plan.action === 'upsert') expect(plan.row.status).toBe('canceled');
  });

  it('skips when the fetched subscription never started (incomplete)', () => {
    const event = parseStripeEvent(checkoutCompleted());
    expect(webhookPlan(event, null, live({ status: 'incomplete' })).action).toBe('skip');
  });

  it('skips when the fetched subscription is not the one the event named', () => {
    const event = parseStripeEvent(subscriptionEvent('customer.subscription.updated'));
    expect(webhookPlan(event, 'user-uuid-1', live({ id: 'sub_other' })).action).toBe('skip');
  });

  it('skips a subscription update for a subscription we have no row for (no uid to key it to)', () => {
    const event = parseStripeEvent(subscriptionEvent('customer.subscription.updated'));
    const plan = webhookPlan(event, null, live());
    expect(plan.action).toBe('skip');
  });

  it('skips ignored events', () => {
    const event = parseStripeEvent(
      JSON.stringify({ id: 'evt_x', type: 'invoice.paid', data: { object: { id: 'in_1' } } }),
    );
    expect(webhookPlan(event, null, null).action).toBe('skip');
  });
});
