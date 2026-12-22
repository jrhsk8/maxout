/**
 * Checks the realtime-seam hardening: presence dedups per userId, a transient channel-join failure
 * does not poison the channel forever, and the payload guards: every broadcast and presence entry
 * is shape-checked before it reaches a callback, so a stale client or a corrupted payload is
 * dropped and logged instead of flowing into the session's state handling.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isDuelMessage, type MatchProposal } from './duel-protocol.js';
import {
  createDuelRealtime,
  type DuelMessage,
  isPresencePayload,
  type PresencePayload,
} from './duel-realtime.js';

type StatusCb = (status: string) => void;

function fakeSupabase() {
  const handlers = new Map<string, (payload: unknown) => void>();
  let presence: Record<string, unknown[]> = {};
  let statusCb: StatusCb = () => {};
  const sent: unknown[] = [];
  const channel = {
    on(type: string, _filter: unknown, cb: (payload: unknown) => void) {
      handlers.set(type, cb);
      return channel;
    },
    subscribe(cb: StatusCb) {
      statusCb = cb;
      return channel;
    },
    presenceState() {
      return presence;
    },
    async track(payload: unknown) {
      sent.push({ track: payload });
      return 'ok';
    },
    async send(message: unknown) {
      sent.push(message);
      return 'ok';
    },
  };
  const client = fromPartial<SupabaseClient>({
    channel: () => channel,
    removeChannel: async () => 'ok',
  });
  return {
    client,
    sent,
    emitStatus: (s: string) => statusCb(s),
    emitPresence(state: Record<string, unknown[]>) {
      presence = state;
      handlers.get('presence')?.(undefined);
    },
    emitBroadcast(payload: unknown) {
      handlers.get('broadcast')?.({ payload });
    },
  };
}

describe('duel realtime hardening', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('dedups presence per userId, so a second tab never surfaces twice', () => {
    const fake = fakeSupabase();
    const channel = createDuelRealtime(fake.client, 'user-a').joinQueue(18);
    const seen: PresencePayload[][] = [];
    channel.onSync((payloads) => seen.push(payloads));

    const ticket = (userId: string, tag: number) => ({
      userId,
      handle: userId,
      glicko: { rating: 1500 + tag, deviation: 350, volatility: 0.06 },
      joinedAt: tag,
      recentSeeds: [],
      presence_ref: `ref-${tag}`,
    });
    fake.emitPresence({
      'user-a': [ticket('user-a', 1), ticket('user-a', 2)],
      'user-b': [ticket('user-b', 3)],
    });

    expect(seen).toHaveLength(1);
    expect(seen[0].map((p) => p.userId).sort()).toEqual(['user-a', 'user-b']);
  });

  it('a failed join fails only its own window; the channel recovers on resubscribe', async () => {
    const fake = fakeSupabase();
    const channel = createDuelRealtime(fake.client, 'user-a').joinQueue(18);

    fake.emitStatus('CHANNEL_ERROR');
    const dead = channel.send({ kind: 'ready', from: 'user-a' });
    const deadOutcome = expect(dead).rejects.toThrow(/not subscribed/);
    await vi.advanceTimersByTimeAsync(10_000);
    await deadOutcome;

    // Supabase's internal rejoin succeeds; the next operation just works.
    fake.emitStatus('SUBSCRIBED');
    await channel.send({ kind: 'ready', from: 'user-a' });
    expect(fake.sent).toHaveLength(1);
  });

  it('an operation issued while joining resolves the moment the join lands', async () => {
    const fake = fakeSupabase();
    const channel = createDuelRealtime(fake.client, 'user-a').joinQueue(18);

    const pending = channel.send({ kind: 'ready', from: 'user-a' });
    fake.emitStatus('SUBSCRIBED');
    await pending;
    expect(fake.sent).toHaveLength(1);
  });
});

const glicko = { rating: 1500, deviation: 350, volatility: 0.06 };

function proposal(): MatchProposal {
  return {
    matchId: 'm-1',
    seed: 'ABC123',
    startLevel: 18,
    playerA: 'user-a',
    playerB: 'user-b',
    ratings: { a: glicko, b: glicko },
    handles: { a: 'A', b: 'B' },
    tags: { a: [], b: [] },
    rated: true,
    format: 'bo1',
    setId: 'set-1',
    persisted: true,
    sources: { a: 'clone', b: 'clone' },
  };
}

describe('duel message guard', () => {
  const validMessages: DuelMessage[] = [
    { kind: 'propose', to: 'user-b', proposal: proposal() },
    { kind: 'accept', to: 'user-a', matchId: 'm-1' },
    { kind: 'start', to: 'user-b', matchId: 'm-1' },
    { kind: 'ready', from: 'user-a' },
    { kind: 'ready', from: 'user-a', glicko },
    { kind: 'go', from: 'user-a', at: 1_752_000_000_000 },
    {
      kind: 'next-game',
      from: 'user-a',
      matchId: 'm-2',
      seed: 'DEF456',
      gameNumber: 2,
      ratings: { a: glicko, b: glicko },
    },
    { kind: 'rtc-signal', from: 'user-a', to: 'user-b', payload: { sdp: 'x' } },
    { kind: 'frames', from: 'user-a', start: 0, bytes: 'AAAA' },
    { kind: 'capture-events', from: 'user-a', start: 0, events: [] },
    { kind: 'sync', from: 'user-a', inputs: 'AAAA' },
    {
      kind: 'finished',
      from: 'user-a',
      score: 700_000,
      lines: 180,
      level: 29,
      endReason: 'topout',
      inputs: 'AAAA',
    },
    { kind: 'verified', from: 'user-a' },
    { kind: 'abandoned', from: 'user-a' },
  ];

  it('accepts every current protocol variant', () => {
    for (const message of validMessages) {
      expect(isDuelMessage(message), `kind ${message.kind}`).toBe(true);
    }
  });

  it('rejects a missing or unknown discriminant', () => {
    expect(isDuelMessage({ from: 'user-a' })).toBe(false);
    expect(isDuelMessage({ kind: 'mystery-move', from: 'user-a' })).toBe(false);
    expect(isDuelMessage(null)).toBe(false);
    expect(isDuelMessage('finished')).toBe(false);
  });

  it('rejects a wrong-typed required field', () => {
    expect(isDuelMessage({ kind: 'go', from: 'user-a', at: 'soon' })).toBe(false);
    expect(
      isDuelMessage({
        kind: 'finished',
        from: 'user-a',
        score: '700000',
        lines: 180,
        level: 29,
        endReason: 'topout',
        inputs: 'AAAA',
      }),
    ).toBe(false);
    expect(isDuelMessage({ kind: 'accept', to: 'user-a', matchId: 7 })).toBe(false);
  });

  it('rejects a plausible stale-protocol proposal missing the format fields', () => {
    const { format: _f, setId: _s, ...preBo3 } = proposal();
    expect(isDuelMessage({ kind: 'propose', to: 'user-b', proposal: preBo3 })).toBe(false);
  });
});

describe('presence payload guard', () => {
  it('accepts the three tracked shapes', () => {
    expect(
      isPresencePayload({
        userId: 'user-a',
        handle: 'A',
        glicko,
        joinedAt: 1,
        recentSeeds: ['ABC123'],
      }),
    ).toBe(true);
    expect(
      isPresencePayload({
        userId: 'user-a',
        matchId: 'm-1',
        startLevel: 18,
        rated: true,
        sides: [
          { userId: 'user-a', handle: 'A', rating: 1500 },
          { userId: 'user-b', handle: 'B', rating: 1500 },
        ],
      }),
    ).toBe(true);
    expect(isPresencePayload({ userId: 'user-c', watching: true })).toBe(true);
  });

  it('rejects entries that fit none of the tracked shapes', () => {
    expect(isPresencePayload({ userId: 'user-a' })).toBe(false);
    expect(isPresencePayload({ userId: 'user-a', glicko: 1500, joinedAt: 1 })).toBe(false);
    expect(isPresencePayload({ watching: true })).toBe(false);
    expect(isPresencePayload({ userId: 'user-a', matchId: 'm-1', sides: [] })).toBe(false);
  });
});

describe('the guarded seam drops bad traffic without killing the channel', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('drops and logs a malformed broadcast; the next well-formed one still lands', () => {
    const fake = fakeSupabase();
    const channel = createDuelRealtime(fake.client, 'user-a').joinMatch('m-1');
    const received: DuelMessage[] = [];
    channel.onMessage((m) => received.push(m));

    fake.emitBroadcast({ kind: 'go', from: 'user-b', at: 'soon' });
    fake.emitBroadcast(undefined);
    expect(received).toHaveLength(0);
    expect(console.warn).toHaveBeenCalledTimes(2);

    fake.emitBroadcast({ kind: 'go', from: 'user-b', at: 123 });
    expect(received).toEqual([{ kind: 'go', from: 'user-b', at: 123 }]);
  });

  it('filters malformed presence entries and keeps the well-formed ones', () => {
    const fake = fakeSupabase();
    const channel = createDuelRealtime(fake.client, 'user-a').joinQueue(18);
    const seen: PresencePayload[][] = [];
    channel.onSync((payloads) => seen.push(payloads));

    fake.emitPresence({
      'user-a': [
        {
          userId: 'user-a',
          handle: 'A',
          glicko,
          joinedAt: 1,
          recentSeeds: [],
          presence_ref: 'r1',
        },
      ],
      'user-b': [{ userId: 'user-b', glicko: 'corrupt', presence_ref: 'r2' }],
    });

    expect(seen).toHaveLength(1);
    expect(seen[0].map((p) => p.userId)).toEqual(['user-a']);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});
