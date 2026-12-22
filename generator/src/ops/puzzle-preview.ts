/** Draws puzzles on a page, so a person can look them over. */

import { readFileSync, writeFileSync } from 'node:fs';

import {
  applyRestingPlacement,
  COLS,
  decodeBoard,
  type Grid,
  type Piece,
  pieceCells,
  restingLineForEntry,
  ROWS,
} from '@trainer/core';
import type { ComboTable, NewPuzzle } from '@trainer/data';

import { asPiece, createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';
import { recipeForLine } from '../pipeline/recipe.js';

const cli = parseGeneratorArgs(process.argv.slice(2), {
  tag: { type: 'string', default: '' },
  limit: { type: 'number', default: 20 },
  from: { type: 'string', default: '' },
  numbers: { type: 'string', default: '' },
  out: { type: 'string', default: 'puzzle-preview.html' },
  title: { type: 'string', default: 'Puzzles' },
  note: { type: 'string', default: '' },
});

/** One puzzle ready to draw: three boards and the two pieces' cells. */
interface Drawn {
  label: string;
  piece1: Piece;
  piece2: Piece;
  tags: string[];
  rating: number;
  deviation: number;
  boards: [Grid, Grid, Grid];
  cells1: Array<[number, number]>;
  cells2: Array<[number, number]>;
  recipe: string;
}

/** Null when the puzzle has no answers stored. */
function draw(
  label: string,
  board: Grid,
  piece1: Piece,
  piece2: Piece,
  puzzle: { combos?: ComboTable | null; tags?: string[] | null },
  rating: number,
  deviation: number,
): Drawn | null {
  const entry = puzzle.combos?.entries?.[0];
  if (!entry) return null;
  const line = restingLineForEntry(board, piece1, piece2, entry);
  if (!line) return null;
  const after1 = applyRestingPlacement(board, piece1, line.p1);
  const after2 = applyRestingPlacement(after1, piece2, line.p2);
  return {
    label,
    piece1,
    piece2,
    tags: puzzle.tags ?? [],
    rating,
    deviation,
    boards: [board, after1, after2],
    cells1: pieceCells(piece1, line.p1.rotation, line.p1.row, line.p1.col),
    cells2: pieceCells(piece2, line.p2.rotation, line.p2.row, line.p2.col),
    recipe: recipeForLine(board, piece1, piece2, line.p1, line.p2),
  };
}

function clearingRows(grid: Grid, mark: Array<[number, number]>): Set<number> {
  const rows = grid.map((row) => [...row]);
  for (const [r, c] of mark) rows[r][c] = 1;
  const full = new Set<number>();
  for (let r = 0; r < ROWS; r++) if (rows[r].every((v) => v === 1)) full.add(r);
  return full;
}

function boardHtml(grid: Grid, mark: Array<[number, number]>, markClass: string): string {
  const marked = new Set(mark.map(([r, c]) => r * COLS + c));
  const cleared = mark.length ? clearingRows(grid, mark) : new Set<number>();
  const cells: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const classes = ['cell'];
      if (marked.has(r * COLS + c)) classes.push(markClass);
      else if (grid[r][c]) classes.push('on');
      if (cleared.has(r)) classes.push('row-clears');
      cells.push(`<i class="${classes.join(' ')}"></i>`);
    }
  }
  return `<div class="board">${cells.join('')}</div>`;
}

function cardHtml(p: Drawn): string {
  const shape = p.recipe.split('|');
  return `<article class="card">
  <header class="card-head">
    <h3>${p.label}</h3>
    <p class="pieces"><span class="piece p1">${p.piece1}</span> then <span class="piece p2">${p.piece2}</span></p>
  </header>
  <div class="boards">
    <figure>${boardHtml(p.boards[0], p.cells1, 'ply1')}<figcaption>the puzzle<br /><span>${p.piece1} in red</span></figcaption></figure>
    <figure>${boardHtml(p.boards[1], p.cells2, 'ply2')}<figcaption>after it<br /><span>${p.piece2} in blue</span></figcaption></figure>
    <figure>${boardHtml(p.boards[2], [], '')}<figcaption>left with<br /><span>&nbsp;</span></figcaption></figure>
  </div>
  <dl class="meta">
    <div><dt>answer shape</dt><dd>${shape[0]}<br /><span>${shape[1]} · ${shape[2]}</span></dd></div>
    <div><dt>tags</dt><dd>${p.tags.join(', ') || 'none'}</dd></div>
    <div><dt>seeded at</dt><dd>${Math.round(p.rating)} <span>&plusmn;${Math.round(p.deviation)}</span></dd></div>
  </dl>
</article>`;
}

interface DrawnGroup {
  title: string;
  drawn: Drawn[];
}

function pageHtml(groups: DrawnGroup[], shapes: Map<string, number>, note: string): string {
  const drawn = groups.flatMap((g) => g.drawn);
  return `<title>${cli.title}</title>
<style>
:root {
  --ground: #1a1815; --panel: #221f1b; --well: #13110e; --edge: #34302a;
  --ink: #efe9e0; --dim: #a8a096; --faint: #958e83; --accent: #d98b6a;
  --mino: #fcfcfc; --ply1: #d82800; --ply2: #0058f8; --good: #6cc28d;
  --cell: 8px;
  --sans: system-ui, -apple-system, 'Segoe UI', sans-serif;
  --mono: ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: light) {
  :root { --ground: #f2ede6; --panel: #fffdfa; --edge: #ddd4c7; --ink: #241f1a; --dim: #5d554b; --faint: #7b7268; }
}
:root[data-theme='light'] { --ground: #f2ede6; --panel: #fffdfa; --edge: #ddd4c7; --ink: #241f1a; --dim: #5d554b; --faint: #7b7268; }
:root[data-theme='dark'] { --ground: #1a1815; --panel: #221f1b; --edge: #34302a; --ink: #efe9e0; --dim: #a8a096; --faint: #958e83; }
body { margin: 0; background: var(--ground); color: var(--ink); font-family: var(--sans); line-height: 1.5; }
.wrap { max-width: 1180px; margin: 0 auto; padding: 40px 20px 72px; }
h1 { font-size: 30px; margin: 0 0 6px; letter-spacing: -0.01em; text-wrap: balance; }
.lede { color: var(--dim); max-width: 62ch; margin: 0 0 28px; }
.summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin: 0 0 28px; }
.tile { background: var(--panel); border: 1px solid var(--edge); border-radius: 10px; padding: 14px 16px; }
.tile b { display: block; font-family: var(--mono); font-size: 26px; font-variant-numeric: tabular-nums; }
.tile span { color: var(--faint); font-size: 13px; }
.shapes { background: var(--panel); border: 1px solid var(--edge); border-radius: 10px; padding: 16px 18px; margin: 0 0 32px; }
.shapes h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--faint); margin: 0 0 10px; font-weight: 600; }
.shapes ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-family: var(--mono); font-size: 12.5px; color: var(--dim); }
.shapes .n { display: inline-block; min-width: 2ch; color: var(--accent); font-variant-numeric: tabular-nums; }
.legend { display: flex; flex-wrap: wrap; gap: 16px; margin: 0 0 26px; font-size: 13px; color: var(--dim); align-items: center; }
.swatch { display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.5); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 18px; }
.group-head { font-size: 16px; margin: 34px 0 12px; padding-top: 18px; border-top: 1px solid var(--edge); letter-spacing: -0.01em; }
.card { background: var(--panel); border: 1px solid var(--edge); border-radius: 10px; padding: 14px 16px 4px; }
.card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.card-head h3 { margin: 0; font-family: var(--mono); font-size: 15px; color: var(--accent); }
.pieces { margin: 0; font-size: 13px; color: var(--faint); }
.piece { font-family: var(--mono); font-weight: 700; }
.piece.p1 { color: var(--ply1); }
.piece.p2 { color: var(--ply2); }
@media (prefers-color-scheme: light) { .piece.p2 { color: #1148c8; } }
.boards { display: flex; gap: 10px; margin: 12px 0 6px; overflow-x: auto; }
/* Pinned to the board's own width: a longer caption must never stretch its column. */
figure { margin: 0; width: calc(var(--cell) * 10 + 6px); flex: 0 0 auto; }
figcaption { font-size: 10.5px; color: var(--faint); margin-top: 6px; line-height: 1.35; min-height: 2.9em; }
figcaption span { color: var(--edge); }
@media (prefers-color-scheme: light) { figcaption span { color: var(--faint); } }
.board { display: grid; grid-template-columns: repeat(10, var(--cell)); grid-auto-rows: var(--cell); background: var(--well); padding: 2px; border: 1px solid var(--edge); border-radius: 3px; }
.cell { display: block; width: var(--cell); height: var(--cell); }
.cell.on { background: var(--mino); box-shadow: inset 0 0 0 1px rgba(0,0,0,0.55); }
.cell.ply1 { background: var(--ply1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.5); }
.cell.ply2 { background: var(--ply2); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.5); }
.cell.row-clears { outline: 1px solid rgba(108, 194, 141, 0.55); outline-offset: -1px; }
.meta { display: grid; gap: 6px; margin: 10px 0 12px; font-size: 12px; }
.meta > div { display: grid; grid-template-columns: 92px 1fr; gap: 8px; align-items: start; }
dt { color: var(--faint); }
dd { margin: 0; font-family: var(--mono); font-size: 11.5px; color: var(--dim); word-break: break-word; }
dd span { color: var(--faint); }
</style>
<div class="wrap">
<h1>${cli.title}</h1>
<p class="lede">${note}</p>
<div class="summary">
  <div class="tile"><b>${drawn.length}</b><span>puzzles drawn</span></div>
  <div class="tile"><b>${shapes.size}</b><span>different answer shapes among them</span></div>
</div>
<div class="legend">
  <span><i class="swatch" style="background:var(--mino)"></i>stack already on the board</span>
  <span><i class="swatch" style="background:var(--ply1)"></i>where the first piece goes</span>
  <span><i class="swatch" style="background:var(--ply2)"></i>where the second piece goes</span>
  <span><i class="swatch" style="background:transparent;box-shadow:inset 0 0 0 1px var(--good)"></i>row that clears</span>
</div>
<section class="shapes"><h2>answer shapes here</h2><ul>${[...shapes.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([recipe, n]) => `<li><span class="n">${n}</span> ${recipe}</li>`)
    .join('')}</ul></section>
${groups
  .map((g) =>
    g.title
      ? `<h2 class="group-head">${g.title}</h2>\n<div class="grid">${g.drawn.map(cardHtml).join('\n')}</div>`
      : `<div class="grid">${g.drawn.map(cardHtml).join('\n')}</div>`,
  )
  .join('\n')}
</div>
`;
}

async function main(): Promise<void> {
  const drawn: Drawn[] = [];
  let groups: DrawnGroup[] | null = null;
  let skipped = 0;

  if (cli.numbers) {
    loadRepoEnv();
    const { db } = createOpsDataAccess('prefer-service');
    const rows = await db.scanPuzzles(
      ['number', 'board', 'piece1', 'piece2', 'tags', 'combos', 'rating', 'deviation'],
      { active: true },
    );
    const byNumber = new Map(rows.map((r) => [r.number ?? -1, r]));
    groups = cli.numbers.split(';').map((groupSpec, groupIndex) => {
      const numbers = groupSpec
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n));
      const cards: Drawn[] = [];
      for (const n of numbers) {
        const r = byNumber.get(n);
        if (!r) {
          skipped++;
          continue;
        }
        const card = draw(
          `#${r.number}`,
          decodeBoard(r.board),
          asPiece(r.piece1),
          asPiece(r.piece2),
          r,
          r.rating ?? 1400,
          r.deviation ?? 350,
        );
        if (card) cards.push(card);
        else skipped++;
      }
      return { title: `pocket ${groupIndex + 1} — ${cards.length} telling(s)`, drawn: cards };
    });
    drawn.push(...groups.flatMap((g) => g.drawn));
  } else if (cli.from) {
    const survivors = JSON.parse(readFileSync(cli.from, 'utf8')) as NewPuzzle[];
    for (const [i, p] of survivors.slice(0, cli.limit).entries()) {
      const card = draw(
        `dry run ${i + 1}`,
        decodeBoard(p.board),
        asPiece(p.piece1),
        asPiece(p.piece2),
        p,
        p.glicko?.rating ?? 1400,
        p.glicko?.deviation ?? 350,
      );
      if (card) drawn.push(card);
      else skipped++;
    }
  } else {
    loadRepoEnv();
    const { db } = createOpsDataAccess('prefer-service');
    const rows = await db.scanPuzzles(
      ['number', 'board', 'piece1', 'piece2', 'tags', 'combos', 'rating', 'deviation'],
      { active: true },
    );
    const picked = rows
      .filter((r) => !cli.tag || (r.tags ?? []).includes(cli.tag))
      .sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
      .slice(0, cli.limit);
    for (const r of picked) {
      const card = draw(
        `#${r.number}`,
        decodeBoard(r.board),
        asPiece(r.piece1),
        asPiece(r.piece2),
        r,
        r.rating ?? 1400,
        r.deviation ?? 350,
      );
      if (card) drawn.push(card);
      else skipped++;
    }
  }

  const shapes = new Map<string, number>();
  for (const p of drawn) shapes.set(p.recipe, (shapes.get(p.recipe) ?? 0) + 1);
  writeFileSync(cli.out, pageHtml(groups ?? [{ title: '', drawn }], shapes, cli.note));
  console.log(`wrote ${cli.out}: ${drawn.length} puzzles, ${shapes.size} answer shapes`);
  if (skipped > 0) {
    console.log(
      `skipped ${skipped} row(s) with no engine answer stored — never drawn, never invented`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
