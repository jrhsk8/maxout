/**
 * A spectator who tunes into a live match mid-game rebuilds the board by replaying the players' log
 * from frame 0 and fast-forwards to live.
 */

import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import { encodeInputs, type NesGame, type NesGameSnapshot } from '@trainer/game';

import { createDuelTestHub, createFakeDuelDb, flush } from '../test/duel-hub.js';
import { createSpectateSession } from './spectate-session.js';

const GLICKO = { rating: 1500, deviation: 350, volatility: 0.06 };

/** A fake game that clears lines when we say, so two clears can land in the same update. */
function scriptedGame(lines: readonly number[]): NesGame {
  let i = -1;
  return {
    advanceFrame() {
      if (i < lines.length - 1) i++;
    },
    state() {
      const idx = Math.max(0, i);
      return fromPartial<NesGameSnapshot>({
        lines: lines[idx],
        spawnCount: 5,
        piece: { piece: 'T' },
        sprite: { piece: 'T' },
        score: lines[idx] * 100,
        frame: idx,
        gameOver: i >= lines.length - 1,
      });
    },
  };
}

describe('spectate mid-game join tetris rate', () => {
  it('reports the whole-game tetris rate exactly, never lumping clears in the catch-up', async () => {
    // Two doubles (frames 200, 201) then a real tetris (frame 250).
    const lines: number[] = [];
    for (let f = 0; f < 300; f++) {
      lines.push(f < 200 ? 0 : f < 201 ? 2 : f < 250 ? 4 : 8);
    }

    const { db, spectateDb } = createFakeDuelDb();
    await db.insertDuelMatch({
      id: 'm1',
      seed: 'CAFE01',
      startLevel: 18,
      capLevel: 49,
      playerA: 'alice',
      playerB: 'bob',
      ratings: { a: GLICKO, b: GLICKO },
    });
    const { realtime, puppet } = createDuelTestHub();
    const session = createSpectateSession({
      db: spectateDb,
      realtime,
      matchId: 'm1',
      selfId: 'watcher',
      createGame: () => scriptedGame(lines),
    });
    await session.start();
    await flush();

    // The players' periodic full-log 'sync' is the mid-game catch-up path.
    const log = encodeInputs(Uint8Array.from(lines.map(() => 0)));
    const chan = puppet('match:m1');
    await chan.send({ kind: 'sync', from: 'alice', inputs: log });
    await chan.send({ kind: 'sync', from: 'bob', inputs: log });
    await flush();
    expect(session.state().phase).toBe('live');

    for (let i = 0; i < 2000 && !session.state().a?.snapshot?.gameOver; i++) session.tick();

    expect(session.state().a?.snapshot?.gameOver).toBe(true);
    expect(session.state().a?.stats.trt).toBe(0.5);
    expect(session.state().b?.stats.trt).toBe(0.5);
  });
});
