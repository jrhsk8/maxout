/** A flag, name and badge together. */

import type { ReactNode } from 'react';

import type { PlayerTag } from '@trainer/data';

import { PlayerBadge } from '../tags/PlayerBadge.js';
import { CountryFlag } from './CountryFlag.js';

export interface NameRowProps {
  username: ReactNode;
  /** The player's opted-in country, or null for no flag. */
  country: string | null;
  tags: readonly PlayerTag[];
  badgeMode?: 'top' | 'all';
  children?: ReactNode;
}

export function NameRow({ username, country, tags, badgeMode = 'top', children }: NameRowProps) {
  return (
    <span className="name-row">
      <CountryFlag code={country} />
      {username}
      <PlayerBadge tags={tags} mode={badgeMode} />
      {children}
    </span>
  );
}
