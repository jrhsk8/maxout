/** Checks Solo's two guest-facing changes from the account lockdown. */
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VideoSource } from '../capture/index.js';
import { SoloGame } from './SoloGame.js';

import '@testing-library/jest-dom/vitest';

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

describe('Solo setup: From-console toggle vs a guest', () => {
  afterEach(cleanup);

  it('shows the toggle for a signed-in player', () => {
    render(<SoloGame video={idleVideo} />);
    expect(screen.getByTestId('solo-play-on')).toBeInTheDocument();
  });

  it('hides the toggle for a guest', () => {
    render(<SoloGame video={idleVideo} isAnonymous />);
    expect(screen.queryByTestId('solo-play-on')).not.toBeInTheDocument();
  });
});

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

describe('Solo postgame: sign-up nudge vs a guest', () => {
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

  it('a guest sees the nudge where a signed-in player would reach coaching', async () => {
    render(<SoloGame video={idleVideo} isAnonymous />);
    fireEvent.click(screen.getByText('Play'));
    fireEvent.click(screen.getByText('Ready (Enter)'));
    await tickFrames(31);
    await playToGameOver();

    expect(screen.getByTestId('solo-postgame-signup-nudge')).toHaveTextContent(/sign up/i);
  });

  it('a signed-in player sees no nudge', async () => {
    render(<SoloGame video={idleVideo} />);
    fireEvent.click(screen.getByText('Play'));
    fireEvent.click(screen.getByText('Ready (Enter)'));
    await tickFrames(31);
    await playToGameOver();

    expect(screen.queryByTestId('solo-postgame-signup-nudge')).not.toBeInTheDocument();
  });
});
