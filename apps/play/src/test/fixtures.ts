/** Made-up data for tests. */

import { boardMetrics, emptyBoard, encodeBoard, type Line } from '@trainer/core';
import type { Puzzle } from '@trainer/data';

const DEFAULT_LINE: Line = [
  { rotation: 0, col: 3 },
  { rotation: 0, col: 6 },
];

export function makeTestPuzzle(overrides: Partial<Puzzle> = {}): Puzzle {
  return {
    id: 'p1',
    number: 1,
    board: encodeBoard(emptyBoard()),
    piece1: 'T',
    piece2: 'L',
    optimalLine: DEFAULT_LINE,
    optimalMetrics: boardMetrics(emptyBoard()),
    glicko: { rating: 1500, deviation: 350, volatility: 0.06 },
    colors: '',
    combos: { entries: [], total: 0 },
    tags: [],
    markers: [],
    acceptCount: null,
    margin: null,
    ...overrides,
  };
}
