/** Checks the console-position NEXT box on solo play. */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VideoSource } from '../capture/index.js';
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

describe('solo play NEXT box rides the rail at the console spot', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    // Jsdom has no 2d context; drawGame tolerates null and the loop runs on.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the NEXT box inside the rail and none in the header', () => {
    const { container } = render(<SoloGame video={idleVideo} />);
    fireEvent.click(screen.getByText('Play'));

    const rail = container.querySelector('.bcast-rail');
    expect(rail).toBeTruthy();
    expect(rail?.querySelector('.next-box')).toBeTruthy();
    expect(container.querySelector('.bcast-header .next-box')).toBeNull();
  });
});
