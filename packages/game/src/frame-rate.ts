/** How many frames a second the NES runs at. */

import type { NesRegion } from './nes-tables.js';

/** A real NES runs at 60.0988 frames a second. */
export const FRAME_MS = 1000 / 60.0988;

/** The true PAL NES frame period in milliseconds. */
export const PAL_FRAME_MS = 1000 / 50.007;

export function frameMsForRegion(region: NesRegion | undefined): number | undefined {
  return region === 'pal' ? PAL_FRAME_MS : undefined;
}

/** TetrisGym uses 60.098. */
export const GYM_HZ = 60.098;

export const GYM_PAL_HZ = 50.006;
