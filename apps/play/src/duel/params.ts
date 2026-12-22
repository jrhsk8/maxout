/** Links to challenges, matches and sets. */

import type { DuelFormat } from '@trainer/data';

export interface DuelShareParams {
  challenge: {
    token: string;
    level: number;
    pal: boolean;
    cap: number | null;
    format: DuelFormat;
  } | null;
  matchId: string | null;
  setId: string | null;
}

export function challengeShareUrl(
  token: string,
  level: number,
  pal = false,
  cap: number | null = null,
  format: DuelFormat = 'bo1',
  origin: string = window.location.origin,
): string {
  return `${origin}/challenge/${token}?level=${level}${pal ? '&pal=1' : ''}${cap !== null ? `&cap=${cap}` : ''}${format !== 'bo1' ? `&fmt=${format}` : ''}`;
}

/** The absolute link to a finished match's replay. */
export function matchShareUrl(id: string, origin: string = window.location.origin): string {
  return `${origin}/match/${id}`;
}

/** The absolute link to a finished best-of-N set's replay theater. */
export function setShareUrl(id: string, origin: string = window.location.origin): string {
  return `${origin}/set/${id}`;
}
