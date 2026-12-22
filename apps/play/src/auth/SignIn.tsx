/** The sign-in form: email and password, Google, or Discord. */

import { useState } from 'react';

import { UsernameTakenError } from '@trainer/data';

import { accountCopy } from '../copy/account.js';
import type { AuthApi } from './auth.js';
import { authErrorText } from './error-text.js';
import { rememberPendingResetEmail } from './pending-reset.js';
import { rememberPendingUsername } from './pending-username.js';
import {
  claimErrorMessage,
  claimUsername,
  type ClaimUsernameDb,
  validateUsername,
} from './username-claim.js';

export interface SignInUsernameClaim {
  db: ClaimUsernameDb;
  userId: string;
  onClaimed: (username: string) => void;
}

export interface SignInProps {
  auth: AuthApi;
  /** Adds the login to their guest account, so they keep their games. */
  link?: boolean;
  initialHaveAccount?: boolean;
  usernameClaim?: SignInUsernameClaim;
  hideHeading?: boolean;
  onHaveAccountChange?: (haveAccount: boolean) => void;
  onResetSent?: () => void;
}

export function SignIn({
  auth,
  link = false,
  initialHaveAccount = false,
  usernameClaim,
  hideHeading = false,
  onHaveAccountChange,
  onResetSent,
}: SignInProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [haveAccount, setHaveAccount] = useState(initialHaveAccount);
  const linking = link && !haveAccount;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The account is linked already, so trying again should only save the username.
  const [linkedAwaitingUsername, setLinkedAwaitingUsername] = useState(false);

  const showUsernameBox = linking || (!link && mode === 'signup');
  const showForgotDoor = (link && haveAccount) || (!link && mode === 'signin');

  function clearMessages() {
    setError(null);
    setNotice(null);
    setUsernameError(null);
    setLinkedAwaitingUsername(false);
  }

  async function forgotPassword() {
    setError(null);
    setUsernameError(null);
    if (!email) {
      setNotice(accountCopy.resetEmailFirst);
      return;
    }
    try {
      await auth.resetPassword(email);
      rememberPendingResetEmail(email);
      if (onResetSent) onResetSent();
      else setNotice(accountCopy.resetSent);
    } catch (e) {
      setNotice(null);
      setError(authErrorText(e, accountCopy.resetSendFailed));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setUsernameError(null);

    if (showUsernameBox) {
      // Check it here first. The database gives the same answer, and neither says which word it
      // didn't like.
      const invalid = validateUsername(username);
      if (invalid) {
        setUsernameError(invalid);
        return;
      }
    }

    try {
      if (linking) {
        if (usernameClaim) {
          if (!linkedAwaitingUsername) {
            const { pendingConfirmation } = await auth.linkEmail(email, password);
            if (pendingConfirmation) {
              // They're still a guest until they click the link in the email, and guests can't have
              // a username. Save it for later.
              rememberPendingUsername(username);
              setNotice(accountCopy.linkNotice);
              return;
            }
            setLinkedAwaitingUsername(true);
          }
          usernameClaim.onClaimed(
            await claimUsername(usernameClaim.db, usernameClaim.userId, username),
          );
          setNotice(accountCopy.linkNotice);
        } else {
          // Save it for when they're signed in.
          rememberPendingUsername(username);
          await auth.linkEmail(email, password);
          setNotice(accountCopy.linkNotice);
        }
      } else if (mode === 'signin') {
        await auth.signInWithEmail(email, password);
      } else {
        rememberPendingUsername(username);
        await auth.signUpWithEmail(email, password);
        setNotice(accountCopy.signUpNotice);
        setMode('signin');
      }
    } catch (e) {
      // The account worked and only the username is taken.
      if (linking && usernameClaim && e instanceof UsernameTakenError) {
        setUsernameError(claimErrorMessage(e, username));
        return;
      }
      const message = authErrorText(e, accountCopy.authFailedFallback);
      // They already have an account, so point them to signing in.
      setError(linking && /already/i.test(message) ? accountCopy.identityAlreadyExists : message);
    }
  }

  async function oauth(provider: 'google' | 'discord') {
    setError(null);
    setNotice(null);
    try {
      await (linking ? auth.linkWithProvider(provider) : auth.signInWithProvider(provider));
    } catch (e) {
      setError(e instanceof Error ? e.message : accountCopy.signInFailedFallback);
    }
  }

  const heading = linking
    ? accountCopy.headingSave
    : mode === 'signin'
      ? accountCopy.signIn
      : accountCopy.headingCreateAccount;
  const submitLabel = linking
    ? accountCopy.submitSave
    : mode === 'signin'
      ? accountCopy.signIn
      : accountCopy.submitSignUp;

  return (
    <section aria-label={accountCopy.signInSectionLabel}>
      {hideHeading ? null : (
        <>
          <h2>{heading}</h2>
          {linking ? <p>{accountCopy.linkIntro}</p> : null}
        </>
      )}

      <form onSubmit={submit}>
        {showUsernameBox ? (
          <>
            <label>
              {accountCopy.usernameLabel}
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={16}
                placeholder={accountCopy.usernamePlaceholder}
                autoComplete="off"
              />
            </label>
            <p>{accountCopy.usernameHint}</p>
            {usernameError ? <p role="alert">{usernameError}</p> : null}
          </>
        ) : null}
        <label>
          {accountCopy.emailLabel}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required={!linkedAwaitingUsername}
            disabled={linkedAwaitingUsername}
            autoComplete="email"
          />
        </label>
        <label>
          {accountCopy.passwordLabel}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required={!linkedAwaitingUsername}
            disabled={linkedAwaitingUsername}
            autoComplete={mode === 'signin' && !linking ? 'current-password' : 'new-password'}
          />
        </label>
        <button type="submit">{submitLabel}</button>
      </form>

      {showForgotDoor ? (
        <button type="button" onClick={() => void forgotPassword()}>
          {accountCopy.forgotPassword}
        </button>
      ) : null}

      {link ? (
        <button
          type="button"
          onClick={() => {
            clearMessages();
            setHaveAccount((v) => {
              onHaveAccountChange?.(!v);
              return !v;
            });
          }}
        >
          {haveAccount ? accountCopy.toggleToSaveProgress : accountCopy.toggleToExistingAccount}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            clearMessages();
            setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
          }}
        >
          {mode === 'signin' ? accountCopy.toggleToSignUp : accountCopy.toggleToSignIn}
        </button>
      )}

      <div className="oauth">
        <button type="button" onClick={() => void oauth('google')}>
          {accountCopy.continueWithGoogle}
        </button>
        <button type="button" onClick={() => void oauth('discord')}>
          {accountCopy.continueWithDiscord}
        </button>
      </div>

      {link ? null : (
        <button
          type="button"
          className="guest-btn"
          onClick={() => {
            setError(null);
            void auth.continueAsGuest().catch((e) => {
              setError(e instanceof Error ? e.message : accountCopy.guestFailedFallback);
            });
          }}
        >
          {accountCopy.continueAsGuest}
        </button>
      )}

      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}
