/** The site. Connects to Supabase and signs you in, then shows the page. */

import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { createDataAccess, createSupabaseClient } from '@trainer/data';

import {
  Account,
  type AccountDuel,
  type AuthApi,
  createAuth,
  ResetPassword,
  SignIn,
  useAuth,
} from './auth/index.js';
import { consumeAuthRedirect } from './auth/redirect-error.js';
import { appCopy } from './copy/app.js';
import { createDuelRealtime } from './duel/index.js';
import { GamePlayground } from './game/GamePlayground.js';
import { Logo } from './Logo.js';
import { pathToRoute } from './nav/route.js';
import { placeRoute, useRoute } from './nav/useRoute.js';
import { installErrorTelemetry } from './telemetry.js';

export interface TopBarProps {
  children?: ReactNode;
}

export function TopBar({ children }: TopBarProps) {
  return (
    <header className="top-bar">
      <Logo />
      {children ? <div className="top-bar-end">{children}</div> : null}
    </header>
  );
}

export function App() {
  const devRoute = pathToRoute(window.location.pathname).kind;
  const playground = devRoute === 'devGame';
  const [redirect] = useState(() => consumeAuthRedirect());
  const [authError, setAuthError] = useState<string | null>(
    redirect?.kind === 'error' ? redirect.message : null,
  );
  const services = useMemo(() => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const client = createSupabaseClient(url, key, { persistSession: true });
    const db = createDataAccess(client);
    const duel: AccountDuel = { db, realtime: (userId) => createDuelRealtime(client, userId) };
    return { db, auth: createAuth(client), duel };
  }, []);

  // That Google or Discord login already has an account, so sign in to it.
  useEffect(() => {
    if (redirect?.kind !== 'retry-sign-in' || !services) return;
    void services.auth.signInWithProvider(redirect.provider).catch((e: unknown) => {
      setAuthError(e instanceof Error ? e.message : appCopy.signInRetryFailed);
    });
  }, [redirect, services]);

  if (playground) return <GamePlayground />;

  return (
    <main>
      {authError ? (
        <div role="alert" data-testid="auth-error-banner" className="app-alert">
          <span>{authError}</span>
          <button type="button" onClick={() => setAuthError(null)}>
            {appCopy.dismissButton}
          </button>
        </div>
      ) : null}
      {services ? (
        <Authenticated db={services.db} auth={services.auth} duel={services.duel} />
      ) : (
        <>
          <TopBar />
          <div className="notice notice-bad">
            <a href="/dev/game">{appCopy.noDatabasePlay}</a>. {appCopy.noDatabaseRest}
          </div>
        </>
      )}
    </main>
  );
}

export interface AuthenticatedProps {
  db: ReturnType<typeof createDataAccess>;
  auth: ReturnType<typeof createAuth>;
  duel?: AccountDuel;
  /** Tests use a shorter one. */
  bootstrapTimeoutMs?: number;
}

export function Authenticated({ db, auth, duel, bootstrapTimeoutMs }: AuthenticatedProps) {
  const state = useAuth(auth, bootstrapTimeoutMs);
  const telemetryUserId = state.status === 'signed-in' ? state.user.id : null;
  useEffect(() => {
    return installErrorTelemetry(db, telemetryUserId);
  }, [db, telemetryUserId]);
  if (state.status === 'loading')
    return (
      <>
        <TopBar />
        <p>{appCopy.loading}</p>
      </>
    );
  if (state.status === 'error')
    return (
      <>
        <TopBar />
        <div className="notice notice-bad" role="alert" data-testid="auth-bootstrap-error">
          <p>{appCopy.bootstrapErrorBody}</p>
          <button type="button" onClick={state.retry}>
            {appCopy.retryButton}
          </button>
        </div>
      </>
    );
  // Everyone gets a guest account when the page loads, so this only shows if that failed.
  if (state.status === 'signed-out')
    return <SignedOutScreen auth={auth} guestUnavailable={state.guestUnavailable} />;
  return <Account db={db} user={state.user} auth={auth} duel={duel} />;
}

export interface SignedOutScreenProps {
  auth: AuthApi;
  guestUnavailable: boolean;
}

/** Has the box for the reset code too, so someone locked out can still use it. */
export function SignedOutScreen({ auth, guestUnavailable }: SignedOutScreenProps) {
  const { route, navigate } = useRoute();
  const resetting = route.kind === 'place' && route.view === 'reset';
  return (
    <>
      <TopBar />
      {guestUnavailable ? (
        <div role="alert" data-testid="guest-unavailable-banner" className="app-alert">
          {appCopy.guestUnavailableBanner}
        </div>
      ) : null}
      {resetting ? (
        <ResetPassword auth={auth} user={null} />
      ) : (
        <SignIn auth={auth} onResetSent={() => navigate(placeRoute('reset'))} />
      )}
    </>
  );
}
