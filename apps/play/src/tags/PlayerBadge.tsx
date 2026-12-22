/** The badge next to a player's name. */

import type { PlayerTag } from '@trainer/data';

import { PLAYER_BADGE_LABEL, tagsCopy } from '../copy/tags.js';

export interface PlayerBadgeDisplay {
  label: string;
  /** The CSS modifier (`badge-<suffix>`) carrying this kind's color. */
  className: string;
}

/** When there's only room for one, the first of these they have. */
export const PLAYER_TAG_PRIORITY: readonly PlayerTag[] = [
  'ctwc-winner',
  'ctm-winner',
  'developer',
  'paid',
];

export const PLAYER_TAG_VOCAB: Record<PlayerTag, PlayerBadgeDisplay> = {
  'ctwc-winner': { label: PLAYER_BADGE_LABEL['ctwc-winner'], className: 'player-badge-ctwc' },
  'ctm-winner': { label: PLAYER_BADGE_LABEL['ctm-winner'], className: 'player-badge-ctm' },
  developer: { label: PLAYER_BADGE_LABEL.developer, className: 'player-badge-dev' },
  paid: { label: PLAYER_BADGE_LABEL.paid, className: 'player-badge-pro' },
};

export function topBadge(tags: readonly PlayerTag[]): PlayerTag | null {
  return PLAYER_TAG_PRIORITY.find((tag) => tags.includes(tag)) ?? null;
}

export function allBadges(tags: readonly PlayerTag[]): PlayerTag[] {
  return PLAYER_TAG_PRIORITY.filter((tag) => tags.includes(tag));
}

function Badge({ kind }: { kind: PlayerTag }) {
  const { label, className } = PLAYER_TAG_VOCAB[kind];
  return (
    <span className={`player-badge ${className}`} data-badge={kind}>
      {label}
    </span>
  );
}

export interface PlayerBadgeProps {
  tags: readonly PlayerTag[];
  mode?: 'top' | 'all';
}

/** Renders a player's identity badges. */
export function PlayerBadge({ tags, mode = 'top' }: PlayerBadgeProps) {
  if (mode === 'all') {
    const kinds = allBadges(tags);
    if (kinds.length === 0) return null;
    return (
      <span
        className="player-badges"
        data-testid="player-badges"
        aria-label={tagsCopy.playerBadgesAriaLabel}
      >
        {kinds.map((kind) => (
          <Badge key={kind} kind={kind} />
        ))}
      </span>
    );
  }
  const top = topBadge(tags);
  return top ? <Badge kind={top} /> : null;
}
