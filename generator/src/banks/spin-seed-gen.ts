/**
 * Builds boards for tucks and spins. Looking for them in random games doesn't work: BetaTetris
 * rejects what turns up.
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  applyRestingPlacement,
  boardKey,
  cellCount,
  emptyBoard,
  encodeBoard,
  enumerateResting,
  type Grid,
  isBuildableStartBoard,
  maneuver,
  type Piece,
  type RestingPlacement,
} from '@trainer/core';

import { renderBoard } from '../board-display.js';
import { StackRabbitClient } from '../engine/index.js';
import {
  type ComboContext,
  DAS_SPEED_TIMELINE,
  rankCombosBySanity,
  sweepCombos,
} from '../pipeline/combo.js';
import { CANONICAL_LEVEL, CANONICAL_LINES } from '../pipeline/constants.js';
import { pick, randInt, type RandomSource } from './rand.js';
import { stackShape, towerColumns } from './stack-shape.js';

/** A constructed board with its two pieces, before any verification. */
export interface Construction {
  kind: string;
  board: Grid;
  piece1: Piece;
  piece2: Piece;
  slotCol: number; // for the per-column variety cap
}

export function constructTSpinDouble(
  opts: { depth?: number; well?: boolean; random?: RandomSource } = {},
): Construction | null {
  const random = opts.random ?? Math.random;
  const c = 1 + randInt(8, random); // stem col 1..8
  const roofSide = random() < 0.5 ? 'L' : 'R';
  const roofCol = roofSide === 'R' ? c + 1 : c - 1;
  const slot = new Set([c - 1, c, c + 1]);

  // The piece-1 gap columns {g, g+1} must be disjoint from the slot.
  const gOpts: number[] = [];
  for (let g = 0; g < 9; g++) if (!slot.has(g) && !slot.has(g + 1)) gOpts.push(g);
  if (!gOpts.length) return null;
  const g = pick(gOpts, random);

  // Keep these open so the T and the O can get in.
  const open = new Set<number>([...slot, g, g + 1]);
  open.delete(roofCol);

  const board = emptyBoard();
  for (let col = 0; col < 10; col++) {
    if (col !== c && col !== g && col !== g + 1) board[19][col] = 1;
    if (!slot.has(col) && col !== g && col !== g + 1) board[18][col] = 1;
  }
  board[17][roofCol] = 1;

  const stackCols: number[] = [];
  for (let col = 0; col < 10; col++) if (!open.has(col) && col !== roofCol) stackCols.push(col);
  const extra = stackShape(board, {
    stackCols,
    flanks: [c - 2, c + 2].filter((col) => stackCols.includes(col)),
    depth: opts.depth ?? 1 + randInt(2, random),
    well: opts.well ?? random() < 0.5,
    random,
  });
  if (!extra) return null;
  for (const [col, rows] of extra) for (let k = 0; k < rows; k++) board[17 - k][col] = 1;
  // The roof can leave a column sticking up, so check the finished board.
  if (towerColumns(board).length > 0) return null;

  return { kind: 'tspin-double', board, piece1: 'O', piece2: 'T', slotCol: c };
}

export interface Verified extends Construction {
  p1: RestingPlacement;
  p2: RestingPlacement;
  p1_key: string;
  full_key: string;
  clears: number;
  man2: string;
}

export function coreVerify(con: Construction): Verified | null {
  const { board, piece1, piece2 } = con;
  if (!isBuildableStartBoard(board)) return null;
  const p1s = enumerateResting(board, piece1);
  // Look at both pieces together. The first one can look bad by itself.
  for (const cand of p1s.sort((a, b) => b.row - a.row)) {
    const board1 = applyRestingPlacement(board, piece1, cand);
    for (const p of enumerateResting(board1, piece2)) {
      const b2 = applyRestingPlacement(board1, piece2, p);
      const clears = (cellCount(board1) + 4 - cellCount(b2)) / 10;
      const man = maneuver(board1, piece2, p);
      if (clears >= 2 && (man === 'spin' || man === 'tuck')) {
        return {
          ...con,
          p1: cand,
          p2: p,
          p1_key: boardKey(board1),
          full_key: boardKey(b2),
          clears,
          man2: man,
        };
      }
    }
  }
  return null;
}

const CONSTRUCTORS = [constructTSpinDouble];

async function main() {
  const target = Number(process.argv[2] ?? 16);
  const seen = new Set<string>();
  const perCol = new Map<number, number>();
  const core: Verified[] = [];
  let tries = 0;
  while (core.length < target && tries < target * 300) {
    tries++;
    const con = pick(CONSTRUCTORS)();
    if (!con) continue;
    const v = coreVerify(con);
    if (!v) continue;
    const key = encodeBoard(v.board);
    if (seen.has(key)) continue;
    if ((perCol.get(v.slotCol) ?? 0) >= 3) continue; // Per-column cap keeps the slot columns varied.
    seen.add(key);
    perCol.set(v.slotCol, (perCol.get(v.slotCol) ?? 0) + 1);
    core.push(v);
  }
  console.log(`core-valid constructions: ${core.length} (in ${tries} tries)`);
  const kinds: Record<string, number> = {};
  for (const v of core) kinds[v.kind] = (kinds[v.kind] ?? 0) + 1;
  console.log(`by kind:`, kinds);
  console.log(
    `slot-column spread:`,
    [...perCol.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([k, n]) => `c${k}:${n}`)
      .join(' '),
  );

  // Keeps only constructions where the forced spin is StackRabbit's rank-1 combo.
  const engine = new StackRabbitClient({
    baseUrl: process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000',
  });
  if (!(await engine.ping())) {
    console.log('\n(StackRabbit not running — skipping engine verification)');
    return;
  }
  const srAgreed: Verified[] = [];
  for (const v of core) {
    const ctx: ComboContext = {
      board: v.board,
      piece1: v.piece1,
      piece2: v.piece2,
      level: CANONICAL_LEVEL,
      lines: CANONICAL_LINES,
    };
    const ranked = rankCombosBySanity(await sweepCombos(engine, ctx, DAS_SPEED_TIMELINE));
    const rank = ranked.findIndex((c) => c.boardKey === v.full_key) + 1;
    if (rank === 1) srAgreed.push(v);
  }
  console.log(`StackRabbit rank-1 (spin is SR's best): ${srAgreed.length}/${core.length}`);

  const here = dirname(fileURLToPath(import.meta.url));
  const BT = join(here, '..', '..', 'engines', 'betatetris');
  const keyfile = srAgreed.map((v, i) => ({
    number: 99100 + i,
    id: `seed-${v.kind}-${i}`,
    board: encodeBoard(v.board),
    piece1: v.piece1,
    piece2: v.piece2,
    p1_key: v.p1_key,
    full_key: v.full_key,
    accept_count: 1,
    margin: 0,
    tags: v.man2 === 'spin' ? ['t-spin', 'spin'] : ['tuck'],
  }));
  writeFileSync(join(BT, 'seed_keys.json'), JSON.stringify(keyfile));
  console.log(`wrote ${keyfile.length} SR-agreed puzzles to engines/betatetris/seed_keys.json`);
  console.log(
    `→ run: bt-run python engines/betatetris/consensus.py engines/betatetris/seed_keys.json engines/betatetris/seed_verdict.json`,
  );

  for (const v of srAgreed.slice(0, 6)) {
    console.log(
      `\n--- ${v.kind} slotCol=${v.slotCol} ${v.piece1}+${v.piece2} clears=${v.clears} maneuver=${v.man2} ---`,
    );
    console.log(renderBoard(v.board));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
