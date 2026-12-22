/** Checks if you have Pro. If it can't tell, you don't. */

import { useCallback, useEffect, useState } from 'react';

import type { DataAccess, Subscription } from '@trainer/data';

export type EntitlementDb = Pick<DataAccess, 'isPro' | 'getSubscription'>;

export interface Entitlement {
  /** Everything looks free until this is true. */
  loaded: boolean;
  isPro: boolean;
  /** The player's own subscription row, null when never subscribed or comped. */
  subscription: Subscription | null;
  /** The /pro page calls this after someone pays. */
  refresh: () => Promise<void>;
}

export function useEntitlement(db: EntitlementDb, userId: string): Entitlement {
  const [state, setState] = useState<Omit<Entitlement, 'refresh'>>({
    loaded: false,
    isPro: false,
    subscription: null,
  });

  const refresh = useCallback(async () => {
    const [isPro, subscription] = await Promise.all([db.isPro(), db.getSubscription(userId)]);
    setState({ loaded: true, isPro, subscription });
  }, [db, userId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [isPro, subscription] = await Promise.all([db.isPro(), db.getSubscription(userId)]);
        if (active) {
          setState({ loaded: true, isPro, subscription });
        }
      } catch {
        // If we can't tell, treat them as free.
        if (active) {
          setState({ loaded: true, isPro: false, subscription: null });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [db, userId]);

  return { ...state, refresh };
}
