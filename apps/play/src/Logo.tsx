/** The Maxout logo: four rising level 19 bars and the name. */

import { WORDMARK } from './copy/shared.js';

function Skyline() {
  return (
    <span className="skyline" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export interface LogoProps {
  onHome?: () => void;
}

export function Logo({ onHome }: LogoProps) {
  if (onHome) {
    return (
      <button type="button" className="logo logo-home" onClick={onHome}>
        <Skyline />
        <span className="wordmark">{WORDMARK}</span>
      </button>
    );
  }
  return (
    <span className="logo">
      <Skyline />
      <span className="wordmark">{WORDMARK}</span>
    </span>
  );
}
