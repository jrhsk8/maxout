/** Converts between our rotation numbers and the console's. */

import { ORIENTATIONS, type Piece, PIECES } from '@trainer/core';

import { ORIENTATION_CELLS, ORIENTATION_PIECE, SPAWN_ORIENTATION } from './nes-tables.js';

function shapeKey(cells: ReadonlyArray<readonly [number, number]>): string {
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => [r - minR, c - minC] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([r, c]) => `${r},${c}`)
    .join(';');
}

/** rotationIndex → orientation ID, per piece (derived). */
const ID_OF: Record<Piece, number[]> = { I: [], O: [], T: [], S: [], Z: [], J: [], L: [] };
const INDEX_OF: Array<{ piece: Piece; rotation: number }> = [];
/** How far our cropped shape is from the point the game measures from. */
const BBOX_OFFSET: Array<readonly [number, number]> = [];

{
  // Index every ROM orientation by piece + shape.
  const romByShape = new Map<string, number>();
  for (let id = 0; id < ORIENTATION_CELLS.length; id++) {
    const cells = ORIENTATION_CELLS[id];
    const key = `${ORIENTATION_PIECE[id]}:${shapeKey(cells)}`;
    if (romByShape.has(key)) throw new Error(`orientation-map: duplicate ROM shape ${key}`);
    romByShape.set(key, id);
    BBOX_OFFSET[id] = [
      Math.min(...cells.map(([dy]) => dy)),
      Math.min(...cells.map(([, dx]) => dx)),
    ];
  }
  // Match every core orientation to its ROM ID by shape.
  let matched = 0;
  for (const piece of PIECES) {
    const table = ORIENTATIONS[piece];
    for (let rotation = 0; rotation < table.length; rotation++) {
      const key = `${piece}:${shapeKey(table[rotation])}`;
      const id = romByShape.get(key);
      if (id === undefined) {
        throw new Error(
          `orientation-map: core ${piece} rotation ${rotation} has no ROM shape match`,
        );
      }
      ID_OF[piece][rotation] = id;
      INDEX_OF[id] = { piece, rotation };
      matched++;
    }
  }
  if (matched !== ORIENTATION_CELLS.length) {
    throw new Error(
      `orientation-map: ${ORIENTATION_CELLS.length - matched} ROM orientation(s) unmatched by any core shape`,
    );
  }
}

export function orientationIdFor(piece: Piece, rotationIndex: number): number {
  const table = ID_OF[piece];
  return table[((rotationIndex % table.length) + table.length) % table.length];
}

/** The core `(piece, rotationIndex)` of a ROM orientation ID. */
export function rotationIndexOf(orientationId: number): { piece: Piece; rotation: number } {
  const entry = INDEX_OF[orientationId];
  if (!entry) throw new Error(`orientation-map: no core orientation for ROM ID ${orientationId}`);
  return entry;
}

/** Also how it looks in the next box. */
export const SPAWN_ROTATION: Readonly<Record<Piece, number>> = Object.fromEntries(
  PIECES.map((piece) => [piece, rotationIndexOf(SPAWN_ORIENTATION[piece]).rotation]),
) as Record<Piece, number>;

/** Turns the console's piece position into ours. */
export function toCorePlacement(
  orientationId: number,
  y: number,
  x: number,
): { piece: Piece; rotation: number; row: number; col: number } {
  const { piece, rotation } = rotationIndexOf(orientationId);
  const [dy, dx] = BBOX_OFFSET[orientationId];
  return { piece, rotation, row: y + dy, col: x + dx };
}
