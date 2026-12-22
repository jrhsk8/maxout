/** Only trusts a reading once it's been the same for a few frames. */

export interface StabilityResult<T> {
  /** The value currently trusted, or null before any value has stabilized. */
  stable: T | null;
  /** True only the first time. */
  justStabilized: boolean;
}

/** Believes a value after seeing it `threshold` times in a row. */
export interface StabilityCounter<T> {
  /** Feed one reading; returns the trust state after it. */
  observe(value: T): StabilityResult<T>;
  /** The value currently trusted, without feeding a new reading. */
  stable(): T | null;
}

export function createStabilityCounter<T>(threshold: number): StabilityCounter<T> {
  let stableValue: T | null = null;
  let candidate: T | null = null;
  let candidateCount = 0;

  return {
    observe(value) {
      if (value === stableValue) {
        candidate = null;
        candidateCount = 0;
        return { stable: stableValue, justStabilized: false };
      }
      if (value === candidate) candidateCount += 1;
      else {
        candidate = value;
        candidateCount = 1;
      }
      if (candidateCount >= threshold) {
        stableValue = candidate;
        candidate = null;
        candidateCount = 0;
        return { stable: stableValue, justStabilized: true };
      }
      return { stable: stableValue, justStabilized: false };
    },
    stable: () => stableValue,
  };
}
