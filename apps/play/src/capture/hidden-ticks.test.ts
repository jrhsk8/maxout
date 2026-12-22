/** Checks the hidden-tick pacer: capture reads must keep flowing while the page is hidden. */

// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';

import { startHiddenTicks, type TickSource } from './hidden-ticks.js';

/** Flip jsdom's document.hidden and announce it like a real browser would. */
function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

function fakeTicker() {
  const calls: string[] = [];
  const source: TickSource = {
    onTick: null,
    start(intervalMs) {
      calls.push(`start:${intervalMs}`);
    },
    stop() {
      calls.push('stop');
    },
    dispose() {
      calls.push('dispose');
    },
  };
  return { source, calls, fire: () => source.onTick?.() };
}

afterEach(() => setHidden(false));

describe('startHiddenTicks', () => {
  it('ticks only while the page is hidden, and stops when it returns', () => {
    let ticks = 0;
    const t = fakeTicker();
    const stop = startHiddenTicks(
      () => ticks++,
      33,
      () => t.source,
    );

    expect(t.calls).toEqual([]);
    t.fire();
    expect(ticks).toBe(0);

    setHidden(true);
    expect(t.calls).toEqual(['start:33']);
    t.fire();
    t.fire();
    expect(ticks).toBe(2);

    setHidden(false);
    expect(t.calls).toEqual(['start:33', 'stop']);
    t.fire();
    expect(ticks).toBe(2);

    stop();
    expect(t.calls).toEqual(['start:33', 'stop', 'dispose']);
  });

  it('starts immediately when subscribed with the page already hidden', () => {
    setHidden(true);
    let ticks = 0;
    const t = fakeTicker();
    const stop = startHiddenTicks(
      () => ticks++,
      50,
      () => t.source,
    );
    expect(t.calls).toEqual(['start:50']);
    t.fire();
    expect(ticks).toBe(1);
    stop();
  });

  it('stops listening after teardown: a later hide never restarts it', () => {
    const t = fakeTicker();
    const stop = startHiddenTicks(
      () => {},
      33,
      () => t.source,
    );
    stop();
    setHidden(true);
    expect(t.calls).toEqual(['dispose']);
  });
});
