/** A card that says a page needs an account. */

import { signUpWallCopy, type WallPitch } from '../copy/wall.js';

export interface SignUpWallProps {
  /** The feature-specific heading and pitch (copy/wall.ts's `wallPitch`). */
  pitch: WallPitch;
  onSignUp: () => void;
  onSignIn: () => void;
}

export function SignUpWall({ pitch, onSignUp, onSignIn }: SignUpWallProps) {
  return (
    <div className="panel-hard is-rounded signup-wall" data-testid="signup-wall">
      <div className="screen-heading">
        <span className="screen-kicker">{signUpWallCopy.kicker}</span>
        <h2 className="screen-title">{pitch.heading}</h2>
      </div>
      {pitch.body ? <p className="info-banner">{pitch.body}</p> : null}
      <div className="row">
        <button type="button" className="accent-button" onClick={onSignUp}>
          {signUpWallCopy.signUpButton}
        </button>
        <button type="button" className="cta-ghost" onClick={onSignIn}>
          {signUpWallCopy.signInButton}
        </button>
      </div>
    </div>
  );
}
