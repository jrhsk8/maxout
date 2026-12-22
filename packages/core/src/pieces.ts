/** The seven pieces and their rotations. */

export const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const;

export type Piece = (typeof PIECES)[number];

export function isPiece(value: unknown): value is Piece {
  return typeof value === 'string' && (PIECES as readonly string[]).includes(value);
}

/**
 * 1 is white (T, O, I), 2 is Z and L, and 3 is J and S. From `orientationTable` in the disassembly.
 */
export type ColorGroup = 1 | 2 | 3;

export const PIECE_GROUP: Record<Piece, ColorGroup> = {
  T: 1,
  O: 1,
  I: 1,
  Z: 2,
  L: 2,
  J: 3,
  S: 3,
};

export type Orientation = ReadonlyArray<readonly [number, number]>;

/** Orientation tables, one entry per rotation state. */
export const ORIENTATIONS: Record<Piece, readonly Orientation[]> = {
  O: [
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ],
  ],
  I: [
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ],
  ],
  T: [
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 1],
    ],
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  S: [
    [
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  Z: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ],
  ],
  J: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 0],
      [2, 1],
    ],
  ],
  L: [
    [
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
    ],
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  ],
};

/** Works for negative numbers too. */
export function wrapIndex(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export function cellsAt(
  piece: Piece,
  rotation: number,
  row: number,
  col: number,
): Array<[number, number]> {
  const orientations = ORIENTATIONS[piece];
  const cells = orientations[wrapIndex(rotation, orientations.length)];
  return cells.map(([r, c]) => [r + row, c + col] as [number, number]);
}
