/**
 * Checks the capture playback pacer: received capture events present at their original stream
 * timing behind a small buffer, so clumped realtime deliveries no longer render as board jumps
 * followed by freezes.
 */

import { describe, expect, it } from 'vitest';

import type { CaptureEvent } from './capture-duel.js';
import { createCapturePacer, PACER_DELAY_MS } from './capture-pacer.js';

function event(t: number): CaptureEvent {
  return { t, board: `board-${t}`, score: t, lines: 0, next: 'T' };
}

function stream(until: number, step = 250): CaptureEvent[] {
  const out: CaptureEvent[] = [];
  for (let t = 0; t < until; t += step) out.push(event(t));
  return out;
}

describe('createCapturePacer', () => {
  it('shows nothing before any events arrive', () => {
    const pacer = createCapturePacer();
    expect(pacer.current(0)).toBeNull();
    expect(pacer.current(10_000)).toBeNull();
  });

  it('paces a clumped delivery back to the original cadence', () => {
    const pacer = createCapturePacer();
    pacer.push(stream(1000), 5000);
    expect(pacer.current(5000)).toBeNull();
    expect(pacer.current(5000 + PACER_DELAY_MS)?.t).toBe(0);
    expect(pacer.current(5250 + PACER_DELAY_MS)?.t).toBe(250);
    expect(pacer.current(5500 + PACER_DELAY_MS)?.t).toBe(500);
    expect(pacer.current(5750 + PACER_DELAY_MS)?.t).toBe(750);
  });

  it('never rewinds, and overlapping deliveries do not duplicate', () => {
    const pacer = createCapturePacer();
    pacer.push(stream(500), 1000);
    const shown = pacer.current(1000 + PACER_DELAY_MS + 250)?.t;
    expect(shown).toBe(250);
    pacer.push(stream(500), 1100 + PACER_DELAY_MS);
    expect(pacer.current(1100 + PACER_DELAY_MS + 250)?.t).toBe(250);
    expect(pacer.current(1000 + PACER_DELAY_MS)?.t).toBe(250);
  });

  it('jumps forward after a delivery stall instead of crawling through the backlog', () => {
    const pacer = createCapturePacer();
    pacer.push(stream(250), 1000);
    // The channel stalls, then five seconds of stream flood in at once.
    pacer.push(stream(5250), 2000);
    expect(pacer.current(2000)?.t).toBe(5000);
  });

  it('adoptFinal shows the final state immediately (finished games do not replay)', () => {
    const pacer = createCapturePacer();
    pacer.adoptFinal(stream(3000), 9000);
    expect(pacer.current(9000)?.t).toBe(2750);
  });

  it('measured before/after: clumpy delivery, worst display gap', () => {
    // Readings are sent four times a second but arrive in clumps.
    const CLUMP_MS = 900;
    const TOTAL = 8000;
    const pacer = createCapturePacer();
    let latestOnly: CaptureEvent | null = null;

    const gaps = { before: 0, after: 0 };
    const lastChange = { before: 0, after: 0 };
    const lastShown = { before: -1, after: -1 };
    for (let now = 0; now <= TOTAL + 3000; now += 16) {
      if (now > 0 && now % CLUMP_MS < 16 && now <= TOTAL) {
        const clump = stream(now).filter((e) => e.t >= now - CLUMP_MS);
        pacer.push(clump, now);
        latestOnly = clump[clump.length - 1] ?? latestOnly;
      }
      const paced = pacer.current(now);
      if (paced && paced.t !== lastShown.after) {
        if (lastShown.after >= 0) gaps.after = Math.max(gaps.after, now - lastChange.after);
        lastShown.after = paced.t;
        lastChange.after = now;
      }
      if (latestOnly && latestOnly.t !== lastShown.before) {
        if (lastShown.before >= 0) gaps.before = Math.max(gaps.before, now - lastChange.before);
        lastShown.before = latestOnly.t;
        lastChange.before = now;
      }
    }

    // Before: the board changed once per clump (roughly the clump interval).
    expect(gaps.before).toBeGreaterThanOrEqual(CLUMP_MS - 32);
    expect(gaps.after).toBeLessThanOrEqual(250 + 48);
  });
});
