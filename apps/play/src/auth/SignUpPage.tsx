/** The sign-up page. /signin opens the same page on sign in. */

import { useState } from 'react';

import { accountCopy } from '../copy/account.js';
import type { AuthMode } from '../nav/route.js';
import type { AuthApi, AuthUser } from './auth.js';
import { SignIn, type SignInUsernameClaim } from './SignIn.js';

export interface SignUpPageProps {
  auth: AuthApi;
  user: AuthUser;
  authMode: AuthMode;
  usernameClaim?: SignInUsernameClaim;
  onResetSent?: () => void;
}

export function SignUpPage({ auth, user, authMode, usernameClaim, onResetSent }: SignUpPageProps) {
  const [haveAccount, setHaveAccount] = useState(authMode === 'signin');
  return (
    <div data-testid="view-signup">
      <div className="screen-heading">
        <div className="screen-kicker">
          {haveAccount ? accountCopy.signIn : accountCopy.signUpPageKicker}
        </div>
        <h1 className="screen-title">
          {haveAccount ? accountCopy.signIn : accountCopy.signUpPageTitle}
        </h1>
      </div>
      {user.isAnonymous ? (
        <>
          {haveAccount ? null : <p>{accountCopy.signUpPageIntro}</p>}
          <SignIn
            auth={auth}
            link
            hideHeading
            initialHaveAccount={authMode === 'signin'}
            onHaveAccountChange={setHaveAccount}
            usernameClaim={usernameClaim}
            onResetSent={onResetSent}
          />
        </>
      ) : (
        <div className="notice">
          <p>{accountCopy.alreadySignedIn}</p>
        </div>
      )}
    </div>
  );
}
