/** Checks the peer-transport offload through the deep duel flow. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUTTON } from '@trainer/game';

import {
  createDuelTestHub,
  createFakeDuelDb,
  createFakePeerNetwork,
  createManualClock,
  flush,
  inertTimers,
  makeReadyUp,
} from '../test/duel-hub.js';
import type { PeerConnector, PeerLink } from './duel-peer.js';
import { withPeerRelay } from './duel-peer.js';
import type { DuelChannel, DuelMessage } from './duel-realtime.js';
import { createDuelSession, type DuelSession } from './duel-session.js';
import { createSpectateSession } from './spectate-session.js';

const clock = createManualClock();
const readyUp = makeReadyUp((ms) => {
  clock.t += ms;
});

const HEAVY = new Set(['frames', 'capture-events', 'sync']);

function makeSession(
  userId: string,
  db: ReturnType<typeof createFakeDuelDb>['db'],
  realtime: ReturnType<typeof createDuelTestHub>['realtime'],
  uuid: string,
  peerConnector?: PeerConnector,
): DuelSession {
  return createDuelSession({
    db,
    realtime,
    userId,
    username: userId,
    uuid: () => uuid,
    random: Math.random,
    now: () => clock.t,
    timers: inertTimers,
    ...(peerConnector ? { peerConnector } : {}),
  });
}

async function playOut(a: DuelSession, b: DuelSession): Promise<void> {
  for (let block = 0; block < 400; block++) {
    const doneA = ['complete', 'error'].includes(a.state().phase);
    const doneB = ['complete', 'error'].includes(b.state().phase);
    if (doneA && doneB) return;
    for (let frame = 0; frame < 500; frame++) {
      const t = block * 500 + frame;
      a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      b.tick(t % 7 === 0 ? 0 : t % 31 === 0 ? BUTTON.A : BUTTON.DOWN);
    }
    await flush();
  }
  throw new Error(`duel never completed: a=${a.state().phase} b=${b.state().phase}`);
}

function tapMatchChannel(
  hub: ReturnType<typeof createDuelTestHub>,
  matchId: string,
): DuelMessage[] {
  const seen: DuelMessage[] = [];
  hub.puppet(`match:${matchId}`).onMessage((m) => seen.push(m));
  return seen;
}

describe('duel peer transport', () => {
  it('moves the live streams onto the peer link and stamps both rows relay=peer', async () => {
    const hub = createDuelTestHub();
    const { db, results } = createFakeDuelDb();
    const net = createFakePeerNetwork();
    const hubTraffic = tapMatchChannel(hub, 'match-1');
    const a = makeSession('user-a', db, hub.realtime, 'match-1', net.connector);
    const b = makeSession('user-b', db, hub.realtime, 'match-x', net.connector);

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    await playOut(a, b);

    expect(a.state().verdict).toBeDefined();
    expect(b.state().verdict).toBeDefined();
    expect(a.state().verdict!.opponentScore).toBe(b.state().verdict!.myScore);

    // The heavy streams never rode the hub; control and signaling did.
    expect(hubTraffic.filter((m) => HEAVY.has(m.kind))).toEqual([]);
    expect(hubTraffic.some((m) => m.kind === 'rtc-signal')).toBe(true);
    expect(hubTraffic.some((m) => m.kind === 'finished')).toBe(true);
    expect(hubTraffic.some((m) => m.kind === 'verified')).toBe(true);

    const links = [...net.links.values()];
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.open).toBe(true);
      expect(link.sentCount).toBeGreaterThan(10);
    }

    // Both rows record the peer transport, the measured before/after number.
    expect(results.get('match-1:user-a')!.relay).toBe('peer');
    expect(results.get('match-1:user-b')!.relay).toBe('peer');
  }, 60_000);

  it('keeps broadcasting on the hub while a spectator watches, and the spectator stays live', async () => {
    const hub = createDuelTestHub();
    const { db, spectateDb } = createFakeDuelDb();
    const net = createFakePeerNetwork();
    const hubTraffic = tapMatchChannel(hub, 'match-1');
    const a = makeSession('user-a', db, hub.realtime, 'match-1', net.connector);
    const b = makeSession('user-b', db, hub.realtime, 'match-x', net.connector);

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');

    const spectator = createSpectateSession({
      db: spectateDb,
      realtime: hub.realtime,
      matchId: 'match-1',
      selfId: 'watcher-1',
    });
    await spectator.start();
    await flush();

    for (let block = 0; block < 400; block++) {
      const doneA = ['complete', 'error'].includes(a.state().phase);
      const doneB = ['complete', 'error'].includes(b.state().phase);
      if (doneA && doneB && spectator.state().phase === 'ended') break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
        b.tick(t % 7 === 0 ? 0 : t % 31 === 0 ? BUTTON.A : BUTTON.DOWN);
        spectator.tick();
      }
      await flush();
    }
    for (let i = 0; i < 20_000 && spectator.state().phase !== 'ended'; i++) spectator.tick();

    expect(hubTraffic.some((m) => m.kind === 'frames')).toBe(true);

    // The spectator reconstructed both boards to the players' real finals.
    const s = spectator.state();
    expect(s.phase).toBe('ended');
    const scores = new Map([
      [s.a!.userId, s.a!.snapshot!.score],
      [s.b!.userId, s.b!.snapshot!.score],
    ]);
    expect(scores.get('user-a')).toBe(a.state().verdict!.myScore);
    expect(scores.get('user-b')).toBe(b.state().verdict!.myScore);
    await spectator.leave();
  }, 60_000);

  it('falls back to the hub when the peer link never opens (strict NAT) and stamps relay=supabase', async () => {
    const hub = createDuelTestHub();
    const { db, results } = createFakeDuelDb();
    const net = createFakePeerNetwork({ refuse: true });
    const hubTraffic = tapMatchChannel(hub, 'match-1');
    const a = makeSession('user-a', db, hub.realtime, 'match-1', net.connector);
    const b = makeSession('user-b', db, hub.realtime, 'match-x', net.connector);

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    await playOut(a, b);

    // The match ran exactly as before the offload: streams on the hub.
    expect(a.state().verdict).toBeDefined();
    expect(b.state().verdict).toBeDefined();
    expect(hubTraffic.some((m) => m.kind === 'frames')).toBe(true);
    expect(results.get('match-1:user-a')!.relay).toBe('supabase');
    expect(results.get('match-1:user-b')!.relay).toBe('supabase');
  }, 60_000);

  it('interoperates with an opponent that has no peer transport at all (old client)', async () => {
    const hub = createDuelTestHub();
    const { db, results } = createFakeDuelDb();
    const net = createFakePeerNetwork();
    const hubTraffic = tapMatchChannel(hub, 'match-1');
    const a = makeSession('user-a', db, hub.realtime, 'match-1', net.connector);
    // No connector: this side ignores 'rtc-signal' like any unknown kind.
    const b = makeSession('user-b', db, hub.realtime, 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    await playOut(a, b);

    expect(a.state().verdict).toBeDefined();
    expect(b.state().verdict).toBeDefined();
    expect(hubTraffic.some((m) => m.kind === 'frames')).toBe(true);
    expect(results.get('match-1:user-a')!.relay).toBe('supabase');
    expect(results.get('match-1:user-b')!.relay).toBe('supabase');
  }, 60_000);

  it('survives a mid-game link drop: streams return to the hub and the match completes', async () => {
    const hub = createDuelTestHub();
    const { db, results } = createFakeDuelDb();
    const net = createFakePeerNetwork();
    const hubTraffic = tapMatchChannel(hub, 'match-1');
    const a = makeSession('user-a', db, hub.realtime, 'match-1', net.connector);
    const b = makeSession('user-b', db, hub.realtime, 'match-x', net.connector);

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);

    // These games are short, so cut it early.
    let framesBeforeDrop = -1;
    for (let block = 0; block < 400; block++) {
      const doneA = ['complete', 'error'].includes(a.state().phase);
      const doneB = ['complete', 'error'].includes(b.state().phase);
      if (doneA && doneB) break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        if (t === 150) {
          framesBeforeDrop = hubTraffic.filter((m) => m.kind === 'frames').length;
          net.severAll();
        }
        a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
        b.tick(t % 7 === 0 ? 0 : t % 31 === 0 ? BUTTON.A : BUTTON.DOWN);
      }
      await flush();
    }

    expect(a.state().verdict).toBeDefined();
    expect(b.state().verdict).toBeDefined();
    // No frames rode the hub while the link was up; they resumed after it died.
    expect(framesBeforeDrop).toBe(0);
    expect(hubTraffic.filter((m) => m.kind === 'frames').length).toBeGreaterThan(0);
    expect(results.get('match-1:user-a')!.relay).toBe('supabase');
    expect(results.get('match-1:user-b')!.relay).toBe('supabase');
  }, 60_000);
});

/** A do-nothing match channel: the wrapper's Supabase leg is irrelevant here. */
function silentChannel(): DuelChannel {
  return {
    track: async () => {},
    onSync: () => {},
    send: async () => {},
    onMessage: () => {},
    leave: async () => {},
  };
}

function controllablePeer(): { connector: PeerConnector; fire: (text: string) => void } {
  let messageCb: ((text: string) => void) | null = null;
  const link: PeerLink = {
    acceptSignal: () => {},
    send: () => true,
    onOpen: () => {},
    onMessage: (cb) => {
      messageCb = cb;
    },
    onClose: () => {},
    close: () => {},
  };
  return { connector: () => link, fire: (text) => messageCb?.(text) };
}

describe('the peer link drops a malformed inbound frame', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('drops a valid-JSON wrong-shape frame; a well-formed one still lands', () => {
    const peer = controllablePeer();
    // The acceptor opens its link up front, so its onMessage path is live at once.
    const channel = withPeerRelay(silentChannel(), {
      selfId: 'user-b',
      peerId: 'user-a',
      initiator: false,
      connector: peer.connector,
    });
    const received: DuelMessage[] = [];
    channel.onMessage((m) => received.push(m));

    peer.fire(JSON.stringify({ kind: 'frames', from: 'user-a' }));
    peer.fire('not json at all');
    expect(received).toHaveLength(0);
    expect(console.warn).toHaveBeenCalledTimes(2);

    const good: DuelMessage = { kind: 'frames', from: 'user-a', start: 0, bytes: 'AAA' };
    peer.fire(JSON.stringify(good));
    expect(received).toEqual([good]);
  });
});
