/**
 * Checks `execTrackFromLog` against a scripted controller log driven through the real
 * frame-accurate engine.
 */

import { describe, expect, it } from 'vitest';

import { BUTTON, type NesGameOptions } from '@trainer/game';

import { execTrackFromLog } from './exec-from-log.js';

const OPTIONS: NesGameOptions = { seed: 'CAFE01', startLevel: 0 };

function taps(button: number, count: number, period: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(button);
    for (let k = 1; k < period; k++) out.push(0);
  }
  return out;
}

function buildLog(): Uint8Array {
  const preRoll = new Array(90).fill(0);
  const burst = taps(BUTTON.RIGHT, 2, 6);
  const tail = new Array(20).fill(0);
  return Uint8Array.from([...preRoll, ...burst, ...tail]);
}

describe('execTrackFromLog', () => {
  it('dedupes to far fewer entries than frames logged', () => {
    const track = execTrackFromLog(OPTIONS, buildLog());
    expect(track.length).toBeGreaterThan(0);
    expect(track.length).toBeLessThan(buildLog().length);
  });

  it('carries the right-held edge on the burst frames and releases after each tap', () => {
    const log = buildLog();
    const track = execTrackFromLog(OPTIONS, log);
    const heldRightEntries = track.filter((s) => s.right);
    // Two taps, so the held-right edge should appear (and release) twice.
    expect(heldRightEntries.length).toBe(2);
  });

  it('latches the same NN.NN hz reading the live tracker computes for a 6-frame two-tap burst', () => {
    const track = execTrackFromLog(OPTIONS, buildLog());
    const withHz = track.find((s) => s.hz !== null);
    expect(withHz).toBeDefined();
    // 60.098 x (2 - 1) / 6 frames spanned, rounded to 2 decimals.
    expect(withHz!.hz).toBeCloseTo(10.02, 2);
    // The reading latches on the second tap's own frame.
    expect(withHz!.right).toBe(true);
    expect(withHz!.tap).toBe(2);
  });

  it('stops at the log end when the game has not topped out', () => {
    const log = buildLog();
    const track = execTrackFromLog(OPTIONS, log);
    const lastFrame = log.length - 1;
    expect(track[track.length - 1].t).toBeLessThanOrEqual(lastFrame * (1000 / 60.098) + 1);
  });
});
