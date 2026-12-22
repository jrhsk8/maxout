// @vitest-environment jsdom
/** Checks the Console view's setup checklist and Ready state at the user-visible level. */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type FullCalibration, saveCalibration } from './calibration.js';
import { CaptureView } from './CaptureView.js';

const pipeline = vi.hoisted(() => ({ lines: 0 as number | null, score: 0 as number | null }));
const videoState = vi.hoisted(() => ({ active: true }));

vi.mock('./useVideoSource.js', () => ({
  useVideoSource: () => ({
    videoRef: { current: null },
    previewRef: () => {},
    devices: [],
    active: videoState.active,
    error: null,
    start: async () => {},
    startScreen: async () => {},
    stop: () => {},
    autoConnect: async () => {},
    readFrame: () => ({ width: 4, height: 4, data: new Uint8ClampedArray(64) }),
    onFrame: (
      cb: (frame: { width: number; height: number; data: Uint8ClampedArray }, t: number) => void,
    ) => {
      for (let i = 0; i < 3; i++)
        cb({ width: 4, height: 4, data: new Uint8ClampedArray(64) }, i * 16);
      return () => {};
    },
  }),
}));

vi.mock('./read-frame.js', () => ({
  digitizeFrame: () => ({
    quality: { readable: true, reason: 'ok' },
    board: new Uint8Array(200),
    next: 'T',
    digits: { score: pipeline.score, lines: pipeline.lines, level: 9 },
  }),
}));

const CAL: FullCalibration = {
  board: { x: 32, y: 16, w: 160, h: 320 },
  next: { x: 224, y: 96, w: 64, h: 32 },
  threshold: 60,
  score: { x: 224, y: 32, w: 96, h: 16 },
  lines: { x: 224, y: 8, w: 48, h: 16 },
  level: { x: 224, y: 120, w: 32, h: 16 },
};

const rowStatus = (testId: string) => screen.getByTestId(testId).getAttribute('data-status');

describe('CaptureView setup checklist', () => {
  beforeEach(() => {
    localStorage.clear();
    pipeline.lines = 0;
    pipeline.score = 0;
    videoState.active = true;
  });
  afterEach(cleanup);

  it('walks to the Ready banner on a line clear, and the buttons navigate', async () => {
    vi.useFakeTimers();
    try {
      saveCalibration(localStorage, CAL);
      const onReadyGo = vi.fn();
      render(<CaptureView onReadyGo={onReadyGo} />);

      const digitsPassed = waitFor(() => expect(rowStatus('check-digits')).toBe('passed'), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await digitsPassed;
      expect(rowStatus('check-video')).toBe('passed');
      expect(rowStatus('check-calibration')).toBe('passed');
      expect(rowStatus('check-line-proof')).toBe('in-progress');
      expect(screen.queryByTestId('capture-ready')).toBeNull();

      expect(screen.getByTestId('nes-level').textContent).toBe('9');

      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 1;
      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 2;
      const ready = waitFor(() => expect(screen.getByTestId('capture-ready')).toBeTruthy(), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await ready;
      expect(rowStatus('check-line-proof')).toBe('passed');

      fireEvent.click(screen.getByRole('button', { name: 'Ranked' }));
      expect(onReadyGo).toHaveBeenCalledWith('duels');
      fireEvent.click(screen.getByRole('button', { name: 'Solo play' }));
      expect(onReadyGo).toHaveBeenCalledWith('solo');
    } finally {
      vi.useRealTimers();
    }
  });

  it('with mode context the Ready banner shows only one button back to that mode', async () => {
    vi.useFakeTimers();
    try {
      saveCalibration(localStorage, CAL);
      const onReadyGo = vi.fn();
      render(<CaptureView mode="solo" onReadyGo={onReadyGo} />);

      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 1;
      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 2;
      const ready = waitFor(() => expect(screen.getByTestId('capture-ready')).toBeTruthy(), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await ready;

      expect(screen.queryByRole('button', { name: 'Ranked' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Solo play' }));
      expect(onReadyGo).toHaveBeenCalledWith('solo');
      expect(onReadyGo).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('with Ranked mode context the Ready banner shows only the Ranked hand-off', async () => {
    vi.useFakeTimers();
    try {
      saveCalibration(localStorage, CAL);
      const onReadyGo = vi.fn();
      render(<CaptureView mode="duels" onReadyGo={onReadyGo} />);

      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 1;
      await vi.advanceTimersByTimeAsync(800);
      pipeline.lines = 2;
      const ready = waitFor(() => expect(screen.getByTestId('capture-ready')).toBeTruthy(), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await ready;

      expect(screen.queryByRole('button', { name: 'Solo play' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Ranked' }));
      expect(onReadyGo).toHaveBeenCalledWith('duels');
    } finally {
      vi.useRealTimers();
    }
  });

  it('the board-reading fine-tune nudges the threshold by symptom and persists it', async () => {
    saveCalibration(localStorage, CAL);
    render(<CaptureView />);
    const storedThreshold = () =>
      JSON.parse(localStorage.getItem('capture-calibration') ?? '{}').threshold;
    // The read level shows between the buttons so a press visibly moves it.
    expect((await screen.findByTestId('capture-brightness-value')).textContent).toBe('60');
    // Missing blocks means the reader is too strict: the threshold drops so dimmer cells count.
    fireEvent.click(screen.getByTestId('capture-missing-blocks'));
    expect(storedThreshold()).toBe(50);
    expect(screen.getByTestId('capture-brightness-value').textContent).toBe('50');
    fireEvent.click(screen.getByTestId('capture-phantom-blocks'));
    expect(storedThreshold()).toBe(60);
    expect(screen.getByTestId('capture-brightness-value').textContent).toBe('60');
    fireEvent.click(screen.getByTestId('capture-missing-blocks'));
    expect(storedThreshold()).toBe(50);
  });

  it('records frames from the capture loop and offers a download', async () => {
    saveCalibration(localStorage, CAL);
    render(<CaptureView />);
    fireEvent.click(await screen.findByTestId('capture-record-start'));
    fireEvent.click(screen.getByTestId('capture-record-stop'));
    expect(screen.getByTestId('capture-record-download').textContent).toMatch(/3 frames/);
  });

  it('finalizes a recording when the video source disconnects mid-session', async () => {
    saveCalibration(localStorage, CAL);
    render(<CaptureView />);
    fireEvent.click(await screen.findByTestId('capture-record-start'));
    expect(screen.getByTestId('capture-record-stop')).toBeTruthy();

    videoState.active = false;
    await waitFor(() => expect(screen.queryByTestId('capture-record-stop')).toBeNull(), {
      timeout: 3000,
    });
  });

  it('idles the mini solo screen while the console sits on a menu', async () => {
    // On a menu there's no score or lines, so whatever the board reads is noise.
    saveCalibration(localStorage, CAL);
    pipeline.score = null;
    pipeline.lines = null;
    render(<CaptureView />);

    await waitFor(() => expect(screen.getByTestId('capture-digitized-idle')).toBeTruthy(), {
      timeout: 3000,
    });
    expect(screen.getByTestId('nes-score').textContent).toBe('000000');
  });

  it('the mini solo screen shows the live read while a real game is on screen', async () => {
    saveCalibration(localStorage, CAL);
    pipeline.score = 1200;
    pipeline.lines = 4;
    render(<CaptureView />);

    await waitFor(() => expect(screen.getByTestId('nes-score').textContent).toBe('001200'), {
      timeout: 3000,
    });
    expect(screen.queryByTestId('capture-digitized-idle')).toBeNull();
    expect(screen.getByTestId('capture-mini-solo')).toBeTruthy();
  });

  it('a calibration without digit strips fails the digits row and never shows Ready', async () => {
    vi.useFakeTimers();
    try {
      saveCalibration(localStorage, {
        board: CAL.board,
        next: CAL.next,
        threshold: CAL.threshold,
      });
      render(<CaptureView />);

      const digitsFailed = waitFor(() => expect(rowStatus('check-digits')).toBe('failed'), {
        timeout: 3000,
      });
      await vi.advanceTimersByTimeAsync(3000);
      await digitsFailed;
      expect(screen.getByTestId('check-digits').textContent).toMatch(/recalibrate/i);
      pipeline.lines = 5;
      await vi.advanceTimersByTimeAsync(300);
      expect(screen.queryByTestId('capture-ready')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
