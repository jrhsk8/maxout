// @vitest-environment jsdom
/** Checks recording what the capture card sends. */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FullCalibration } from './calibration.js';
import type { FrameLike } from './ocr.js';
import { useCaptureRecording } from './useCaptureRecording.js';
import type { VideoSource } from './useVideoSource.js';

// Has to match the one in useCaptureRecording.ts.
const MAX_RECORD_FRAMES = 3600;

const CAL: FullCalibration = {
  board: { x: 32, y: 16, w: 160, h: 320 },
  next: { x: 224, y: 96, w: 64, h: 32 },
  threshold: 60,
  score: { x: 224, y: 32, w: 96, h: 16 },
  lines: { x: 224, y: 8, w: 48, h: 16 },
  level: { x: 224, y: 120, w: 32, h: 16 },
};

const FRAME: FrameLike = { width: 4, height: 4, data: new Uint8ClampedArray(64) };

function fakeSource(): { source: VideoSource; feed: (t: number) => void } {
  let deliver: ((frame: FrameLike, t: number) => void) | null = null;
  const source: VideoSource = {
    videoRef: { current: null },
    previewRef: () => {},
    devices: [],
    active: true,
    error: null,
    start: async () => {},
    startScreen: async () => {},
    stop: () => {},
    autoConnect: async () => {},
    readFrame: () => null,
    onFrame: (cb) => {
      deliver = cb;
      return () => {
        deliver = null;
      };
    },
  };
  return { source, feed: (t: number) => deliver?.(FRAME, t) };
}

describe('useCaptureRecording', () => {
  it('stops recording at exactly MAX_RECORD_FRAMES when the source keeps delivering frames', () => {
    const { source, feed } = fakeSource();
    const { result } = renderHook(() => useCaptureRecording(source, CAL));

    act(() => result.current.startRecording());
    expect(result.current.recording).toBe(true);

    act(() => {
      for (let i = 0; i < MAX_RECORD_FRAMES + 50; i++) feed(i);
    });

    expect(result.current.recording).toBe(false);
    expect(result.current.recFrames).toBe(MAX_RECORD_FRAMES);
  });

  describe('downloadRecording', () => {
    let createObjectURL: ReturnType<typeof vi.fn>;
    let revokeObjectURL: ReturnType<typeof vi.fn>;
    let click: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      createObjectURL = vi.fn(() => 'blob:fake-url');
      revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
      click = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('produces a blob download when the session holds frames', () => {
      const { source, feed } = fakeSource();
      const { result } = renderHook(() => useCaptureRecording(source, CAL));

      act(() => result.current.startRecording());
      act(() => {
        feed(0);
        feed(16);
        feed(32);
      });
      act(() => result.current.stopRecording());
      expect(result.current.recFrames).toBe(3);

      act(() => result.current.downloadRecording());

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
    });

    it('is a no-op when the recording is empty', () => {
      const { source } = fakeSource();
      const { result } = renderHook(() => useCaptureRecording(source, CAL));

      // Start and stop without ever feeding a frame: a real session, no captured frames.
      act(() => result.current.startRecording());
      act(() => result.current.stopRecording());
      expect(result.current.recFrames).toBe(0);

      act(() => result.current.downloadRecording());

      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
    });
  });
});
