/**
 * Checks the deep duel flow: two full sessions run the queue, the deterministic handshake, live
 * play on the same seed, result submission, cross replay-verification, and the duel-pool rating
 * against an in-memory realtime hub and db.
 */

import { describe, expect, it, vi } from 'vitest';

import { duelOutcomeFor } from '@trainer/data';
import {
  BUTTON,
  createNesGame,
  gunzipInputs,
  gzipInputs,
  isV4SafeSeed,
  type NesGameOptions,
} from '@trainer/game';

import {
  createDuelTestHub,
  createFakeDuelDb,
  createManualClock,
  flush,
  inertTimers,
  makeReadyUp,
  makeSessionFactory,
  manualTime,
} from '../test/duel-hub.js';
import type { DuelChannel, DuelMessage, DuelRealtime, PresencePayload } from './duel-realtime.js';
import { isLiveMatchEntry } from './duel-realtime.js';
import {
  BOT_FALLBACK_MS,
  createDuelSession,
  type DuelDb,
  type DuelSession,
  INTERMISSION_HOLD_MS,
  REVEAL_FAILSAFE_MS,
} from './duel-session.js';
import { createSpectateSession } from './spectate-session.js';
import { decodeInputs } from './verify.js';

const createHub = () => ({ realtime: createDuelTestHub().realtime });
const createFakeDb = createFakeDuelDb;

/**
 * The manual wall clock shared by makeSession sessions: the Ready-to-GO countdown must jump, not
 * wait real seconds.
 */
const clock = createManualClock();

const makeSession = makeSessionFactory({
  now: () => clock.t,
  random: Math.random,
  timers: inertTimers,
});

const readyUp = makeReadyUp((ms) => {
  clock.t += ms;
});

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

describe('duel flow (deep, two clients over an in-memory hub)', () => {
  it('queues, handshakes, plays, cross-verifies, rates, and persists a full match', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();

    expect(a.state().phase).toBe('starting');
    expect(b.state().phase).toBe('starting');
    expect(a.state().awaitingReady).toBe(true);
    a.confirmReady();
    await flush();
    expect(a.state().awaitingReady).toBe(false);
    expect(a.state().goAt).toBeNull(); // one ready is not enough
    b.confirmReady();
    await flush();
    // Both sides hold the same GO instant, and play begins only past it.
    expect(a.state().goAt).toBe(b.state().goAt);
    expect(a.state().goAt).not.toBeNull();
    a.tick(0);
    expect(a.state().phase).toBe('starting');
    clock.t = a.state().goAt! + 20;
    a.tick(0);
    b.tick(0);
    await flush();

    // Exactly one match, agreed by both sides, on the same seed.
    expect(a.state().phase).toBe('playing');
    expect(b.state().phase).toBe('playing');
    const match = matches.get('match-1')!;
    expect(match).toBeDefined();
    expect(a.state().match?.seed).toBe(match.seed);
    expect(b.state().match?.seed).toBe(match.seed);
    expect(match.startLevel).toBe(18);
    expect(a.state().opponent?.username).toBe('user-b');
    expect(b.state().opponent?.username).toBe('user-a');

    await playOut(a, b);

    const va = a.state().verdict!;
    const vb = b.state().verdict!;
    expect(va).toBeDefined();
    expect(vb).toBeDefined();

    expect(va.opponentScore).toBe(vb.myScore);
    expect(vb.opponentScore).toBe(va.myScore);

    const pair = [va.outcome, vb.outcome].sort();
    expect([
      ['loss', 'win'],
      ['draw', 'draw'],
    ]).toContainEqual(pair);

    const ra = results.get('match-1:user-a')!;
    const rb = results.get('match-1:user-b')!;
    expect(ra.verifiedOpponent).toBe(true);
    expect(rb.verifiedOpponent).toBe(true);
    expect(ra.score).toBe(va.myScore);
    expect(rb.score).toBe(vb.myScore);
    expect(ra.ratingAfter).not.toBeNull();
    expect(rb.ratingAfter).not.toBeNull();

    expect(ratings.get('user-a')?.games).toBe(1);
    expect(ratings.get('user-b')?.games).toBe(1);
    if (va.outcome === 'win') {
      expect(va.rating!.delta).toBeGreaterThan(0);
      expect(vb.rating!.delta).toBeLessThan(0);
    } else if (va.outcome === 'draw') {
      expect(Math.abs(va.rating!.delta)).toBeLessThan(1);
    }
  }, 60_000);

  it('holds the reveal until the opponent board visibly finishes, then opens it', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    // Not random here, so both games always go the same way.
    const mk = (userId: string, uuid: string) =>
      createDuelSession({
        db,
        realtime,
        userId,
        username: userId,
        uuid: () => uuid,
        random: () => 0.5,
        now: () => clock.t,
        timers: inertTimers,
      });
    const a = mk('user-a', 'match-reveal');
    const b = mk('user-b', 'match-z');
    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');

    // A drops everything and dies fast. B lives longer.
    let gated = false;
    for (let t = 0; t < 40_000; t++) {
      const sa = a.state();
      if (sa.verdict) {
        expect(sa.opp?.gameOver).toBe(false);
        expect(sa.revealReady).toBe(false);
        gated = true;
        break;
      }
      a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      b.tick(0);
      if (t % 50 === 0) await flush();
    }
    expect(gated).toBe(true);

    for (let t = 0; t < 40_000 && !a.state().opp?.gameOver; t++) a.tick(0);
    expect(a.state().phase).toBe('complete');
    expect(a.state().opp?.gameOver).toBe(true);
    expect(a.state().revealReady).toBe(true);
    await a.leave();
    await b.leave();
  }, 120_000);

  it("assigns the next match a seed outside both players' recent windows", async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();

    // Without the check for recent seeds, the second match would get the same one.
    let calls = 0;
    const cyclingRandom = () => {
      const rolls = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];
      return rolls[calls++ % rolls.length];
    };

    const first = createDuelSession({
      db,
      realtime,
      userId: 'user-a',
      username: 'a',
      uuid: () => 'match-1',
      random: cyclingRandom,
      timers: inertTimers,
    });
    const firstB = createDuelSession({
      db,
      realtime,
      userId: 'user-b',
      username: 'b',
      uuid: () => 'match-x',
      random: cyclingRandom,
      timers: inertTimers,
    });
    await first.join(18);
    await firstB.join(18);
    await flush();
    const seed1 = matches.get('match-1')!.seed;
    await first.leave();
    await firstB.leave();

    calls = 0; // Same roll sequence again; only the avoid window can differ.
    const second = createDuelSession({
      db,
      realtime,
      userId: 'user-a',
      username: 'a',
      uuid: () => 'match-2',
      random: cyclingRandom,
      timers: inertTimers,
    });
    const secondB = createDuelSession({
      db,
      realtime,
      userId: 'user-b',
      username: 'b',
      uuid: () => 'match-y',
      random: cyclingRandom,
      timers: inertTimers,
    });
    await second.join(18);
    await secondB.join(18);
    await flush();
    const seed2 = matches.get('match-2')!.seed;

    expect(seed2).not.toBe(seed1);
    await second.leave();
    await secondB.leave();
  });

  it('runs a challenge-link match unrated: recorded + verified, but no rating writes', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.joinChallenge('tok-1', 15);
    await b.joinChallenge('tok-1', 15);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    expect(a.state().match?.rated).toBe(false);
    expect(matches.get('match-1')?.rated).toBe(false);
    expect(matches.get('match-1')?.startLevel).toBe(15);

    await playOut(a, b);

    expect(a.state().verdict).toBeDefined();
    expect(a.state().verdict!.rating).toBeNull();
    expect(results.get('match-1:user-a')!.verifiedOpponent).toBe(true);
    expect(ratings.size).toBe(0);
  }, 60_000);

  it('runs a friendly PAL challenge: both engines on the PAL cart, verified under PAL, unrated, region on the row', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const regions: (string | undefined)[] = [];
    const spiedCreate = (options: NesGameOptions) => {
      regions.push(options.region);
      return createNesGame(options);
    };
    const mk = (userId: string, uuid: () => string) =>
      createDuelSession({
        db,
        realtime,
        userId,
        username: userId,
        uuid,
        random: Math.random,
        now: () => clock.t,
        timers: inertTimers,
        createGame: spiedCreate,
      });
    const a = mk('user-a', () => 'match-1');
    const b = mk('user-b', () => 'match-x');

    await a.joinChallenge('tok-pal', 19, { pal: true });
    await b.joinChallenge('tok-pal', 19, { pal: true });
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    expect(a.state().match?.region).toBe('pal');
    expect(b.state().match?.region).toBe('pal');
    expect(a.state().match?.rated).toBe(false);
    expect(matches.get('match-1')?.region).toBe('pal');
    expect(regions).toEqual(['pal', 'pal', 'pal', 'pal']);

    await playOut(a, b);

    // Cross verification passed under PAL physics, the match stands, and the rating pool never
    // moved.
    expect(a.state().verdict).toBeDefined();
    expect(a.state().verdict!.outcome).not.toBe('void');
    expect(results.get('match-1:user-a')!.verifiedOpponent).toBe(true);
    expect(results.get('match-1:user-b')!.verifiedOpponent).toBe(true);
    expect(ratings.size).toBe(0);
  }, 60_000);

  it('refuses to pair a PAL challenge side with a non-PAL proposal: both wait instead of playing mismatched physics', async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    // The other player has an old tab open, from before PAL links.
    await a.joinChallenge('tok-mix', 19, { pal: true });
    await b.joinChallenge('tok-mix', 19);
    await flush();
    await flush();
    expect(a.state().phase).toBe('queued');
    expect(b.state().phase).toBe('queued');
    expect(matches.size).toBe(0);
  });

  it('runs a capped friendly: both engines on the cap, the row records it, still unrated', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const caps: (number | undefined)[] = [];
    const spiedCreate = (options: NesGameOptions) => {
      caps.push(options.capLevel);
      return createNesGame(options);
    };
    const mk = (userId: string, uuid: () => string) =>
      createDuelSession({
        db,
        realtime,
        userId,
        username: userId,
        uuid,
        random: Math.random,
        now: () => clock.t,
        timers: inertTimers,
        createGame: spiedCreate,
      });
    const a = mk('user-a', () => 'match-1');
    const b = mk('user-b', () => 'match-x');

    await a.joinChallenge('tok-cap', 18, { cap: 39 });
    await b.joinChallenge('tok-cap', 18, { cap: 39 });
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    expect(a.state().match?.cap).toBe(39);
    expect(b.state().match?.cap).toBe(39);
    expect(a.state().match?.rated).toBe(false);
    expect(matches.get('match-1')?.capLevel).toBe(39);
    expect(caps).toEqual([39, 39, 39, 39]);

    await playOut(a, b);

    // Cross verification ran under the same cap and the pool never moved.
    expect(a.state().verdict).toBeDefined();
    expect(a.state().verdict!.outcome).not.toBe('void');
    expect(results.get('match-1:user-a')!.verifiedOpponent).toBe(true);
    expect(ratings.size).toBe(0);
  }, 60_000);

  it('refuses to pair a capped side with an uncapped proposal: both wait instead of playing different endings', async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.joinChallenge('tok-capmix', 18, { cap: 39 });
    await b.joinChallenge('tok-capmix', 18);
    await flush();
    await flush();
    expect(a.state().phase).toBe('queued');
    expect(b.state().phase).toBe('queued');
    expect(matches.size).toBe(0);
  });

  it('refuses to pair mismatched best-of formats on a challenge channel', async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    // The other player has an old tab open, or changed the link.
    await a.joinChallenge('tok-fmtmix', 18, { format: 'bo5' });
    await b.joinChallenge('tok-fmtmix', 18);
    await flush();
    await flush();
    expect(a.state().phase).toBe('queued');
    expect(b.state().phase).toBe('queued');
    expect(matches.size).toBe(0);
  });

  it('a finished match offers a rematch: the offer reaches the opponent and the private channel pairs a rated rematch', async () => {
    const { realtime } = createHub();
    const { db, matches, ratings } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');
    await a.join(18, { allowBots: false });
    await b.join(18, { allowBots: false });
    await flush();
    await readyUp([a, b]);
    await playOut(a, b);
    expect(a.state().verdict).toBeDefined();

    a.requestRematch();
    await flush();
    expect(a.state().rematchRequested).toBe(true);
    expect(b.state().opponentWantsRematch).toBe(true);

    const a2 = makeSession('user-a', db, realtime, () => 'match-2');
    const b2 = makeSession('user-b', db, realtime, () => 'match-y');
    await a2.joinChallenge('rm-match-1', 18, { rated: true });
    await b2.joinChallenge('rm-match-1', 18, { rated: true });
    await flush();
    await readyUp([a2, b2]);
    expect(a2.state().phase).toBe('playing');
    expect(a2.state().match?.rated).toBe(true);
    // A fresh seed: the rematch never replays the game just played.
    expect(a2.state().match?.seed).not.toBe(a.state().match?.seed);

    await playOut(a2, b2);
    expect(a2.state().verdict!.rating).not.toBeNull();
    expect(matches.get('match-2')?.rated).toBe(true);
    expect(ratings.get('user-a')!.games).toBe(2);
  }, 120_000);

  it('plays a guest (anonymous) challenge without persisting anything', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const host = makeSession('user-a', db, realtime, () => 'match-1');
    const guest = createDuelSession({
      db,
      realtime,
      userId: 'zz-guest',
      username: 'guest',
      isAnonymous: true,
      uuid: () => 'match-x',
      random: Math.random,
      now: () => clock.t,
      timers: inertTimers,
    });

    await host.joinChallenge('tok-2', 18);
    await guest.joinChallenge('tok-2', 18);
    await flush();
    await readyUp([host, guest]);
    expect(host.state().phase).toBe('playing');
    expect(host.state().match?.persisted).toBe(false);

    await playOut(host, guest);

    expect(host.state().verdict).toBeDefined();
    expect(guest.state().verdict).toBeDefined();
    expect(host.state().verdict!.rating).toBeNull();
    expect(matches.size).toBe(0);
    expect(results.size).toBe(0);
    expect(ratings.size).toBe(0);
  }, 60_000);

  it('lets a spectator reconstruct both boards and the final scores', async () => {
    const { realtime } = createHub();
    const { db, spectateDb } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');

    const spectator = createSpectateSession({
      db: spectateDb,
      realtime,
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

    const s = spectator.state();
    expect(s.phase).toBe('ended');
    const scores = new Map([
      [s.a!.userId, s.a!.snapshot!.score],
      [s.b!.userId, s.b!.snapshot!.score],
    ]);
    // The spectator's replayed boards end on the players' real scores.
    expect(scores.get('user-a')).toBe(a.state().verdict!.myScore);
    expect(scores.get('user-b')).toBe(b.state().verdict!.myScore);
    expect(s.a!.snapshot!.gameOver).toBe(true);
    expect(s.b!.snapshot!.gameOver).toBe(true);
    await spectator.leave();
  }, 60_000);

  it('voids the match (no rating) when the opponent submits a tampered score', async () => {
    const { realtime } = createHub();
    const { db, results, ratings } = createFakeDb();

    // This player's browser lies about the score.
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const bInner = createDuelSession({
      db: {
        ...db,
        async insertDuelResult(result) {
          await db.insertDuelResult({ ...result, score: result.score + 999_999 });
        },
      },
      realtime: {
        joinQueue: (level) => realtime.joinQueue(level),
        joinChallenge: (token) => realtime.joinChallenge(token),
        joinLive: () => realtime.joinLive(),
        joinSite: () => realtime.joinSite(),
        joinMatch: (matchId) => {
          const channel = realtime.joinMatch(matchId);
          return {
            track: (ticket) => channel.track(ticket),
            onSync: (cb) => channel.onSync(cb),
            onMessage: (cb) => channel.onMessage(cb),
            leave: () => channel.leave(),
            send: (message: DuelMessage) =>
              channel.send(
                message.kind === 'finished'
                  ? { ...message, score: message.score + 999_999 }
                  : message,
              ),
          } satisfies DuelChannel;
        },
      },
      userId: 'user-b',
      username: 'user-b',
      uuid: () => 'match-x',
      random: Math.random,
      now: () => clock.t,
      timers: inertTimers,
    });

    await a.join(18);
    await bInner.join(18);
    await flush();
    await readyUp([a, bInner]);
    expect(a.state().phase).toBe('playing');

    await playOut(a, bInner);

    const va = a.state().verdict!;
    expect(va.outcome).toBe('void');
    expect(va.voidReason).toBe('opponent-unverified');
    expect(a.state().revealReady).toBe(true);
    expect(va.rating).toBeNull();
    expect(ratings.get('user-a')).toBeUndefined();
    expect(results.get('match-1:user-a')!.verifiedOpponent).toBe(false);
  }, 60_000);
});

// --- A rated match never evaporates ---

async function playOutAlone(s: DuelSession): Promise<void> {
  for (let block = 0; block < 400; block++) {
    if (['complete', 'error'].includes(s.state().phase)) return;
    for (let frame = 0; frame < 500; frame++) {
      const t = block * 500 + frame;
      s.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
    }
    await flush();
  }
  throw new Error(`game never completed: ${s.state().phase}`);
}

describe('a rated match never evaporates', () => {
  it('leaving mid-game rates a loss for the leaver and a win for the survivor', async () => {
    const { realtime } = createHub();
    const { db, spectateDb, results, ratings } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');

    for (let t = 0; t < 240; t++) {
      a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      b.tick(0);
    }
    await flush();
    expect(a.state().me!.gameOver).toBe(false);
    const scoreAtLeave = a.state().me!.score;
    await a.leave();
    await flush();

    const ra = results.get('match-1:user-a')!;
    expect(ra).toBeDefined();
    expect(ra.endReason).toBe('abandoned');
    expect(ra.score).toBe(scoreAtLeave);
    expect(ratings.get('user-a')!.rating).toBeLessThan(1500);
    expect(ra.ratingAfter).toBe(ratings.get('user-a')!.rating);

    // The two minute wait never runs in this test, so the message has to be what ends it.
    await playOutAlone(b);
    await flush();
    const vb = b.state().verdict!;
    expect(vb.outcome).toBe('win');
    expect(vb.voidReason).toBeNull();
    expect(results.get('match-1:user-b')).toBeDefined();

    expect(results.get('match-1:user-b')!.verifiedOpponent).toBe(false);
    expect(vb.rating).not.toBeNull();
    expect(vb.rating!.delta).toBeGreaterThan(0);
    expect(ratings.get('user-b')!.rating).toBeGreaterThan(1500);

    // The read-side standing rule agrees: loss for the leaver, win for the survivor, never
    // replayable.
    const record = (await spectateDb.getDuelMatch('match-1'))!;
    expect(duelOutcomeFor(record, 'user-a').outcome).toBe('loss');
    expect(duelOutcomeFor(record, 'user-b').outcome).toBe('win');
    expect(duelOutcomeFor(record, 'user-b').replayable).toBe(false);
  }, 60_000);

  it("leaving during 'starting' stays an unrated trace", async () => {
    const { realtime } = createHub();
    const { db, results, ratings } = createFakeDb();
    const a = makeSession('user-a', db, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();
    expect(a.state().phase).toBe('starting');

    await a.leave();
    await flush();
    expect(results.get('match-1:user-a')!.endReason).toBe('abandoned');
    expect(ratings.size).toBe(0);
  }, 60_000);

  it('a silent drop rates the survivor a win once the 120s grace expires', async () => {
    const { realtime } = createHub();
    const base = createFakeDb();
    const db: DuelDb = {
      ...base.db,
      getDuelMatch: (id) => base.spectateDb.getDuelMatch(id),
    };
    const time = manualTime();
    const mk = (userId: string, uuid: string) =>
      createDuelSession({
        db,
        realtime,
        userId,
        username: userId,
        uuid: () => uuid,
        random: Math.random,
        now: time.now,
        timers: time.timers,
      });
    const a = mk('user-a', 'match-1');
    const b = mk('user-b', 'match-x');
    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b], time.advance);
    expect(a.state().phase).toBe('playing');

    // B's tab dies: it simply stops ticking and never finishes.
    for (let block = 0; block < 400; block++) {
      if (['awaiting-opponent', 'complete', 'error'].includes(a.state().phase)) break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      }
      await flush();
    }
    expect(a.state().phase).toBe('awaiting-opponent');

    // The 120s grace expires with no opponent row: a rated win, not a void.
    await time.advance(120_001);
    await flush();
    const va = a.state().verdict!;
    expect(va.outcome).toBe('win');
    expect(va.opponentScore).toBeNull();
    expect(va.rating).not.toBeNull();
    expect(va.rating!.delta).toBeGreaterThan(0);
    expect(base.ratings.get('user-a')!.rating).toBeGreaterThan(1500);
    expect(base.results.get('match-1:user-a')!.ratingAfter).toBe(
      base.ratings.get('user-a')!.rating,
    );
  }, 60_000);

  it('a failed result write still yields an honest unrated verdict instead of dying or lying', async () => {
    const { realtime } = createHub();
    const { db, results, ratings } = createFakeDb();
    // User-a's result insert fails (network/RLS/outage); everything else works.
    const brokenDb: DuelDb = {
      ...db,
      async insertDuelResult(result) {
        if (result.userId === 'user-a') throw new Error('insert lost');
        await db.insertDuelResult(result);
      },
    };
    const a = makeSession('user-a', brokenDb, realtime, () => 'match-1');
    const b = makeSession('user-b', db, realtime, () => 'match-x');

    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp([a, b]);
    await playOut(a, b);

    const va = a.state().verdict!;
    expect(a.state().phase).toBe('complete');
    expect(['win', 'loss', 'draw']).toContain(va.outcome);
    expect(va.recorded).toBe(false);
    expect(va.rating).toBeNull();
    expect(results.get('match-1:user-a')).toBeUndefined();
    expect(ratings.get('user-a')).toBeUndefined();

    const vb = b.state().verdict!;
    expect(vb.recorded).toBe(true);
    expect(vb.rating).toBeNull();
    expect(results.get('match-1:user-b')!.verifiedOpponent).toBe(true);
    expect(ratings.get('user-b')).toBeUndefined();
  }, 60_000);

  it("a second rated game starts from the first game's persisted rating", async () => {
    const { realtime } = createHub();
    const { db, ratings } = createFakeDb();

    const a1 = makeSession('user-a', db, realtime, () => 'match-1');
    const b1 = makeSession('user-b', db, realtime, () => 'match-x');
    await a1.join(18);
    await b1.join(18);
    await flush();
    await readyUp([a1, b1]);
    await playOut(a1, b1);
    expect(a1.state().verdict!.rating!.before).toBe(1500);
    expect(a1.state().verdict!.rating!.placement).toBe(true);
    const afterGame1 = ratings.get('user-a')!.rating;
    await a1.leave();
    await b1.leave();

    // After one game their ratings can be too far apart to match, so this needs a clock it can
    // move.
    const time = manualTime();
    const a2 = createDuelSession({
      db,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-2',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    const b2 = createDuelSession({
      db,
      realtime,
      userId: 'user-b',
      username: 'user-b',
      uuid: () => 'match-y',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    await a2.join(18, { allowBots: false });
    await b2.join(18, { allowBots: false });
    await flush();
    await time.advance(10_000);
    await readyUp([a2, b2], time.advance);
    expect(a2.state().phase).toBe('playing');
    await playOut(a2, b2);

    // The gap flagged: game 2's "before" must be game 1's persisted "after", not a fresh 1500.
    expect(a2.state().verdict!.rating!.before).toBe(afterGame1);
    expect(ratings.get('user-a')!.games).toBe(2);
  }, 120_000);
});

// --- Bot fallback ---

async function bankOneGame(seed: string, startLevel: number, script?: (t: number) => number) {
  const game = createNesGame({ seed, startLevel, capLevel: 49 });
  const inputs: number[] = [];
  while (!game.state().gameOver && inputs.length < 500_000) {
    const buttons = script ? script(inputs.length) : 0;
    game.advanceFrame(buttons);
    inputs.push(buttons & 0xff);
  }
  const final = game.state();
  return {
    id: 'bot-game-1',
    personaKey: 'onyx',
    seed,
    startLevel,
    inputsGz: await gzipInputs(Uint8Array.from(inputs)),
    score: final.score,
    lines: final.lines,
    level: final.level,
    endReason: 'topout' as const,
    modelVersion: 5,
    createdAt: '2026-07-05T00:00:00Z',
  };
}

describe('playing a bot you picked', () => {
  const bot = (key: string, rating: number) => ({
    key,
    name: key,
    rating,
    deviation: 75,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 5,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  });

  async function setup(isAnonymous: boolean) {
    const hub = createHub();
    const fake = createFakeDb();
    const games = [
      { ...(await bankOneGame('CAFE01', 18)), id: 'g1', personaKey: 'strong' },
      { ...(await bankOneGame('BEEF02', 18)), id: 'g2', personaKey: 'strong' },
    ];
    const joinQueue = vi.fn(hub.realtime.joinQueue);
    const time = manualTime();
    let n = 0;
    const session = createDuelSession({
      db: {
        ...fake.db,
        // The weak one is closer to a new player's rating, so ranked would pick it.
        listBotPersonas: async () => [bot('close', 1500), bot('strong', 2800)],
        listBotGameMeta: async (key, level) =>
          games.filter((g) => g.personaKey === key && g.startLevel === level),
        getBotGame: async (id) => games.find((g) => g.id === id) ?? null,
      },
      realtime: { ...hub.realtime, joinQueue },
      userId: 'user-a',
      username: 'user-a',
      isAnonymous,
      uuid: () => `id-${n++}`,
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    return { ...fake, joinQueue, time, session };
  }

  async function playOutBot(session: DuelSession, advance: (ms: number) => Promise<void>) {
    const done = () =>
      session.state().phase === 'error' ||
      (session.state().set ? session.state().set!.decided : session.state().verdict !== null);
    for (let block = 0; block < 1500 && !done(); block++) {
      if (session.state().phase === 'intermission') await readyUp([session], advance);
      for (let frame = 0; frame < 500; frame++) {
        session.tick((block * 500 + frame) % 7 === 0 ? 0 : BUTTON.DOWN);
      }
      await advance(1_000);
      await flush();
    }
  }

  it('plays that bot right away, saves the set, and never touches a rating', async () => {
    const { session, time, joinQueue, matches, results, sets, ratings } = await setup(false);
    await session.playBot(18, { botKey: 'strong', format: 'bo3' });
    expect(session.state().phase).toBe('starting');
    expect(session.state().opponent?.username).toBe('strong');
    expect(joinQueue).not.toHaveBeenCalled();

    await readyUp([session], time.advance);
    await playOutBot(session, time.advance);
    expect(session.state().set).toMatchObject({ decided: true, myWins: 2 });
    expect(session.state().verdict).toMatchObject({ rating: null, ratingPending: false });

    expect([...matches.values()].map((m) => m.rated)).toEqual([false, false]);
    expect(results.size).toBe(2);
    expect([...sets.values()][0].status).toBe('complete');
    expect(ratings.has('user-a')).toBe(false);
  }, 120_000);

  it('lets a guest play, and saves nothing', async () => {
    const { session, time, matches, results, sets } = await setup(true);
    await session.playBot(18, { botKey: 'strong' });
    await readyUp([session], time.advance);
    await playOutBot(session, time.advance);
    expect(session.state().verdict?.outcome).toBe('win');
    expect(matches.size + results.size + sets.size).toBe(0);
  }, 60_000);

  it('says so when the bot has no game at that level', async () => {
    const { session } = await setup(false);
    await session.playBot(18, { botKey: 'close' });
    expect(session.state().phase).toBe('error');
  });

  it('stays closed when they leave while it loads', async () => {
    const { session, matches } = await setup(false);
    const starting = session.playBot(18, { botKey: 'strong' });
    await session.leave();
    await starting;
    expect(session.state().phase).toBe('idle');
    expect(matches.size).toBe(0);
  });
});

describe('bot fallback', () => {
  it('serves a banked bot after the wait, plays it, rates vs the persona, persists bot columns', async () => {
    const { realtime } = createHub();
    const { db, matches, results, ratings } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18);
    const persona = {
      key: 'onyx',
      name: 'Onyx',
      rating: 1600,
      deviation: 75,
      volatility: 0.06,
      homeLevels: [18, 19],
      modelVersion: 5,
      country: null,
      avatarPiece: null,
      avatarRotation: null,
      avatarLevel: null,
      anchorRating: null,
    };
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [persona];
      },
      async listBotGameMeta(key, level) {
        return key === 'onyx' && level === 18 ? [banked] : [];
      },
      async getBotGame(id) {
        return id === banked.id ? banked : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-bot',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18);
    await flush();
    expect(session.state().phase).toBe('queued');

    await time.advance(BOT_FALLBACK_MS - 3000);
    expect(session.state().phase).toBe('queued');
    await time.advance(5000);
    expect(session.state().phase).toBe('starting');
    expect(session.state().awaitingReady).toBe(true);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');
    expect(session.state().oppIsBot).toBe(true);
    expect(session.state().opponent?.username).toBe('Onyx');
    expect(session.state().match?.seed).toBe('CAFE01');

    // Play my side out (soft-dropping beats a gravity-only bot).
    for (let block = 0; block < 400; block++) {
      if (['complete', 'error'].includes(session.state().phase)) break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        session.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      }
      await flush();
    }

    const verdict = session.state().verdict!;
    expect(verdict).toBeDefined();
    expect(verdict.opponentScore).toBe(banked.score);
    const expected =
      verdict.myScore > banked.score ? 'win' : verdict.myScore < banked.score ? 'loss' : 'draw';
    expect(verdict.outcome).toBe(expected);

    const match = matches.get('match-bot')!;
    expect(match.botKey).toBe('onyx');
    expect(match.botGameId).toBe(banked.id);
    expect(match.botScore).toBe(banked.score);
    expect(results.get('match-bot:user-a')).toBeDefined();
    expect(results.get(`match-bot:${match.playerB}`)).toBeUndefined();

    expect(ratings.get('user-a')?.games).toBe(1);
    expect(verdict.rating).not.toBeNull();
  }, 60_000);

  it('never serves a bot seed the player played before, even one older than the last 20', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    const old = await bankOneGame('CAFE01', 18);
    const fresh = { ...(await bankOneGame('BEEF02', 18)), id: 'fresh-game' };
    const persona = {
      key: 'onyx',
      name: 'Onyx',
      rating: 1500,
      deviation: 75,
      volatility: 0.06,
      homeLevels: [18],
      modelVersion: 5,
      country: null,
      avatarPiece: null,
      avatarRotation: null,
      avatarLevel: null,
      anchorRating: null,
    };
    const history = [
      ...Array.from({ length: 24 }, (_, i) => `A0000${(i % 10).toString()}`),
      'CAFE01',
    ];
    const bankDb: DuelDb = {
      ...db,
      async getRecentDuelSeeds(_userId, limit = 20) {
        return history.slice(0, limit);
      },
      async listBotPersonas() {
        return [persona];
      },
      async listBotGameMeta(key, level) {
        return key === 'onyx' && level === 18 ? [old, fresh] : [];
      },
      async getBotGame(id) {
        return id === old.id ? old : id === fresh.id ? fresh : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-bot',
      random: () => 0,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 2000);
    expect(session.state().match?.seed).toBe('BEEF02');
  }, 60_000);

  it('the bot board keeps playing through the verdict to its own end (no freeze at complete)', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    // The bot's game is longer, so the result comes in while it's still playing.
    const banked = await bankOneGame('CAFE01', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [banked];
      },
      async getBotGame() {
        return banked;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-clinch',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');

    let sawGatedVerdict = false;
    for (let t = 0; t < 20_000; t++) {
      const s = session.state();
      if (s.verdict && s.opp?.gameOver) break;
      if (s.verdict && !s.opp?.gameOver) {
        sawGatedVerdict = true;
        expect(s.revealReady).toBe(false);
      }
      session.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      if (t % 50 === 0) await flush();
    }

    const s = session.state();
    expect(s.verdict?.outcome).toBe('win');
    expect(s.verdict?.opponentScore).toBe(banked.score);
    expect(s.phase).toBe('complete');
    expect(s.opp?.gameOver).toBe(true);
    expect(sawGatedVerdict).toBe(true);
    expect(s.revealReady).toBe(true);
    await session.leave();
  }, 120_000);

  it('the reveal failsafe unlocks a verdict whose board never finishes', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [banked];
      },
      async getBotGame() {
        return banked;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-failsafe',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');

    for (let t = 0; t < 20_000 && !session.state().verdict; t++) {
      session.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      if (t % 50 === 0) await flush();
    }
    await flush();
    expect(session.state().verdict).not.toBeNull();
    expect(session.state().revealReady).toBe(false);

    await time.advance(REVEAL_FAILSAFE_MS);
    expect(session.state().revealReady).toBe(true);
    await session.leave();
  }, 120_000);

  it('walks a console player through seed entry and GO before a bot match starts', async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();
    const banked = await bankOneGame('CAFE81', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [banked];
      },
      async getBotGame() {
        return banked;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      source: 'capture',
      uuid: () => 'match-bot-capture',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);

    // The match exists, but play holds for the console player's seed entry.
    expect(matches.get('match-bot-capture')).toBeDefined();
    expect(session.state().phase).toBe('starting');
    expect(session.state().oppIsBot).toBe(true);
    expect(session.state().myCapture?.awaitingReady).toBe(true);
    expect(session.state().me).toBeNull();

    // Confirming readiness arms the GO countdown; play begins only at GO.
    session.confirmReady();
    expect(session.state().goAt).not.toBeNull();
    expect(session.state().phase).toBe('starting');
    await time.advance(4000);
    session.observe({ readable: false, board: null, next: null, score: null, lines: null });
    expect(session.state().phase).toBe('playing');
    expect(session.state().me).toBeNull();
    expect(session.state().opp).not.toBeNull();
    await session.leave();
  }, 60_000);

  it('never serves a console player a recording on a v4/v5-divergent seed', async () => {
    const { realtime } = createHub();
    const { db, matches } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [banked];
      },
      async getBotGame() {
        return banked;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      source: 'capture',
      uuid: () => 'match-bot-divergent',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);

    // The only banked game is divergent, so no bot match starts at all.
    expect(matches.get('match-bot-divergent')).toBeUndefined();
    expect(session.state().phase).toBe('queued');
    await session.leave();
  }, 60_000);

  it('never serves a bot when the player queued humans-only', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [banked];
      },
      async getBotGame() {
        return banked;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-bot',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });
    await session.join(18, { allowBots: false });
    await flush();
    await time.advance(BOT_FALLBACK_MS * 4);
    expect(session.state().phase).toBe('queued');
    await session.leave();
  }, 60_000);
});

// --- Best-of-N sets ---

describe('best-of-N sets', () => {
  function makeSetSession(
    userId: string,
    db: DuelDb,
    realtime: DuelRealtime,
    prefix: string,
  ): DuelSession {
    let n = 0;
    return createDuelSession({
      db,
      realtime,
      userId,
      username: userId,
      uuid: () => `${prefix}-${n++}`,
      random: Math.random,
      now: () => clock.t,
      timers: inertTimers,
    });
  }

  /** True once the current game of a set has settled (intermission, or a decided set). */
  function gameSettled(s: DuelSession): boolean {
    const st = s.state();
    if (st.phase === 'error') return true;
    if (st.phase === 'intermission') return true;
    if (st.phase === 'complete') return st.set?.decided ?? true;
    return false;
  }

  async function playGameOfSet(a: DuelSession, b: DuelSession): Promise<void> {
    for (let block = 0; block < 400; block++) {
      if (gameSettled(a) && gameSettled(b)) return;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
        b.tick(t % 7 === 0 ? 0 : t % 31 === 0 ? BUTTON.A : BUTTON.DOWN);
      }
      clock.t += 1_000;
      await flush();
    }
    throw new Error(`set game never settled: a=${a.state().phase} b=${b.state().phase}`);
  }

  it('plays a full Bo3 to first-to-two, rating each game and tracking the set', async () => {
    const { realtime } = createHub();
    const { db, sets, ratings, matches } = createFakeDb();
    const a = makeSetSession('user-a', db, realtime, 'a');
    const b = makeSetSession('user-b', db, realtime, 'b');

    await a.join(18, { format: 'bo3' });
    await b.join(18, { format: 'bo3' });
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    expect(a.state().set?.format).toBe('bo3');
    expect(a.state().set?.target).toBe(2);
    expect(b.state().set?.format).toBe('bo3');

    const setRow = [...sets.values()][0];
    expect(setRow).toBeDefined();
    expect(setRow.format).toBe('bo3');
    expect(setRow.status).toBe('live');
    expect(a.state().match?.setId).toBe(setRow.id);
    expect(b.state().match?.setId).toBe(setRow.id);

    let games = 0;
    for (;;) {
      await playGameOfSet(a, b);
      games++;
      const sa = a.state();
      const sb = b.state();
      expect(sa.set!.myWins).toBe(sb.set!.oppWins);
      expect(sa.set!.oppWins).toBe(sb.set!.myWins);
      if (sa.set!.decided) break;
      expect(sa.phase).toBe('intermission');
      expect(sb.phase).toBe('intermission');
      await readyUp([a, b]);
      expect(a.state().phase).toBe('playing');
      expect(a.state().set!.gameNumber).toBe(games + 1);
      expect(a.state().match?.seed).toBe(b.state().match?.seed);
      if (games > 5) throw new Error('set never decided');
    }

    const sa = a.state();
    // First to two: the winner has exactly 2, the loser fewer.
    expect(Math.max(sa.set!.myWins, sa.set!.oppWins)).toBe(2);
    expect(Math.min(sa.set!.myWins, sa.set!.oppWins)).toBeLessThan(2);

    // The set row closed 'complete' with the final standing.
    const finalSet = [...sets.values()][0];
    expect(finalSet.status).toBe('complete');
    expect(Math.max(finalSet.aWins, finalSet.bWins)).toBe(2);

    // Rating moved per game: as many pool games as games played, on both sides.
    expect(ratings.get('user-a')!.games).toBe(games);
    expect(ratings.get('user-b')!.games).toBe(games);

    // Every game persisted under the set, numbered 1..games with distinct seeds.
    const setGames = [...matches.values()].filter((m) => m.setId === finalSet.id);
    expect(setGames.length).toBe(games);
    expect(new Set(setGames.map((m) => m.gameNumber)).size).toBe(games);
    expect(new Set(setGames.map((m) => m.seed)).size).toBe(games);
  }, 120_000);

  it('a friendly challenge plays a full Bo5 set, unrated end to end', async () => {
    const { realtime } = createHub();
    const { db, sets, ratings, matches } = createFakeDb();
    const a = makeSetSession('user-a', db, realtime, 'a');
    const b = makeSetSession('user-b', db, realtime, 'b');

    await a.joinChallenge('tok-bo5', 18, { format: 'bo5' });
    await b.joinChallenge('tok-bo5', 18, { format: 'bo5' });
    await flush();
    await readyUp([a, b]);
    expect(a.state().phase).toBe('playing');
    expect(a.state().set?.format).toBe('bo5');
    expect(a.state().set?.target).toBe(3);
    expect(a.state().match?.rated).toBe(false);
    const setRow = [...sets.values()][0];
    expect(setRow).toBeDefined();
    expect(setRow.format).toBe('bo5');

    let games = 0;
    for (;;) {
      await playGameOfSet(a, b);
      games++;
      if (a.state().set!.decided) break;
      expect(a.state().phase).toBe('intermission');
      await readyUp([a, b]);
      if (games > 8) throw new Error('set never decided');
    }

    const sa = a.state();
    expect(Math.max(sa.set!.myWins, sa.set!.oppWins)).toBe(3);
    const finalSet = [...sets.values()][0];
    expect(finalSet.status).toBe('complete');
    expect(Math.max(finalSet.aWins, finalSet.bWins)).toBe(3);
    expect(ratings.size).toBe(0);
    const setGames = [...matches.values()].filter((m) => m.setId === finalSet.id);
    expect(setGames.length).toBe(games);
    expect(setGames.every((m) => !m.rated)).toBe(true);
  }, 240_000);

  it("game 2 of a set rates from game 1's persisted rating, not a fresh 1500", async () => {
    const { realtime } = createHub();
    const { db, ratings } = createFakeDb();
    const a = makeSetSession('user-a', db, realtime, 'a');
    const b = makeSetSession('user-b', db, realtime, 'b');
    await a.join(18, { format: 'bo3' });
    await b.join(18, { format: 'bo3' });
    await flush();
    await readyUp([a, b]);

    await playGameOfSet(a, b);
    expect(a.state().verdict!.rating!.before).toBe(1500);
    const afterGame1 = ratings.get('user-a')!.rating;
    expect(a.state().set!.decided).toBe(false);
    await readyUp([a, b]);
    await playGameOfSet(a, b);

    // The set's game 2 begins from game 1's persisted rating, per-game independent.
    expect(a.state().verdict!.rating!.before).toBe(afterGame1);
    expect(ratings.get('user-a')!.games).toBe(2);
  }, 120_000);

  it('a failed verification voids the whole set on the honest side', async () => {
    const { realtime } = createHub();
    const { db, sets } = createFakeDb();
    const a = makeSetSession('user-a', db, realtime, 'a');
    // The cheat inflates its score claim, exactly as the Bo1 void test does.
    let n = 0;
    const bInner = createDuelSession({
      db: {
        ...db,
        async insertDuelResult(result) {
          await db.insertDuelResult({ ...result, score: result.score + 999_999 });
        },
      },
      realtime: {
        joinQueue: (level) => realtime.joinQueue(level),
        joinChallenge: (token) => realtime.joinChallenge(token),
        joinLive: () => realtime.joinLive(),
        joinSite: () => realtime.joinSite(),
        joinMatch: (matchId) => {
          const channel = realtime.joinMatch(matchId);
          return {
            track: (t) => channel.track(t),
            onSync: (cb) => channel.onSync(cb),
            onMessage: (cb) => channel.onMessage(cb),
            leave: () => channel.leave(),
            send: (message: DuelMessage) =>
              channel.send(
                message.kind === 'finished'
                  ? { ...message, score: message.score + 999_999 }
                  : message,
              ),
          } satisfies DuelChannel;
        },
      },
      userId: 'user-b',
      username: 'user-b',
      uuid: () => `b-${n++}`,
      random: Math.random,
      now: () => clock.t,
      timers: inertTimers,
    });

    await a.join(18, { format: 'bo3' });
    await bInner.join(18, { format: 'bo3' });
    await flush();
    await readyUp([a, bInner]);
    expect(a.state().set?.format).toBe('bo3');

    await playGameOfSet(a, bInner);

    expect(a.state().verdict!.outcome).toBe('void');
    expect(a.state().set!.decided).toBe(true);
    expect(a.state().set!.awaitingNextGame).toBe(false);
    expect(a.state().set!.myWins).toBe(0);
    expect(a.state().set!.oppWins).toBe(0);
    expect([...sets.values()][0]).toBeDefined();
  }, 120_000);

  it('the bot fallback plays a full Bo3, a fresh banked game each round', async () => {
    const { realtime } = createHub();
    const { db, sets, matches, ratings } = createFakeDb();
    const g1 = await bankOneGame('CAFE01', 18);
    const g2 = { ...(await bankOneGame('BEEF02', 18)), id: 'bot-game-2', seed: 'BEEF02' };
    const persona = {
      key: 'onyx',
      name: 'Onyx',
      rating: 1600,
      deviation: 75,
      volatility: 0.06,
      homeLevels: [18, 19],
      modelVersion: 5,
      country: null,
      avatarPiece: null,
      avatarRotation: null,
      avatarLevel: null,
      anchorRating: null,
    };
    let un = 0;
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [persona];
      },
      async listBotGameMeta(key, level) {
        return key === 'onyx' && level === 18 ? [g1, g2] : [];
      },
      async getBotGame(id) {
        return id === g1.id ? g1 : id === g2.id ? g2 : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => `bot-${un++}`,
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18, { format: 'bo3' });
    await flush();
    await time.advance(BOT_FALLBACK_MS + 100);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');
    expect(session.state().set?.format).toBe('bo3');
    expect(session.state().oppIsBot).toBe(true);

    let games = 0;
    for (;;) {
      // Soft-drop out my side; a gravity-only bot loses every game.
      for (let block = 0; block < 400; block++) {
        if (
          session.state().phase === 'intermission' ||
          session.state().set?.decided ||
          session.state().phase === 'error'
        )
          break;
        for (let frame = 0; frame < 500; frame++) {
          session.tick((block * 500 + frame) % 7 === 0 ? 0 : BUTTON.DOWN);
        }
        await time.advance(1_000);
        await flush();
      }
      games++;
      if (session.state().set?.decided) break;
      expect(session.state().phase).toBe('intermission');
      await readyUp([session], time.advance);
      expect(session.state().phase).toBe('playing');
      if (games > 5) throw new Error('bot set never decided');
    }

    // The human soft-drops past a gravity-only bot every game, so it is 2-0.
    expect(session.state().set!.decided).toBe(true);
    expect(session.state().set!.myWins).toBe(2);
    const setRow = [...sets.values()][0];
    expect(setRow.status).toBe('complete');
    const setGames = [...matches.values()].filter((m) => m.setId === setRow.id);
    expect(setGames.length).toBe(games);
    expect(setGames.every((m) => m.botKey === 'onyx')).toBe(true);
    expect(ratings.get('user-a')!.games).toBe(games);
    await session.leave();
  }, 120_000);

  it('a console side of a bot Bo3 re-enters seed entry for every game', async () => {
    const { realtime } = createHub();
    const { db } = createFakeDb();
    // Two v4-safe banked games; game 2 must land on whichever seed game 1 did not use.
    const g1 = await bankOneGame('CAFE81', 18);
    const seedB = ['CAFE82', 'CAFE83', 'CAFE84'].find((s) => isV4SafeSeed(s))!;
    const g2 = { ...(await bankOneGame(seedB, 18)), id: 'bot-game-2', seed: seedB };
    let un = 0;
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [
          {
            key: 'onyx',
            name: 'Onyx',
            rating: 1600,
            deviation: 75,
            volatility: 0.06,
            homeLevels: [18, 19],
            modelVersion: 5,
            country: null,
            avatarPiece: null,
            avatarRotation: null,
            avatarLevel: null,
            anchorRating: null,
          },
        ];
      },
      async listBotGameMeta() {
        return [g1, g2];
      },
      async getBotGame(id) {
        return id === g1.id ? g1 : id === g2.id ? g2 : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime,
      userId: 'user-a',
      username: 'user-a',
      source: 'capture',
      uuid: () => `bot-cap-${un++}`,
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18, { format: 'bo3' });
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);

    // Game 1 holds for seed entry, as always; confirming arms the GO.
    expect(session.state().myCapture?.awaitingReady).toBe(true);
    const seed1 = session.state().match!.seed;
    session.confirmReady();
    expect(session.state().goAt).not.toBeNull();
    await time.advance(4000);

    const fresh = { readable: true, board: new Uint8Array(200), next: null, score: 0, lines: 0 };
    for (let i = 0; i < 8; i++) {
      await time.advance(70);
      session.observe(fresh);
    }
    session.declareGameOver();
    await flush();
    // 0 vs the gravity-only bot's 0 is a draw, which replays for no set point.
    expect(session.state().verdict?.outcome).toBe('draw');
    expect(session.state().set?.myWins).toBe(0);
    expect(session.state().set?.oppWins).toBe(0);

    session.skipReveal();
    session.observe(fresh);
    await time.advance(INTERMISSION_HOLD_MS + 100);
    session.observe(fresh);
    expect(session.state().phase).toBe('intermission');

    // The console needs the new seed, so there's no countdown yet.
    session.confirmReady();
    await flush();
    expect(session.state().phase).toBe('starting');
    expect(session.state().goAt).toBeNull();
    expect(session.state().myCapture?.awaitingReady).toBe(true);
    expect(session.state().match?.seed).not.toBe(seed1);
    expect(session.state().set?.gameNumber).toBe(2);

    // Their confirm arms the countdown, exactly like game 1.
    session.confirmReady();
    expect(session.state().goAt).not.toBeNull();
    await session.leave();
  }, 120_000);
});

// --- Bot matches on the watch tab ---

const WATCH_PERSONA = {
  key: 'onyx',
  name: 'Onyx',
  rating: 1600,
  deviation: 75,
  volatility: 0.06,
  homeLevels: [18, 19],
  modelVersion: 5,
  country: null,
  avatarPiece: null,
  avatarRotation: null,
  avatarLevel: null,
  anchorRating: null,
};

function sweepWithPushdown(t: number): number {
  if (t >= 60 && t < 120) return BUTTON.DOWN;
  return Math.floor(t / 40) % 2 ? BUTTON.RIGHT : BUTTON.LEFT;
}

describe('bot matches on the watch tab', () => {
  it('advertises the bot match, streams the human board only while watched, and a spectator reconstructs both boards', async () => {
    const hub = createDuelTestHub();
    const { db, spectateDb } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [WATCH_PERSONA];
      },
      async listBotGameMeta(key, level) {
        return key === 'onyx' && level === 18 ? [banked] : [];
      },
      async getBotGame(id) {
        return id === banked.id ? banked : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime: hub.realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-bot',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    let ads: PresencePayload[] = [];
    hub.realtime.joinLive().onSync((p) => {
      ads = p;
    });
    const ear = hub.puppet('match:match-bot');
    const heard: DuelMessage[] = [];
    ear.onMessage((m) => heard.push(m));

    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');

    // The ad is up, bot side flagged and named after the persona.
    const ad = ads.filter(isLiveMatchEntry).find((e) => e.matchId === 'match-bot');
    expect(ad).toBeDefined();
    expect(ad!.rated).toBe(true);
    expect(ad!.sides[0]).toMatchObject({ userId: 'user-a', isBot: false });
    expect(ad!.sides[1]).toMatchObject({ handle: 'Onyx', isBot: true });

    for (let t = 0; t < 300; t++) session.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
    await flush();
    expect(heard.length).toBe(0);

    const spectator = createSpectateSession({
      db: spectateDb,
      realtime: hub.realtime,
      matchId: 'match-bot',
      selfId: 'watcher-1',
      bank: bankDb,
    });
    await spectator.start();
    await flush();

    for (let block = 0; block < 400; block++) {
      const done = ['complete', 'error'].includes(session.state().phase);
      if (done && spectator.state().phase === 'ended') break;
      for (let frame = 0; frame < 500; frame++) {
        const t = 300 + block * 500 + frame;
        session.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
        spectator.tick();
      }
      await flush();
    }
    for (let i = 0; i < 20_000 && spectator.state().phase !== 'ended'; i++) spectator.tick();

    expect(heard.some((m) => m.kind === 'frames' || m.kind === 'sync')).toBe(true);

    const s = spectator.state();
    expect(s.phase).toBe('ended');
    expect(s.a).toMatchObject({ userId: 'user-a', isBot: false });
    expect(s.b).toMatchObject({ username: 'Onyx', isBot: true });
    expect(s.a!.snapshot!.score).toBe(session.state().verdict!.myScore);
    expect(s.b!.snapshot!.gameOver).toBe(true);
    expect(s.b!.snapshot!.score).toBe(banked.score);
    await spectator.leave();
    await session.leave();
  }, 60_000);

  it('shows the clinch the player sees: once the human is done and passed, the bot freezes and gravity tops it out', async () => {
    const hub = createDuelTestHub();
    const { db, results, spectateDb } = createFakeDb();
    const banked = await bankOneGame('CAFE01', 18, sweepWithPushdown);
    const bankDb: DuelDb = {
      ...db,
      async listBotPersonas() {
        return [WATCH_PERSONA];
      },
      async listBotGameMeta(key, level) {
        return key === 'onyx' && level === 18 ? [banked] : [];
      },
      async getBotGame(id) {
        return id === banked.id ? banked : null;
      },
    };
    const time = manualTime();
    const session = createDuelSession({
      db: bankDb,
      realtime: hub.realtime,
      userId: 'user-a',
      username: 'user-a',
      uuid: () => 'match-bot',
      random: Math.random,
      now: time.now,
      timers: time.timers,
    });

    await session.join(18);
    await flush();
    await time.advance(BOT_FALLBACK_MS + 3000);
    await readyUp([session], time.advance);
    expect(session.state().phase).toBe('playing');

    // Watching from the very first chunk: the spectator joins before play.
    const spectator = createSpectateSession({
      db: spectateDb,
      realtime: hub.realtime,
      matchId: 'match-bot',
      selfId: 'watcher-1',
      bank: bankDb,
    });
    await spectator.start();
    await flush();

    for (let block = 0; block < 400; block++) {
      if (['complete', 'error'].includes(session.state().phase)) break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        session.tick(t % 2 ? BUTTON.DOWN : 0);
        spectator.tick();
      }
      await flush();
    }
    for (let i = 0; i < 30_000 && spectator.state().phase !== 'ended'; i++) spectator.tick();

    const humanLog = decodeInputs(results.get('match-bot:user-a')!.inputs);
    const botLog = await gunzipInputs(banked.inputsGz);
    expect(session.state().verdict!.myScore).toBe(0);
    expect(botLog.length).toBeGreaterThan(humanLog.length);

    const expected = createNesGame({ seed: banked.seed, startLevel: 18, capLevel: 49 });
    for (let i = 0; i < humanLog.length; i++) expected.advanceFrame(botLog[i]);
    expect(expected.state().score).toBeGreaterThan(0); // passed the human: clinch must fire
    while (!expected.state().gameOver) expected.advanceFrame(0);

    const s = spectator.state();
    expect(s.phase).toBe('ended');
    expect(s.b!.snapshot!.gameOver).toBe(true);
    expect(s.b!.snapshot!.score).toBe(expected.state().score);
    expect(s.b!.snapshot!.board).toEqual(expected.state().board);

    const fullReplay = createNesGame({ seed: banked.seed, startLevel: 18, capLevel: 49 });
    for (let i = 0; i < botLog.length; i++) fullReplay.advanceFrame(botLog[i]);
    while (!fullReplay.state().gameOver) fullReplay.advanceFrame(0);
    expect(s.b!.snapshot!.board).not.toEqual(fullReplay.state().board);
    await spectator.leave();
    await session.leave();
  }, 60_000);
});
