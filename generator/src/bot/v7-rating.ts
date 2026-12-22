/** Turns a median score into a rating, using the Tetris Elos v7 curve. */

/** [18-start median score, v7 rating] anchors, ascending. */
const MEDIAN_TO_V7: ReadonlyArray<readonly [number, number]> = [
  [2_000, 250],
  [10_000, 330],
  [40_000, 450],
  [90_000, 575],
  [160_000, 700],
  [250_000, 850],
  [360_000, 1000],
  [480_000, 1200],
  [600_000, 1450],
  [750_000, 1650],
  [950_000, 1900],
  [1_050_000, 2100],
  [1_150_000, 2300],
  [1_250_000, 2500],
  [1_350_000, 2680],
  [1_450_000, 2790],
  [1_550_000, 2880],
];

/** Lines are worth more on higher levels, so adjust bots that start lower. */
function eighteenEquivalent(median: number, homeLevel: number): number {
  return Math.round(median * (19 / (homeLevel + 1)));
}

export function ratingLevel(homeLevels: readonly number[]): number {
  const maxHome = Math.max(...homeLevels.filter((l) => l <= 18));
  return maxHome >= 15 ? 18 : maxHome;
}

export function v7RatingFromMedian(median: number, homeLevel: number): number {
  const m = eighteenEquivalent(median, homeLevel);
  const first = MEDIAN_TO_V7[0];
  if (m <= first[0]) return first[1];
  for (let i = 1; i < MEDIAN_TO_V7.length; i++) {
    const [m1, r1] = MEDIAN_TO_V7[i];
    if (m <= m1) {
      const [m0, r0] = MEDIAN_TO_V7[i - 1];
      return Math.round(r0 + ((m - m0) / (m1 - m0)) * (r1 - r0));
    }
  }
  const [mLast, rLast] = MEDIAN_TO_V7[MEDIAN_TO_V7.length - 1];
  return Math.round(rLast + ((m - mLast) / 100_000) * 25);
}

export function v7Expected(ratingDiff: number): number {
  return 1 / (1 + 10 ** (-ratingDiff / 400));
}
