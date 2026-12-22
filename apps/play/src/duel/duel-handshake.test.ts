/**
 * Checks handshake hardening: self-tickets never pair, an acceptor vanishing after
 * 'accept' returns the stranded initiator to the queue with a notice instead of hanging on
 * "starting…" forever, and the accept branch is phase-guarded so a client can never wire itself
 * into two matches.
 */

import { describe, expect, it } from 'vitest';

import type { Glicko } from '@trainer/data';

import {
  createDuelTestHub,
  createFakeDuelDb,
  type FakeChannel,
  flush,
  inertTimers,
} from '../test/duel-hub.js';
import type { MatchProposal, QueueTicket } from './duel-protocol.js';
import type { DuelRealtime } from './duel-realtime.js';
import { createDuelSession } from './duel-session.js';

const createHub = createDuelTestHub;
const createFakeDb = createFakeDuelDb;

/** Timers the test fires by hand, so specific watchdogs run on demand. */
function manualTimers() {
  let nextId = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    setTimeout: (fn: () => void, ms: number) => {
      pending.set(nextId, { fn, ms });
      return nextId++ as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: (id: ReturnType<typeof setTimeout>) => {
      pending.delete(id as unknown as number);
    },
    /** Fires (and consumes) every pending timer with a delay >= ms. */
    fire(ms: number) {
      for (const [id, t] of [...pending]) {
        if (t.ms >= ms) {
          pending.delete(id);
          t.fn();
        }
      }
    },
  };
}

const glicko: Glicko = { rating: 1500, deviation: 350, volatility: 0.06 };

describe('self-pairing is impossible', () => {
  it('one account queued in two tabs stays queued and never matches itself', async () => {
    const { realtimeFor } = createHub();
    const { db, matches } = createFakeDb();
    const mk = (uuid: string) =>
      createDuelSession({
        db,
        realtime: realtimeFor(),
        userId: 'user-a',
        username: 'ace',
        uuid: () => uuid,
        random: () => 0.5,
        timers: inertTimers,
      });
    const tabA = mk('match-tab-a');
    const tabB = mk('match-tab-b');
    await tabA.join(18);
    await tabB.join(18);
    await flush();

    expect(tabA.state().phase).toBe('queued');
    expect(tabB.state().phase).toBe('queued');
    expect(matches.size).toBe(0);
    const selfRows = [...matches.values()].filter((m) => m.playerA === m.playerB);
    expect(selfRows).toHaveLength(0);
  }, 30_000);
});

describe('acceptor vanishing after accept', () => {
  it('returns the stranded initiator to the queue with an honest notice', async () => {
    const { realtimeFor } = createHub();
    const { db } = createFakeDb();
    const timers = manualTimers();
    const a = createDuelSession({
      db,
      realtime: realtimeFor(),
      userId: 'user-a',
      username: 'ace',
      uuid: () => 'match-strand',
      random: () => 0.5,
      timers,
    });
    // This player agrees to the game and then disappears.
    const bBag: FakeChannel[] = [];
    const bRealtime = realtimeFor(bBag);
    const vanishing: DuelRealtime = {
      ...bRealtime,
      joinMatch: () => ({
        async track() {},
        onSync() {},
        async send() {},
        onMessage() {},
        async leave() {},
      }),
    };
    const b = createDuelSession({
      db,
      realtime: vanishing,
      userId: 'user-b',
      username: 'bee',
      uuid: () => 'match-nope',
      random: () => 0.5,
      timers: inertTimers,
    });

    await a.join(18);
    await b.join(18);
    await flush();

    expect(a.state().phase).toBe('starting');

    timers.fire(1);
    await flush();

    expect(a.state().phase).toBe('queued');
    expect(a.state().notice).toMatch(/opponent/i);
  }, 30_000);
});

describe('the accept branch is phase-guarded', () => {
  it('a client that became an acceptor ignores a late accept of its own proposal', async () => {
    const { realtimeFor, puppet } = createHub();
    const { db, matches } = createFakeDb();
    const a = createDuelSession({
      db,
      realtime: realtimeFor(),
      userId: 'user-a',
      username: 'ace',
      uuid: () => 'match-mine',
      random: () => 0.5,
      timers: inertTimers,
    });
    await a.join(18);
    await flush();

    // A puppet opponent appears; user-a (lower id) computes 'initiate' and sends its proposal to
    // the puppet.
    const queuePuppet = puppet('queue:18');
    const ticket: QueueTicket = {
      userId: 'user-b',
      handle: 'bee',
      glicko,
      joinedAt: Date.now(),
      recentSeeds: [],
    };
    await queuePuppet.track(ticket);
    await flush();

    // Under clock skew the puppet ALSO proposes: user-a, still 'queued', becomes the acceptor of
    // the puppet's match.
    const puppetProposal: MatchProposal = {
      matchId: 'match-theirs',
      seed: 'AB12CD',
      startLevel: 18,
      playerA: 'user-b',
      playerB: 'user-a',
      ratings: { a: glicko, b: glicko },
      handles: { a: 'bee', b: 'ace' },
      tags: { a: [], b: [] },
      rated: true,
      persisted: true,
      sources: { a: 'clone', b: 'clone' },
      format: 'bo1',
      setId: 'set-theirs',
    };
    await queuePuppet.send({ kind: 'propose', to: 'user-a', proposal: puppetProposal });
    await flush();
    expect(a.state().phase).toBe('starting');

    // The puppet now (maliciously or through skew) accepts user-a's ORIGINAL proposal.
    await queuePuppet.send({ kind: 'accept', to: 'user-a', matchId: 'match-mine' });
    await flush();

    expect(matches.has('match-mine')).toBe(false);
    expect(a.state().match?.matchId).toBe('match-theirs');
    expect(a.state().phase).toBe('starting');
  }, 30_000);
});
