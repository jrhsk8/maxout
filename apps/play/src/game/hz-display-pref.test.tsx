/** Checks the tap speed display's pref gate on the solo clone surface. */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_BINDINGS } from '../board/index.js';
import type { VideoSource } from '../capture/index.js';
import { PrefsProvider } from '../prefs/index.js';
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

describe('tap speed display pref gate', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders no hz-display during a run with the default (off) pref', async () => {
    render(<SoloGame video={idleVideo} />);
    fireEvent.click(screen.getByText('Play'));
    await waitFor(() => expect(screen.getByTestId('solo-game')).toBeTruthy());
    expect(screen.queryByTestId('hz-display')).toBeNull();
  });

  it('renders the hz-display in the aside during a run with the pref on', async () => {
    render(
      <PrefsProvider bindings={DEFAULT_BINDINGS} muted={false} hzDisplay>
        <SoloGame video={idleVideo} />
      </PrefsProvider>,
    );
    fireEvent.click(screen.getByText('Play'));
    await waitFor(() => expect(screen.getByTestId('solo-game')).toBeTruthy());
    expect(screen.getByTestId('hz-display')).toBeTruthy();
  });
});
