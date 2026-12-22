/**
 * The small random helpers the constructive board generators all need: a random integer, a random
 * element, and a shuffle. Callers may supply a seeded source when a generation run must be
 * reproducible; existing callers use Math.random.
 */

/** A source of uniformly distributed values in [0, 1). */
export type RandomSource = () => number;

/** A uniformly random integer in [0, n). */
export function randInt(n: number, random: RandomSource = Math.random): number {
  return Math.floor(random() * n);
}

export function pick<T>(a: readonly T[], random: RandomSource = Math.random): T {
  return a[randInt(a.length, random)];
}

export function shuffle<T>(a: readonly T[], random: RandomSource = Math.random): T[] {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1, random);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let c = from; c <= to; c++) out.push(c);
  return out;
}
