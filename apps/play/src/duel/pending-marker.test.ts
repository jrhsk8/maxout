/**
 * Checks the pending-marker policy: the marker tracks a live persisted match, survives a finish
 * whose own result row failed to write, and clears only once the match settled durably.
 */

import { describe, expect, it } from 'vitest';

import type { NesGameSnapshot } from '@trainer/game';

import type { DuelSessionState, DuelVerdict } from './duel-session.js';
import {
  loadPendingMarker,
  type PendingDuelMarker,
  pendingMarkerAction,
  resultRowFromMarker,
} from './pending-marker.js';

function stateWith(over: Partial<DuelSessionState>): DuelSessionState {
  return {
    phase: 'playing',
    startLevel: 18,
    queueSize: 0,
    match: {
      matchId: 'm-1',
      seed: 'AB12CD',
      startLevel: 18,
      playerA: 'me',
      playerB: 'them',
      ratings: {
        a: { rating: 1500, deviation: 350, volatility: 0.06 },
        b: { rating: 1500, deviation: 350, volatility: 0.06 },
      },
      usernames: { a: 'me', b: 'prof' },
      rated: true,
      persisted: true,
      sources: { a: 'clone', b: 'clone' },
    },
    opponent: { userId: 'them', username: 'prof', rating: 1500 },
    me: null,
    opp: null,
    verdict: null,
    revealReady: false,
    error: null,
    mySource: 'clone',
    oppSource: 'clone',
    goAt: null,
    myCapture: null,
    oppCapture: null,
    oppIsBot: false,
    botKey: null,
    savedBotMatch: null,
    ...over,
  } as DuelSessionState;
}

function verdictWith(over: Partial<DuelVerdict>): DuelVerdict {
  return {
    outcome: 'loss',
    voidReason: null,
    myScore: 41_360,
    opponentScore: 60_000,
    myScoreCapped: false,
    rating: null,
    ratingPending: false,
    recorded: true,
    ...over,
  };
}

const me = { score: 41_360, lines: 32, level: 20, endReason: 'topout' } as NesGameSnapshot;

describe('pendingMarkerAction', () => {
  it('tracks a live persisted match with last-seen stats and the rating snapshots', () => {
    const action = pendingMarkerAction(stateWith({}), me, 'me');
    expect(action).toEqual({
      kind: 'write',
      marker: {
        matchId: 'm-1',
        opponentHandle: 'prof',
        startLevel: 18,
        rated: true,
        source: 'clone',
        score: 41_360,
        lines: 32,
        level: 20,
        started: true,
        ratings: {
          me: { rating: 1500, deviation: 350, volatility: 0.06 },
          opponent: { rating: 1500, deviation: 350, volatility: 0.06 },
        },
      },
    });
  });

  it('a marker written during the handshake or countdown is not started', () => {
    const action = pendingMarkerAction(stateWith({ phase: 'starting' }), null, 'me');
    expect(action.kind).toBe('write');
    if (action.kind !== 'write') return;
    expect(action.marker.started).toBe(false);
  });

  it('keeps the marker with the finish truth when the result write failed', () => {
    const ui = stateWith({
      phase: 'complete',
      verdict: verdictWith({ recorded: false }),
    });
    const action = pendingMarkerAction(ui, me, 'me');
    expect(action.kind).toBe('write');
    if (action.kind !== 'write') return;
    expect(action.marker).toMatchObject({
      matchId: 'm-1',
      score: 41_360,
      endReason: 'topout',
      verifiedOpponent: true,
    });
  });

  it('a capped finish with a failed write repairs as capped, not topout', () => {
    const capped = { ...me, endReason: 'capped' } as NesGameSnapshot;
    const action = pendingMarkerAction(
      stateWith({ phase: 'complete', verdict: verdictWith({ recorded: false }) }),
      capped,
      'me',
    );
    expect(action.kind).toBe('write');
    if (action.kind !== 'write') return;
    expect(action.marker.endReason).toBe('capped');
  });

  it('a capture side reads the capped finish from the recorder, snapshot or not', () => {
    const ui = stateWith({
      phase: 'complete',
      mySource: 'capture',
      myCapture: { started: true, latest: null, awaitingReady: false, endReason: 'capped' },
      verdict: verdictWith({ recorded: false }),
    });
    const action = pendingMarkerAction(ui, null, 'me');
    expect(action.kind).toBe('write');
    if (action.kind !== 'write') return;
    expect(action.marker.endReason).toBe('capped');
    expect(action.marker.source).toBe('capture');
  });

  it('a void finish with a failed write marks the opponent unverified', () => {
    const ui = stateWith({
      phase: 'complete',
      verdict: verdictWith({ recorded: false, outcome: 'void', voidReason: 'opponent-left' }),
    });
    const action = pendingMarkerAction(ui, me, 'me');
    expect(action.kind).toBe('write');
    if (action.kind !== 'write') return;
    expect(action.marker.verifiedOpponent).toBe(false);
  });

  it('clears once the match settled durably, and on session error', () => {
    expect(
      pendingMarkerAction(stateWith({ phase: 'complete', verdict: verdictWith({}) }), me, 'me')
        .kind,
    ).toBe('clear');
    expect(pendingMarkerAction(stateWith({ phase: 'error' }), me, 'me').kind).toBe('clear');
  });

  it('never tracks an unpersisted (guest) match', () => {
    const ui = stateWith({});
    ui.match = { ...ui.match!, persisted: false };
    expect(pendingMarkerAction(ui, me, 'me').kind).toBe('none');
  });
});

describe('resultRowFromMarker (the trace repair row)', () => {
  const marker: PendingDuelMarker = {
    matchId: 'm-1',
    opponentHandle: 'prof',
    startLevel: 18,
    rated: true,
    source: 'capture',
    score: 41_360,
    lines: 32,
    level: 20,
  };

  it('records a bare marker as abandoned with an empty log', () => {
    expect(resultRowFromMarker(marker, 'me')).toEqual({
      matchId: 'm-1',
      userId: 'me',
      inputs: '',
      score: 41_360,
      lines: 32,
      level: 20,
      endReason: 'abandoned',
      source: 'capture',
    });
  });

  it('records a marker that carries a finish reason as that real end', () => {
    const row = resultRowFromMarker({ ...marker, endReason: 'topout' }, 'me');
    expect(row.endReason).toBe('topout');
  });
});

describe('loadPendingMarker', () => {
  it('reads a stored marker and tolerates garbage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => void store.delete(k),
    };
    expect(loadPendingMarker(storage)).toBeNull();
    store.set('duel-pending-match', '{not json');
    expect(loadPendingMarker(storage)).toBeNull();
    store.set('duel-pending-match', JSON.stringify({ matchId: 'm-9', score: 5 }));
    expect(loadPendingMarker(storage)?.matchId).toBe('m-9');
  });
});
