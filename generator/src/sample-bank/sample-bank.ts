/**
 * Makes the sample puzzles for a database on your own computer. They go through the same checks as
 * real puzzles, with heuristic-engine.ts judging instead of StackRabbit. The same seed always gives
 * the same puzzles.
 */

import type { NewPuzzle, Puzzle } from '@trainer/data';

import { generateBank } from '../pipeline/index.js';
import { SelfPlayBoardSource } from '../selfplay/index.js';
import { createHeuristicEngine } from './heuristic-engine.js';

export const SAMPLE_BANK_SIZE = 50;

export const SAMPLE_BANK_SEED = 20261221;

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The deeper check and the contested-answer check are off because they need a real engine. The cap
 * on similar answers is off because it's meant for a bank of thousands.
 */
export async function buildSampleBank(
  count: number = SAMPLE_BANK_SIZE,
  seed: number = SAMPLE_BANK_SEED,
  onProgress?: (message: string) => void,
): Promise<NewPuzzle[]> {
  const random = seededRandom(seed);
  const engine = createHeuristicEngine();
  const source = new SelfPlayBoardSource(engine, random, { minDepth: 8, maxDepth: 22 });
  const stored: NewPuzzle[] = [];
  const db = {
    async insertPuzzles(puzzles: NewPuzzle[]): Promise<Puzzle[]> {
      stored.push(...puzzles);
      return [];
    },
  };
  await generateBank(
    { source, engine, db },
    {
      targetCount: count,
      maxCandidates: count * 40,
      config: { deeperConfirm: null, contestResolver: null, recipeCap: null },
      onProgress,
    },
  );
  return stored;
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlJson(value: unknown): string {
  return `${sqlText(JSON.stringify(value))}::jsonb`;
}

function sqlTextArray(values: readonly string[]): string {
  return `array[${values.map(sqlText).join(', ')}]::text[]`;
}

function sqlNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? 'null' : String(value);
}

/** Fixed ids, so running the file twice adds nothing. */
export function samplePuzzleId(index: number): string {
  return `00000000-0000-4000-8000-${(index + 1).toString().padStart(12, '0')}`;
}

export function sampleBankSql(puzzles: readonly NewPuzzle[]): string {
  const header = [
    '-- Sample puzzles for a database on your own computer. See docs/self-hosting.md.',
    '-- Made by `npm run sample-bank:build`, so do not edit this by hand. Safe to run twice.',
    '',
  ];
  const columns =
    'id, board, piece1, piece2, optimal_line, optimal_metrics, rating, deviation, volatility, ' +
    'colors, combos, tags, markers, accept_count, margin, ' +
    'skill_mean, skill_variance, skill_model_version, skill_prior_version';
  const rows = puzzles.map((p, i) => {
    const values = [
      sqlText(samplePuzzleId(i)),
      sqlText(p.board),
      sqlText(p.piece1),
      sqlText(p.piece2),
      sqlJson(p.optimalLine),
      sqlJson(p.optimalMetrics),
      sqlNumber(p.glicko?.rating ?? 1500),
      sqlNumber(p.glicko?.deviation ?? 350),
      sqlNumber(p.glicko?.volatility ?? 0.06),
      p.colors === undefined ? 'null' : sqlText(p.colors),
      p.combos === undefined ? 'null' : sqlJson(p.combos),
      sqlTextArray(p.tags ?? []),
      sqlTextArray(p.markers ?? []),
      sqlNumber(p.acceptCount),
      sqlNumber(p.margin),
      sqlNumber(p.difficulty?.mean),
      sqlNumber(p.difficulty?.variance),
      p.difficulty ? sqlText(p.difficulty.modelVersion) : 'null',
      p.difficulty ? sqlText(p.difficulty.priorVersion) : 'null',
    ];
    return (
      `insert into public.puzzles (${columns})\n` +
      `values (${values.join(', ')})\n` +
      'on conflict (id) do nothing;'
    );
  });
  return `${header.join('\n')}\n${rows.join('\n\n')}\n`;
}
