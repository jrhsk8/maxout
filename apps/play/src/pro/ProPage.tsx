/** The Pro page: what you get, how to buy it, and how to cancel. */

import { useEffect, useRef, useState } from 'react';

import type { DataAccess } from '@trainer/data';

import type { AuthUser } from '../auth/auth.js';
import { proCopy } from '../copy/pro.js';
import type { Entitlement } from './useEntitlement.js';

export type ProPageDb = Pick<DataAccess, 'createBillingSessionUrl'>;

export interface ProPageProps {
  db: ProPageDb;
  user: AuthUser;
  entitlement: Entitlement;
  onSignUp: () => void;
}

/** Read once and then taken out of the address. */
type CheckoutReturn = 'success' | 'canceled' | null;

function consumeCheckoutReturn(): CheckoutReturn {
  const params = new URLSearchParams(window.location.search);
  const value = params.get('checkout');
  if (value !== 'success' && value !== 'canceled') return null;
  params.delete('checkout');
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    window.location.pathname + (query ? `?${query}` : ''),
  );
  return value;
}

function Perk({ title, body }: { title: string; body: string }) {
  return (
    <div className="pro-perk">
      <p className="pro-perk-title">{title}</p>
      <p className="muted">{body}</p>
    </div>
  );
}

export function ProPage({ db, user, entitlement, onSignUp }: ProPageProps) {
  const [returned, setReturned] = useState<CheckoutReturn>(null);
  const [status, setStatus] = useState<'idle' | 'monthly' | 'annual' | 'portal' | 'error'>('idle');
  const pollCount = useRef(0);

  useEffect(() => {
    setReturned(consumeCheckoutReturn());
  }, []);

  // Stripe can take a few seconds to tell us they paid. Keep checking for about 30.
  useEffect(() => {
    if (returned !== 'success' || entitlement.isPro) return;
    const timer = window.setInterval(() => {
      pollCount.current += 1;
      if (pollCount.current > 15) {
        window.clearInterval(timer);
        return;
      }
      void entitlement.refresh().catch(() => {});
    }, 2000);
    return () => window.clearInterval(timer);
  }, [returned, entitlement]);

  async function open(kind: 'monthly' | 'annual' | 'portal') {
    setStatus(kind);
    try {
      const url = await db.createBillingSessionUrl(
        kind === 'portal' ? { kind: 'portal' } : { kind: 'checkout', plan: kind },
      );
      window.location.assign(url);
    } catch {
      setStatus('error');
    }
  }

  const sub = entitlement.subscription;

  return (
    <div className="pro-page" data-testid="pro-page">
      <header className="screen-heading">
        <p className="screen-kicker">{proCopy.pageKicker}</p>
        <h1 className="screen-title">{proCopy.pageTitle}</h1>
      </header>

      {returned === 'success' && !entitlement.isPro ? (
        <p className="notice notice-good" role="status">
          {proCopy.checkoutSuccess}
        </p>
      ) : returned === 'canceled' ? (
        <p className="notice" role="status">
          {proCopy.checkoutCanceled}
        </p>
      ) : null}

      {user.isAnonymous ? (
        <section className="panel pro-panel">
          <p className="pro-gate-heading">{proCopy.linkFirstHeading}</p>
          <p className="muted">{proCopy.linkFirstBody}</p>
          <button type="button" className="accent-button" onClick={onSignUp}>
            {proCopy.signUpButton}
          </button>
        </section>
      ) : entitlement.isPro ? (
        <section className="panel pro-panel" data-testid="pro-status">
          <p className="pro-gate-heading">{proCopy.statusHave}</p>
          <p className="muted">
            {sub?.status === 'comped'
              ? proCopy.statusComped
              : sub?.status === 'past_due'
                ? proCopy.statusPastDue
                : sub?.cancelAt
                  ? proCopy.statusCancels(sub.cancelAt)
                  : sub?.currentPeriodEnd
                    ? proCopy.statusRenews(sub.currentPeriodEnd)
                    : null}
          </p>
          {sub?.provider === 'stripe' ? (
            <button
              type="button"
              className="cta-ghost"
              disabled={status === 'portal'}
              onClick={() => void open('portal')}
            >
              {status === 'portal' ? proCopy.openingPortal : proCopy.manageButton}
            </button>
          ) : null}
          {status === 'error' ? <p role="alert">{proCopy.portalError}</p> : null}
        </section>
      ) : (
        <>
          <p className="pro-lead">{proCopy.lead}</p>
          <p className="muted pro-intro">{proCopy.pitchIntro}</p>
          <section className="pro-perks">
            <Perk title={proCopy.perkReportTitle} body={proCopy.perkReportBody} />
            <Perk title={proCopy.perkTrendsTitle} body={proCopy.perkTrendsBody} />
            <Perk title={proCopy.perkLibraryTitle} body={proCopy.perkLibraryBody} />
            <Perk title={proCopy.perkFlairTitle} body={proCopy.perkFlairBody} />
          </section>
          <div className="pro-price-row">
            <button
              type="button"
              className="accent-button"
              disabled={status === 'monthly' || status === 'annual'}
              onClick={() => void open('monthly')}
            >
              {status === 'monthly' ? proCopy.openingCheckout : proCopy.monthlyButton}
            </button>
            <button
              type="button"
              className="cta-ghost"
              disabled={status === 'monthly' || status === 'annual'}
              onClick={() => void open('annual')}
            >
              {status === 'annual' ? proCopy.openingCheckout : proCopy.annualButton}
            </button>
          </div>
          <p className="faint">{proCopy.annualNote}</p>
          {status === 'error' ? <p role="alert">{proCopy.checkoutError}</p> : null}
          <p className="muted pro-free-note">{proCopy.freeReassurance}</p>
        </>
      )}
    </div>
  );
}
