/** Counts how many people have the site open. */

import { useEffect, useState } from 'react';

import { type DuelRealtime, isSiteMark } from '../duel/index.js';

/**
 * With fewer people than this only admins see it, so a quiet night doesn't look like a dead site.
 */
export const LIVE_COUNT_FLOOR = 5;

export function useLiveCount(realtime: DuelRealtime | undefined, userId: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!realtime) return;
    const channel = realtime.joinSite();
    channel.onSync((payloads) => {
      setCount(new Set(payloads.filter(isSiteMark).map((p) => p.userId)).size);
    });
    // If it can't connect, the count stays at 0.
    void channel.track({ userId, onSite: true }).catch(() => {});
    return () => {
      void channel.leave();
    };
  }, [realtime, userId]);
  return count;
}
