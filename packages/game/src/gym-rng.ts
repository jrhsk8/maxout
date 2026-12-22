/**
 * Gym's piece sequence. The same seed gives the same pieces as a real console running Gym v5 or
 * later. Some seeds differ on v4.
 */

import type { Piece } from '@trainer/core';

import { SPAWN_ID_TO_PIECE as pieceForSpawnId, SPAWN_TABLE } from './nes-tables.js';

export type GymSeedBytes = readonly [number, number, number];

/** Parse a 6-hex-digit Gym seed ("CAFE01") into its three bytes. */
export function parseGymSeed(seed: string): GymSeedBytes {
  if (!/^[0-9a-fA-F]{6}$/.test(seed)) {
    throw new Error(`invalid Gym seed (want 6 hex digits): ${JSON.stringify(seed)}`);
  }
  return [
    parseInt(seed.slice(0, 2), 16),
    parseInt(seed.slice(2, 4), 16),
    parseInt(seed.slice(4, 6), 16),
  ];
}

export interface GymRngState {
  hi: number;
  lo: number;
  counter: number;
  spawnId: number;
}

export function gymSpawnStep(state: GymRngState, advances: number): void {
  let { hi, lo, counter, spawnId } = state;
  for (let i = 0; i < advances; i++) {
    [hi, lo] = lfsrStep(hi, lo);
  }
  counter = (counter + 1) & 0xff;
  const index = (hi + counter) & 7;
  if (index !== 7 && SPAWN_TABLE[index] !== spawnId) {
    spawnId = SPAWN_TABLE[index];
  } else {
    [hi, lo] = lfsrStep(hi, lo);
    let a = (hi & 7) + spawnId;
    while (a >= 7) a -= 7;
    spawnId = SPAWN_TABLE[a];
  }
  state.hi = hi;
  state.lo = lo;
  state.counter = counter;
  state.spawnId = spawnId;
}

function lfsrStep(hi: number, lo: number): [number, number] {
  const newBit = ((hi ^ lo) >> 1) & 1;
  const nextHi = (newBit << 7) | (hi >> 1);
  const nextLo = ((hi & 1) << 7) | (lo >> 1);
  return [nextHi, nextLo];
}

/** A stateful stream of pieces in Gym's exact spawn order. */
export interface GymPieceRng {
  next(): Piece;
}

/** Version 4 picks pieces a little differently. Matches use version 5 and up. */
export type GymRomVariant = 'v5plus' | 'v4';

/** SPSv3's per-spawn LFSR advance count for a given step nibble. */
export function spsv3AdvancesForStepNibble(nibble: number): number {
  return 1 + (nibble === 0 ? 0x10 : nibble) + 2;
}

export function createGymPieceRng(
  seed: string | GymSeedBytes,
  rom: GymRomVariant = 'v5plus',
): GymPieceRng {
  const bytes = typeof seed === 'string' ? parseGymSeed(seed) : seed;
  // Version 4 skips this when it's 0. Version 5 doesn't.
  const stepNibble = (bytes[2] >> 4) & 0xf;
  const advances = rom === 'v4' && stepNibble === 0 ? 1 : spsv3AdvancesForStepNibble(stepNibble);
  const state: GymRngState = { hi: bytes[0], lo: bytes[1], counter: bytes[2], spawnId: 0 };

  return {
    next(): Piece {
      gymSpawnStep(state, advances);
      return pieceForSpawnId[state.spawnId];
    },
  };
}

export function gymPieceSequence(
  seed: string | GymSeedBytes,
  count: number,
  rom: GymRomVariant = 'v5plus',
): Piece[] {
  const rng = createGymPieceRng(seed, rom);
  return Array.from({ length: count }, () => rng.next());
}

/** Whether both versions of Gym give the same pieces. */
export function isV4SafeSeed(seed: string | GymSeedBytes): boolean {
  const [b0, b1, b2] = typeof seed === 'string' ? parseGymSeed(seed) : seed;
  if (b0 === 0 && (b1 & 0xfe) === 0) return false;
  return (b2 & 0xf0) !== 0;
}

/** Changes one digit if it has to. */
export function toV4SafeSeed(seed: string): string {
  const [b0, b1, b2] = parseGymSeed(seed);
  if ((b2 & 0xf0) !== 0) return seed.toUpperCase();
  return [b0, b1, b2 | 0x80]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function randomV4SafeSeed(random: () => number = Math.random): string {
  const bytes = [
    1 + Math.floor(random() * 255),
    Math.floor(random() * 256),
    ((1 + Math.floor(random() * 15)) << 4) | Math.floor(random() * 16),
  ];
  return bytes
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}
