/** Checks console-mirror solo play at the user-visible level. */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewSoloGame, SoloGameRecord } from '@trainer/data';

import { type FullCalibration, saveCalibration, type VideoSource } from '../capture/index.js';
import { ConsoleMirror } from './ConsoleMirror.js';
import { SoloGame } from './SoloGame.js';

type ScreenState = 'running' | 'curtain' | 'fresh' | 'menu';

const pipeline = vi.hoisted(() => ({
  state: 'running' as 'running' | 'curtain' | 'fresh' | 'menu',
  level: 19 as number,
}));

function boardFor(state: ScreenState): Uint8Array {
  const cells = new Uint8Array(200);
  if (state === 'curtain') cells.fill(1);
  if (state === 'running') {
    for (let i = 160; i < 200; i++) cells[i] = 1;
  }
  return cells;
}

vi.mock('../capture/read-frame.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../capture/read-frame.js')>();
  return {
    ...actual,
    digitizeFrame: () => {
      const state = pipeline.state;
      return {
        quality: { readable: true, reason: 'ok' },
        board: boardFor(state),
        next: state === 'running' ? 'L' : state === 'menu' ? null : 'T',
        // A menu / title screen shows no in-game HUD: the digit strips read null.
        digits:
          state === 'menu'
            ? { score: null, lines: null, level: null }
            : state === 'fresh'
              ? { score: 0, lines: 0, level: 18 }
              : { score: 12340, lines: 131, level: pipeline.level },
      };
    },
  };
});

const gymSpy = vi.hoisted(() => ({ locked: false, reads: 0 }));
vi.mock('../capture/gym-display.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../capture/gym-display.js')>();
  return {
    ...actual,
    createGymDisplayReader: () => ({
      read: (_frame: unknown, t: number) => {
        gymSpy.reads += 1;
        // Alternate a held Left so the deduped track keeps real edges.
        return {
          t,
          left: gymSpy.reads % 2 === 0,
          right: false,
          down: false,
          a: false,
          b: false,
          hz: gymSpy.locked ? 12.5 : null,
          tap: null,
          dly: null,
        };
      },
      locked: () => gymSpy.locked,
      hzReadRate: () => (gymSpy.locked ? 0.9 : 0),
    }),
  };
});

const recorderSpy = vi.hoisted(() => ({ count: 0, observes: 0 }));
vi.mock('../capture/replay-recorder.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../capture/replay-recorder.js')>();
  return {
    ...actual,
    createReplayRecorder: (...args: Parameters<typeof actual.createReplayRecorder>) => {
      recorderSpy.count += 1;
      const real = actual.createReplayRecorder(...args);
      return {
        ...real,
        observe: (...obsArgs: Parameters<typeof real.observe>) => {
          recorderSpy.observes += 1;
          real.observe(...obsArgs);
        },
      };
    },
  };
});

// A fake here. alignment.test.ts checks the real one.
const alignSpy = vi.hoisted(() => ({ relocked: false, observes: 0 }));
vi.mock('../capture/alignment.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../capture/alignment.js')>();
  return {
    ...actual,
    createAlignmentGuard: (initial: { x: number; y: number; w: number; h: number }) => ({
      board: () => initial,
      relocked: () => alignSpy.relocked,
      observe: () => {
        alignSpy.observes += 1;
      },
    }),
  };
});

const CAL: FullCalibration = {
  board: { x: 32, y: 16, w: 160, h: 320 },
  next: { x: 224, y: 96, w: 64, h: 32 },
  threshold: 60,
  score: { x: 224, y: 32, w: 96, h: 16 },
  lines: { x: 224, y: 8, w: 48, h: 16 },
};

// Change something every time, like a real video does.
let frameTick = 0;
const fakeVideo: VideoSource = {
  videoRef: { current: null },
  previewRef: () => {},
  devices: [],
  active: true,
  error: null,
  start: async () => {},
  startScreen: async () => {},
  stop: () => {},
  autoConnect: async () => {},
  readFrame: () => {
    const data = new Uint8ClampedArray(64);
    data[0] = (frameTick += 1) & 255;
    return { width: 4, height: 4, data };
  },
  onFrame: () => () => {},
};

describe('ConsoleMirror', () => {
  beforeEach(() => {
    localStorage.clear();
    pipeline.state = 'running';
    pipeline.level = 19;
    alignSpy.relocked = false;
    alignSpy.observes = 0;
  });
  afterEach(cleanup);

  it('mirrors the live console game: counters, OCR level, and the next box', async () => {
    // The console's own LEVEL reading, not a start-level derivation.
    pipeline.level = 22;
    render(<ConsoleMirror video={fakeVideo} calibration={CAL} />);

    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByTestId('bcast-score').textContent).toBe('012340');
    expect(screen.getByTestId('bcast-level').textContent).toBe('22');
    expect(screen.getByTestId('next-piece').getAttribute('aria-label')).toBe('next piece L');
  });

  it('feeds the alignment guard every read and surfaces its re-lock in the aside', async () => {
    render(<ConsoleMirror video={fakeVideo} calibration={CAL} />);
    await waitFor(() => expect(alignSpy.observes).toBeGreaterThan(0), { timeout: 3000 });
    expect(screen.queryByTestId('mirror-realigned')).toBeNull();
    alignSpy.relocked = true;
    await waitFor(() => expect(screen.getByTestId('mirror-realigned')).toBeTruthy(), {
      timeout: 3000,
    });
  });

  it('holds the waiting placeholder while the console sits on a menu, never a garbage board', async () => {
    pipeline.state = 'menu';
    render(<ConsoleMirror video={fakeVideo} calibration={CAL} />);

    await waitFor(() => expect(screen.getByTestId('mirror-waiting')).toBeTruthy(), {
      timeout: 3000,
    });
    expect(screen.queryByText('LINES-131')).toBeNull();

    // A real game then starts on the console: the live board engages at once.
    pipeline.state = 'running';
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    expect(screen.queryByTestId('mirror-waiting')).toBeNull();
  });

  it('a mid-game re-render never recreates the capture session', async () => {
    recorderSpy.count = 0;
    const { rerender } = render(<ConsoleMirror video={fakeVideo} calibration={CAL} />);
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    expect(recorderSpy.count).toBe(1);

    rerender(<ConsoleMirror video={{ ...fakeVideo }} calibration={{ ...CAL }} />);
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    expect(recorderSpy.count).toBe(1);
  });

  it('pauses the recorder on a frozen feed WITHOUT flashing the overlay early, then resumes', async () => {
    vi.useFakeTimers();
    try {
      let frozen = false;
      let n = 0;
      const feed: VideoSource = {
        ...fakeVideo,
        readFrame: () => {
          const data = new Uint8ClampedArray(64);
          data[0] = frozen ? 200 : (n += 1) & 255;
          return { width: 4, height: 4, data };
        },
      };
      recorderSpy.observes = 0;
      render(<ConsoleMirror video={feed} calibration={CAL} overlayIdleMs={30_000} />);
      const mirroring = waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await mirroring;
      expect(screen.queryByTestId('mirror-feed-idle')).toBeNull();

      frozen = true;
      await vi.advanceTimersByTimeAsync(1600);
      const pausedAt = recorderSpy.observes;
      await vi.advanceTimersByTimeAsync(300);
      expect(recorderSpy.observes).toBe(pausedAt);
      expect(screen.queryByTestId('mirror-feed-idle')).toBeNull(); // overlay did NOT flash

      frozen = false;
      const resumed = waitFor(() => expect(recorderSpy.observes).toBeGreaterThan(pausedAt), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await resumed;
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the idle overlay once the feed has been frozen past the overlay threshold', async () => {
    // The overlay DOES appear for a genuinely stalled feed, just not prematurely.
    let frozen = false;
    let n = 0;
    const feed: VideoSource = {
      ...fakeVideo,
      readFrame: () => {
        const data = new Uint8ClampedArray(64);
        data[0] = frozen ? 200 : (n += 1) & 255;
        return { width: 4, height: 4, data };
      },
    };
    render(<ConsoleMirror video={feed} calibration={CAL} overlayIdleMs={400} />);
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    expect(screen.queryByTestId('mirror-feed-idle')).toBeNull();

    frozen = true;
    await waitFor(() => expect(screen.getByTestId('mirror-feed-idle')).toBeTruthy(), {
      timeout: 3000,
    });

    frozen = false;
    await waitFor(() => expect(screen.queryByTestId('mirror-feed-idle')).toBeNull(), {
      timeout: 3000,
    });
  });

  it('records the Gym displays as the game-over stream execution track when readable', async () => {
    gymSpy.locked = true;
    const streams: import('../capture/replay-stream.js').ReplayStream[] = [];
    render(
      <ConsoleMirror
        video={fakeVideo}
        calibration={CAL}
        onGameOver={(_finals, _startLevel, replay) => streams.push(replay)}
      />,
    );
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    pipeline.state = 'curtain';
    await waitFor(() => expect(streams.length).toBe(1), { timeout: 6000 });
    expect(streams[0].exec).toBeDefined();
    expect(streams[0].exec!.some((s) => s.left)).toBe(true);
    expect(streams[0].exec!.some((s) => s.hz === 12.5)).toBe(true);
    expect(streams[0].hzReadRate).toBe(0.9);
  });

  it('keeps the execution track off a vanilla console record (no displays to read)', async () => {
    gymSpy.locked = false;
    const streams: import('../capture/replay-stream.js').ReplayStream[] = [];
    render(
      <ConsoleMirror
        video={fakeVideo}
        calibration={CAL}
        onGameOver={(_finals, _startLevel, replay) => streams.push(replay)}
      />,
    );
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    pipeline.state = 'curtain';
    await waitFor(() => expect(streams.length).toBe(1), { timeout: 6000 });
    expect(streams[0].exec).toBeUndefined();
    expect(streams[0].hzReadRate).toBeUndefined();
  });

  it('ends on a real-hardware topout, then arms for the next console game', async () => {
    render(<ConsoleMirror video={fakeVideo} calibration={CAL} />);
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });

    pipeline.state = 'curtain';
    await waitFor(() => expect(screen.getByTestId('mirror-game-over')).toBeTruthy(), {
      timeout: 3000,
    });
    expect(screen.getByText('LINES-131')).toBeTruthy();

    pipeline.state = 'fresh';
    await waitFor(() => expect(screen.queryByTestId('mirror-game-over')).toBeNull(), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.getByText('LINES-000')).toBeTruthy(), { timeout: 3000 });
  });
});

describe('SoloGame with a ready console', () => {
  beforeEach(() => {
    localStorage.clear();
    pipeline.state = 'running';
    pipeline.level = 19;
    alignSpy.relocked = false;
    alignSpy.observes = 0;
  });
  afterEach(cleanup);

  it('starts on In browser even when calibrated and connected', async () => {
    saveCalibration(localStorage, CAL);
    render(<SoloGame video={fakeVideo} />);

    const clonePill = await screen.findByRole('radio', { name: /in browser/i });
    expect(clonePill.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('radio', { name: /from console/i, checked: true })).toBeNull();
    expect(screen.queryByTestId('console-mirror')).toBeNull();
  });

  it('clicking From console with a ready console selects it in place, no routing (owner ruling 2026-07-22)', async () => {
    saveCalibration(localStorage, CAL);
    const onOpenConsole = vi.fn();
    render(<SoloGame video={fakeVideo} onOpenConsole={onOpenConsole} />);

    const consolePill = await screen.findByRole('radio', { name: /from console/i });
    fireEvent.click(consolePill);
    // Calibrated and connected: the pill flips right here instead of bouncing through the Console
    // page.
    expect(onOpenConsole).not.toHaveBeenCalled();
    await waitFor(() => expect(consolePill.getAttribute('aria-checked')).toBe('true'));
    expect(screen.queryByTestId('console-mirror')).toBeNull();
  });

  it('clicking From console without a ready console still routes to the Console page', async () => {
    // No saved calibration, so the console is not ready even with a live feed.
    const onOpenConsole = vi.fn();
    render(<SoloGame video={fakeVideo} onOpenConsole={onOpenConsole} />);

    fireEvent.click(await screen.findByRole('radio', { name: /from console/i }));
    expect(onOpenConsole).toHaveBeenCalledTimes(1);
    // The click routes away; it never opens the mirror locally.
    expect(screen.queryByTestId('console-mirror')).toBeNull();
  });

  it('a verified console hand-off pre-selects the pill once; Play opens the mirror', async () => {
    saveCalibration(localStorage, CAL);
    const onConsoleHandoffConsumed = vi.fn();
    render(
      <SoloGame
        video={fakeVideo}
        consoleHandoff
        onConsoleHandoffConsumed={onConsoleHandoffConsumed}
      />,
    );

    // The hand-off lands on the pill, not the mirror: Play is still the action that opens it.
    const consolePill = await screen.findByRole('radio', { name: /from console/i });
    await waitFor(() => expect(consolePill.getAttribute('aria-checked')).toBe('true'));
    expect(onConsoleHandoffConsumed).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('console-mirror')).toBeNull();
    fireEvent.click(screen.getByText('Play'));
    await waitFor(() => expect(screen.getByTestId('console-mirror')).toBeTruthy(), {
      timeout: 3000,
    });

    fireEvent.click(screen.getByRole('button', { name: /keyboard/i }));
    expect(screen.getByTestId('solo-setup')).toBeTruthy();
  });

  it('stays the plain clone setup without a console calibration', () => {
    render(<SoloGame video={fakeVideo} />);
    expect(screen.getByTestId('solo-setup')).toBeTruthy();
    expect(screen.queryByTestId('console-mirror')).toBeNull();
  });

  it('guards Play honestly when the feed drops after a verified hand-off: the pill stays selected, but Play is disabled with a hint, not a silent console game', async () => {
    saveCalibration(localStorage, CAL);
    const deadFeed: VideoSource = { ...fakeVideo, active: false };
    render(<SoloGame video={deadFeed} consoleHandoff />);

    const consolePill = await screen.findByRole('radio', { name: /from console/i });
    await waitFor(() => expect(consolePill.getAttribute('aria-checked')).toBe('true'));

    const playButton = screen.getByText('Play').closest('button') as HTMLButtonElement;
    expect(playButton.disabled).toBe(true);
    expect(screen.getByTestId('solo-console-not-ready')).toBeTruthy();
    fireEvent.click(playButton);
    expect(screen.queryByTestId('console-mirror')).toBeNull();
  });

  it('logs a finished mirror game into solo history: seedless, console-sourced', async () => {
    saveCalibration(localStorage, CAL);
    const inserted: NewSoloGame[] = [];
    const log = {
      db: {
        async insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord> {
          inserted.push(game);
          return {
            ...game,
            source: game.source ?? 'clone',
            backfilled: game.backfilled ?? false,
            testGame: game.testGame ?? false,
            gameType: game.gameType ?? null,
            recording: game.recording ?? null,
            id: `g-${inserted.length}`,
            playedAt: '2026-07-05T00:00:00Z',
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
        async upsertLevelPbClaim() {},
      },
      userId: 'u-1',
    };
    render(<SoloGame video={fakeVideo} log={log} consoleHandoff />);
    // Into the mirror through the landing's Play press (hand-off pre-selected the pill).
    const consolePill = await screen.findByRole('radio', { name: /from console/i });
    await waitFor(() => expect(consolePill.getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(screen.getByText('Play'));
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });

    pipeline.state = 'curtain';
    await waitFor(() => expect(screen.getByTestId('mirror-game-over')).toBeTruthy(), {
      timeout: 3000,
    });
    await waitFor(() => expect(inserted).toHaveLength(1), { timeout: 3000 });
    expect(inserted[0]).toMatchObject({
      userId: 'u-1',
      startLevel: 19,
      score: 12340,
      lines: 131,
      seed: null,
      source: 'console',
    });
    expect(inserted[0].gameType).toBeUndefined();
  });

  it('records a Gym PAL Mode game as a PAL game: the console-game pick stamps the row and the mirror wears the tag', async () => {
    saveCalibration(localStorage, CAL);
    const inserted: NewSoloGame[] = [];
    const log = {
      db: {
        async insertSoloGame(game: NewSoloGame): Promise<SoloGameRecord> {
          inserted.push(game);
          return {
            ...game,
            source: game.source ?? 'clone',
            backfilled: game.backfilled ?? false,
            testGame: game.testGame ?? false,
            gameType: game.gameType ?? null,
            recording: game.recording ?? null,
            id: `g-${inserted.length}`,
            playedAt: '2026-07-05T00:00:00Z',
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
        async upsertLevelPbClaim() {},
      },
      userId: 'u-1',
    };
    render(<SoloGame video={fakeVideo} log={log} consoleHandoff />);
    const consolePill = await screen.findByRole('radio', { name: /from console/i });
    await waitFor(() => expect(consolePill.getAttribute('aria-checked')).toBe('true'));

    fireEvent.click(await screen.findByRole('radio', { name: /pal mode/i }));
    fireEvent.click(screen.getByText('Play'));
    await waitFor(() => expect(screen.getByText('LINES-131')).toBeTruthy(), { timeout: 3000 });
    // The mirror's aside wears the PAL tag, matching clone PAL play.
    expect(screen.getByTestId('pal-tag')).toBeTruthy();

    pipeline.state = 'curtain';
    await waitFor(() => expect(screen.getByTestId('mirror-game-over')).toBeTruthy(), {
      timeout: 3000,
    });
    await waitFor(() => expect(inserted).toHaveLength(1), { timeout: 3000 });
    // The row lands exactly like a clone PAL game's.
    expect(inserted[0]).toMatchObject({
      userId: 'u-1',
      seed: null,
      source: 'console',
      gameType: 'pal',
    });
  });
});
