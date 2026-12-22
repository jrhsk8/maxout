/** Shows if you're ahead of your target score in Pace mode. */

import { soloCopy } from '../copy/solo.js';

export interface PaceDisplayProps {
  target: number;
  /** Null after 230 lines, where the target ends. */
  delta: number | null;
}

export function PaceDisplay({ target, delta }: PaceDisplayProps) {
  const trend = delta === null ? '' : delta >= 0 ? ' is-ahead' : ' is-behind';
  return (
    <div
      className="pace-display"
      data-testid="solo-pace-readout"
      aria-label={soloCopy.paceDisplayRegionLabel}
    >
      <div className="pace-display-row pace-display-main">
        <span className="pace-display-label">{soloCopy.paceValueLabel}</span>
        <span className={`pace-display-value${trend}`} data-testid="pace-display-delta">
          {delta === null ? soloCopy.paceReadoutOverrun : soloCopy.paceReadoutDelta(delta)}
        </span>
      </div>
      <div className="pace-display-target">{soloCopy.paceReadoutTarget(target)}</div>
    </div>
  );
}
