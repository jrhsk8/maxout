/** Checks duel result/rating write-ordering. */

import { describe, expect, it } from 'vitest';

import { duelOutcomeFor } from '@trainer/data';
import { BUTTON } from '@trainer/game';

import type { FakeChannel } from '../test/duel-hub.js';
import {
  createDuelTestHub,
  createFakeDuelDb,
  createManualClock,
  flush,
  inertTimers,
  makeReadyUp,
  makeSessionFactory,
} from '../test/duel-hub.js';
import type { DuelDb, DuelSession } from './duel-session.js';

const createHub = createDuelTestHub;

const createFakeDb = createFakeDuelDb;

/** The manual wall clock: the Ready-to-GO countdown must jump, not wait. */
const clock = createManualClock();

const makeSession = makeSessionFactory({
  now: () => clock.t,
  random: () => 0.5,
  timers: inertTimers,
});

const readyUpBoth = makeReadyUp((ms) => {
  clock.t += ms;
});
const readyUp = (a: DuelSession, b: DuelSession) => readyUpBoth([a, b]);

describe('duel result-write resilience', () => {
  it('retries a transiently failing own-result insert and records the game', async () => {
    const { realtimeFor } = createHub();
    const base = createFakeDb();
    let failures = 0;
    const db: DuelDb = {
      ...base.db,
      async insertDuelResult(result) {
        if (result.userId === 'user-a' && failures < 2) {
          failures++;
          throw new Error('supabase blip');
        }
        await base.db.insertDuelResult(result);
      },
    };
    const a = makeSession('user-a', db, realtimeFor([]), () => 'match-retry');
    const b = makeSession('user-b', db, realtimeFor([]), () => 'match-nope');
    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp(a, b);
    expect(a.state().phase).toBe('playing');

    for (let block = 0; block < 400; block++) {
      const doneA = ['complete', 'error'].includes(a.state().phase);
      const doneB = ['complete', 'error'].includes(b.state().phase);
      if (doneA && doneB) break;
      for (let frame = 0; frame < 500; frame++) {
        const t = block * 500 + frame;
        a.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
        b.tick(t % 7 === 0 ? 0 : t % 31 === 0 ? BUTTON.A : BUTTON.DOWN);
      }
      await flush();
    }

    expect(failures).toBe(2);
    expect(base.results.get('match-retry:user-a')).toBeDefined();
    expect(a.state().verdict?.recorded).toBe(true);
    expect(base.results.get('match-retry:user-a')!.verifiedOpponent).toBe(true);
  }, 60_000);
});

describe('rating waits for a determinate standing', () => {
  it('does not move the rating when the opponent crashes before verifying back', async () => {
    const { realtimeFor } = createHub();
    const base = createFakeDb();
    const { results, ratings, record } = base;
    // This suite's own db.getDuelMatch is wired to the real row.
    const db: DuelDb = { ...base.db, getDuelMatch: async (id) => record(id) };
    const bChannels: FakeChannel[] = [];
    const a = makeSession('user-a', db, realtimeFor([]), () => 'match-crash');
    const b = makeSession('user-b', db, realtimeFor(bChannels), () => 'match-nope');
    await a.join(18);
    await b.join(18);
    await flush();
    await readyUp(a, b);
    expect(a.state().phase).toBe('playing');

    let bCrashed = false;
    for (let block = 0; block < 400; block++) {
      if (['complete', 'error'].includes(a.state().phase)) break;
      if (!bCrashed && b.state().phase === 'awaiting-opponent') {
        bCrashed = true;
        for (const ch of bChannels) ch.deaf = true;
      }
      for (let frame = 0; frame < 500; frame++) {
        a.tick(0);
        if (!bCrashed) b.tick(BUTTON.DOWN);
      }
      await flush();
    }
    expect(bCrashed).toBe(true);

    const va = a.state().verdict;
    expect(va).not.toBeNull();
    const standing = duelOutcomeFor(record('match-crash')!, 'user-a');
    expect(standing.outcome).toBe('void');

    expect(ratings.get('user-a')).toBeUndefined();
    expect(results.get('match-crash:user-a')?.ratingAfter ?? null).toBeNull();
    expect(va!.rating).toBeNull();
  }, 60_000);
});
