/**
 * Checks and reads messages from Stripe. This file can't import anything from the repo, because a
 * copy of it runs in Supabase.
 */

/** Refuse a webhook older than this, so an old one can't be sent again. */
export const STRIPE_SIGNATURE_TOLERANCE_SECONDS = 300;

/** The statuses a payment provider event can write; 'comped' is admin-only. */
export type BillingStatus = 'trialing' | 'active' | 'past_due' | 'canceled';

export type BillingEvent =
  | {
      kind: 'checkout_completed';
      eventId: string;
      userId: string;
      customerId: string;
      subscriptionId: string;
    }
  | {
      kind: 'subscription_update';
      eventId: string;
      customerId: string;
      subscriptionId: string;
      status: BillingStatus;
      currentPeriodEnd: string | null;
      cancelAt: string | null;
    }
  | { kind: 'ignored'; eventId: string; type: string };

export type WebhookPlan =
  | {
      action: 'upsert';
      userId: string;
      row: {
        provider: 'stripe';
        provider_customer_id: string;
        provider_subscription_id: string;
        status: BillingStatus;
        current_period_end?: string | null;
        cancel_at?: string | null;
      };
    }
  | { action: 'skip'; reason: string };

/** Read fresh from Stripe, because events can arrive late or out of order. */
export interface SubscriptionState {
  subscriptionId: string;
  customerId: string;
  status: BillingStatus | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
}

export function isEntitledStatus(status: string | null | undefined): boolean {
  return (
    status === 'trialing' || status === 'active' || status === 'past_due' || status === 'comped'
  );
}

export async function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!header) return false;
  const parts = new Map<string, string[]>();
  for (const piece of header.split(',')) {
    const eq = piece.indexOf('=');
    if (eq < 1) continue;
    const key = piece.slice(0, eq).trim();
    const value = piece.slice(eq + 1).trim();
    parts.set(key, [...(parts.get(key) ?? []), value]);
  }
  const timestamp = Number(parts.get('t')?.[0]);
  const candidates = parts.get('v1') ?? [];
  if (!Number.isFinite(timestamp) || candidates.length === 0) return false;
  if (Math.abs(nowMs / 1000 - timestamp) > STRIPE_SIGNATURE_TOLERANCE_SECONDS) return false;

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
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Always compare every character, so the time it takes doesn't give away how close a guess was.
  return candidates.some((candidate) => {
    if (candidate.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= candidate.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    return diff === 0;
  });
}

function isoFromUnix(seconds: unknown): string | null {
  return typeof seconds === 'number' && Number.isFinite(seconds)
    ? new Date(seconds * 1000).toISOString()
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Null when they never finished paying. */
function mapStripeStatus(status: unknown): BillingStatus | null {
  switch (status) {
    case 'trialing':
    case 'active':
    case 'past_due':
      return status;
    case 'canceled':
    case 'unpaid':
    case 'paused':
      return 'canceled';
    default:
      return null;
  }
}

function subscriptionStateFrom(obj: Record<string, unknown>): SubscriptionState | null {
  const subscriptionId = asString(obj.id);
  const customerId = asString(obj.customer);
  if (!subscriptionId || !customerId) return null;
  const currentPeriodEnd = isoFromUnix(obj.current_period_end);
  // Older versions of Stripe's API only set a flag here, so use the end of the period.
  const cancelAt =
    isoFromUnix(obj.cancel_at) ?? (obj.cancel_at_period_end === true ? currentPeriodEnd : null);
  return {
    subscriptionId,
    customerId,
    status: mapStripeStatus(obj.status),
    currentPeriodEnd,
    cancelAt,
  };
}

export function parseStripeSubscription(body: string): SubscriptionState {
  const raw: unknown = JSON.parse(body);
  if (typeof raw !== 'object' || raw === null)
    throw new Error('billing: subscription not an object');
  const state = subscriptionStateFrom(raw as Record<string, unknown>);
  if (!state) throw new Error('billing: not a Stripe subscription');
  return state;
}

export function parseStripeEvent(payload: string): BillingEvent {
  const raw: unknown = JSON.parse(payload);
  if (typeof raw !== 'object' || raw === null) throw new Error('billing: event body not an object');
  const event = raw as { id?: unknown; type?: unknown; data?: { object?: unknown } };
  const eventId = asString(event.id);
  const type = asString(event.type);
  const object = event.data?.object;
  if (!eventId || !type || typeof object !== 'object' || object === null) {
    throw new Error('billing: not a Stripe event envelope');
  }
  const obj = object as Record<string, unknown>;

  if (type === 'checkout.session.completed') {
    const userId = asString(obj.client_reference_id);
    const customerId = asString(obj.customer);
    const subscriptionId = asString(obj.subscription);
    if (obj.mode !== 'subscription' || !userId || !customerId || !subscriptionId) {
      return { kind: 'ignored', eventId, type };
    }
    return { kind: 'checkout_completed', eventId, userId, customerId, subscriptionId };
  }

  if (
    type === 'customer.subscription.created' ||
    type === 'customer.subscription.updated' ||
    type === 'customer.subscription.deleted'
  ) {
    const state = subscriptionStateFrom(obj);
    if (!state || state.status === null) {
      return { kind: 'ignored', eventId, type };
    }
    return {
      kind: 'subscription_update',
      eventId,
      customerId: state.customerId,
      subscriptionId: state.subscriptionId,
      status: state.status,
      currentPeriodEnd: state.currentPeriodEnd,
      cancelAt: state.cancelAt,
    };
  }

  return { kind: 'ignored', eventId, type };
}

export function webhookPlan(
  event: BillingEvent,
  knownUserId: string | null,
  live: SubscriptionState | null,
): WebhookPlan {
  if (event.kind === 'ignored') return { action: 'skip', reason: `ignored event: ${event.type}` };
  const userId = event.kind === 'checkout_completed' ? event.userId : knownUserId;
  if (userId === null) {
    return { action: 'skip', reason: `no row for subscription ${event.subscriptionId}` };
  }
  if (live === null || live.subscriptionId !== event.subscriptionId) {
    return { action: 'skip', reason: `no live state for subscription ${event.subscriptionId}` };
  }
  if (live.status === null) {
    return { action: 'skip', reason: `subscription ${live.subscriptionId} never started` };
  }
  return {
    action: 'upsert',
    userId,
    row: {
      provider: 'stripe',
      provider_customer_id: live.customerId,
      provider_subscription_id: live.subscriptionId,
      status: live.status,
      current_period_end: live.currentPeriodEnd,
      cancel_at: live.cancelAt,
    },
  };
}
