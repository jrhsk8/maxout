/** Tables copied from the NES game: gravity, rotations and spawn positions. */

import type { Piece } from '@trainer/core';

export const HIDDEN_ORIENTATION = 0x13;

/** Per-orientation cell offsets (4 cells × [dy, dx]), indexed by orientation ID. */
export const ORIENTATION_CELLS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [0, -1],
    [0, 0],
    [0, 1],
    [-1, 0],
  ], // $00 T up
  [
    [-1, 0],
    [0, 0],
    [0, 1],
    [1, 0],
  ], // $01 T right
  [
    [0, -1],
    [0, 0],
    [0, 1],
    [1, 0],
  ], // $02 T down (spawn)
  [
    [-1, 0],
    [0, -1],
    [0, 0],
    [1, 0],
  ], // $03 T left
  [
    [-1, 0],
    [0, 0],
    [1, -1],
    [1, 0],
  ], // $04 J left
  [
    [-1, -1],
    [0, -1],
    [0, 0],
    [0, 1],
  ], // $05 J up
  [
    [-1, 0],
    [-1, 1],
    [0, 0],
    [1, 0],
  ], // $06 J right
  [
    [0, -1],
    [0, 0],
    [0, 1],
    [1, 1],
  ], // $07 J down (spawn)
  [
    [0, -1],
    [0, 0],
    [1, 0],
    [1, 1],
  ], // $08 Z horizontal (spawn)
  [
    [-1, 1],
    [0, 0],
    [0, 1],
    [1, 0],
  ], // $09 Z vertical
  [
    [0, -1],
    [0, 0],
    [1, -1],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, -1],
    [1, 0],
  ],
  [
    [-1, 0],
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [-1, 0],
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, -1],
    [0, 0],
    [0, 1],
    [1, -1],
  ],
  [
    [-1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  [
    [-1, 1],
    [0, -1],
    [0, 0],
    [0, 1],
  ], // $10 L up
  [
    [-2, 0],
    [-1, 0],
    [0, 0],
    [1, 0],
  ], // $11 I vertical
  [
    [0, -2],
    [0, -1],
    [0, 0],
    [0, 1],
  ], // $12 I horizontal (spawn)
];

export const ROTATION_TABLE: ReadonlyArray<readonly [number, number]> = [
  [0x03, 0x01],
  [0x00, 0x02],
  [0x01, 0x03],
  [0x02, 0x00],
  [0x07, 0x05],
  [0x04, 0x06],
  [0x05, 0x07],
  [0x06, 0x04],
  [0x09, 0x09],
  [0x08, 0x08],
  [0x0a, 0x0a],
  [0x0c, 0x0c],
  [0x0b, 0x0b],
  [0x10, 0x0e],
  [0x0d, 0x0f],
  [0x0e, 0x10],
  [0x0f, 0x0d],
  [0x12, 0x12],
  [0x11, 0x11],
];

/** Spawn orientation ID per piece (the ROM's spawnTable values). */
export const SPAWN_ORIENTATION: Readonly<Record<Piece, number>> = {
  T: 0x02,
  J: 0x07,
  Z: 0x08,
  O: 0x0a,
  S: 0x0b,
  L: 0x0e,
  I: 0x12,
};

export const ORIENTATION_PIECE: readonly Piece[] = [
  'T',
  'T',
  'T',
  'T',
  'J',
  'J',
  'J',
  'J',
  'Z',
  'Z',
  'O',
  'S',
  'S',
  'L',
  'L',
  'L',
  'L',
  'I',
  'I',
];

const SPAWN_ORDER: readonly Piece[] = ['T', 'J', 'Z', 'O', 'S', 'L', 'I'];

/** SPAWN_ORDER mapped through SPAWN_ORIENTATION to the ROM's orientation-ID bytes. */
export const SPAWN_TABLE: readonly number[] = SPAWN_ORDER.map((piece) => SPAWN_ORIENTATION[piece]);

export const SPAWN_ID_TO_PIECE: Readonly<Record<number, Piece>> = Object.fromEntries(
  SPAWN_TABLE.map((id): [number, Piece] => [id, ORIENTATION_PIECE[id]]),
);

/** Gravity: frames per one-row drop by level (NTSC). */
export const FRAMES_PER_DROP_NTSC: readonly number[] = [
  48, 43, 38, 33, 28, 23, 18, 13, 8, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1,
];

/** Gravity: frames per one-row drop by level (PAL). */
export const FRAMES_PER_DROP_PAL: readonly number[] = [
  36, 32, 29, 25, 22, 18, 15, 11, 7, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
];

/** Console region: which cartridge's timing constants a game runs under. */
export type NesRegion = 'ntsc' | 'pal';

export function regionOption(pal: boolean): { region: 'pal' } | Record<string, never> {
  return pal ? { region: 'pal' } : {};
}

export function palFlag(pal: boolean): { pal: true } | Record<string, never> {
  return pal ? { pal: true } : {};
}

/** The region-selected timing constants from the disassembly's constants.asm. */
export const REGION_TIMING: Readonly<
  Record<NesRegion, { dasCharge: number; dasResetValue: number; startGrace: number }>
> = {
  ntsc: { dasCharge: 16, dasResetValue: 10, startGrace: -96 },
  pal: { dasCharge: 12, dasResetValue: 8, startGrace: -76 },
};

export function framesPerDrop(level: number, region: NesRegion = 'ntsc'): number {
  const table = region === 'pal' ? FRAMES_PER_DROP_PAL : FRAMES_PER_DROP_NTSC;
  return level >= 29 ? 1 : table[level];
}

/** Uses the real game's level-up bug. */
function firstLevelUpLines(startLevel: number): number {
  // Under 100 lines it only looks at the tens digit.
  if (startLevel <= 8) return startLevel * 10 + 10;
  // Past 100 it reads the digits as hex, so work out the first line count that's high enough.
  const hundreds = Math.max(1, Math.ceil((startLevel - 8) / 16));
  const tens = Math.max(0, startLevel - hundreds * 16 + 1);
  return hundreds * 100 + tens * 10;
}

export function nesLevelForLines(startLevel: number, lines: number): number {
  const first = firstLevelUpLines(startLevel);
  if (lines < first) return startLevel;
  return startLevel + 1 + Math.floor((lines - first) / 10);
}

/** Stops at `capLevel`. */
export function cappedLevel(startLevel: number, lines: number, capLevel: number): number {
  return Math.min(nesLevelForLines(startLevel, lines), capLevel);
}

/** Line-clear base points by cleared-line count, multiplied by (level + 1). */
export const POINTS_TABLE: readonly number[] = [0, 40, 100, 300, 1200];

/** NES controller bit layout (matches the ROM's heldButtons byte). */
export const BUTTON = {
  RIGHT: 0x01,
  LEFT: 0x02,
  DOWN: 0x04,
  UP: 0x08,
  START: 0x10,
  SELECT: 0x20,
  B: 0x40,
  A: 0x80,
} as const;
