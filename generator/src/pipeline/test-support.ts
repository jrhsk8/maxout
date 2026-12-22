/** Shared pieces for the pipeline tests. */

import type { NewPuzzle, Puzzle } from '@trainer/data';

export function stampPuzzle(p: NewPuzzle, i: number): Puzzle {
  return {
    id: `id-${i}`,
    number: i + 1,
    board: p.board,
    piece1: p.piece1,
    piece2: p.piece2,
    optimalLine: p.optimalLine,
    optimalMetrics: p.optimalMetrics,
    glicko: {
      rating: p.glicko?.rating ?? 1500,
      deviation: p.glicko?.deviation ?? 350,
      volatility: p.glicko?.volatility ?? 0.06,
    },
    difficulty: p.difficulty ?? null,
    colors: p.colors ?? '',
    combos: p.combos ?? { entries: [], total: 0 },
    tags: p.tags ?? [],
    markers: p.markers ?? [],
    acceptCount: p.acceptCount ?? null,
    margin: p.margin ?? null,
  };
}

export function recordingInsertDb() {
  const calls: NewPuzzle[][] = [];
  const stored: NewPuzzle[] = [];
  return {
    calls,
    stored,
    async insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
      calls.push(puzzles);
      stored.push(...puzzles);
      return puzzles.map(stampPuzzle);
    },
  };
}
