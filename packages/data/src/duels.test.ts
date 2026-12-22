/**
 * Checks duelOutcomeFor, the read-side "when does a duel result stand" rule, directly against
 * hand-built match records.
 */

import { describe, expect, it } from 'vitest';

import { duelOutcomeFor, duelViewerRef } from './duels.js';
import type { DuelMatch, DuelMatchRecord, DuelResult } from './types.js';

const GLICKO = { rating: 1500, deviation: 350, volatility: 0.06 };

function match(overrides: Partial<DuelMatch> = {}): DuelMatch {
  return {
    id: 'm1',
    seed: 'CAFE01',
    startLevel: 18,
    capLevel: 49,
    source: 'clone',
    playerA: 'alice',
    playerB: 'bob',
    ratings: { a: GLICKO, b: GLICKO },
    rated: true,
    region: 'ntsc',
    botKey: null,
    botGameId: null,
    botScore: null,
    setId: null,
    gameNumber: 1,
    createdAt: '2026-07-06T00:00:00Z',
    ...overrides,
  };
}

function result(userId: string, overrides: Partial<DuelResult> = {}): DuelResult {
  return {
    matchId: 'm1',
    userId,
    inputs: 'AAECAw==',
    score: 100_000,
    lines: 40,
    level: 19,
    endReason: 'topout',
    source: 'clone',
    verifiedOpponent: true,
    ratingAfter: 1510,
    createdAt: '2026-07-06T00:05:00Z',
    ...overrides,
  };
}

function record(m: DuelMatch, results: DuelResult[]): DuelMatchRecord {
  return { match: m, results };
}

describe('duelOutcomeFor', () => {
  it('verified pair: higher score wins, equal draws, and the loser mirrors', () => {
    const rec = record(match(), [
      result('alice', { score: 300_000 }),
      result('bob', { score: 200_000 }),
    ]);
    const alice = duelOutcomeFor(rec, 'alice');
    expect(alice.outcome).toBe('win');
    expect(alice.verified).toBe(true);
    expect(alice.replayable).toBe(true);
    expect(alice.opponentId).toBe('bob');
    expect(duelOutcomeFor(rec, 'bob').outcome).toBe('loss');

    const drawn = record(match(), [result('alice'), result('bob')]);
    expect(duelOutcomeFor(drawn, 'alice').outcome).toBe('draw');
  });

  it('pending until both rows exist', () => {
    const rec = record(match(), [result('alice')]);
    // Fresh: still within the hour after the match was created.
    const view = duelOutcomeFor(rec, 'alice', Date.parse('2026-07-06T00:30:00Z'));
    expect(view.outcome).toBe('pending');
    expect(view.replayable).toBe(false);
  });

  it('a pending match aged past an hour reads as a void', () => {
    // A pending never moved a rating, so nothing is unwound.
    const rec = record(match(), [result('alice')]);
    const fresh = duelOutcomeFor(rec, 'alice', Date.parse('2026-07-06T00:59:00Z'));
    expect(fresh.outcome).toBe('pending');
    const stale = duelOutcomeFor(rec, 'alice', Date.parse('2026-07-06T01:30:00Z'));
    expect(stale.outcome).toBe('void');
    const landed = record(match(), [
      result('alice', { score: 300_000 }),
      result('bob', { score: 200_000 }),
    ]);
    expect(duelOutcomeFor(landed, 'alice', Date.parse('2026-07-06T02:00:00Z')).outcome).toBe('win');
  });

  it('void when either verification flag is missing', () => {
    const rec = record(match(), [
      result('alice', { score: 300_000 }),
      result('bob', { score: 200_000, verifiedOpponent: false }),
    ]);
    const view = duelOutcomeFor(rec, 'alice');
    expect(view.outcome).toBe('void');
    expect(view.verified).toBe(false);
    // Both logs exist, so the theater can still replay a void match.
    expect(view.replayable).toBe(true);
  });

  it('a one-sided abandon is a loss for the abandoner and a win for the opponent', () => {
    // Scores are irrelevant: bob abandoned, so bob loses even at a higher score.
    const rec = record(match(), [
      result('alice', { score: 100 }),
      result('bob', { score: 300_000, endReason: 'abandoned' }),
    ]);
    const alice = duelOutcomeFor(rec, 'alice');
    expect(alice.outcome).toBe('win');
    expect(alice.verified).toBe(false);
    expect(alice.replayable).toBe(false);
    expect(duelOutcomeFor(rec, 'bob').outcome).toBe('loss');
  });

  it('the win stands even before the survivor row exists, and in a bot match', () => {
    // Silent drop: only the abandoner's reconciled row exists yet.
    const dropOnly = record(match(), [result('bob', { score: 0, endReason: 'abandoned' })]);
    expect(duelOutcomeFor(dropOnly, 'alice').outcome).toBe('win');
    expect(duelOutcomeFor(dropOnly, 'bob').outcome).toBe('loss');

    // A human abandoning a bot match takes the loss (the persona never re-rates).
    const botMatch = match({
      playerB: 'bot:ghost',
      botKey: 'ghost',
      botGameId: 'g1',
      botScore: 250_000,
    });
    const botAbandon = record(botMatch, [
      result('alice', { score: 999_999, endReason: 'abandoned' }),
    ]);
    expect(duelOutcomeFor(botAbandon, 'alice').outcome).toBe('loss');
  });

  it('both sides abandoned stays a void abandoned trace', () => {
    const rec = record(match(), [
      result('alice', { score: 100, endReason: 'abandoned' }),
      result('bob', { score: 0, endReason: 'abandoned' }),
    ]);
    const view = duelOutcomeFor(rec, 'alice');
    expect(view.outcome).toBe('abandoned');
    expect(view.verified).toBe(false);
    expect(view.replayable).toBe(false);
    expect(duelOutcomeFor(rec, 'bob').outcome).toBe('abandoned');
  });

  it('bot fallback: the outcome stands on the human row versus the banked score', () => {
    const botMatch = match({
      playerB: 'bot:ghost',
      botKey: 'ghost',
      botGameId: 'g1',
      botScore: 250_000,
    });
    expect(
      duelOutcomeFor(record(botMatch, [result('alice', { score: 300_000 })]), 'alice').outcome,
    ).toBe('win');
    expect(
      duelOutcomeFor(record(botMatch, [result('alice', { score: 200_000 })]), 'alice').outcome,
    ).toBe('loss');
    expect(
      duelOutcomeFor(record(botMatch, [result('alice', { score: 250_000 })]), 'alice').outcome,
    ).toBe('draw');

    // Read fresh, within the hour, so it is still pending and not auto-voided.
    const pending = duelOutcomeFor(
      record(botMatch, []),
      'alice',
      Date.parse('2026-07-06T00:30:00Z'),
    );
    expect(pending.outcome).toBe('pending');
    expect(pending.verified).toBe(false);
    expect(pending.replayable).toBe(false);

    // The bot's recording was replay-verified when banked, so a submitted human row alone verifies
    // and replays.
    const stood = duelOutcomeFor(record(botMatch, [result('alice')]), 'alice');
    expect(stood.verified).toBe(true);
    expect(stood.replayable).toBe(true);
  });
});

describe('duelViewerRef', () => {
  it('leaves a participant reading their own row', () => {
    expect(duelViewerRef(match(), 'alice')).toBe('alice');
    expect(duelViewerRef(match(), 'bob')).toBe('bob');
  });

  it('reads a stranger (including an anonymous session) through player A', () => {
    expect(duelViewerRef(match(), 'a-total-stranger')).toBe('alice');
  });

  it('composed with duelOutcomeFor, a stranger sees the real standing instead of always-pending', () => {
    const rec = record(match(), [
      result('alice', { score: 300_000 }),
      result('bob', { score: 200_000 }),
    ]);
    const fresh = Date.parse('2026-07-06T00:30:00Z');
    expect(duelOutcomeFor(rec, 'a-total-stranger', fresh).outcome).toBe('pending');
    expect(duelOutcomeFor(rec, 'a-total-stranger', fresh).replayable).toBe(false);
    const ref = duelViewerRef(match(), 'a-total-stranger');
    const strangerView = duelOutcomeFor(rec, ref, fresh);
    expect(strangerView.outcome).toBe('win');
    expect(strangerView.replayable).toBe(true);
    expect(strangerView).toEqual(duelOutcomeFor(rec, 'alice', fresh));
  });

  it('a still-open match (only one side reported) reads pending for a stranger too, not a guess', () => {
    const rec = record(match(), [result('alice')]);
    const ref = duelViewerRef(match(), 'a-total-stranger');
    const fresh = duelOutcomeFor(rec, ref, Date.parse('2026-07-06T00:30:00Z'));
    expect(fresh.outcome).toBe('pending');
    expect(fresh.replayable).toBe(false);
  });
});
