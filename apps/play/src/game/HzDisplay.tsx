/** Shows your tap speed next to the board, like Gym does. */

import { soloCopy } from '../copy/solo.js';
import type { HzReadout } from './hz-model.js';

export interface HzDisplayProps {
  readout: HzReadout | null;
}

/** Gym shows 10 to 15 as A to F. */
function nibbleChar(value: number): string {
  const v = Math.max(0, Math.min(15, Math.round(value)));
  return v < 10 ? String(v) : String.fromCharCode(65 + v - 10);
}

function formatHz(hz: number | null): string {
  const value = Math.max(0, Math.min(99.99, hz ?? 0));
  return value.toFixed(2).padStart(5, '0');
}

function HeldButton({
  glyph,
  held,
  pill = false,
}: {
  glyph: string;
  held: boolean;
  pill?: boolean;
}) {
  const cls = ['hz-display-btn', pill ? 'hz-display-pill' : '', held ? 'is-lit' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls} aria-hidden="true">
      {glyph}
    </span>
  );
}

export function HzDisplay({ readout }: HzDisplayProps) {
  const held = readout?.held ?? {
    left: false,
    right: false,
    down: false,
    up: false,
    a: false,
    b: false,
    start: false,
    select: false,
  };
  const dly =
    readout?.dly == null ? '' : (readout.dly < 0 ? '-' : '') + nibbleChar(Math.abs(readout.dly));
  const dir = readout?.dir === 'left' ? '←' : readout?.dir === 'right' ? '→' : '';

  return (
    <div className="hz-display" data-testid="hz-display" aria-label={soloCopy.hzDisplayRegionLabel}>
      <div className="hz-display-row hz-display-main">
        <span className="hz-display-label">{soloCopy.hzValueLabel}</span>
        <span className="hz-display-value" data-testid="hz-display-hz">
          {formatHz(readout?.hz ?? null)}
        </span>
      </div>
      <div className="hz-display-row">
        <span className="hz-display-cell">
          <span className="hz-display-label">{soloCopy.tapValueLabel}</span>
          <span className="hz-display-nibble" data-testid="hz-display-tap">
            {nibbleChar(readout?.tap ?? 0)}
          </span>
        </span>
        <span className="hz-display-cell">
          <span className="hz-display-label">{soloCopy.dlyValueLabel}</span>
          <span className="hz-display-nibble" data-testid="hz-display-dly">
            {dly}
          </span>
        </span>
        <span className="hz-display-cell">
          <span className="hz-display-label">{soloCopy.dirValueLabel}</span>
          <span className="hz-display-nibble" data-testid="hz-display-dir">
            {dir}
          </span>
        </span>
      </div>
      <div className="hz-display-held" data-testid="hz-display-held">
        <HeldButton glyph="←" held={held.left} />
        <HeldButton glyph="→" held={held.right} />
        <HeldButton glyph="↓" held={held.down} />
        <HeldButton glyph="↑" held={held.up} />
        <HeldButton glyph="●" held={held.b} />
        <HeldButton glyph="●" held={held.a} />
        <HeldButton glyph="▪" held={held.select} pill />
        <HeldButton glyph="▪" held={held.start} pill />
      </div>
    </div>
  );
}
