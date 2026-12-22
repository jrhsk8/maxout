/** The gear menu. */

import { useState } from 'react';

import { accountCopy } from '../copy/account.js';
import { gearMenuAriaLabel } from '../copy/nav.js';

export interface GearMenuProps {
  showConsole: boolean;
  onSettings: () => void;
  onConsole: () => void;
  onPro: () => void;
  onAbout: () => void;
  onHelp: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

export function GearMenu({
  showConsole,
  onSettings,
  onConsole,
  onPro,
  onAbout,
  onHelp,
  onSignIn,
  onSignOut,
}: GearMenuProps) {
  const [open, setOpen] = useState(false);
  const act = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };

  return (
    <div className="gear">
      <button
        type="button"
        className="gear-button"
        data-testid="gear-button"
        aria-label={gearMenuAriaLabel}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        ⚙
      </button>
      {open ? (
        <div className="account-menu" data-testid="gear-menu">
          <button type="button" onClick={act(onSettings)}>
            {accountCopy.settings}
          </button>
          {showConsole ? (
            <button type="button" onClick={act(onConsole)}>
              {accountCopy.sectionConsole}
            </button>
          ) : null}
          <button type="button" data-testid="gear-pro" onClick={act(onPro)}>
            {accountCopy.pro}
          </button>
          <button type="button" onClick={act(onAbout)}>
            {accountCopy.about}
          </button>
          <button type="button" onClick={act(onHelp)}>
            {accountCopy.help}
          </button>
          {onSignIn ? (
            <button type="button" data-testid="gear-signin" onClick={act(onSignIn)}>
              {accountCopy.signIn}
            </button>
          ) : null}
          {onSignOut ? (
            <button type="button" data-testid="gear-signout" onClick={act(onSignOut)}>
              {accountCopy.signOut}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
