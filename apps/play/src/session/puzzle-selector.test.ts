/** Checks the five selection modes in priority order. */

import { describe, expect, it } from 'vitest';

import type { PuzzleTag } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { createFakeDataAccess } from '../test/fake-data-access.js';
import { makeTestPuzzle } from '../test/fixtures.js';
import {
  initialSelectionState,
  type SelectionConfig,
  selectNextPuzzle,
  type SelectorDb,
  updateAttemptSets,
} from './puzzle-selector.js';

function pz(id: string, tags: PuzzleTag[] = []): Puzzle {
  return makeTestPuzzle({ id, tags });
}

interface FakeOptions {
  byNumber?: Record<number, Puzzle>;
  tagPool?: Puzzle[];
  matchmade?: Puzzle | null;
  misses?: string[];
  recent?: string[];
}

function fakeDb(opts: FakeOptions = {}) {
  let missReads = 0;
  const matchmakeCalls: {
    userId: string;
    recentIds: readonly string[];
    recentTags?: readonly string[];
  }[] = [];
  const db: SelectorDb = createFakeDataAccess({
    async getPuzzleByNumber(n) {
      return opts.byNumber?.[n] ?? null;
    },
    async pickPuzzleByTags(_tags: readonly PuzzleTag[], o?: { excludeIds?: readonly string[] }) {
      const exclude = new Set(o?.excludeIds ?? []);
      return (opts.tagPool ?? []).find((p) => !exclude.has(p.id)) ?? null;
    },
    async getMatchmadePuzzle(o) {
      matchmakeCalls.push({
        userId: o.userId,
        recentIds: o.recentIds ?? [],
        recentTags: o.recentTags,
      });
      return opts.matchmade ?? null;
    },
    async getPuzzle(id) {
      return pz(id);
    },
    async getRecentAttemptedPuzzleIds() {
      return opts.recent ?? [];
    },
    async getMissPuzzleIds() {
      missReads++;
      return opts.misses ?? [];
    },
  });
  return { db, matchmakeCalls, reads: () => ({ misses: missReads }) };
}

const base: SelectionConfig = { userId: 'u', reviewMode: false };

describe('selectNextPuzzle', () => {
  it('opens the shared ?puzzle=N first (unrated mode), then returns to matchmaking', async () => {
    const { db, matchmakeCalls } = fakeDb({ byNumber: { 5: pz('shared') }, matchmade: pz('mm') });
    const state = initialSelectionState(5);

    const shared = await selectNextPuzzle(db, base, state);
    expect(shared.puzzle?.id).toBe('shared');
    expect(shared.mode).toBe('shared'); // a shared open never rates
    expect(matchmakeCalls).toHaveLength(0);
    const next = await selectNextPuzzle(db, base, state);
    expect(next.puzzle?.id).toBe('mm');
    expect(next.mode).toBe('play'); // …and the loop after it is the rated serve
    expect(matchmakeCalls).toHaveLength(1);
  });

  it('drill walks the tag pool without repeats, cycles, and never touches the window', async () => {
    const { db, matchmakeCalls } = fakeDb({ tagPool: [pz('a', ['tuck']), pz('b', ['tuck'])] });
    const cfg: SelectionConfig = { userId: 'u', reviewMode: false, drillTags: ['tuck'] };
    const state = initialSelectionState();

    const first = await selectNextPuzzle(db, cfg, state);
    expect(first.puzzle?.id).toBe('a');
    expect(first.mode).toBe('drill');
    expect((await selectNextPuzzle(db, cfg, state)).puzzle?.id).toBe('b');
    expect((await selectNextPuzzle(db, cfg, state)).puzzle?.id).toBe('a');
    expect(matchmakeCalls).toHaveLength(0);
    expect(state.recent).toEqual([]);
    expect(state.recentTags).toEqual([]);
  });

  it('review-misses serves misses oldest-first and cycles, bypassing the rating band', async () => {
    const { db, matchmakeCalls, reads } = fakeDb({ misses: ['m1', 'm2', 'm3'] });
    const cfg: SelectionConfig = { userId: 'u', reviewMode: true };
    const state = initialSelectionState();

    const first = await selectNextPuzzle(db, cfg, state);
    expect(first.puzzle?.id).toBe('m1');
    expect(first.mode).toBe('review'); // a review serve never rates
    expect((await selectNextPuzzle(db, cfg, state)).puzzle?.id).toBe('m2');
    expect((await selectNextPuzzle(db, cfg, state)).puzzle?.id).toBe('m3');
    expect((await selectNextPuzzle(db, cfg, state)).puzzle?.id).toBe('m1');
    expect(matchmakeCalls).toHaveLength(0);
    expect(reads().misses).toBe(1);
  });

  it('normal play injects the oldest DUE miss when the rate gate fires', async () => {
    const { db, matchmakeCalls } = fakeDb({ misses: ['m1'], recent: [], matchmade: pz('mm') });
    // Random 0 < MISS_INJECT_RATE (0.1) ⇒ inject; m1 is due (not in the window).
    const cfg: SelectionConfig = { userId: 'u', reviewMode: false, random: () => 0 };
    const state = initialSelectionState();

    const serve = await selectNextPuzzle(db, cfg, state);
    expect(serve.puzzle?.id).toBe('m1');
    expect(serve.mode).toBe('play');
    expect(matchmakeCalls).toHaveLength(0); // injected instead of matchmaking
  });

  it('matchmaking excludes the anti-repeat window and records each serve in both windows', async () => {
    const { db, matchmakeCalls, reads } = fakeDb({
      misses: [],
      recent: ['old1', 'old2'],
      matchmade: pz('fresh', ['t-spin']),
    });
    // Random ≥ 0.1 ⇒ no miss injection, so the matchmaker is consulted.
    const cfg: SelectionConfig = { userId: 'u', reviewMode: false, random: () => 0.99 };
    const state = initialSelectionState();

    const serve = await selectNextPuzzle(db, cfg, state);
    expect(serve.puzzle?.id).toBe('fresh');
    expect(serve.mode).toBe('play');
    expect(matchmakeCalls).toHaveLength(1);
    expect(matchmakeCalls[0].userId).toBe('u');
    expect(matchmakeCalls[0].recentIds).toEqual([]);
    expect(state.recent[0]).toBe('fresh');
    expect(state.sessionRecent[0]).toBe('fresh'); // and the session-only RPC cooldown
    expect(state.recentTags[0]).toBe('t-spin');
    await selectNextPuzzle(db, cfg, state);
    expect(reads()).toEqual({ misses: 1 });
  });

  it('updates the session sets after each recorded attempt without another history read', async () => {
    const { db, reads } = fakeDb({ misses: ['old-miss'], matchmade: pz('mm') });
    const state = initialSelectionState();
    await selectNextPuzzle(db, { ...base, random: () => 0.99 }, state);

    updateAttemptSets(state, 'new-miss', false);
    expect(state.misses).toEqual(['old-miss', 'new-miss']);

    updateAttemptSets(state, 'old-miss', true);
    expect(state.misses).toEqual(['new-miss']);
    await selectNextPuzzle(db, { ...base, random: () => 0.99 }, state);
    expect(reads()).toEqual({ misses: 1 });
  });
});
