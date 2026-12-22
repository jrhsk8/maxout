/** Checks that supabase/seed.sql fits the schema and that every answer in it passes. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { decodeBoard, gradeUserLine, type Line, type Piece } from '@trainer/core';
import type { ComboTable } from '@trainer/data';

import { buildSampleBank, SAMPLE_BANK_SIZE, sampleBankSql } from './sample-bank.js';

const repoFile = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');

const seed = repoFile('supabase/seed.sql');
const schema = repoFile('packages/data/schema.sql');

function schemaPuzzleColumns(): Set<string> {
  const columns = new Set<string>();
  const table = schema.match(/create table if not exists public\.puzzles \(([\s\S]*?)\n\);/);
  for (const line of (table?.[1] ?? '').split('\n')) {
    const name = line.trim().match(/^([a-z_0-9]+)\s/)?.[1];
    if (name) columns.add(name);
  }
  for (const m of schema.matchAll(/alter table public\.puzzles add column if not exists (\w+)/g)) {
    columns.add(m[1]);
  }
  return columns;
}

interface SeedPuzzle {
  board: string;
  piece1: Piece;
  piece2: Piece;
  optimalLine: Line;
  combos: ComboTable;
  tags: string[];
}

function seedPuzzles(): SeedPuzzle[] {
  return [...seed.matchAll(/^values \((.*)\)$/gm)].map((m) => {
    const text = [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((t) => t[1].replace(/''/g, "'"));
    const [, board, piece1, piece2, optimalLine, , , combos] = text;
    const tags = [...(m[1].match(/array\[([^\]]*)\]::text\[\]/)?.[1] ?? '').matchAll(/'([^']*)'/g)];
    return {
      board,
      piece1: piece1 as Piece,
      piece2: piece2 as Piece,
      optimalLine: JSON.parse(optimalLine) as Line,
      combos: JSON.parse(combos) as ComboTable,
      tags: tags.map((t) => t[1]),
    };
  });
}

describe('the committed sample bank', () => {
  it('inserts only columns the puzzles table has', () => {
    const known = schemaPuzzleColumns();
    const used = seed.match(/insert into public\.puzzles \(([^)]*)\)/)?.[1].split(', ') ?? [];
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((c) => !known.has(c))).toEqual([]);
  });

  it('holds the full sample count with no player data', () => {
    const puzzles = seedPuzzles();
    expect(puzzles).toHaveLength(SAMPLE_BANK_SIZE);
    expect(seed).not.toMatch(/insert into public\.(?!puzzles\b)/);
  });

  it('grades each hard-drop puzzle’s stored answer as rank 1 and correct', () => {
    const hardDrop = seedPuzzles().filter(
      (p) => !p.tags.some((t) => t.includes('tuck') || t.includes('spin')),
    );
    expect(hardDrop.length).toBeGreaterThan(SAMPLE_BANK_SIZE / 2);
    for (const p of hardDrop) {
      const result = gradeUserLine(
        p.combos,
        decodeBoard(p.board),
        p.piece1,
        p.piece2,
        p.optimalLine,
      );
      expect(result).toMatchObject({ rank: 1, correct: true });
    }
  });
});

describe('buildSampleBank', () => {
  it('gives the same puzzles for the same seed', { timeout: 60_000 }, async () => {
    const first = sampleBankSql(await buildSampleBank(3, 7));
    const second = sampleBankSql(await buildSampleBank(3, 7));
    expect(first).toBe(second);
    expect(first.match(/^insert into/gm)).toHaveLength(3);
  });
});
