/** The win or loss badge in tables. */

import type { DuelOutcome } from '@trainer/data';

import { OUTCOME_LABEL } from '../copy/duel.js';

/** Each outcome's color family, as `.badge` plus its state modifier class. */
const BADGE_CLASS: Record<DuelOutcome, string> = {
  win: 'badge badge-win',
  loss: 'badge badge-loss',
  draw: 'badge badge-draw',
  pending: 'badge badge-pending',
  void: 'badge badge-void',
  abandoned: 'badge badge-abandoned',
};

export interface OutcomeBadgeProps {
  outcome: DuelOutcome;
  voidTitle?: string;
}

export function OutcomeBadge({ outcome, voidTitle }: OutcomeBadgeProps) {
  return (
    <span className={BADGE_CLASS[outcome]} title={outcome === 'void' ? voidTitle : undefined}>
      {OUTCOME_LABEL[outcome]}
    </span>
  );
}
