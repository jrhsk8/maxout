/**
 * The client-local phantom exhibition: its cohort grouping and pairing are pure and deterministic,
 * and the session drives two same-seed bot games through the shared playback seam and rolls the
 * followed bot into a fresh opponent when both top out.
 */

import { describe, expect, it } from 'vitest';

import type { BotGameMeta, BotGameRecord, BotPersonaRecord } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import {
  buildCohorts,
  createPhantomSession,
  loadPhantomCohorts,
  type PhantomBankDb,
  pickPair,
  pickPhantomEntry,
  pickPhantomEntryFollowing,
} from './phantom-session.js';

const meta = (
  personaKey: string,
  seed: string,
  id: string,
): Pick<BotGameMeta, 'personaKey' | 'seed' | 'id' | 'startLevel'> => ({
  personaKey,
  seed,
  id,
  startLevel: 18,
});

describe('buildCohorts', () => {
  it('keeps only same-seed groups two tier bots share, dropping others', () => {
    const tier = new Set(['a', 'b', 'c']);
    const cohorts = buildCohorts(tier, [
      meta('a', 'S1', 'a1'),
      meta('b', 'S1', 'b1'),
      meta('c', 'S1', 'c1'),
      meta('a', 'S2', 'a2'), // S2 only has one tier bot -> dropped
      { ...meta('a', 'S3', 'a3'), startLevel: 19 },
      meta('z', 'S1', 'z1'), // not in tier -> ignored
    ]);
    expect([...cohorts.keys()]).toEqual(['S1']);
    expect([...cohorts.get('S1')!.keys()].sort()).toEqual(['a', 'b', 'c']);
    expect(cohorts.get('S1')!.get('a')).toBe('a1');
  });
});

describe('pickPair', () => {
  const cohorts = buildCohorts(new Set(['a', 'b', 'c']), [
    meta('a', 'S1', 'a1'),
    meta('b', 'S1', 'b1'),
    meta('a', 'S2', 'a2'),
    meta('c', 'S2', 'c2'),
  ]);

  it('features the followed bot on side A with a distinct opponent', () => {
    const pick = pickPair(cohorts, 'a', null, () => 0);
    expect(pick).not.toBeNull();
    expect(pick!.a.key).toBe('a');
    expect(pick!.b.key).not.toBe('a');
    expect(cohorts.get(pick!.seed)!.has(pick!.b.key)).toBe(true);
  });

  it('avoids the previous seed when another cohort has the follower', () => {
    // 'a' is on S1 and S2; avoiding S1 must land on S2.
    const pick = pickPair(cohorts, 'a', 'S1', () => 0);
    expect(pick!.seed).toBe('S2');
  });

  it('returns null when no cohort features the followed bot', () => {
    expect(pickPair(cohorts, 'z', null, () => 0)).toBeNull();
  });
});

// --- An in-memory bank of two seeds shared by three high-rated L18 bots. ---

const PERSONAS: BotPersonaRecord[] = [
  {
    key: 'a',
    name: 'Ada',
    rating: 2100,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18, 19],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'b',
    name: 'Bo',
    rating: 2000,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18, 19],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'c',
    name: 'Cy',
    rating: 1900,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 7,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
];

async function shortGame(personaKey: string, seed: string, id: string): Promise<BotGameRecord> {
  return {
    id,
    personaKey,
    seed,
    startLevel: 18,
    inputsGz: await gzipInputs(Uint8Array.from([0, 0, 0, 0])),
    score: 1000,
    lines: 4,
    level: 18,
    endReason: 'topout',
    modelVersion: 7,
    createdAt: '2026-07-09T00:00:00Z',
  };
}

function makeBank(): PhantomBankDb {
  const metasByKey: Record<string, ReturnType<typeof meta>[]> = {
    a: [meta('a', '1A2B3C', 'a-s1'), meta('a', '4D5E6F', 'a-s2')],
    b: [meta('b', '1A2B3C', 'b-s1'), meta('b', '4D5E6F', 'b-s2')],
    c: [meta('c', '1A2B3C', 'c-s1'), meta('c', '4D5E6F', 'c-s2')],
  };
  return {
    listBotPersonas: async () => PERSONAS,
    listBotGameMeta: async (key) => (metasByKey[key] ?? []) as BotGameMeta[],
    getBotGame: async (id) => {
      const [key, s] = id.split('-');
      const seed = s === 's1' ? '1A2B3C' : '4D5E6F';
      return shortGame(key, seed, id);
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createPhantomSession', () => {
  it('runs a same-seed bot-vs-bot exhibition, both sides marked as bots', async () => {
    const session = createPhantomSession({ db: makeBank(), followKey: 'a', random: () => 0 });
    await session.start();
    const s = session.state();
    expect(s.phase).toBe('live');
    expect(s.a?.isBot).toBe(true);
    expect(s.b?.isBot).toBe(true);
    expect(s.a?.username).toBe('Ada');
    expect(s.a?.userId).toBe('a');
    expect(s.b?.userId).not.toBe('a');
    expect(s.seed).toBeTruthy();
    expect(s.startLevel).toBe(18);
    await session.leave();
  });

  it('a decided match holds a win beat, fake-queues, counts down, then rolls fresh', async () => {
    // Random=0 picks the first cohort seed and first opponent.
    const session = createPhantomSession({
      db: makeBank(),
      followKey: 'a',
      random: () => 0,
      winBeatTicks: 3,
      queueTicks: 3,
      countdownTicks: 3,
    });
    await session.start();
    const firstSeed = session.state().seed;
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      session.tick();
      const s = session.state();
      if (seen[seen.length - 1] !== s.phase) seen.push(s.phase);
      if (s.phase === 'queueing') {
        expect(s.seed).toBe(firstSeed);
        expect(s.a?.finished).toBe(true);
        expect(s.a?.snapshot).not.toBeNull();
      }
      if (s.phase === 'countdown') {
        expect(s.countdown).toBeGreaterThanOrEqual(1);
        expect(s.countdown).toBeLessThanOrEqual(3);
        expect(s.seed).not.toBe(firstSeed);
      }
      await flush();
      if (seen.includes('countdown') && s.phase === 'live') break;
    }
    expect(seen).toEqual(expect.arrayContaining(['ended', 'queueing', 'countdown', 'live']));
    const rolled = session.state();
    expect(rolled.phase).toBe('live');
    expect(rolled.countdown).toBeNull();
    expect(rolled.a?.userId).toBe('a');
    expect(rolled.seed).not.toBe(firstSeed);
    await session.leave();
  });

  it('pickPhantomEntry / loadPhantomCohorts surface two distinct cohort bots', async () => {
    const data = await loadPhantomCohorts(makeBank());
    const entry = pickPhantomEntry(data, () => 0);
    expect(entry).not.toBeNull();
    expect(entry!.a.key).not.toBe(entry!.b.key);
    expect(entry!.a.name).toBeTruthy();
  });
});

// Two groups of bots, and each group shares a seed.

const BAND_PERSONAS: BotPersonaRecord[] = [
  {
    key: 'e1',
    name: 'Elite One',
    rating: 2800,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 9,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'e2',
    name: 'Elite Two',
    rating: 2790,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 9,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'ty',
    name: 'TytrisBot',
    rating: 1641,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18, 19],
    modelVersion: 9,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
  {
    key: 'm1',
    name: 'Mid One',
    rating: 1650,
    deviation: 60,
    volatility: 0.06,
    homeLevels: [18],
    modelVersion: 9,
    country: null,
    avatarPiece: null,
    avatarRotation: null,
    avatarLevel: null,
    anchorRating: null,
  },
];

function makeBandBank(): PhantomBankDb {
  const metasByKey: Record<string, ReturnType<typeof meta>[]> = {
    e1: [meta('e1', 'E1E1E1', 'e1-g')],
    e2: [meta('e2', 'E1E1E1', 'e2-g')],
    ty: [meta('ty', 'D1D1D1', 'ty-g')],
    m1: [meta('m1', 'D1D1D1', 'm1-g')],
  };
  return {
    listBotPersonas: async () => BAND_PERSONAS,
    listBotGameMeta: async (key) => (metasByKey[key] ?? []) as BotGameMeta[],
    getBotGame: async (id) =>
      shortGame(id.split('-')[0], id.startsWith('e') ? 'E1E1E1' : 'D1D1D1', id),
  };
}

describe('the anchored phantom tier (always-on channel)', () => {
  it('anchoring picks the bots nearest the anchor rating, not the top of the ladder', async () => {
    const data = await loadPhantomCohorts(makeBandBank(), { tierSize: 2, anchorKey: 'ty' });
    expect([...data.identity.keys()].sort()).toEqual(['m1', 'ty']);
  });

  it('pickPhantomEntryFollowing pins the anchor to side A with a weight-class opponent', async () => {
    const data = await loadPhantomCohorts(makeBandBank(), { tierSize: 2, anchorKey: 'ty' });
    const entry = pickPhantomEntryFollowing(data, 'ty', () => 0);
    expect(entry).not.toBeNull();
    expect(entry!.a).toEqual({ key: 'ty', name: 'TytrisBot' });
    expect(entry!.b.key).toBe('m1');
  });

  it('a session following the anchored bot plays inside its weight class', async () => {
    const session = createPhantomSession({
      db: makeBandBank(),
      followKey: 'ty',
      tierSize: 2,
      random: () => 0,
    });
    await session.start();
    const s = session.state();
    expect(s.phase).toBe('live');
    expect(s.a?.userId).toBe('ty');
    expect(s.b?.userId).toBe('m1'); // never an elite: the tier is anchored
    expect(s.seed).toBe('D1D1D1');
    await session.leave();
  });
});
