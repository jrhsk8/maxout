// @vitest-environment jsdom
/** Checks the game's clock when the page freezes and when the tab is hidden. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startFrameDriver } from './frame-driver.js';

let now = 0;
let rafQueue: FrameRequestCallback[] = [];
let hidden = false;

function flushRaf() {
  const cbs = rafQueue;
  rafQueue = [];
  for (const cb of cbs) cb(now);
}

function setHidden(value: boolean) {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('startFrameDriver', () => {
  beforeEach(() => {
    now = 0;
    rafQueue = [];
    hidden = false;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      rafQueue = [];
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('clamps a foreground stall to the pacing limit instead of fast-forwarding', () => {
    let steps = 0;
    const driver = startFrameDriver({ step: () => steps++, present: () => {} });

    // A 5s foreground stall (device sleep, long GC) yields at most ~6 frames.
    now = 5000;
    flushRaf();
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThanOrEqual(6);
    driver.stop();
  });

  it('keeps ticking through the full elapsed time while the tab is hidden', () => {
    let steps = 0;
    const presented: boolean[] = [];
    const driver = startFrameDriver({
      step: () => steps++,
      present: (isHidden) => presented.push(isHidden),
    });

    setHidden(true);
    // Two minutes pass; the browser fires the throttled interval once at the end (worst-case
    // throttling).
    now = 120_000;
    vi.advanceTimersByTime(120_000);
    expect(steps).toBeGreaterThanOrEqual(7200);
    expect(presented).toContain(true);
    driver.stop();
  });

  it('settles the backlog and reports the hidden span on return, then resumes rAF', () => {
    let steps = 0;
    let returnedMs: number | null = null;
    const driver = startFrameDriver({
      step: () => steps++,
      present: () => {},
      onBackgroundReturn: (hiddenMs) => (returnedMs = hiddenMs),
    });

    now = 1000;
    flushRaf();
    const beforeHide = steps;

    setHidden(true);
    // No interval fires before the user returns (a quick alt-tab).
    now = 31_000;
    setHidden(false);

    // The 30s hidden span is fully settled, not clamped to the pacing limit.
    expect(steps - beforeHide).toBeGreaterThanOrEqual(1800);
    expect(returnedMs).not.toBeNull();
    expect(returnedMs!).toBeGreaterThanOrEqual(30_000);
    const resumed = steps;
    now = 31_050;
    flushRaf();
    expect(steps).toBeGreaterThan(resumed);
    driver.stop();
  });

  it('stop() tears everything down: no steps from timers, rAF, or visibility', () => {
    let steps = 0;
    const driver = startFrameDriver({ step: () => steps++, present: () => {} });
    driver.stop();

    setHidden(true);
    now = 60_000;
    vi.advanceTimersByTime(60_000);
    setHidden(false);
    flushRaf();
    expect(steps).toBe(0);
  });

  it('a driver started while hidden begins on the background path', () => {
    hidden = true;
    let steps = 0;
    const driver = startFrameDriver({ step: () => steps++, present: () => {} });
    now = 2000;
    vi.advanceTimersByTime(2000);
    expect(steps).toBeGreaterThanOrEqual(115);
    driver.stop();
  });

  it("background: 'pause' drops hidden time: the game freezes and resumes in place", () => {
    let steps = 0;
    const presented: boolean[] = [];
    const driver = startFrameDriver({
      background: 'pause',
      step: () => steps++,
      present: (isHidden) => presented.push(isHidden),
    });

    now = 1000;
    flushRaf();
    const beforeHide = steps;

    setHidden(true);
    now = 61_000;
    vi.advanceTimersByTime(60_000);
    expect(steps).toBe(beforeHide);
    expect(presented).not.toContain(true);

    // Returning does not fast-forward the hidden minute either; the next foreground frame advances
    // normal frame-sized time only.
    setHidden(false);
    expect(steps).toBe(beforeHide);
    now = 61_050;
    flushRaf();
    expect(steps - beforeHide).toBeLessThanOrEqual(6);
    expect(steps).toBeGreaterThan(beforeHide);
    driver.stop();
  });
});
