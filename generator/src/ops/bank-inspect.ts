/** Prints what's in the bank. */

import type { PuzzleScanRow } from '@trainer/data';

import { createOpsDataAccess, loadRepoEnv } from '../gen-harness.js';

type Row = PuzzleScanRow<'number' | 'piece1' | 'piece2' | 'tags' | 'created_at'>;

async function main(): Promise<void> {
  loadRepoEnv();

  const keyName = process.env.SUPABASE_SERVICE_ROLE_KEY ? 'service' : 'anon';
  const { db } = createOpsDataAccess('prefer-service');

  // Supabase stops at 1000 rows, so this reads them in parts.
  const [rows, total]: [Row[], number] = await Promise.all([
    db.scanPuzzles(['number', 'piece1', 'piece2', 'tags', 'created_at']),
    db.countPuzzles(),
  ]);

  console.log(`connected with ${keyName} key`);
  console.log(`total puzzles (count): ${total}   (rows fetched: ${rows.length})`);
  const nums = rows.map((r) => r.number).filter((n): n is number => n != null);
  console.log(`number range: ${Math.min(...nums)} … ${Math.max(...nums)}`);

  const tagCount: Record<string, number> = {};
  for (const r of rows) for (const t of r.tags ?? []) tagCount[t] = (tagCount[t] ?? 0) + 1;
  console.log(`\ntag breakdown:`);
  for (const [t, c] of Object.entries(tagCount).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${t.padEnd(22)} ${c}`);
  }
  for (const t of ['tuck', 'spin', 't-spin', 'spintuck']) {
    if (!(t in tagCount)) console.log(`  ${t.padEnd(22)} 0  (none)`);
  }

  const byDay: Record<string, number> = {};
  for (const r of rows) {
    const d = (r.created_at ?? '').slice(0, 10);
    byDay[d] = (byDay[d] ?? 0) + 1;
  }
  console.log(`\nrows by creation day (last 6):`);
  for (const [d, c] of Object.entries(byDay).sort().slice(-6)) console.log(`  ${d}  ${c}`);

  const special = rows.filter((r) =>
    (r.tags ?? []).some((t) => ['tuck', 'spin', 't-spin', 'spintuck'].includes(t)),
  );
  console.log(`\ntuck/spin/t-spin/spintuck puzzles in bank: ${special.length}`);
  for (const r of special) {
    console.log(
      `  #${r.number} ${r.piece1}+${r.piece2} [${(r.tags ?? []).join(',')}] ${(r.created_at ?? '').slice(0, 10)}`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
