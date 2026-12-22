/** Makes a player pick a username before they can do anything else. */

import { useEffect, useState } from 'react';

import { accountCopy } from '../copy/account.js';
import { consumePendingUsername } from './pending-username.js';
import {
  claimErrorMessage,
  claimUsername,
  type ClaimUsernameDb,
  validateUsername,
} from './username-claim.js';

export interface UsernameGateProps {
  db: ClaimUsernameDb;
  userId: string;
  onClaimed: (username: string) => void;
}

export function UsernameGate({ db, userId, onClaimed }: UsernameGateProps) {
  const [value, setValue] = useState('');
  const [checkingStash, setCheckingStash] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const stashed = consumePendingUsername();
    if (!stashed) {
      setCheckingStash(false);
      return;
    }
    let active = true;
    setBusy(true);
    void claimUsername(db, userId, stashed)
      .then((username) => {
        if (active) onClaimed(username);
      })
      .catch((e: unknown) => {
        if (!active) return;
        // Start with the name they already chose, so they can change a letter.
        setValue(stashed);
        setMessage(claimErrorMessage(e, stashed));
      })
      .finally(() => {
        if (active) {
          setBusy(false);
          setCheckingStash(false);
        }
      });
    return () => {
      active = false;
    };
    // Mount-only: the stash is consumed exactly once, same as the pending OAuth-link stash in
    // redirect-error.ts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const claim = async () => {
    const invalid = validateUsername(value);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      onClaimed(await claimUsername(db, userId, value));
    } catch (e) {
      setMessage(claimErrorMessage(e, value));
    } finally {
      setBusy(false);
    }
  };

  if (checkingStash) {
    return (
      <div data-testid="username-gate" className="username-claim">
        <p>{accountCopy.claimingUsername}</p>
      </div>
    );
  }

  return (
    <div data-testid="username-gate" className="username-claim">
      <h3>{accountCopy.usernameGateHeading}</h3>
      <p>{accountCopy.usernameGateBlurb}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void claim();
        }}
        className="form-row"
      >
        <label>
          {accountCopy.usernameLabel}
          <input
            value={value}
            maxLength={16}
            onChange={(e) => setValue(e.target.value)}
            placeholder={accountCopy.usernamePlaceholder}
          />
        </label>
        <button type="submit" disabled={busy || value.length < 3}>
          {accountCopy.usernameClaimButton}
        </button>
      </form>
      <p>{accountCopy.usernameHint}</p>
      {message ? <p role="alert">{message}</p> : null}
    </div>
  );
}
