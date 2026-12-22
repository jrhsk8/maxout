/** Letter grades. */

import { CORRECT_SCORE_THRESHOLD } from '@trainer/core';

/** One letter band: its lower bound (inclusive) on the 0-100 score. */
interface Band {
  letter: string;
  min: number;
}

// A+ starts at 97, which is what passes.
const BANDS: readonly Band[] = [
  { letter: 'A+', min: CORRECT_SCORE_THRESHOLD },
  { letter: 'A', min: 93 },
  { letter: 'A-', min: 90 },
  { letter: 'B+', min: 87 },
  { letter: 'B', min: 83 },
  { letter: 'B-', min: 80 },
  { letter: 'C+', min: 77 },
  { letter: 'C', min: 73 },
  { letter: 'C-', min: 70 },
  { letter: 'D', min: 60 },
  { letter: 'F', min: 0 },
];

/** F when the move wasn't in the list. */
export function letterGrade(score: number | null): string {
  if (score === null) return 'F';
  return (BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1]).letter;
}

/** A combo score as `letter + one-decimal number`, e.g. `A+ 97.6`. */
export function formatScore(score: number): string {
  return `${letterGrade(score)} ${score.toFixed(1)}`;
}
