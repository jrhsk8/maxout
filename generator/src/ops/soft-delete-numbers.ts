/** Turns off puzzles by number. */

import { backupFile, backupPuzzleRows, verifyNoneActive } from '../bank-backup.js';
import { createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';

/** Parses "2568-2580" or "12,15,900" into a number list. */
function parseNumbers(spec: string): number[] {
  const out: number[] = [];
  for (const part of spec.split(',')) {
    const range = part.match(/^(\d+)-(\d+)$/);
    if (range) {
      for (let n = Number(range[1]); n <= Number(range[2]); n++) out.push(n);
    } else if (/^\d+$/.test(part)) {
      out.push(Number(part));
    } else {
      throw new Error(`bad --numbers part: ${part}`);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    'dry-run': { type: 'boolean', default: false },
    numbers: { type: 'string' },
    label: { type: 'string' },
  });
  const dryRun = cli['dry-run'];
  if (cli.numbers === undefined) throw new Error('--numbers <a-b|a,b,c> required');
  if (cli.label === undefined) throw new Error('--label <slug> required (names the backup file)');
  const numbers = parseNumbers(cli.numbers);
  const label = cli.label;

  loadRepoEnv();
  const { db } = createOpsDataAccess('service');

  const backupPath = backupFile(`soft-delete-${label}`);
  const rows = await backupPuzzleRows(db, 'number', numbers, backupPath);
  const found = rows.map((r) => r.number as number).sort((a, b) => a - b);
  const missing = numbers.filter((n) => !found.includes(n));
  const activeRows = rows.filter((r) => r.active === true);
  console.log(
    `matched ${rows.length}/${numbers.length} numbers (${activeRows.length} active${missing.length ? `; missing: ${missing.join(',')}` : ''})`,
  );
  if (activeRows.length === 0) {
    console.log('nothing active to cull — done.');
    return;
  }

  if (dryRun) {
    console.log(
      `dry-run: would set active=false on ${activeRows.length} puzzles (${activeRows.map((r) => r.number).join(', ')})`,
    );
    return;
  }

  const ids = activeRows.map((r) => r.id as string);
  const updated = await db.bulkSetPuzzlesActive(ids, false);
  console.log(`set active=false on ${updated} puzzles`);

  await verifyNoneActive(db, 'number', numbers);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
