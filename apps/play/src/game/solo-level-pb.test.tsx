/** Checks the account-side per-level PB work. */
// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LevelPb } from '@trainer/data';

import type { VideoSource } from '../capture/index.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { SoloGame } from './SoloGame.js';

const idleVideo: VideoSource = {
  videoRef: { current: null },
  previewRef: () => {},
  devices: [],
  active: false,
  error: null,
  start: async () => {},
  startScreen: async () => {},
  stop: () => {},
  autoConnect: async () => {},
  readFrame: () => ({ width: 4, height: 4, data: new Uint8ClampedArray(64) }),
  onFrame: () => () => {},
};

function fakeDb(opts: { levelPbs?: LevelPb[] } = {}) {
  const claims: Array<{ startLevel: number; score: number; lines: number; seed: string | null }> =
    [];
  const db = createFakeDataAccess({
    async getPersonalBest() {
      return null;
    },
    async getPalSummary() {
      return { best: null, bestLines: 0, games: 0 };
    },
    async getPalLevelBests() {
      return [];
    },
    async getPlayerLevelPbs() {
      return opts.levelPbs ?? [];
    },
    async upsertLevelPbClaim(_userId, claim) {
      claims.push(claim);
    },
  });
  return { db, claims };
}

describe('per-level PB merge on load', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('pushes each local PB through the claim seam for a signed-in player', async () => {
    localStorage.setItem(
      'solo-pbs',
      JSON.stringify({ 18: { score: 700_000, lines: 150, seed: 'AB12CD' } }),
    );
    const { db, claims } = fakeDb();

    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    await waitFor(() => expect(claims).toHaveLength(1));
    expect(claims[0]).toEqual({ startLevel: 18, score: 700_000, lines: 150, seed: 'AB12CD' });
  });

  it('never merges for a guest (anonymous session)', async () => {
    localStorage.setItem(
      'solo-pbs',
      JSON.stringify({ 18: { score: 700_000, lines: 150, seed: 'AB12CD' } }),
    );
    const { db, claims } = fakeDb();

    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} isAnonymous />);

    await act(async () => {});
    expect(claims).toHaveLength(0);
  });
});

describe('per-level PB display: server truth vs local', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the local number until the fetch lands, then swaps to the server number', async () => {
    localStorage.setItem(
      'solo-pbs',
      JSON.stringify({ 18: { score: 500_000, lines: 100, seed: 'LOCAL1' } }),
    );
    const { db } = fakeDb({ levelPbs: [{ startLevel: 18, score: 900_000, lines: 180 }] });

    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    // Instant local read before the server answer has had a tick to land.
    expect(screen.getByTestId('solo-pb').textContent).toContain('500,000');
    await waitFor(() => expect(screen.getByTestId('solo-pb').textContent).toContain('900,000'));
  });

  it('a guest sees only the local table, never a server fetch', async () => {
    localStorage.setItem(
      'solo-pbs',
      JSON.stringify({ 18: { score: 500_000, lines: 100, seed: 'LOCAL1' } }),
    );
    let fetchCalls = 0;
    const db = createFakeDataAccess({
      async getPersonalBest() {
        return null;
      },
      async getPalSummary() {
        return { best: null, bestLines: 0, games: 0 };
      },
      async getPalLevelBests() {
        return [];
      },
      async getPlayerLevelPbs() {
        fetchCalls++;
        return [{ startLevel: 18, score: 900_000, lines: 180 }];
      },
    });

    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} isAnonymous />);

    expect(screen.getByTestId('solo-pb').textContent).toContain('500,000');
    await act(async () => {});
    expect(fetchCalls).toBe(0);
  });
});
