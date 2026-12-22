/** Re-rates every puzzle with a new engine and reports what would change. */

import { readFileSync, writeFileSync } from 'node:fs';

import {
  applyRestingPlacement,
  boardMetrics,
  CORRECT_SCORE_THRESHOLD,
  decodeBoard,
  gradedScore,
  isODoubletuck,
  type Piece,
  tagPuzzle,
} from '@trainer/core';
import type { ComboEntry } from '@trainer/data';

import {
  asPiece,
  createManagedStackRabbit,
  createOpsDataAccess,
  loadRepoEnv,
  MAX_ENGINE_POOL,
  parseGeneratorArgs,
  runGeneratorMain,
} from '../gen-harness.js';
import { rank1QualityReason, rankCombosBySanity, type ScoredCombo } from '../pipeline/combo.js';
import { deeperConfirmBest, DEFAULT_DEEPER_CONFIRM } from '../pipeline/deeper.js';
import {
  CANONICAL_LEVEL,
  CANONICAL_LINES,
  DAS_SPEED_TIMELINE,
  difficultyFromScores,
  normalizeCombos,
  normalizedScores,
  ROLL_SPEED_TIMELINE,
  sweepCombos,
} from '../pipeline/index.js';
import { DEFAULT_CONTEST_RESOLVER, resolveContestedBest } from '../pipeline/resolver.js';

export interface RegradeRow {
  number: number | null;
  id: string;
  timeline: string;
  reason: string | null;
  crownKey: string | null;
  correctKeys: string[];
  storedCrownKey: string | null;
  storedCorrectKeys: string[];
  /** The puzzle-row fields the fresh crown implies; absent when the crown failed. */
  patch?: Record<string, unknown>;
}

function patchFor(
  board: ReturnType<typeof decodeBoard>,
  piece1: Piece,
  piece2: Piece,
  ordered: readonly ScoredCombo[],
): Record<string, unknown> {
  const best = ordered[0];
  const table = normalizeCombos(ordered, 30);
  const difficulty = difficultyFromScores(normalizedScores(ordered));
  return {
    combos: table,
    accept_count: difficulty.acceptCount,
    margin: difficulty.margin,
    optimal_line: [
      { rotation: best.p1.rotation, col: best.p1.col },
      { rotation: best.p2.rotation, col: best.p2.col },
    ],
    optimal_metrics: boardMetrics(best.board2),
    tags: tagPuzzle(board, piece1, piece2, table.entries[0], table),
  };
}

function correctKeys(entries: readonly ComboEntry[]): string[] {
  return entries
    .filter((entry) => gradedScore(entry.score) >= CORRECT_SCORE_THRESHOLD && entry.boardKey)
    .map((entry) => entry.boardKey!)
    .sort();
}

type Engine = ReturnType<typeof createManagedStackRabbit>['engine'];

async function crown(
  engine: Engine,
  board: ReturnType<typeof decodeBoard>,
  piece1: Piece,
  piece2: Piece,
  timeline: string,
): Promise<{ reason: string } | { ordered: readonly ScoredCombo[] }> {
  const ctx = { board, piece1, piece2, level: CANONICAL_LEVEL, lines: CANONICAL_LINES };
  const combos = await sweepCombos(engine, ctx, timeline);
  if (combos.length === 0) return { reason: 'no-rateable-combos' };
  const quality = rank1QualityReason(combos[0], combos);
  if (quality) return { reason: quality };
  const ranked = rankCombosBySanity(combos);
  let ordered: readonly ScoredCombo[] = ranked;
  let best = ranked[0];
  if (timeline === DAS_SPEED_TIMELINE) {
    const deeper = await deeperConfirmBest(engine, ctx, ranked, timeline, DEFAULT_DEEPER_CONFIRM);
    if (deeper.kind === 'reject') return { reason: deeper.reason };
    if (deeper.kind === 'reranked') {
      const max = Math.max(...ranked.map((c) => c.value));
      best = { ...deeper.best, value: max };
      ordered = [best, ...ranked.filter((c) => c !== deeper.best)];
    }
  }
  const contest = await resolveContestedBest(
    engine,
    ctx,
    ordered,
    timeline,
    DEFAULT_CONTEST_RESOLVER,
  );
  if (contest.kind === 'crowned') {
    const max = Math.max(...ordered.map((c) => c.value));
    const crowned = { ...contest.best, value: max };
    ordered = [crowned, ...ordered.filter((c) => c !== contest.best)];
    best = crowned;
  }
  if (piece1 === 'O' || piece2 === 'O') {
    const usesDoubletuck = (c: ScoredCombo): boolean =>
      (piece1 === 'O' && isODoubletuck(board, c.p1)) ||
      (piece2 === 'O' && isODoubletuck(applyRestingPlacement(board, piece1, c.p1), c.p2));
    const top = ordered.filter((c) => c.value === best.value);
    if (top.some(usesDoubletuck)) {
      const realBest = top.find((c) => !usesDoubletuck(c));
      if (!realBest) return { reason: 'o-doubletuck-only-best' };
      if (usesDoubletuck(best)) ordered = [realBest, ...ordered.filter((c) => c !== realBest)];
    }
  }
  return { ordered };
}

async function main(): Promise<void> {
  loadRepoEnv();
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    out: { type: 'string', default: 'engine-regrade.local.json' },
    timelines: { type: 'string', default: '' },
    // Retry pass: re-grade only the rows a previous report marked engine-error.
    retry: { type: 'string', default: '' },
    limit: { type: 'number', default: 0 },
    concurrency: { type: 'number', default: 14 },
  });
  // Use the same speeds as the last run, so the two can be compared.
  const pinned = new Map<string, string>();
  if (cli.timelines) {
    for (const row of JSON.parse(readFileSync(cli.timelines, 'utf8')) as RegradeRow[]) {
      pinned.set(row.id, row.timeline);
    }
  }

  const { db } = createOpsDataAccess('service');
  const rows = await db.scanPuzzles(['id', 'number', 'board', 'piece1', 'piece2', 'combos'], {
    active: true,
  });
  const retryIds = cli.retry
    ? new Set(
        (JSON.parse(readFileSync(cli.retry, 'utf8')) as RegradeRow[])
          .filter((row) => row.reason?.startsWith('engine-error'))
          .map((row) => row.id),
      )
    : null;
  const withTables = rows.filter(
    (r) => r.combos && r.combos.entries.length > 0 && (!retryIds || retryIds.has(r.id)),
  );
  const todo = cli.limit > 0 ? withTables.slice(0, cli.limit) : withTables;
  const total = todo.length;
  console.log(
    `re-grading ${total} active rows on engines/${process.env.STACKRABBIT_DIR ?? 'stackrabbit'}`,
  );

  const baseUrl = process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000';
  const basePort = Number(new URL(baseUrl).port || '3000');
  const size = Math.max(1, Math.min(MAX_ENGINE_POOL, Math.floor(cli.concurrency)));
  const pool = Array.from({ length: size }, (_, i) => createManagedStackRabbit(basePort + i));
  for (const e of pool) {
    if (!(await e.ensureEngine())) throw new Error('StackRabbit pool member failed to start');
  }

  const results: RegradeRow[] = [];
  let done = 0;
  const worker = async (index: number): Promise<void> => {
    const { engine, ensureEngine } = pool[index];
    for (;;) {
      const row = todo.shift();
      if (!row) return;
      const board = decodeBoard(row.board);
      const piece1 = asPiece(row.piece1, `puzzle ${row.number}`);
      const piece2 = asPiece(row.piece2, `puzzle ${row.number}`);
      const storedCrownKey = row.combos!.entries[0]?.boardKey ?? null;
      const storedCorrect = correctKeys(row.combos!.entries);
      const timelines = pinned.has(row.id)
        ? [pinned.get(row.id)!]
        : [DAS_SPEED_TIMELINE, ROLL_SPEED_TIMELINE];
      let out: RegradeRow | null = null;
      for (const timeline of timelines) {
        let result: Awaited<ReturnType<typeof crown>>;
        try {
          result = await crown(engine, board, piece1, piece2, timeline);
        } catch (error) {
          await ensureEngine();
          result = { reason: `engine-error: ${String(error).slice(0, 120)}` };
        }
        out =
          'reason' in result
            ? {
                number: row.number,
                id: row.id,
                timeline,
                reason: result.reason,
                crownKey: null,
                correctKeys: [],
                storedCrownKey,
                storedCorrectKeys: storedCorrect,
              }
            : {
                number: row.number,
                id: row.id,
                timeline,
                reason: null,
                crownKey: result.ordered[0].boardKey,
                correctKeys: correctKeys(normalizeCombos(result.ordered, 30).entries),
                storedCrownKey,
                storedCorrectKeys: storedCorrect,
                patch: patchFor(board, piece1, piece2, result.ordered),
              };
        if (out.crownKey === storedCrownKey) break;
      }
      results.push(out!);
      done++;
      if (done % 100 === 0 || done === total) console.log(`  ${done}/${total}`);
    }
  };
  await Promise.all(pool.map((_, i) => worker(i)));
  for (const e of pool) e.killEngine();

  results.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  writeFileSync(cli.out, JSON.stringify(results, null, 1));
  const same = results.filter((r) => r.crownKey === r.storedCrownKey).length;
  console.log(`crown matches stored on ${same}/${results.length}; wrote ${cli.out}`);
  console.log('read-only re-grade complete; no bank rows were changed');
}

runGeneratorMain(main);
