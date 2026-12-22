/** Checks the symmetric-deterministic pairing rule. */

import { describe, expect, it } from 'vitest';

import { isV4SafeSeed } from '@trainer/game';

import {
  bandWidth,
  buildProposal,
  DUEL_BAND_START,
  duelWinner,
  pairingRole,
  pickPair,
  pickSeed,
  type QueueTicket,
} from './duel-protocol.js';

const ticket = (userId: string, joinedAt: number, rating = 1500): QueueTicket => ({
  userId,
  handle: userId,
  glicko: { rating, deviation: 350, volatility: 0.06 },
  joinedAt,
  recentSeeds: [],
});

/** All same-rating tickets pair instantly, so "now" can equal the join time. */
const NOW = 1000;

describe('pickPair / pairingRole', () => {
  it('pairs the two longest-waiting in-band players regardless of list order', () => {
    const a = ticket('user-a', 100);
    const b = ticket('user-b', 200);
    const c = ticket('user-c', 300);
    const pair = pickPair([c, b, a], NOW)!;
    expect(pair.map((t) => t.userId).sort()).toEqual(['user-a', 'user-b']);
    expect(pickPair([a], NOW)).toBeNull();
    expect(pickPair([], NOW)).toBeNull();
  });

  it('both sides of the pair agree on who initiates; bystanders stay idle', () => {
    const tickets = [ticket('user-c', 300), ticket('user-b', 200), ticket('user-a', 100)];
    expect(pairingRole('user-a', tickets, NOW)).toBe('initiate');
    expect(pairingRole('user-b', tickets, NOW)).toBe('await');
    expect(pairingRole('user-c', tickets, NOW)).toBe('idle');
    expect(pairingRole('user-a', [ticket('user-a', 100)], NOW)).toBe('idle');
  });

  it('breaks join-time ties by userId, still symmetrically', () => {
    const tickets = [ticket('user-b', 100), ticket('user-a', 100)];
    expect(pairingRole('user-a', tickets, NOW)).toBe('initiate');
    expect(pairingRole('user-b', tickets, NOW)).toBe('await');
  });

  it('holds a fresh far-rating pair apart, then pairs them as the bands widen', () => {
    // 800 apart: outside both fresh +-200 bands, inside both after 15s.
    const a = ticket('user-a', 0, 1500);
    const b = ticket('user-b', 0, 2300);
    expect(pickPair([a, b], 1000)).toBeNull();
    expect(pickPair([a, b], 16_000)).not.toBeNull();
  });

  it('skips an out-of-band longest waiter in favour of an in-band pair', () => {
    const far = ticket('user-far', 0, 2790);
    const a = ticket('user-a', 5_000, 1500);
    const b = ticket('user-b', 6_000, 1520);
    const pair = pickPair([far, a, b], 7_000)!;
    expect(pair.map((t) => t.userId).sort()).toEqual(['user-a', 'user-b']);
  });

  it('the gap must sit inside BOTH bands: a veteran cannot drag in a newcomer', () => {
    // The veteran's band spans 800 after 15s, but the newcomer's is still 200.
    const veteran = ticket('user-v', 0, 2300);
    const fresh = ticket('user-f', 14_000, 1500);
    expect(pickPair([veteran, fresh], 15_000)).toBeNull();
  });

  it('bandWidth starts at DUEL_BAND_START and widens with wait', () => {
    expect(bandWidth(0)).toBe(DUEL_BAND_START);
    expect(bandWidth(10_000)).toBeGreaterThan(DUEL_BAND_START);
  });
});

describe('format-compatible pairing', () => {
  const fmtTicket = (userId: string, format: QueueTicket['format']): QueueTicket => ({
    ...ticket(userId, 100),
    format,
  });

  it('a Bo3 seeker never pairs into a plain Bo1 queue', () => {
    const bo3 = fmtTicket('user-a', 'bo3');
    const bo1 = fmtTicket('user-b', 'bo1');
    expect(pickPair([bo3, bo1], NOW)).toBeNull();
  });

  it('a formatless (pre-Bo3) ticket reads as Bo1, so two of them still pair', () => {
    expect(pickPair([ticket('user-a', 100), ticket('user-b', 100)], NOW)).not.toBeNull();
  });

  it('same format pairs; Any bridges to either side', () => {
    expect(pickPair([fmtTicket('user-a', 'bo3'), fmtTicket('user-b', 'bo3')], NOW)).not.toBeNull();
    expect(pickPair([fmtTicket('user-a', 'any'), fmtTicket('user-b', 'bo3')], NOW)).not.toBeNull();
    expect(pickPair([fmtTicket('user-a', 'any'), fmtTicket('user-b', 'bo1')], NOW)).not.toBeNull();
  });

  it('an invite channel pairs across any rating gap: the bands are queue fairness, not invite law', () => {
    const low = ticket('user-a', 100, 1200);
    const high = ticket('user-b', 100, 1800);
    expect(pickPair([low, high], NOW)).toBeNull();
    expect(pickPair([low, high], NOW, { ignoreBands: true })).not.toBeNull();
  });

  it('the longer friendly formats pair strict same-format too', () => {
    expect(pickPair([fmtTicket('user-a', 'bo5'), fmtTicket('user-b', 'bo5')], NOW)).not.toBeNull();
    expect(pickPair([fmtTicket('user-a', 'bo7'), fmtTicket('user-b', 'bo7')], NOW)).not.toBeNull();
    expect(pickPair([fmtTicket('user-a', 'bo5'), fmtTicket('user-b', 'bo7')], NOW)).toBeNull();
    expect(pickPair([fmtTicket('user-a', 'bo7'), fmtTicket('user-b', 'bo1')], NOW)).toBeNull();
  });

  it('skips an incompatible longest-waiter for a compatible in-band pair', () => {
    const bo1 = { ...fmtTicket('user-x', 'bo1'), joinedAt: 0 };
    const bo3a = { ...fmtTicket('user-a', 'bo3'), joinedAt: 5_000 };
    const bo3b = { ...fmtTicket('user-b', 'bo3'), joinedAt: 6_000 };
    const pair = pickPair([bo1, bo3a, bo3b], 7_000)!;
    expect(pair.map((t) => t.userId).sort()).toEqual(['user-a', 'user-b']);
  });
});

describe('buildProposal carries the agreed format and a set id', () => {
  const fmtTicket = (userId: string, format: 'bo1' | 'bo3' | 'any'): QueueTicket => ({
    ...ticket(userId, 100),
    format,
  });

  it('resolves the format the two choices agree on', () => {
    const p1 = buildProposal(fmtTicket('user-a', 'bo3'), fmtTicket('user-b', 'any'), 18, {
      uuid: () => 'id-1',
      random: Math.random,
    });
    expect(p1.format).toBe('bo3');
    const p2 = buildProposal(fmtTicket('user-a', 'any'), fmtTicket('user-b', 'any'), 18, {
      uuid: () => 'id-1',
      random: Math.random,
    });
    expect(p2.format).toBe('bo1');
    expect(p2.setId).toBe('id-1');
  });

  it('a formatless proposal defaults to Bo1', () => {
    const p = buildProposal(ticket('user-a', 100), ticket('user-b', 200), 18, {
      uuid: () => 'id-1',
      random: Math.random,
    });
    expect(p.format).toBe('bo1');
  });
});

describe('pickSeed', () => {
  it('produces a 6-hex-digit seed outside the avoid window', () => {
    const rolls = [0, 0, 0, 0.5, 0.5, 0.5];
    let i = 0;
    const random = () => rolls[i++ % rolls.length];
    const avoided = pickSeed(new Set(), () => 0);
    const seed = pickSeed(new Set([avoided]), random);
    expect(seed).toMatch(/^[0-9A-F]{6}$/);
    expect(seed).not.toBe(avoided);
  });

  it('never mints a v4/v5-divergent seed: every seed is v4-safe', () => {
    for (let k = 0; k < 500; k++) {
      let s = (k * 2654435761) % 4294967296;
      const random = () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
      };
      const seed = pickSeed(new Set(), random);
      expect(isV4SafeSeed(seed), seed).toBe(true);
    }
  });
});

describe('buildProposal', () => {
  it('assigns the initiator as player A and avoids both seed windows', () => {
    const self = { ...ticket('user-a', 100), recentSeeds: ['AAAAAA'] };
    const opponent = { ...ticket('user-b', 200), recentSeeds: ['BBBBBB'] };
    const proposal = buildProposal(self, opponent, 18, {
      uuid: () => 'match-1',
      random: Math.random,
    });
    expect(proposal.matchId).toBe('match-1');
    expect(proposal.playerA).toBe('user-a');
    expect(proposal.playerB).toBe('user-b');
    expect(proposal.startLevel).toBe(18);
    expect(proposal.handles).toEqual({ a: 'user-a', b: 'user-b' });
    expect(['AAAAAA', 'BBBBBB']).not.toContain(proposal.seed);
  });

  it("carries each side's identity badges so the opponent can render them", () => {
    const self = { ...ticket('user-a', 100), tags: ['developer' as const] };
    const opponent = { ...ticket('user-b', 200), tags: ['ctwc-winner' as const, 'paid' as const] };
    const proposal = buildProposal(self, opponent, 18, {
      uuid: () => 'match-1',
      random: Math.random,
    });
    expect(proposal.tags).toEqual({ a: ['developer'], b: ['ctwc-winner', 'paid'] });
  });

  it('defaults a badgeless ticket to an empty tag set', () => {
    const proposal = buildProposal(ticket('user-a', 100), ticket('user-b', 200), 18, {
      uuid: () => 'match-1',
      random: Math.random,
    });
    expect(proposal.tags).toEqual({ a: [], b: [] });
  });
});

describe('duelWinner', () => {
  it('higher final score wins; equal scores draw (no tiebreakers)', () => {
    const a = { userId: 'a', score: 500_000 };
    const b = { userId: 'b', score: 350_000 };
    expect(duelWinner(a, b)).toBe('a');
    expect(duelWinner(b, a)).toBe('a');
    expect(duelWinner(a, { userId: 'b', score: 500_000 })).toBeNull();
  });
});
