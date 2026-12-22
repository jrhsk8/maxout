/** Throws out messy boards before asking the engine. */

import { boardMetrics, type Grid } from '@trainer/core';

export function passesGeometricPrefilter(
  board: Grid,
  maxHoles: number,
  maxBumpiness: number,
): boolean {
  const metrics = boardMetrics(board);
  return metrics.holes <= maxHoles && metrics.bumpiness <= maxBumpiness;
}
