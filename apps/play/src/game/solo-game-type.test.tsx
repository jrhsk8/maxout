/** Checks the solo game type picker. */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';

import type { VideoSource } from '../capture/index.js';
import { createFakeDataAccess } from '../test/fake-data-access.js';
import { loadPbs } from './solo-pbs.js';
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
        playedAt: '2026-07-13T00:00:00Z',
      };
    },
    async getPersonalBest(): Promise<number | null> {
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

describe('solo game type picker', () => {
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

  function selectType(kind: string) {
    fireEvent.change(screen.getByTestId('solo-game-type'), { target: { value: kind } });
  }

  it('renders a Game type dropdown listing every implemented type, Standard by default', () => {
    render(<SoloGame video={idleVideo} />);
    const select = screen.getByTestId('solo-game-type') as HTMLSelectElement;
    expect(select.value).toBe('standard');
    for (const title of [
      'Standard',
      'Floor',
      'Drought',
      'T-Spins',
      'Garbage',
      'Transition',
      'Low Stack',
      'Crunch',
      'B-Type',
      'Taps',
      'Tap Quantity',
      'Setups',
      'Pace',
    ]) {
      expect(screen.getByRole('option', { name: title })).toBeTruthy();
    }
    // Standard is selected by default: no modifier select is showing.
    expect(screen.queryByTestId('solo-floor-height')).toBeNull();
  });

  it('shows the matching modifier control for each non-standard type', () => {
    render(<SoloGame video={idleVideo} />);
    selectType('floor');
    expect(screen.getByTestId('solo-floor-height')).toBeTruthy();

    selectType('drought');
    expect(screen.getByTestId('solo-drought-modifier')).toBeTruthy();
    expect(screen.queryByTestId('solo-floor-height')).toBeNull();

    selectType('tspins');
    expect(screen.queryByTestId('solo-drought-modifier')).toBeNull();
    expect(screen.queryByTestId('solo-floor-height')).toBeNull();
    expect(screen.queryByTestId('solo-garbage-style')).toBeNull();

    selectType('garbage');
    expect(screen.getByTestId('solo-garbage-style')).toBeTruthy();

    selectType('transition');
    expect(screen.getByTestId('solo-transition-modifier')).toBeTruthy();

    selectType('lowstack');
    expect(screen.getByTestId('solo-lowstack-modifier')).toBeTruthy();

    selectType('crunch');
    expect(screen.getByTestId('solo-crunch-left')).toBeTruthy();
    expect(screen.getByTestId('solo-crunch-right')).toBeTruthy();

    selectType('btype');
    expect(screen.getByTestId('solo-btype-height')).toBeTruthy();

    selectType('taps');
    expect(screen.getByTestId('solo-taps-side')).toBeTruthy();
    expect(screen.getByTestId('solo-taps-height')).toBeTruthy(); // default side is a wall, so height shows

    selectType('tapqty');
    expect(screen.getByTestId('solo-tapqty-depth')).toBeTruthy();
    expect(screen.getByTestId('solo-tapqty-burns')).toBeTruthy();
    expect(screen.queryByTestId('solo-taps-side')).toBeNull();

    selectType('setups');
    expect(screen.getByTestId('solo-setups-preset')).toBeTruthy();
    expect(screen.queryByTestId('solo-tapqty-depth')).toBeNull();

    selectType('pace');
    expect(screen.getByTestId('solo-pace-modifier')).toBeTruthy();
    expect(screen.queryByTestId('solo-setups-preset')).toBeNull();
  });

  it('hides the Taps height select when the tower side is No tower', () => {
    render(<SoloGame video={idleVideo} />);
    selectType('taps');
    expect(screen.getByTestId('solo-taps-height')).toBeTruthy();
    fireEvent.change(screen.getByTestId('solo-taps-side'), { target: { value: 'none' } });
    expect(screen.queryByTestId('solo-taps-height')).toBeNull();
  });

  it('shows a mode hint that changes with the selection', () => {
    render(<SoloGame video={idleVideo} />);
    // Nobody needs a normal game explained.
    expect(screen.queryByTestId('solo-mode-hint')).toBeNull();
    const hint = () => screen.getByTestId('solo-mode-hint').textContent;
    selectType('transition');
    expect(hint()).toContain('ten lines before the level speeds up');
    selectType('crunch');
    expect(hint()).toBe('Fewer columns');
  });

  it('shows a modifier explainer that updates with the chosen value (the owner rule)', () => {
    render(<SoloGame video={idleVideo} />);
    selectType('transition');
    const explainer = () => screen.getByTestId('solo-modifier-explainer').textContent;
    // Default modifier 5 starts the score at 500000, abbreviated to 500K.
    expect(explainer()).toContain('500K');
    fireEvent.change(screen.getByTestId('solo-transition-modifier'), { target: { value: '3' } });
    expect(explainer()).toContain('300K');

    selectType('lowstack');
    fireEvent.change(screen.getByTestId('solo-lowstack-modifier'), { target: { value: '4' } });
    // Limit modifier 4 ends the game when the stack reaches 5 rows.
    expect(explainer()).toContain('5 rows');

    selectType('crunch');
    fireEvent.change(screen.getByTestId('solo-crunch-left'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('solo-crunch-right'), { target: { value: '3' } });
    expect(explainer()).toContain('5 columns');

    selectType('taps');
    expect(explainer()).toContain('8 row tower on the left'); // default height 8, left wall
    fireEvent.change(screen.getByTestId('solo-taps-height'), { target: { value: '12' } });
    expect(explainer()).toContain('12 row tower on the left');
    fireEvent.change(screen.getByTestId('solo-taps-side'), { target: { value: 'right' } });
    expect(explainer()).toContain('12 row tower on the right');
    fireEvent.change(screen.getByTestId('solo-taps-side'), { target: { value: 'none' } });
    expect(explainer()).toContain('board is empty');

    selectType('tapqty');
    expect(explainer()).toContain('4 rows deep'); // default depth 4
    expect(explainer()).toContain('lines clear'); // default clears
    fireEvent.change(screen.getByTestId('solo-tapqty-depth'), { target: { value: '9' } });
    expect(explainer()).toContain('9 rows deep');
    fireEvent.change(screen.getByTestId('solo-tapqty-burns'), { target: { value: 'lock' } });
    expect(explainer()).toContain('nothing clears');

    selectType('setups');
    expect(explainer()).toContain('Z'); // default preset 0 is the Z board
    fireEvent.change(screen.getByTestId('solo-setups-preset'), { target: { value: '6' } });
    expect(explainer()).toContain('Spintuck'); // preset 6 is the L/J spintuck

    selectType('pace');
    expect(explainer()).toContain('1M'); // default modifier 10 targets one million
    fireEvent.change(screen.getByTestId('solo-pace-modifier'), { target: { value: '12' } });
    expect(explainer()).toContain('1.2M');
  });

  it('plays a typed game, saves its game_type, and skips the local PB write', async () => {
    const { db, inserted } = fakeDb(null);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    selectType('floor');
    fireEvent.change(screen.getByTestId('solo-floor-height'), { target: { value: '4' } });
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0].gameType).toBe('floor:4');
    // A typed game is training, not a score attempt: no banner, no local PB.
    expect(screen.queryByTestId('solo-new-pb')).toBeNull();
    expect(loadPbs(localStorage)[18]).toBeUndefined();
  });

  it("packs Crunch's two selects into the single stored modifier", async () => {
    const { db, inserted } = fakeDb(null);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    selectType('crunch');
    fireEvent.change(screen.getByTestId('solo-crunch-left'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('solo-crunch-right'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();

    await waitFor(() => expect(inserted).toHaveLength(1));
    // 2 left, 3 right packs to (2 << 2) | 3 = 11.
    expect(inserted[0].gameType).toBe('crunch:11');
  });

  it('plays a Pace game, saves its game_type, and skips the local PB write', async () => {
    const { db, inserted } = fakeDb(null);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);

    selectType('pace');
    fireEvent.change(screen.getByTestId('solo-pace-modifier'), { target: { value: '12' } });
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0].gameType).toBe('pace:12');
    expect(screen.queryByTestId('solo-new-pb')).toBeNull();
    expect(loadPbs(localStorage)[18]).toBeUndefined();
  });

  it('shows the Pace readout beside the board: the abbreviated target and a signed delta', async () => {
    render(<SoloGame video={idleVideo} />);
    selectType('pace');
    fireEvent.change(screen.getByTestId('solo-pace-modifier'), { target: { value: '12' } });
    fireEvent.click(screen.getByText('Play'));
    await readyUp();

    const readout = screen.getByTestId('solo-pace-readout');
    // Modifier 12 targets 1200000, abbreviated to 1.2M.
    expect(readout.textContent).toContain('Target 1.2M');
    expect(readout.textContent).toContain('+0');
  });

  it('gives the endless T-Spins drill a Back to menu button beside the board, and standard games none', async () => {
    render(<SoloGame video={idleVideo} />);

    selectType('tspins');
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    expect(screen.getByTestId('solo-endless-exit')).toBeTruthy();
    fireEvent.click(screen.getByText('Back to menu'));
    expect(screen.getByTestId('solo-game-type')).toBeTruthy();

    // A standard game ends by topping out, so it shows no in-game exit.
    selectType('standard');
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    expect(screen.queryByTestId('solo-endless-exit')).toBeNull();
  });

  it('an ordinary Standard game still saves with no game_type and keeps the local PB', async () => {
    const { db, inserted } = fakeDb(null);
    render(<SoloGame log={{ db, userId: 'u1' }} video={idleVideo} />);
    fireEvent.click(screen.getByText('Play'));
    await readyUp();
    await playToGameOver();

    await waitFor(() => expect(inserted).toHaveLength(1));
    expect(inserted[0].gameType).toBeUndefined();
    expect(loadPbs(localStorage)[18]).toBeTruthy();
  });
});
