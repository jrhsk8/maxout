/** Works out every puzzle's types again and saves them. */

import { writeFileSync } from 'node:fs';

import { backupFile } from '../bank-backup.js';
import { createOpsDataAccess, loadRepoEnv } from '../gen-harness.js';
import { computeRetag } from '../retag.js';

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  loadRepoEnv();
  const { db } = createOpsDataAccess('service');

  // Supabase stops at 1000 rows, so this reads them in parts.
  const scanned = await db.scanPuzzles([
    'id',
    'number',
    'board',
    'piece1',
    'piece2',
    'combos',
    'tags',
    'active',
  ]);
  const rows = scanned.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  const activeById = new Map(rows.map((r) => [r.id, r.active]));
  console.log(`pulled ${rows.length} puzzles (${rows.filter((r) => r.active).length} active)`);

  const backup = backupFile('tags');
  writeFileSync(
    backup,
    JSON.stringify(rows.map((r) => ({ id: r.id, tags: r.tags, active: r.active }))),
  );
  console.log(`saved the current tags to ${backup}`);

  const { updates, failures } = computeRetag(rows);
  let updated = 0;
  if (!dryRun) {
    ({ updated } = await db.applyPuzzlePatches(
      updates.map(({ id, tags }) => ({ id, patch: { tags } })),
    ));
  } else {
    updated = updates.length;
  }

  // Per-tag counts cover active puzzles only, since soft-deleted rows never reach players.
  const activeTag: Record<string, number> = {};
  let activeTagged = 0;
  let activeTotal = 0;
  for (const { id, tags } of updates) {
    if (!activeById.get(id)) continue;
    activeTotal++;
    if (tags.length) activeTagged++;
    for (const t of tags) activeTag[t] = (activeTag[t] ?? 0) + 1;
  }
  console.log(
    `\n${dryRun ? 'would update' : 'updated'} ${updated} rows; skipped (legacy/malformed) ${failures}`,
  );
  console.log(`\n=== ACTIVE puzzle tag distribution (${activeTotal} active) ===`);
  for (const [t, n] of Object.entries(activeTag).sort((a, b) => b[1] - a[1]))
    console.log(`  ${t.padEnd(22)} ${n}`);
  console.log(`  (active puzzles with ≥1 tag: ${activeTagged}/${activeTotal})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
