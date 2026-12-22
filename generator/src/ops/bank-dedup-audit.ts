/** Finds puzzles that are copies or nearly copies. */

import { decodeBoard, type Grid, type Piece } from '@trainer/core';

import { asPiece, createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';
import { boardHamming, clusterByNear } from '../pipeline/dedup.js';

const cli = parseGeneratorArgs(process.argv.slice(2), {
  'max-hamming': { type: 'number', default: 6 },
  all: { type: 'boolean', default: false },
  // Deletes the copies and keeps the best one.
  remove: { type: 'boolean', default: false },
});
const maxHamming = cli['max-hamming'];
const includeInactive = cli.all;
const doRemove = cli.remove;

loadRepoEnv();
const { db } = createOpsDataAccess('prefer-service');

interface Row {
  id: string;
  number: number | null;
  board: string; // 200-char encoding
  piece1: Piece;
  piece2: Piece;
  active: boolean;
  created_at: string;
  tags: string[];
  grid: Grid;
}

const SPECIAL_TAGS = new Set([
  'spin',
  't-spin',
  's-spin',
  'z-spin',
  'j-spin',
  'l-spin',
  'tuck',
  'spintuck',
  'tetris',
  'tetris-ready',
  'burn',
  'dig',
  'well-maintenance',
]);
/** Keep the one with more types, then the older one. */
const keepScore = (r: Row): number => (r.tags ?? []).filter((t) => SPECIAL_TAGS.has(t)).length;

interface Cluster {
  rows: Row[];
  samePieces: boolean;
  maxDist: number;
}

async function loadRows(): Promise<Row[]> {
  const scanned = await db.scanPuzzles(
    ['id', 'number', 'board', 'piece1', 'piece2', 'active', 'created_at', 'tags'],
    includeInactive ? {} : { active: true },
  );
  return scanned
    .map((r) => ({
      id: r.id,
      number: r.number,
      board: r.board,
      piece1: asPiece(r.piece1, `on puzzle #${r.number ?? '?'}`),
      piece2: asPiece(r.piece2, `on puzzle #${r.number ?? '?'}`),
      active: r.active !== false,
      created_at: r.created_at,
      tags: (r.tags ?? []) as string[],
      grid: decodeBoard(r.board),
    }))
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}

const label = (r: Row): string =>
  `#${r.number ?? '?'} ${r.piece1}+${r.piece2}${r.active ? '' : ' (inactive)'} ${r.created_at?.slice(0, 10) ?? ''}`;

function clusterByHamming(rows: Row[], threshold: number): Cluster[] {
  const groups = clusterByNear(rows, (a, b) => boardHamming(a.grid, b.grid) <= threshold);
  const clusters: Cluster[] = [];
  for (const members of groups) {
    if (members.length < 2) continue;
    let maxDist = 0;
    for (let i = 0; i < members.length; i++)
      for (let j = i + 1; j < members.length; j++)
        maxDist = Math.max(maxDist, boardHamming(members[i].grid, members[j].grid));
    const samePieces = members.every(
      (m) => m.piece1 === members[0].piece1 && m.piece2 === members[0].piece2,
    );
    clusters.push({ rows: members, samePieces, maxDist });
  }
  return clusters.sort((a, b) => b.rows.length - a.rows.length || a.maxDist - b.maxDist);
}

function printClusters(title: string, clusters: Cluster[]): void {
  const totalRows = clusters.reduce((n, c) => n + c.rows.length, 0);
  const removable = clusters.reduce((n, c) => n + (c.rows.length - 1), 0); // keep 1 per cluster
  console.log(`\n=== ${title} ===`);
  console.log(
    `clusters: ${clusters.length} | puzzles involved: ${totalRows} | redundant (cluster size − 1): ${removable}`,
  );
  for (const c of clusters) {
    const tag = c.samePieces ? 'same-pieces' : 'MIXED-pieces';
    console.log(`\n  cluster of ${c.rows.length} [${tag}, max Hamming ${c.maxDist}]:`);
    for (const r of c.rows.sort((a, b) => (a.number ?? 0) - (b.number ?? 0)))
      console.log(`    ${label(r)}`);
  }
}

async function main(): Promise<void> {
  const rows = await loadRows();
  console.log(
    `audited ${rows.length} ${includeInactive ? '(all)' : 'active'} puzzles; near-duplicate threshold = Hamming ≤ ${maxHamming}`,
  );

  // 1.
  const byBoard = new Map<string, Row[]>();
  for (const r of rows) {
    if (!byBoard.has(r.board)) byBoard.set(r.board, []);
    byBoard.get(r.board)!.push(r);
  }
  const exact: Cluster[] = [];
  for (const members of byBoard.values()) {
    if (members.length < 2) continue;
    exact.push({
      rows: members,
      samePieces: members.every(
        (m) => m.piece1 === members[0].piece1 && m.piece2 === members[0].piece2,
      ),
      maxDist: 0,
    });
  }
  exact.sort((a, b) => b.rows.length - a.rows.length);
  printClusters('EXACT identical starting board (Hamming = 0)', exact);

  // 2.
  const near = clusterByHamming(rows, maxHamming);
  const nearSamePieces = near.filter((c) => c.samePieces);
  printClusters(
    `NEAR-identical, SAME piece pair (Hamming ≤ ${maxHamming}) — the production dedup criterion, retroactive`,
    nearSamePieces,
  );
  const nearMixed = near.filter((c) => !c.samePieces);
  printClusters(
    `NEAR-identical, ANY pieces (Hamming ≤ ${maxHamming}) — look-alike boards regardless of pieces`,
    nearMixed,
  );

  const exactRedundant = exact.reduce((n, c) => n + (c.rows.length - 1), 0);
  const sameRedundant = nearSamePieces.reduce((n, c) => n + (c.rows.length - 1), 0);
  console.log(`\n──────── SUMMARY ────────`);
  console.log(
    `exact-board duplicates: ${exact.length} clusters, ${exactRedundant} redundant puzzles`,
  );
  console.log(
    `near-dupe (same pieces, ≤${maxHamming}): ${nearSamePieces.length} clusters, ${sameRedundant} redundant`,
  );
  console.log(`near-dupe (any pieces, ≤${maxHamming}): ${nearMixed.length} clusters`);

  if (!doRemove) {
    console.log(
      `(read-only — nothing was modified; pass --remove to delete exact-board redundants)`,
    );
    return;
  }

  // The same board counts as a copy here even if the pieces are different.
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new Error('--remove needs SUPABASE_SERVICE_ROLE_KEY');
  const toDelete: Row[] = [];
  for (const c of exact) {
    const sorted = [...c.rows].sort(
      (a, b) => keepScore(b) - keepScore(a) || (a.number ?? 0) - (b.number ?? 0),
    );
    const keep = sorted[0];
    const drop = sorted.slice(1);
    console.log(
      `\n  board kept #${keep.number} (${keepScore(keep)} tags) — deleting ${drop.map((r) => '#' + r.number).join(', ')}`,
    );
    toDelete.push(...drop);
  }
  if (toDelete.length === 0) {
    console.log('\nno exact-board duplicates to remove.');
    return;
  }
  console.log(
    `\nDELETING ${toDelete.length} exact-board redundant puzzles (cascades their attempts/flags/stars)…`,
  );
  const ids = toDelete.map((r) => r.id);
  const deleted = await db.bulkDeletePuzzles(ids);
  console.log(`done — removed ${deleted} duplicate puzzles.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
