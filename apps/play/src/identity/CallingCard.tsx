/** The card with a player's three chosen stats. */

import type { CSSProperties } from 'react';

import type { PlayerTag } from '@trainer/data';

import { PlayerBadge } from '../tags/PlayerBadge.js';
import {
  accentToken,
  type CardAccentKey,
  type CardStatKey,
  type CardStats,
  cardTrio,
  resolveAccent,
  resolveSlot,
} from './calling-card.js';
import { CountryFlag } from './CountryFlag.js';

export interface CallingCardProps {
  username: string;
  /** The opted-in country code, or null for no flag. */
  country: string | null;
  /** The player's conferred badges; empty renders the neutral Player baseline. */
  tags: PlayerTag[];
  stats: CardStats;
  /** Null when they never picked any. */
  slots: readonly (CardStatKey | null)[] | null;
  /** The chosen accent, applied only when `isPro` (Pro). */
  accent: CardAccentKey | null;
  isPro: boolean;
  className?: string;
  testId?: string;
}

export function CallingCard({
  username,
  country,
  tags,
  stats,
  slots,
  accent,
  isPro,
  className,
  testId,
}: CallingCardProps) {
  const [lead, first, second] = cardTrio(slots, stats).map((key) => resolveSlot(key, stats));
  const applied = resolveAccent(accent, isPro);
  // Missing for the plain background.
  const style = applied ? ({ '--card-accent': accentToken(applied) } as CSSProperties) : undefined;
  const cls = [
    'calling-card',
    'panel-hard',
    'is-rounded',
    applied ? 'accent-fill' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} style={style} data-testid={testId}>
      <div className="calling-card-head">
        <span className="calling-card-who">
          <CountryFlag code={country} />
          <span className="calling-card-username">{username}</span>
        </span>
        <PlayerBadge tags={tags} mode="top" />
      </div>
      <div className="calling-card-row">
        <div className="calling-card-lead">
          <b>{lead.value}</b>
          <span>{lead.label}</span>
        </div>
        <div className="calling-card-rule" aria-hidden="true" />
        <div className="calling-card-support">
          <div data-testid="calling-card-second-stat">
            <b>{first.value}</b>
            <span>{first.label}</span>
          </div>
          <div>
            <b>{second.value}</b>
            <span>{second.label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
