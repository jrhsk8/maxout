/** Finds puzzles whose best answer leaves holes or towers. */

import { pathToFileURL } from 'node:url';

import { boardMetrics, decodeBoard } from '@trainer/core';
import type { ComboTable } from '@trainer/data';

import { createOpsDataAccess, loadRepoEnv } from '../gen-harness.js';
import { DEFAULT_RANK1_QUALITY } from '../pipeline/combo.js';

interface Clean {
  holes: number;
  maxHeight: number;
}

function cleanOf(boardKey: string): Clean {
  const m = boardMetrics(decodeBoard(boardKey));
  return { holes: m.holes, maxHeight: m.columnHeights.length ? Math.max(...m.columnHeights) : 0 };
}

export function auditRank1(
  combos: ComboTable,
  config = DEFAULT_RANK1_QUALITY,
): 'ok' | 'egregious-holey' | 'tower' | 'mild-dominated' | 'no-keys' {
  const keyed = combos.entries.filter((e) => typeof e.boardKey === 'string');
  if (keyed.length === 0) return 'no-keys';
  const cb = cleanOf(keyed[0].boardKey!);
  const others = keyed.slice(1).map((e) => cleanOf(e.boardKey!));
  if (others.some((c) => c.maxHeight <= cb.maxHeight && cb.holes - c.holes >= config.holeMargin)) {
    return 'egregious-holey';
  }
  if (
    cb.maxHeight >= config.towerMinHeight &&
    others.some((c) => c.maxHeight <= cb.maxHeight - config.towerHeightMargin)
  ) {
    return 'tower';
  }
  if (others.some((c) => cb.holes - c.holes >= 2 || cb.maxHeight - c.maxHeight >= 2)) {
    return 'mild-dominated';
  }
  return 'ok';
}

async function main(): Promise<void> {
  loadRepoEnv();
  const { db } = createOpsDataAccess('service');
  const rows = await db.scanPuzzles(['id', 'combos']);

  const tally: Record<string, number> = {};
  const bad: { id: string; kind: string }[] = [];
  for (const row of rows) {
    const verdict = row.combos ? auditRank1(row.combos) : 'no-keys';
    tally[verdict] = (tally[verdict] ?? 0) + 1;
    if (verdict === 'egregious-holey' || verdict === 'tower') {
      bad.push({ id: row.id, kind: verdict });
    }
  }

  console.log(`Audited ${rows.length} puzzles.`);
  for (const [kind, count] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${kind}: ${count}`);
  }
  if (bad.length > 0) {
    console.log('\nEGREGIOUS rank-1 boards (acceptance requires ZERO):');
    for (const b of bad) console.log(`  ${b.id}: ${b.kind}`);
    process.exitCode = 1;
  } else {
    console.log('\nPASS: zero egregious-holey and zero tower rank-1 boards.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
