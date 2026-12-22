/** Shown when a match can't go ahead. */

import { duelCopy } from '../../copy/duel.js';

export interface DuelErrorScreenProps {
  error: string | null;
  onReset: () => void;
}

export function DuelErrorScreen({ error, onReset }: DuelErrorScreenProps) {
  return (
    <div role="alert" className="duel-page">
      <div className="notice notice-bad">
        <p>
          {duelCopy.rankedErrorPrefix}
          {error}
        </p>
        <div className="duel-actions">
          <button type="button" className="cta-ghost" onClick={onReset}>
            {duelCopy.back}
          </button>
        </div>
      </div>
    </div>
  );
}
