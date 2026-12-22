/**
 * Makes a Stripe checkout link, or a link to manage a membership. Anyone who already pays gets the
 * second one, so nobody pays twice.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

import { isEntitledStatus } from '../_shared/billing.ts';

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://maxout.art';

// The site calls this from the browser. Signing in is what protects it, not this.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function stripePost(
  path: string,
  form: Record<string, string>,
  secretKey: string,
): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(form).toString(),
  });
  return { ok: response.ok, body: (await response.json()) as Record<string, unknown> };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const secretKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secretKey) return json({ error: 'billing not configured' }, 500);

  const authHeader = req.headers.get('authorization') ?? '';
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
  );
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: 'not signed in' }, 401);
  const user = userData.user;
  if (user.is_anonymous || !user.email || !user.email_confirmed_at) {
    return json({ error: 'account not linked' }, 403);
  }

  let request: { kind?: string; plan?: string };
  try {
    request = (await req.json()) as { kind?: string; plan?: string };
  } catch {
    return json({ error: 'bad request' }, 400);
  }

  // Use the same Stripe customer if they've paid before.
  const { data: existing, error: rowError } = await userClient
    .from('subscriptions')
    .select('provider, provider_customer_id, status')
    .eq('user_id', user.id)
    .maybeSingle();
  if (rowError) return json({ error: 'subscription read failed' }, 500);
  const customerId =
    existing?.provider === 'stripe'
      ? ((existing.provider_customer_id as string | null) ?? null)
      : null;
  const alreadySubscribed =
    customerId !== null && isEntitledStatus(existing?.status as string | null);

  if (request.kind === 'portal' || (request.kind === 'checkout' && alreadySubscribed)) {
    if (!customerId) return json({ error: 'no billing account' }, 404);
    const portal = await stripePost(
      'billing_portal/sessions',
      { customer: customerId, return_url: `${SITE_URL}/pro` },
      secretKey,
    );
    if (!portal.ok) return json({ error: 'stripe error' }, 502);
    return json({ url: portal.body.url }, 200);
  }

  if (request.kind === 'checkout') {
    const price =
      request.plan === 'annual'
        ? Deno.env.get('STRIPE_PRICE_ANNUAL')
        : request.plan === 'monthly'
          ? Deno.env.get('STRIPE_PRICE_MONTHLY')
          : undefined;
    if (!price) return json({ error: 'unknown plan' }, 400);
    const form: Record<string, string> = {
      mode: 'subscription',
      'line_items[0][price]': price,
      'line_items[0][quantity]': '1',
      client_reference_id: user.id,
      success_url: `${SITE_URL}/pro?checkout=success`,
      cancel_url: `${SITE_URL}/pro?checkout=canceled`,
    };
    // Fill in their email if they haven't.
    if (customerId) form.customer = customerId;
    else form.customer_email = user.email;
    const checkout = await stripePost('checkout/sessions', form, secretKey);
    if (!checkout.ok) return json({ error: 'stripe error' }, 502);
    return json({ url: checkout.body.url }, 200);
  }

  return json({ error: 'unknown kind' }, 400);
});
