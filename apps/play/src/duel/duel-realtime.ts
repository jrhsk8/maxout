/** The live connection for matches. Nothing else touches Supabase Realtime. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { LiveMatchEntry, MatchMessage, QueueMessage, QueueTicket } from './duel-protocol.js';
import { isDuelMessage, isGlicko } from './duel-protocol.js';

export type DuelMessage = QueueMessage | MatchMessage;

/** Someone watching. Players send their game through Supabase only while someone is. */
export interface SpectatorMark {
  userId: string;
  watching: true;
}

/** One open client's mark on the site-wide presence channel. */
export interface SiteMark {
  userId: string;
  onSite: true;
}

export type PresencePayload =
  | QueueTicket
  | (LiveMatchEntry & { userId: string })
  | SpectatorMark
  | SiteMark;

export function isQueueTicket(p: PresencePayload): p is QueueTicket {
  return 'glicko' in p && 'joinedAt' in p;
}

export function isSpectatorMark(p: PresencePayload): p is SpectatorMark {
  return 'watching' in p && p.watching === true;
}

export function isSiteMark(p: PresencePayload): p is SiteMark {
  return 'onSite' in p && p.onSite === true;
}

export function isLiveMatchEntry(p: PresencePayload): p is LiveMatchEntry & { userId: string } {
  return 'matchId' in p;
}

export function isPresencePayload(value: unknown): value is PresencePayload {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  if (typeof p.userId !== 'string') return false;
  if (p.watching === true) return true;
  if (p.onSite === true) return true;
  if ('matchId' in p) {
    return (
      typeof p.matchId === 'string' &&
      typeof p.startLevel === 'number' &&
      typeof p.rated === 'boolean' &&
      Array.isArray(p.sides) &&
      p.sides.length === 2
    );
  }
  return (
    typeof p.handle === 'string' &&
    isGlicko(p.glicko) &&
    typeof p.joinedAt === 'number' &&
    Array.isArray(p.recentSeeds)
  );
}

export interface DuelChannel {
  track(payload: PresencePayload): Promise<void>;
  onSync(cb: (payloads: PresencePayload[]) => void): void;
  send(message: DuelMessage): Promise<void>;
  onMessage(cb: (message: DuelMessage) => void): void;
  leave(): Promise<void>;
}

export interface DuelRealtime {
  joinQueue(startLevel: number): DuelChannel;
  joinMatch(matchId: string): DuelChannel;
  joinChallenge(token: string): DuelChannel;
  joinLive(): DuelChannel;
  /** The site-wide who's-on channel every open client joins (the live-visitor count). */
  joinSite(): DuelChannel;
}

const EVENT = 'duel';

/** How long to wait for a connection before giving up on a message. */
const CHANNEL_READY_TIMEOUT_MS = 10_000;

export function createDuelRealtime(client: SupabaseClient, userId: string): DuelRealtime {
  function join(topic: string): DuelChannel {
    const channel = client.channel(topic, {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });

    let syncCb: ((payloads: PresencePayload[]) => void) | null = null;
    const messageCbs: ((message: DuelMessage) => void)[] = [];

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState() as Record<string, unknown[]>;
      const seen = new Set<string>();
      const payloads = Object.values(state)
        .flat()
        .filter((p): p is PresencePayload & { presence_ref?: string } => {
          if (!isPresencePayload(p)) {
            // Dropped, not fatal: a malformed entry (a stale client's old ticket shape, or
            // corruption) must not reach pairing; the sender simply never pairs, and everyone
            // else's sync is whole.
            // eslint-disable-next-line no-console -- best-effort diagnostic riding the drop above.
            console.warn(`duel channel ${topic}: dropped a malformed presence entry`, p);
            return false;
          }
          if (seen.has(p.userId)) return false;
          seen.add(p.userId);
          return true;
        });
      syncCb?.(payloads.map(({ presence_ref: _ref, ...payload }) => payload as PresencePayload));
    });

    channel.on('broadcast', { event: EVENT }, ({ payload }) => {
      if (!isDuelMessage(payload)) {
        // Dropped, not fatal: a stale client's message or a corrupted broadcast must never reach
        // the session's state handling.
        // eslint-disable-next-line no-console -- best-effort diagnostic riding the drop above.
        console.warn(`duel channel ${topic}: dropped a malformed broadcast`, payload);
        return;
      }
      for (const cb of messageCbs) cb(payload);
    });

    // Supabase keeps reconnecting by itself, so one failure doesn't mean it's over.
    let ready = false;
    let waiters: { resolve: () => void; timeoutId: ReturnType<typeof setTimeout> }[] = [];
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        ready = true;
        const settled = waiters;
        waiters = [];
        for (const waiter of settled) {
          clearTimeout(waiter.timeoutId);
          waiter.resolve();
        }
      } else {
        ready = false;
      }
    });
    const whenReady = (): Promise<void> => {
      if (ready) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          waiters = waiters.filter((w) => w.timeoutId !== timeoutId);
          reject(new Error(`realtime channel ${topic}: not subscribed`));
        }, CHANNEL_READY_TIMEOUT_MS);
        waiters.push({ resolve, timeoutId });
      });
    };

    return {
      async track(payload) {
        await whenReady();
        await channel.track(payload);
      },
      onSync(cb) {
        syncCb = cb;
      },
      async send(message) {
        await whenReady();
        await channel.send({ type: 'broadcast', event: EVENT, payload: message });
      },
      onMessage(cb) {
        messageCbs.push(cb);
      },
      async leave() {
        await client.removeChannel(channel);
      },
    };
  }

  return {
    joinQueue: (startLevel) => join(`duel:queue:${startLevel}`),
    joinMatch: (matchId) => join(`duel:match:${matchId}`),
    joinChallenge: (token) => join(`duel:challenge:${token}`),
    joinLive: () => join('duel:live'),
    joinSite: () => join('site:live'),
  };
}
