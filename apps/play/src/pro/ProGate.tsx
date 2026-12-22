/** A card that says something needs Pro. */

import { proCopy } from '../copy/pro.js';

export interface ProGateProps {
  heading: string;
  body: string;
  onSeePro: () => void;
}

export function ProGate({ heading, body, onSeePro }: ProGateProps) {
  return (
    <div className="pro-gate" data-testid="pro-gate">
      <p className="pro-gate-heading">{heading}</p>
      <p className="muted">{body}</p>
      <button type="button" className="accent-button" onClick={onSeePro}>
        {proCopy.seeProButton}
      </button>
    </div>
  );
}
