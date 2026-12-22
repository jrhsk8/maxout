// @vitest-environment jsdom
/** Checks the result chiptune's win/below-win note counts and Web-Audio-unavailable no-op. */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { playResultSound } from './sound.js';

function fakeAudio() {
  const oscillators: Array<{ type: string; freq: number }> = [];
  class FakeAudioContext {
    currentTime = 0;
    destination = {};
    createOscillator() {
      const node = {
        type: 'sine',
        frequency: { value: 0 },
        connect: () => ({ connect: () => {} }),
        start: () => {},
        stop: () => {},
      };
      oscillators.push({
        get type() {
          return node.type;
        },
        get freq() {
          return node.frequency.value;
        },
      } as { type: string; freq: number });
      return node;
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => ({ connect: () => {} }),
      };
    }
    close() {
      return Promise.resolve();
    }
  }
  return { FakeAudioContext, oscillators };
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
});

describe('playResultSound', () => {
  it('plays a multi-note ascending arpeggio for an A+ win', () => {
    const { FakeAudioContext, oscillators } = fakeAudio();
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
    playResultSound(true);
    expect(oscillators.length).toBeGreaterThan(1);
    expect(oscillators.every((o) => o.type === 'square')).toBe(true);
    const freqs = oscillators.map((o) => o.freq);
    for (let i = 1; i < freqs.length; i++) expect(freqs[i]).toBeGreaterThan(freqs[i - 1]);
  });

  it('plays a single soft blip for a below-A+ result', () => {
    const { FakeAudioContext, oscillators } = fakeAudio();
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
    playResultSound(false);
    expect(oscillators).toHaveLength(1);
    expect(oscillators[0].type).toBe('triangle');
  });

  it('is a silent no-op when Web Audio is unavailable', () => {
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    expect(() => playResultSound(true)).not.toThrow();
  });
});
