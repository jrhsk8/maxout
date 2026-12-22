/** Checks the Gym seeded piece RNG port. */

import { describe, expect, it } from 'vitest';

import {
  createGymPieceRng,
  gymPieceSequence,
  isV4SafeSeed,
  parseGymSeed,
  randomV4SafeSeed,
  toV4SafeSeed,
} from './gym-rng.js';

describe('parseGymSeed', () => {
  it('parses 6 hex digits into three bytes', () => {
    expect(parseGymSeed('CAFE01')).toEqual([0xca, 0xfe, 0x01]);
    expect(parseGymSeed('00ff7d')).toEqual([0x00, 0xff, 0x7d]);
  });

  it('rejects anything that is not exactly 6 hex digits', () => {
    for (const bad of ['', 'CAFE', 'CAFE012', 'GAFE01', '12 456', '0xCAFE']) {
      expect(() => parseGymSeed(bad)).toThrow(/invalid Gym seed/);
    }
  });
});

describe('gymPieceSequence', () => {
  it('is deterministic: the same seed always yields the same sequence', () => {
    expect(gymPieceSequence('123456', 1000)).toEqual(gymPieceSequence('123456', 1000));
  });

  it('streams identically via createGymPieceRng', () => {
    const rng = createGymPieceRng('CAFE01');
    const streamed = Array.from({ length: 50 }, () => rng.next());
    expect(streamed).toEqual(gymPieceSequence('CAFE01', 50));
  });

  // If these change, every saved seed changes.
  it('matches the locked golden sequences', () => {
    expect(gymPieceSequence('CAFE01', 20).join('')).toBe('ISLJZIJIITOSITIZTZIZ');
    expect(gymPieceSequence('123456', 20).join('')).toBe('ZTZIJIJOZTSOSZJZOSLI');
    expect(gymPieceSequence('ABCDEF', 20).join('')).toBe('ITLOIOISISJTITJOLOOO');
    expect(gymPieceSequence('77DD00', 20).join('')).toBe('OJILZLSILJISZTISLILT');
  });

  it('keeps the piece distribution near uniform over a long run', () => {
    const seq = gymPieceSequence('CAFE01', 10000);
    const freq = new Map<string, number>();
    for (const p of seq) freq.set(p, (freq.get(p) ?? 0) + 1);
    expect(freq.size).toBe(7);
    for (const [, n] of freq) {
      expect(n).toBeGreaterThan(10000 / 7 - 400);
      expect(n).toBeLessThan(10000 / 7 + 400);
    }
  });

  it('suppresses (but does not forbid) adjacent repeats, like the NES reroll', () => {
    const seq = gymPieceSequence('CAFE01', 10000);
    let repeats = 0;
    for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]) repeats++;
    expect(repeats).toBeGreaterThan(0); // one reroll only, so repeats still happen
    expect(repeats / seq.length).toBeLessThan(0.08); // far below the uniform 1/7
  });

  it('every byte of the seed changes the sequence, including both nibbles of byte 3', () => {
    const base = gymPieceSequence('12345A', 64).join('');
    expect(gymPieceSequence('22345A', 64).join('')).not.toBe(base);
    expect(gymPieceSequence('12445A', 64).join('')).not.toBe(base);
    expect(gymPieceSequence('12347A', 64).join('')).not.toBe(base);
    expect(gymPieceSequence('12345B', 64).join('')).not.toBe(base);
  });

  it('a zero LFSR degenerates to a fixed cycle (real Gym behavior; seed pickers must avoid 0000xx)', () => {
    expect(gymPieceSequence('000100', 16).join('')).toBe('JZOSLISTJZOSLIST');
  });
});

describe('Gym ROM v4 compatibility', () => {
  // A deterministic xorshift stand-in for Math.random, so the fuzz below is reproducible.
  const rng = (seed: number) => () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) % 1_000_000) / 1_000_000;
  };
  const hex = (n: number) => n.toString(16).padStart(6, '0');

  it('isV4SafeSeed: safe iff the step nibble is nonzero (Gym indicator logic)', () => {
    expect(isV4SafeSeed('CAFE01')).toBe(false); // step nibble 0 of byte 3 = 0x01
    expect(isV4SafeSeed('77DD00')).toBe(false); // the console-verified SPSv3-only golden
    expect(isV4SafeSeed('CAFE10')).toBe(true);
    expect(isV4SafeSeed('123456')).toBe(true);
    expect(isV4SafeSeed('ABCDEF')).toBe(true);
  });

  it('isV4SafeSeed: degenerate stuck-LFSR seeds (0000xx / 0001xx) are never safe', () => {
    expect(isV4SafeSeed('000010')).toBe(false);
    expect(isV4SafeSeed('0001F0')).toBe(false);
    expect(isV4SafeSeed('000210')).toBe(true);
  });

  it('the v4 (SPSv2) stream equals the v5+ stream exactly when the seed is v4-safe', () => {
    const r = rng(0xc0ffee);
    for (let i = 0; i < 500; i++) {
      const seed = hex(Math.floor(r() * 0x1000000));
      const [b0, b1] = parseGymSeed(seed);
      if (b0 === 0 && (b1 & 0xfe) === 0) continue;
      const same =
        gymPieceSequence(seed, 40).join('') === gymPieceSequence(seed, 40, 'v4').join('');
      expect(same, `seed ${seed}`).toBe(isV4SafeSeed(seed));
    }
  });

  it('a divergent seed really does split: 40 pieces differ on CAFE01', () => {
    const v5 = gymPieceSequence('CAFE01', 40).join('');
    const v4 = gymPieceSequence('CAFE01', 40, 'v4').join('');
    expect(v5).not.toBe(v4);
  });

  it('toV4SafeSeed passes safe seeds through and minimally repairs unsafe ones', () => {
    expect(toV4SafeSeed('123456')).toBe('123456');
    expect(toV4SafeSeed('cafe10')).toBe('CAFE10');
    expect(toV4SafeSeed('CAFE01')).toBe('CAFE81');
    expect(isV4SafeSeed(toV4SafeSeed('77DD00'))).toBe(true);
  });

  it('randomV4SafeSeed only ever mints v4-safe seeds', () => {
    const r = rng(0x5eedbad);
    for (let i = 0; i < 2000; i++) {
      const seed = randomV4SafeSeed(r);
      expect(seed).toMatch(/^[0-9A-F]{6}$/);
      expect(isV4SafeSeed(seed), seed).toBe(true);
    }
  });
});
