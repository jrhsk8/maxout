/**
 * Checks seed recovery: sweeping the full v5plus seed space inverts an observed spawn stream back
 * to the equivalence class that generated it.
 */

import { describe, expect, it } from 'vitest';

import type { Piece } from '@trainer/core';

import { mulberry32 as mulberry32Raw } from './gym-mode-rng.js';
import { gymPieceSequence, parseGymSeed, randomV4SafeSeed } from './gym-rng.js';
import { inlineGymStream, recoverGymSeed, recoverGymSeeds } from './seed-infer.js';

// A small deterministic RNG so the random-seed sweeps are reproducible.
function mulberry32(seed: number): () => number {
  const next = mulberry32Raw(seed);
  return () => next() / 4294967296;
}

describe('recoverGymSeeds', () => {
  it('recovers a 4-member class that includes the true seed and regenerates its stream', () => {
    const rng = mulberry32(20260708);
    for (let trial = 0; trial < 3; trial++) {
      const seed = randomV4SafeSeed(rng);
      const observed = gymPieceSequence(seed, 20);

      const seeds = recoverGymSeeds(observed);

      // A real Gym game recovers to exactly 4 exactly the same seeds.
      expect(seeds).toHaveLength(4);
      expect(seeds).toContain(seed.toUpperCase());
      for (const member of seeds) {
        expect(gymPieceSequence(member, 20)).toEqual(observed);
      }
    }
  });

  it('recoverGymSeed returns a member of that class', () => {
    const seed = randomV4SafeSeed(mulberry32(7));
    const observed = gymPieceSequence(seed, 18);

    const member = recoverGymSeed(observed);

    expect(member).not.toBeNull();
    expect(recoverGymSeeds(observed)).toContain(member!);
    expect(gymPieceSequence(member!, 18)).toEqual(observed);
  });

  it('returns empty for a hand-built non-Gym sequence', () => {
    // Gym rerolls a same-as-last spawn, so 15 identical pieces cannot occur.
    const impossible: Piece[] = Array.from({ length: 15 }, () => 'I');
    expect(recoverGymSeeds(impossible)).toEqual([]);
  });

  it('returns empty for a one-piece-corrupted stream under exact match', () => {
    const seed = randomV4SafeSeed(mulberry32(99));
    const observed = gymPieceSequence(seed, 20);
    const corrupted = [...observed];
    // Flip one interior piece to a different tetromino; exact match must fail.
    corrupted[6] = corrupted[6] === 'T' ? 'L' : 'T';

    expect(recoverGymSeeds(corrupted)).toEqual([]);
  });

  it('does not recover the true seed from an off-by-one-aligned stream, but any match is self-consistent', () => {
    const seed = randomV4SafeSeed(mulberry32(1234));
    const observed = gymPieceSequence(seed, 21);
    const misaligned = observed.slice(1);

    const seeds = recoverGymSeeds(misaligned);

    expect(seeds).not.toContain(seed.toUpperCase());
    for (const member of seeds) {
      expect(gymPieceSequence(member, misaligned.length)).toEqual(misaligned);
    }
  });

  it('returns empty for no observed pieces', () => {
    expect(recoverGymSeeds([])).toEqual([]);
    expect(recoverGymSeed([])).toBeNull();
  });
});

describe('inline sweep generator', () => {
  it('is bit-identical to createGymPieceRng over 200 random seeds', () => {
    const rng = mulberry32(424242);
    for (let i = 0; i < 200; i++) {
      const seed = randomV4SafeSeed(rng);
      const bytes = parseGymSeed(seed);
      expect(inlineGymStream(bytes, 30)).toEqual(gymPieceSequence(seed, 30));
    }
  });
});
