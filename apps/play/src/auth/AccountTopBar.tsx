/** Your avatar, name, ratings and best score in the top bar. */

import { resolveAvatar } from '@trainer/core';
import type { PlayerProfile, PlayerTag } from '@trainer/data';

import { accountCopy } from '../copy/account.js';
import { MODE_WORDS } from '../copy/shared.js';
import { BlockAvatar } from '../identity/BlockAvatar.js';
import { CountryFlag } from '../identity/CountryFlag.js';
import { PlayerBadge } from '../tags/PlayerBadge.js';

export interface AccountTopBarProps {
  ownIdentity: PlayerProfile | null;
  /** Also picks their avatar if they haven't. */
  userId: string;
  tags: PlayerTag[];
  /** The claimed username, or null for an unclaimed (anonymous) player. */
  username: string | null;
  showRanked: boolean;
  duelRating: number | null;
  puzzleRating: number;
  /** The overall personal best, or null before any finished game. */
  personalBest: number | null;
  /** Opens the viewer's own profile; the chip's whole click. */
  onViewProfile: () => void;
}

export function AccountTopBar({
  ownIdentity,
  userId,
  tags,
  username,
  showRanked,
  duelRating,
  puzzleRating,
  personalBest,
  onViewProfile,
}: AccountTopBarProps) {
  return (
    <div className="identity">
      <button
        type="button"
        className="profile-chip"
        data-testid="profile-chip"
        aria-label={accountCopy.viewProfile}
        onClick={() => onViewProfile()}
      >
        {/* The player's own block avatar. */}
        <span className="chip-avatar" aria-hidden="true">
          <BlockAvatar
            avatar={resolveAvatar(ownIdentity, userId, tags.includes('paid'))}
            size={22}
            framed
          />
        </span>
        <span className="chip-body">
          <span className="chip-id">
            <CountryFlag code={ownIdentity?.country ?? null} />
            {/* They only have no username while they're picking one, so don't call them
                "Anonymous". */}
            <span className="chip-username">{username ?? accountCopy.signedInFallback}</span>
            <PlayerBadge tags={tags} mode="top" />
          </span>
          <span className="chip-stats">
            {showRanked ? (
              <span className="chip-stat" title={accountCopy.rankedRatingTooltip}>
                {MODE_WORDS.ranked} <b data-testid="chip-duel-rating">{duelRating ?? '-'}</b>
              </span>
            ) : null}
            <span className="chip-stat" title={accountCopy.puzzleRatingTooltip}>
              {MODE_WORDS.puzzles}{' '}
              <strong data-testid="current-rating">{Math.round(puzzleRating)}</strong>
            </span>
            <span className="chip-stat" title={accountCopy.personalBestTooltip}>
              {accountCopy.pbLabel}{' '}
              <b data-testid="chip-pb">{personalBest?.toLocaleString() ?? '-'}</b>
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}
