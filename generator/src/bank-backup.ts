/** Copies puzzles somewhere safe before a script changes them. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { DataAccess, PuzzleRow } from '@trainer/data';

type RowLookup = Pick<DataAccess, 'getPuzzlesByIds' | 'getPuzzlesByNumbers'>;

function lookupByKey(
  db: RowLookup,
  keyColumn: 'id' | 'number',
  keys: readonly (string | number)[],
): Promise<PuzzleRow[]> {
  return keyColumn === 'id'
    ? db.getPuzzlesByIds(keys as string[])
    : db.getPuzzlesByNumbers(keys as number[]);
}

/** Where a script's backup goes, next to the ones from `npm run db:backup`. */
export function backupFile(name: string): string {
  const folder = join(homedir(), '.local', 'share', 'nes-tetris-trainer', 'backups');
  mkdirSync(folder, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, '-');
  return join(folder, `${name}-${time}.json`);
}

export async function backupPuzzleRows(
  db: RowLookup,
  keyColumn: 'id' | 'number',
  keys: readonly (string | number)[],
  outPath: string,
): Promise<PuzzleRow[]> {
  const rows = await lookupByKey(db, keyColumn, keys);
  writeFileSync(outPath, JSON.stringify(rows, null, 2));
  console.log(`backed up ${rows.length} full rows to ${outPath}`);
  return rows;
}

export async function verifyNoneActive(
  db: RowLookup,
  keyColumn: 'id' | 'number',
  keys: readonly (string | number)[],
): Promise<Array<string | number>> {
  const rows = await lookupByKey(db, keyColumn, keys);
  const still = rows
    .filter((r) => r.active)
    .map((r) => (keyColumn === 'id' ? r.id : (r.number as number)));
  console.log(
    `verification — still active: ${still.length}` +
      (still.length ? ` (${still.join(',')})` : ' ✓'),
  );
  return still;
}
