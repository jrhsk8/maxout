/** Checks solo NEW PERSONAL BEST. */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';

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

function fakeDb(serverBest: number | null) {
  const inserted: NewSoloGame[] = [];
  let pbCalls = 0;
  const db = createFakeDataAccess({
    async insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord> {
      inserted.push(game);
      return {
        ...game,
        source: game.source ?? 'clone',
        backfilled: game.backfilled ?? false,
        testGame: game.testGame ?? false,
        gameType: game.gameType ?? null,
        recording: game.recording ?? null,
        id: `id-${inserted.length}`,
        playedAt: '2026-07-05T00:00:00Z',
      };
    },
    async getPersonalBest(): Promise<number | null> {
      pbCalls++;
      return serverBest;
    },
    async getPalSummary() {
      return { best: null, bestLines: 0, games: 0 };
    },
    async getPalLevelBests() {
      return [];
    },
    async getPlayerLevelPbs() {
      return [];
    },
  });
  return {
    db,
    inserted,
    get pbCalls() {
      return pbCalls;
    },
  };
}

let now = 0;
let rafQueue: FrameRequestCallback[] = [];

async function tickFrames(batches = 1) {
  for (let i = 0; i < batches; i++) {
    await act(async () => {
      now += 100;
      const cbs = rafQueue;
      rafQueue = [];
      for (const cb of cbs) cb(now);
    });
  }
}

async function playToGameOver() {
  for (let i = 0; i < 5000 && !screen.queryByTestId('solo-game-over'); i++) {
    await tickFrames();
  }
  expect(screen.getByTestId('solo-game-over')).toBeTruthy();
}

async function readyUp() {
  fireEvent.click(screen.getByText('Ready (Enter)'));
  await tickFrames(31);
}

describe('solo overall personal best', () => {
  beforeEach(() => {
    now = 0;
    rafQueue = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    // Jsdom has no 2d context; drawGame tolerates null and the loop runs on.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not claim a new PB when the game falls short of the server overall best', async () => {
    const { db } = fakeDb(654_321);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    // The server best arrives and becomes the headline before play starts.
    await screen.findByTestId('solo-best');
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();

    // A no-input topout scores far below 654,321.
    expect(screen.queryByTestId('solo-new-pb')).toBeNull();
    expect(screen.getByTestId('solo-top').textContent).toBe('654321');
  });

  it('fires on the first ever game, then not again for a game that ties it', async () => {
    const fake = fakeDb(null);
    render(<SoloGame log={{ db: fake.db, userId: 'u1' }} video={idleVideo} />);
    await waitFor(() => expect(fake.pbCalls).toBe(1));

    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();
    expect(screen.getByTestId('solo-new-pb')).toBeTruthy();

    fireEvent.keyDown(window, { code: 'Enter' });
    expect(screen.getByTestId('solo-ready')).toBeTruthy();
    fireEvent.keyDown(window, { code: 'Enter' });
    await tickFrames(31);
    await playToGameOver();
    expect(screen.queryByTestId('solo-new-pb')).toBeNull();
  });

  it('respects a higher browser-local top score when the server knows nothing', async () => {
    localStorage.setItem('clone-top-score', '500');
    const fake = fakeDb(null);
    render(<SoloGame log={{ db: fake.db, userId: 'u1' }} video={idleVideo} />);
    await waitFor(() => expect(fake.pbCalls).toBe(1));

    expect(screen.getByTestId('solo-best').textContent).toContain('500');
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();
    expect(screen.queryByTestId('solo-new-pb')).toBeNull();
  });

  it('holds the game on the Ready overlay, then counts down before the first frame', async () => {
    const fake = fakeDb(null);
    render(<SoloGame log={{ db: fake.db, userId: 'u1' }} video={idleVideo} />);
    await waitFor(() => expect(fake.pbCalls).toBe(1));

    fireEvent.click(screen.getByText('Play'));
    // No matter how long the player idles, the engine holds at frame 0.
    await tickFrames(100);
    expect(screen.getByTestId('solo-ready')).toBeTruthy();
    expect(screen.queryByTestId('solo-game-over')).toBeNull();

    fireEvent.click(screen.getByText('Ready (Enter)'));
    await tickFrames(1);
    expect(screen.getByTestId('solo-countdown').textContent).toContain('3');
    await tickFrames(30);
    expect(screen.queryByTestId('solo-ready')).toBeNull();

    // Only now does the no-input game run to its topout.
    await playToGameOver();
  });

  it('shows the overall PB as the setup headline regardless of start level', async () => {
    const { db } = fakeDb(654_321);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    const best = await screen.findByTestId('solo-best');
    expect(best.textContent).toContain('654,321');
    // Level 5 lives behind the Other pill's dropdown, not the common row.
    fireEvent.click(screen.getByText('Other'));
    fireEvent.change(screen.getByTestId('solo-level'), { target: { value: '5' } });
    expect(screen.getByTestId('solo-best').textContent).toContain('654,321');
  });
});
