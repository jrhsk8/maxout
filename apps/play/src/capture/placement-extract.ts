/** Reads console games saved in the old format. */

import { isPiece, type Piece } from '@trainer/core';

import type { ExtractedPlacement } from '../analysis/index.js';
import { unpackBoard } from './board-codec.js';

type PlacementTuple = [
  before: string,
  piece: string,
  next: string,
  level: number,
  lines: number,
  score: number,
  after: string,
  scoreAfter: number,
  /** V2: the gap reason preceding this placement, '' for none. */
  gap?: string,
];

/** For games saved in the old format. */
export function decodeCapturePlacements(json: string): ExtractedPlacement[] | null {
  try {
    const parsed = JSON.parse(json) as { v?: number; kind?: string; placements?: unknown[] };
    if (
      (parsed.v !== 1 && parsed.v !== 2) ||
      parsed.kind !== 'capture-analysis' ||
      !Array.isArray(parsed.placements)
    ) {
      return null;
    }
    const width = parsed.v === 1 ? 8 : 9;
    const out: ExtractedPlacement[] = [];
    for (const raw of parsed.placements) {
      if (!Array.isArray(raw) || raw.length !== width) return null;
      const [before, piece, next, level, lines, score, after, scoreAfter, gap] =
        raw as PlacementTuple;
      if (
        typeof before !== 'string' ||
        typeof after !== 'string' ||
        !isPiece(piece) ||
        (next !== '' && !isPiece(next)) ||
        typeof level !== 'number' ||
        typeof lines !== 'number' ||
        typeof score !== 'number' ||
        typeof scoreAfter !== 'number' ||
        (parsed.v === 2 && typeof gap !== 'string')
      ) {
        return null;
      }
      out.push({
        index: out.length + 1,
        boardBefore: unpackBoard(before),
        piece: piece as Piece,
        nextPiece: next === '' ? null : (next as Piece),
        level,
        lines,
        score,
        boardAfter: unpackBoard(after),
        scoreAfter,
        frame: 0,
        ...(gap ? { gapBefore: gap } : {}),
      });
    }
    return out;
  } catch {
    return null;
  }
}
