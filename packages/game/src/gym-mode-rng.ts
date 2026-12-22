/**
 * Random numbers for practice modes. Kept apart from the pieces, so a mode never changes the
 * sequence.
 */

import type { GymSeedBytes } from './gym-rng.js';

/** A stream of small random draws for one game's practice-mode mechanics. */
export interface ModeRng {
  /** The next byte, 0-255. */
  nextByte(): number;
  /** The next value 0-9, uniform (rejection-sampled, matching the ROM's random10 shape). */
  next0to9(): number;
}

/** Mulberry32, a small random number generator. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Creates a mode RNG stream from a game's three Gym seed bytes. */
export function createModeRng(seedBytes: GymSeedBytes): ModeRng {
  // XOR and not OR, or some seeds would come out the same.
  const seed = (((seedBytes[0] << 16) | (seedBytes[1] << 8) | seedBytes[2]) ^ 0x9e3779b9) >>> 0;
  const next = mulberry32(seed);
  return {
    nextByte: () => next() & 0xff,
    next0to9: () => {
      let n = next() & 0xf;
      while (n >= 10) n = next() & 0xf;
      return n;
    },
  };
}
