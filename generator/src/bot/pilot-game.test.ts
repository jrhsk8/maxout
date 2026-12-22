/**
 * Characterization tests: a full ghost game through the REAL frame engine with a FAKE StackRabbit
 * (no engine process).
 */

import { describe, expect, it } from 'vitest';

import { type Grid, type Piece } from '@trainer/core';

import type { ScoredMove, StackRabbitClient } from '../engine/client.js';
import {
  afterHardDrop,
  cellsToGrid,
  enumeratePlacements,
  gridToCells,
  type ReachContext,
} from './board-judgment.js';
import { BOT_ROSTER } from './bot-roster.js';
import { playGhostGame } from './pilot.js';

/** A generous reach for the fake's own enumeration (the pilot re-filters). */
const FAKE_REACH: ReachContext = { spawnX: 5, framesPerRow: 48, tapPeriod: 2, delayFrames: 0 };

function fakeEngine(): StackRabbitClient {
  const rank = (board: Grid, piece: Piece) => {
    const cells = gridToCells(board);
    const options = enumeratePlacements(cells, piece, FAKE_REACH);
    options.sort(
      (a, b) =>
        b.clears - a.clears ||
        a.newHoles - b.newHoles ||
        a.height - b.height ||
        a.x - b.x ||
        a.orient - b.orient,
    );
    return { cells, options };
  };
  const fake = {
    async getBestMoveUnscored(query: { board: Grid; currentPiece: Piece }) {
      const { cells, options } = rank(query.board, query.currentPiece);
      const best = options[0];
      if (!best) return null;
      const after = afterHardDrop(cells, best.orient, best.x)!;
      return { rotation: best.orient, x: best.x, board: cellsToGrid(after) };
    },
    async getTopMoves(query: { board: Grid; currentPiece: Piece }): Promise<ScoredMove[]> {
      const { options } = rank(query.board, query.currentPiece);
      // Values with occasional near-ties so the second-guess path exercises.
      return options.slice(0, 8).map((o, i) => ({
        rotation: o.orient,
        x: o.x,
        totalValue: 1000 - i * (i % 2 === 0 ? 3 : 5),
      })) as ScoredMove[];
    },
  };
  return fake as unknown as StackRabbitClient;
}

function checksum(inputs: number[]): string {
  let h = 0x811c9dc5;
  for (const b of inputs) {
    h ^= b & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

const personaByKey = (key: string) => {
  const p = BOT_ROSTER.find((r) => r.key === key);
  if (!p) throw new Error(`persona ${key} not in roster`);
  return p;
};

describe('playGhostGame characterization (fake engine, real frame engine)', () => {
  it('is deterministic: same seed + persona twice ⇒ identical recordings', async () => {
    const persona = BOT_ROSTER[0];
    const opts = { seed: 'CAFE01', startLevel: 18, persona, maxFrames: 60 * 60 * 8 };
    const a = await playGhostGame(fakeEngine(), opts);
    const b = await playGhostGame(fakeEngine(), opts);
    expect(a.inputs).toEqual(b.inputs);
    expect(a.finalScore).toBe(b.finalScore);
    expect(a.stats.pieces).toBe(b.stats.pieces);
    expect(a.stats.pieces).toBeGreaterThan(5);
  });

  it('pins the emitted input stream across personas (refactor tripwire)', async () => {
    // Any change to how a bot plays changes these. If you meant to, update them.
    const keys = [
      BOT_ROSTER[0].key,
      BOT_ROSTER[Math.floor(BOT_ROSTER.length / 2)].key,
      BOT_ROSTER[BOT_ROSTER.length - 1].key,
    ];
    const results: string[] = [];
    for (const key of keys) {
      const game = await playGhostGame(fakeEngine(), {
        seed: 'BEEF07',
        startLevel: 18,
        persona: personaByKey(key),
        maxFrames: 60 * 60 * 8,
      });
      results.push(`${key}:${checksum(game.inputs)}:${game.stats.pieces}`);
    }
    expect(results).toEqual(['newt:94227aed:12', 'coral:a7911a3a:39', 'overclock:79c06c59:29']);
  });

  it('errorPost bites 19-28 only: an 18-start game below the transition is byte-identical', async () => {
    // The mid-band error scale multiplies the mistake threshold from 19 through 28.
    const base = personaByKey('coral');
    const dosed = { ...base, quirks: { ...base.quirks, errorPost: 25 } };
    const at = async (persona: typeof base, startLevel: number) =>
      (
        await playGhostGame(fakeEngine(), {
          seed: 'BEEF07',
          startLevel,
          persona,
          maxFrames: 60 * 60 * 8,
        })
      ).inputs;
    expect(await at(dosed, 18)).toEqual(await at(base, 18));
    expect(await at(dosed, 19)).not.toEqual(await at(base, 19));
  });
});
