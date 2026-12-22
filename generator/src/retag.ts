/** Works out a puzzle's types from its stored answers. */

import { decodeBoard, isPiece, type PuzzleTag, tagPuzzle } from '@trainer/core';
import type { ComboTable } from '@trainer/data';

export interface BankRow {
  id: string;
  board: string;
  piece1: string;
  piece2: string;
  combos: ComboTable | null;
  tags: string[] | null;
}

export interface RetagResult {
  updates: { id: string; tags: PuzzleTag[] }[];
  perTag: Map<PuzzleTag, number>;
  /** Puzzles that received at least one tag. */
  taggedPuzzles: number;
  /** Old puzzles with no stored answers. */
  failures: number;
}

export function computeRetag(rows: readonly BankRow[]): RetagResult {
  const updates: { id: string; tags: PuzzleTag[] }[] = [];
  const perTag = new Map<PuzzleTag, number>();
  let taggedPuzzles = 0;
  let failures = 0;

  for (const row of rows) {
    const entries = row.combos?.entries ?? [];
    if (!isPiece(row.piece1) || !isPiece(row.piece2) || entries.length === 0) {
      failures++;
      continue;
    }
    const tags = tagPuzzle(
      decodeBoard(row.board),
      row.piece1,
      row.piece2,
      entries[0],
      row.combos ?? undefined,
    );
    if (tags.length > 0) taggedPuzzles++;
    for (const tag of tags) perTag.set(tag, (perTag.get(tag) ?? 0) + 1);
    updates.push({ id: row.id, tags });
  }

  return { updates, perTag, taggedPuzzles, failures };
}
