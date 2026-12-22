/** Checks that the engine in the browser gives the same answers as the one on this computer. */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TIMELINE = 'X..';
const LOSS_CAP = 100000;
const EPSILON = 1e-6;

/** How big a mistake is, in points: 10, 100 or 400. */
function tier(loss: number): string {
  return loss >= 400 ? 'way' : loss >= 100 ? 'notable' : loss >= 10 ? 'slight' : 'none';
}

const srLevel = (level: number) => (level >= 29 ? 29 : level >= 19 ? 19 : 18);
const PIECE_INDEX: Record<string, number> = { I: 0, O: 1, L: 2, J: 3, T: 4, S: 5, Z: 6 };

/** The C++ core's encoded input string (mirrors apps/play analysis/engine.ts). */
function encode(
  board: string,
  piece: string,
  next: string,
  level: number,
  lines: number,
  secondBoard?: string,
): string {
  const boards = secondBoard ? `${board}|${secondBoard}` : board;
  const nextIdx = next === '-' ? -1 : PIECE_INDEX[next];
  return `${boards}|${srLevel(level)}|${lines}|${PIECE_INDEX[piece]}|${nextIdx}|${TIMELINE}|0|2|20|0|0|0|`;
}

interface RateEntry {
  loss: number;
  capped: boolean;
  noLookahead: boolean;
  maneuverValued?: boolean;
}

async function main() {
  const cacheDir = path.join('scripts', 'coaching');
  const cache = JSON.parse(readFileSync(path.join(cacheDir, '.grade-cache.json'), 'utf8')) as {
    rate: Record<string, RateEntry>;
    best: Record<string, string>;
  };

  // Check the engine players really get.
  const engineDir = path.resolve('apps', 'play', 'public', 'engine');
  const factory = (await import(pathToFileURL(path.join(engineDir, 'stackrabbit.mjs')).href))
    .default;
  const wasm = await factory({
    wasmBinary: readFileSync(path.join(engineDir, 'stackrabbit.wasm')),
    print: () => {},
    printErr: () => {},
  });

  // On a few moves this version gives up on looking ahead and returns this number. Everything else
  // about the answer is right.
  const DEAD = -1e9;
  const wasmLoss = (
    input: string,
  ): { raw: number; fallback: number; signature: boolean } | { error: string } => {
    const body = wasm.rateMove(input).trim();
    if (body.startsWith('Error')) return { error: body.slice(0, 80) };
    const json = JSON.parse(body);
    const adjusted =
      json.playerMoveAfterAdjustment !== undefined && json.bestMoveAfterAdjustment !== undefined;
    const player = adjusted ? json.playerMoveAfterAdjustment : json.playerMoveNoAdjustment;
    const best = adjusted ? json.bestMoveAfterAdjustment : json.bestMoveNoAdjustment;
    const raw = Math.min(best - player, LOSS_CAP);
    const signature =
      adjusted &&
      json.playerMoveAfterAdjustment <= DEAD &&
      json.playerMoveNoAdjustment > DEAD &&
      json.bestMoveAfterAdjustment > DEAD;
    const fallback = signature
      ? Math.min(json.bestMoveNoAdjustment - json.playerMoveNoAdjustment, LOSS_CAP)
      : raw;
    return { raw, fallback, signature };
  };

  // Ask both for the same move and compare.
  let compared = 0;
  let exact = 0;
  let exactFallback = 0;
  let tierAgree = 0;
  let tierAgreeFallback = 0;
  let signatures = 0;
  let errors = 0;
  const drifts: {
    key: string;
    offline: number;
    wasmv: number;
    fallback: number;
    signature: boolean;
  }[] = [];
  for (const [key, entry] of Object.entries(cache.rate)) {
    const parts = key.split('|');
    if (parts[5] !== TIMELINE || entry.maneuverValued) continue;
    const [board, piece, next, level, lines, , after] = parts;
    const nextForQuery = entry.noLookahead ? '-' : next;
    const result = wasmLoss(
      encode(board, piece, nextForQuery, Number(level), Number(lines), after),
    );
    if ('error' in result) {
      errors++;
      continue;
    }
    compared++;
    if (result.signature) signatures++;
    if (Math.abs(result.raw - entry.loss) < EPSILON) exact++;
    else
      drifts.push({
        key,
        offline: entry.loss,
        wasmv: result.raw,
        fallback: result.fallback,
        signature: result.signature,
      });
    if (Math.abs(result.fallback - entry.loss) < EPSILON) exactFallback++;
    if (tier(result.raw) === tier(entry.loss)) tierAgree++;
    if (tier(result.fallback) === tier(entry.loss)) tierAgreeFallback++;
  }

  // Ask the browser's engine about the other one's best move. It should agree that it's the best.
  let bestCompared = 0;
  let bestAgree = 0;
  let bestAgreeFallback = 0;
  let bestErrors = 0;
  const bestDisagreements: { key: string; loss: number; fallback: number; signature: boolean }[] =
    [];
  for (const [key, board] of Object.entries(cache.best)) {
    const parts = key.split('|');
    if (parts[5] !== TIMELINE || board === '') continue;
    const [before, piece, next, level, lines] = parts;
    const result = wasmLoss(encode(before, piece, next, Number(level), Number(lines), board));
    if ('error' in result) {
      bestErrors++;
      continue;
    }
    bestCompared++;
    if (Math.abs(result.raw) < EPSILON) bestAgree++;
    else
      bestDisagreements.push({
        key,
        loss: result.raw,
        fallback: result.fallback,
        signature: result.signature,
      });
    if (Math.abs(result.fallback) < EPSILON) bestAgreeFallback++;
  }

  drifts.sort((a, b) => Math.abs(b.wasmv - b.offline) - Math.abs(a.wasmv - a.offline));
  bestDisagreements.sort((a, b) => Math.abs(b.loss) - Math.abs(a.loss));

  const lines: string[] = [];
  lines.push('# WASM parity findings');
  lines.push('');
  lines.push(
    `Test set: the owner's 2026-07-09 session under the roll 20hz lens, offline answers from scripts/coaching/.grade-cache.json, WASM answers from the shipped apps/play/public/engine build run in Node with the Analysis view's wire encoding.`,
  );
  lines.push('');
  lines.push('## The one divergence, and its signature');
  lines.push('');
  lines.push(
    'On a small share of queries the WASM build answers with the dead sentinel (-1e9) for the player move AFTER lookahead adjustment, while its pre-adjustment values and its best-move adjustment stay healthy and native-identical (verified against the native engine raw on the same query). The signature is detectable at runtime: sentinel after-adjustment alongside a healthy no-adjustment value. The fallback below uses the no-adjustment values when the signature fires, which is the vocabulary the coaching reports already have ("graded without lookahead").',
  );
  lines.push('');
  lines.push('## Grading parity (rateMove)');
  lines.push('');
  lines.push(
    `- Queries compared: ${compared} (skipped ${errors} WASM errors, ${Object.values(cache.rate).filter((e) => e.maneuverValued).length} maneuver-valued entries not produced by rateMove)`,
  );
  lines.push(
    `- Identical loss, raw: ${exact} of ${compared} (${((exact / compared) * 100).toFixed(2)}%)`,
  );
  lines.push(
    `- Identical loss, with sentinel fallback: ${exactFallback} of ${compared} (${((exactFallback / compared) * 100).toFixed(2)}%)`,
  );
  lines.push(
    `- Same severity tier (10/100/400 bands), raw: ${tierAgree} of ${compared} (${((tierAgree / compared) * 100).toFixed(2)}%)`,
  );
  lines.push(
    `- Same severity tier, with sentinel fallback: ${tierAgreeFallback} of ${compared} (${((tierAgreeFallback / compared) * 100).toFixed(2)}%)`,
  );
  lines.push(`- Sentinel signature fired on: ${signatures} queries`);
  if (drifts.length) {
    lines.push('');
    lines.push('Non-identical raw losses:');
    lines.push('');
    lines.push('| Piece | Offline loss | WASM raw | WASM with fallback | Signature |');
    lines.push('|---|---|---|---|---|');
    for (const d of drifts.slice(0, 20)) {
      const p = d.key.split('|');
      lines.push(
        `| ${p[1]} next ${p[2]} level ${p[3]} | ${d.offline.toFixed(4)} | ${d.wasmv.toFixed(4)} | ${d.fallback.toFixed(4)} | ${d.signature ? 'yes' : 'no'} |`,
      );
    }
  }
  lines.push('');
  lines.push('## Best-move parity (WASM rates the native best board)');
  lines.push('');
  lines.push(
    `- Boards compared: ${bestCompared} (grading positions plus escape-replay boards; ${bestErrors} WASM errors skipped)`,
  );
  lines.push(
    `- WASM scores the native best board at zero loss, raw: ${bestAgree} of ${bestCompared} (${((bestAgree / bestCompared) * 100).toFixed(2)}%)`,
  );
  lines.push(
    `- With sentinel fallback: ${bestAgreeFallback} of ${bestCompared} (${((bestAgreeFallback / bestCompared) * 100).toFixed(2)}%)`,
  );
  if (bestDisagreements.length) {
    lines.push('');
    lines.push('Raw disagreements:');
    lines.push('');
    lines.push('| Piece | WASM loss of native best | With fallback | Signature |');
    lines.push('|---|---|---|---|');
    for (const d of bestDisagreements.slice(0, 20)) {
      const p = d.key.split('|');
      lines.push(
        `| ${p[1]} next ${p[2]} level ${p[3]} | ${d.loss.toFixed(4)} | ${d.fallback.toFixed(4)} | ${d.signature ? 'yes' : 'no'} |`,
      );
    }
  }
  lines.push('');

  const out = path.join(cacheDir, 'wasm-parity.md');
  writeFileSync(out, lines.join('\n'));
  console.log(lines.slice(0, 20).join('\n'));
  console.log(`\nfull findings -> ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
