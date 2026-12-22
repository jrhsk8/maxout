/** Checks solo PAL play end to end against the grilled shape. */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';

import type { VideoSource } from '../capture/index.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { loadPbs, loadTopScore } from './solo-pbs.js';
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

function fakeDb() {
  const inserted: NewSoloGame[] = [];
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
        playedAt: '2026-07-22T00:00:00Z',
      };
    },
    async getPersonalBest(): Promise<number | null> {
      return null;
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
  return { db, inserted };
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

function selectType(kind: string) {
  fireEvent.change(screen.getByTestId('solo-game-type'), { target: { value: kind } });
}

describe('solo PAL play', () => {
  beforeEach(() => {
    now = 0;
    rafQueue = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists PAL beside Standard with the approved hint and no training note', () => {
    render(<SoloGame video={idleVideo} />);
    const select = screen.getByTestId('solo-game-type') as HTMLSelectElement;
    const options = [...select.options].map((o) => o.value);
    expect(options[0]).toBe('standard');
    expect(options[1]).toBe('pal');
    selectType('pal');
    expect(screen.getByTestId('solo-mode-hint').textContent).toBe(
      'NES Tetris as released in PAL regions: different gravity, different DAS, 50 frames a second.',
    );
    // A full game, not a drill: the training-games note stays hidden.
    expect(screen.queryByText(/Training games do not count/)).toBeNull();
  });

  it('drops the 29 pill, caps Other at 19, and pulls a higher start down on the flip', () => {
    render(<SoloGame video={idleVideo} />);
    // Park the picker on 29 first (the NTSC killscreen pill).
    fireEvent.click(screen.getByRole('radio', { name: '29' }));
    selectType('pal');
    expect(screen.queryByRole('radio', { name: '29' })).toBeNull();
    for (const level of ['0', '6', '9', '12', '15', '18', '19']) {
      expect(screen.getByRole('radio', { name: level })).toBeTruthy();
    }
    // The 29 start cannot exist on PAL, so the selection fell to 19.
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }));
    const other = screen.getByTestId('solo-level') as HTMLSelectElement;
    expect(other.value).toBe('19');
    const levels = [...other.options].map((o) => Number(o.value));
    expect(Math.max(...levels)).toBe(19);
  });

  it('plays a full PAL game: aside tag + seed line, saves gameType pal, separate PB stores, banner fires', async () => {
    const { db, inserted } = fakeDb();
    render(<SoloGame video={idleVideo} log={{ db, userId: 'u-1' }} />);
    selectType('pal');
    fireEvent.click(screen.getByRole('radio', { name: '19' }));
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    expect(screen.getByTestId('pal-tag').textContent).toBe('PAL');
    expect(screen.getByText(/enter it in TetrisGym/)).toBeTruthy();
    await playToGameOver();

    await waitFor(() => expect(inserted).toHaveLength(1), { timeout: 3000 });
    expect(inserted[0]).toMatchObject({ userId: 'u-1', startLevel: 19, gameType: 'pal' });

    expect(screen.getByTestId('solo-new-pb')).toBeTruthy();
    expect(loadPbs(localStorage, 'pal')[19]).toBeTruthy();
    expect(loadTopScore(localStorage, 'pal')).not.toBeNull();
    expect(loadPbs(localStorage)[19]).toBeUndefined();
    expect(loadTopScore(localStorage)).toBeNull();
  });
});
