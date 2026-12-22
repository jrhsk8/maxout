/** Finds which seed made a sequence of pieces, by trying all of them. */

import type { Piece } from '@trainer/core';

import { type GymRngState, gymSpawnStep, spsv3AdvancesForStepNibble } from './gym-rng.js';
import { SPAWN_ID_TO_PIECE as pieceForSpawnId, SPAWN_ORIENTATION } from './nes-tables.js';

const PIECE_TO_SPAWN_ID: Readonly<Record<Piece, number>> = SPAWN_ORIENTATION;

/** The same math as gymSpawnStep, for all 16 million seeds. */
export function inlineGymStream(bytes: readonly [number, number, number], count: number): Piece[] {
  const stepNibble = (bytes[2] >> 4) & 0xf;
  const advances = spsv3AdvancesForStepNibble(stepNibble);
  const state: GymRngState = { hi: bytes[0], lo: bytes[1], counter: bytes[2], spawnId: 0 };
  const out: Piece[] = [];
  for (let p = 0; p < count; p++) {
    gymSpawnStep(state, advances);
    out.push(pieceForSpawnId[state.spawnId]);
  }
  return out;
}

function formatSeed(b0: number, b1: number, b2: number): string {
  return (
    b0.toString(16).padStart(2, '0') +
    b1.toString(16).padStart(2, '0') +
    b2.toString(16).padStart(2, '0')
  ).toUpperCase();
}

/** Every seed that starts with these pieces. */
export function recoverGymSeeds(observed: readonly Piece[]): string[] {
  if (observed.length === 0) return [];

  const targets = new Array<number>(observed.length);
  for (let i = 0; i < observed.length; i++) {
    const id = PIECE_TO_SPAWN_ID[observed[i]];
    if (id === undefined) return [];
    targets[i] = id;
  }

  const matches: string[] = [];
  const n = targets.length;
  // Reuse one object, because this runs 16 million times.
  const state: GymRngState = { hi: 0, lo: 0, counter: 0, spawnId: 0 };
  for (let b0 = 0; b0 < 256; b0++) {
    for (let b1 = 0; b1 < 256; b1++) {
      for (let b2 = 0; b2 < 256; b2++) {
        const stepNibble = (b2 >> 4) & 0xf;
        const advances = spsv3AdvancesForStepNibble(stepNibble);
        state.hi = b0;
        state.lo = b1;
        state.counter = b2;
        state.spawnId = 0;
        let matched = true;
        for (let p = 0; p < n; p++) {
          gymSpawnStep(state, advances);
          if (state.spawnId !== targets[p]) {
            matched = false;
            break;
          }
        }
        if (matched) matches.push(formatSeed(b0, b1, b2));
      }
    }
  }
  return matches;
}

/** Any single seed that reproduces `observed` exactly, or null when none does. */
export function recoverGymSeed(observed: readonly Piece[]): string | null {
  const seeds = recoverGymSeeds(observed);
  return seeds.length > 0 ? seeds[0] : null;
}
