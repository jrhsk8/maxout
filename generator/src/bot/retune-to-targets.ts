/**
 * Gets bots back to their old ratings after the engine changes.
 *
 *   npx tsx generator/src/bot/retune-to-targets.ts --targets cal-base.txt --start cal-next.txt \
 *     --out retune.json [--games 60] [--tolerance 50] [--rounds 6]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { parseGeneratorArgs, runGeneratorMain } from '../gen-harness.js';
import { BOT_ROSTER } from './bot-roster.js';
import { type BatchJob, fixedSeeds, median, runGameBatch } from './driver.js';
import type { BotPersona } from './player-model.js';
import { ratingLevel, v7RatingFromMedian } from './v7-rating.js';

/** The v7 rating column of a calibrate-ratings.ts table, per persona key. */
function readRatings(file: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t.length === 12 && /^\d+$/.test(t[1]) && /^\d+$/.test(t[11]) && !out.has(t[0])) {
      out.set(t[0], Number(t[11]));
    }
  }
  return out;
}

interface Point {
  error: number;
  rating: number;
}

/** The next baseErrorRate for a persona from its measurements so far. */
export function nextError(points: readonly Point[], target: number): number {
  // Too strong needs more mistakes and too weak needs fewer.
  const above = points
    .filter((p) => p.rating > target)
    .sort((a, b) => a.rating - b.rating || b.error - a.error)[0];
  const below = points
    .filter((p) => p.rating < target)
    .sort((a, b) => b.rating - a.rating || a.error - b.error)[0];
  let next: number;
  if (above && below && above.error !== below.error) {
    const la = Math.log(above.error);
    const lb = Math.log(below.error);
    const f = (above.rating - target) / (above.rating - below.rating);
    next = Math.exp(la + (lb - la) * f);
  } else {
    const last = points[points.length - 1];
    const ratio = Math.min(2, Math.max(0.5, 2 ** ((last.rating - target) / 300)));
    next = last.error * ratio;
  }
  const last = points[points.length - 1];
  if (points.some((p) => Math.abs(p.error - next) / p.error < 0.01)) {
    next *= last.rating > target ? 1.25 : 0.8;
  }
  return next;
}

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    targets: { type: 'string' },
    start: { type: 'string' },
    out: { type: 'string', default: 'retune.json' },
    games: { type: 'number', default: 60 },
    tolerance: { type: 'number', default: 50 },
    rounds: { type: 'number', default: 6 },
    resume: { type: 'string', default: '' },
    personas: { type: 'string', default: '' },
  });
  const resumed = cli.resume
    ? (JSON.parse(readFileSync(cli.resume, 'utf8')) as { history: Record<string, Point[]> }).history
    : {};
  const only = cli.personas ? new Set(cli.personas.split(',')) : null;
  if (!cli.targets || !cli.start) throw new Error('--targets and --start tables required');
  const targets = readRatings(cli.targets);
  const start = readRatings(cli.start);
  const seeds = fixedSeeds(cli.games);

  const history = new Map<string, Point[]>();
  const unmovable: string[] = [];
  let todo: BotPersona[] = [];
  for (const persona of BOT_ROSTER) {
    const target = targets.get(persona.key);
    const now = start.get(persona.key);
    if (target === undefined || now === undefined) continue;
    if (only && !only.has(persona.key)) continue;
    const earlier = resumed[persona.key];
    history.set(persona.key, earlier ?? [{ error: persona.baseErrorRate, rating: now }]);
    const latest = history.get(persona.key)!.at(-1)!;
    if (earlier && Math.abs(latest.rating - target) <= cli.tolerance) continue;
    if (earlier) {
      todo.push(persona);
      continue;
    }
    if (Math.abs(now - target) <= cli.tolerance) continue;
    if (persona.baseErrorRate <= 0) unmovable.push(persona.key);
    else todo.push(persona);
  }
  console.log(`${todo.length} personas out of tolerance; ${unmovable.length} have no error dose`);

  for (let round = 1; round <= cli.rounds && todo.length > 0; round++) {
    const trial = todo.map((p) => ({
      ...p,
      baseErrorRate: nextError(history.get(p.key)!, targets.get(p.key)!),
    }));
    const jobs: BatchJob[] = [];
    for (const persona of trial) {
      for (const seed of seeds)
        jobs.push({ persona, seed, level: ratingLevel(persona.homeLevels) });
    }
    const results = await runGameBatch({ jobs, progressEvery: 250 });
    const next: BotPersona[] = [];
    for (const persona of trial) {
      const runs = results.get(persona.key) ?? [];
      const rating = v7RatingFromMedian(
        median(runs.map((r) => r.finalScore)),
        ratingLevel(persona.homeLevels),
      );
      const points = history.get(persona.key)!;
      points.push({ error: persona.baseErrorRate, rating });
      const target = targets.get(persona.key)!;
      const gap = rating - target;
      console.log(
        `round ${round} ${persona.key.padEnd(12)} error ${persona.baseErrorRate.toFixed(5)} -> rating ${rating} (target ${target}, ${gap > 0 ? '+' : ''}${gap})`,
      );
      if (Math.abs(gap) > cli.tolerance) next.push(persona);
    }
    todo = next;
    writeFileSync(cli.out, JSON.stringify(Object.fromEntries(history), null, 1));
  }

  const best: Record<string, { baseErrorRate: number; rating: number; target: number }> = {};
  for (const [key, points] of history) {
    const target = targets.get(key)!;
    const closest = [...points].sort(
      (a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target),
    )[0];
    best[key] = {
      baseErrorRate: Number(closest.error.toPrecision(3)),
      rating: closest.rating,
      target,
    };
  }
  writeFileSync(
    cli.out,
    JSON.stringify({ best, history: Object.fromEntries(history), unmovable }, null, 1),
  );
  console.log(`still out of tolerance: ${todo.map((p) => p.key).join(', ') || 'none'}`);
  console.log(`no error dose to move: ${unmovable.join(', ') || 'none'}`);
}

// Only as a command: the test imports nextError without running a batch.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runGeneratorMain(main);
}
