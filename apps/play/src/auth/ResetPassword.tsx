/** The password reset page. */

import { useState } from 'react';

import { accountCopy } from '../copy/account.js';
import type { AuthApi, AuthUser } from './auth.js';
import { authErrorText } from './error-text.js';
import { clearPendingResetEmail, readPendingResetEmail } from './pending-reset.js';

export interface ResetPasswordProps {
  auth: AuthApi;
  /** Null when they aren't signed in. */
  user: AuthUser | null;
}

export function ResetPassword({ auth, user }: ResetPasswordProps) {
  const [email, setEmail] = useState(() => readPendingResetEmail() ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await auth.verifyResetCode(email, code);
      // The code signs them in, which switches this page to the new password form.
      clearPendingResetEmail();
    } catch (e) {
      setError(authErrorText(e, accountCopy.authFailedFallback));
    }
  }

  async function resend() {
    setError(null);
    setNotice(null);
    if (!email) {
      setNotice(accountCopy.resetEmailFirst);
      return;
    }
    try {
      await auth.resetPassword(email);
      setNotice(accountCopy.resetResent);
    } catch (e) {
      setError(authErrorText(e, accountCopy.resetSendFailed));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await auth.updatePassword(password);
      setDone(true);
    } catch (e) {
      setError(authErrorText(e, accountCopy.authFailedFallback));
    }
  }

  return (
    <div data-testid="view-reset">
      <div className="screen-heading">
        <div className="screen-kicker">{accountCopy.resetPageKicker}</div>
        <h1 className="screen-title">{accountCopy.resetPageTitle}</h1>
      </div>
      {!user || user.isAnonymous ? (
        <form onSubmit={verify}>
          <p>{accountCopy.resetCodeIntro}</p>
          <label>
            {accountCopy.emailLabel}
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </label>
          <label>
            {accountCopy.resetCodeLabel}
            <input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoComplete="one-time-code"
            />
          </label>
          <button type="submit">{accountCopy.resetVerifySubmit}</button>
          <button type="button" onClick={() => void resend()}>
            {accountCopy.resetResend}
          </button>
          {notice ? <p role="status">{notice}</p> : null}
          {error ? <p role="alert">{error}</p> : null}
        </form>
      ) : done ? (
        <p role="status">{accountCopy.resetDone}</p>
      ) : (
        <form onSubmit={submit}>
          {/* They're signed in already, so explain why there's no box for the code. */}
          <p>{accountCopy.resetSignedInIntro}</p>
          <label>
            {accountCopy.newPasswordLabel}
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </label>
          <button type="submit">{accountCopy.resetSubmit}</button>
          {error ? <p role="alert">{error}</p> : null}
        </form>
      )}
    </div>
  );
}
