/** Applies the report from engine-regrade.ts. */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { backupFile, backupPuzzleRows, verifyNoneActive } from '../bank-backup.js';
import {
  createOpsDataAccess,
  loadRepoEnv,
  parseGeneratorArgs,
  runGeneratorMain,
} from '../gen-harness.js';
import type { RegradeRow } from './engine-regrade.js';

export type SwitchAction = 'retable' | 'recrown' | 'pull';

export function switchAction(next: RegradeRow): SwitchAction {
  if (next.reason || !next.patch) return 'pull';
  if (next.crownKey === next.storedCrownKey) return 'retable';
  return next.storedCrownKey && next.correctKeys.includes(next.storedCrownKey) ? 'recrown' : 'pull';
}

async function main(): Promise<void> {
  loadRepoEnv();
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    next: { type: 'string' },
    label: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  });
  if (!cli.next || !cli.label) throw new Error('--next <report> and --label <slug> required');
  const report = JSON.parse(readFileSync(cli.next, 'utf8')) as RegradeRow[];

  const { db } = createOpsDataAccess('service');
  const live = await db.scanPuzzles(['id', 'number', 'combos'], { active: true });
  const liveCrown = new Map(live.map((r) => [r.id, r.combos?.entries[0]?.boardKey ?? null]));

  const plan: { row: RegradeRow; action: SwitchAction }[] = [];
  const stale: (number | null)[] = [];
  for (const row of report) {
    if (!liveCrown.has(row.id) || liveCrown.get(row.id) !== row.storedCrownKey) {
      stale.push(row.number);
      continue;
    }
    plan.push({ row, action: switchAction(row) });
  }
  const count = (a: SwitchAction) => plan.filter((p) => p.action === a).length;
  console.log(
    `retable ${count('retable')}, recrown ${count('recrown')}, pull ${count('pull')}; ` +
      `skipped ${stale.length} stale or inactive rows${stale.length ? ` (${stale.slice(0, 20).join(', ')})` : ''}`,
  );
  if (cli['dry-run']) {
    console.log('dry-run: no backup taken, no bank rows changed');
    return;
  }

  const ids = plan.map((p) => p.row.id);
  const backupPath = backupFile(`engine-switch-${cli.label}`);
  await backupPuzzleRows(db, 'id', ids, backupPath);

  const updates = plan
    .filter((p) => p.action !== 'pull')
    .map(({ row, action }) => {
      const patch = row.patch!;
      return {
        id: row.id,
        patch:
          action === 'recrown'
            ? patch
            : { combos: patch.combos, accept_count: patch.accept_count, margin: patch.margin },
      };
    });
  const written = await db.applyPuzzlePatches(updates);
  if (written.failures.length > 0) {
    throw new Error(`${written.failures.length} patch writes failed; backup at ${backupPath}`);
  }
  console.log(`rewrote ${updates.length} puzzles`);

  const pulled = plan.filter((p) => p.action === 'pull').map((p) => p.row);
  const off = await db.bulkSetPuzzlesActive(
    pulled.map((r) => r.id),
    false,
  );
  console.log(`set active=false on ${off} puzzles`);
  await verifyNoneActive(
    db,
    'id',
    pulled.map((r) => r.id),
  );
}

// Only as a command: the test imports switchAction without running the switch.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runGeneratorMain(main);
}
