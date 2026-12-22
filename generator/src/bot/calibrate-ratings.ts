/** Works out every bot's rating from its median score. */

import { parseGeneratorArgs } from '../gen-harness.js';
import { BOT_ROSTER } from './bot-roster.js';
import { type BatchJob, fixedSeeds, median, runGameBatch, segmentStats } from './driver.js';
import { ratingLevel, v7Expected, v7RatingFromMedian } from './v7-rating.js';

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    games: { type: 'number', default: 30 },
  });
  const seeds = fixedSeeds(cli.games);

  // Everyone who can play 15 is tested from 18, like the stat sheet we compare with. Beginners use
  // their own level.
  const jobs: BatchJob[] = [];
  for (const persona of BOT_ROSTER) {
    for (const seed of seeds) jobs.push({ persona, seed, level: ratingLevel(persona.homeLevels) });
  }
  const results = await runGameBatch({ jobs, progressEvery: 25 });

  console.log(
    'persona'.padEnd(14) +
      'lvl'.padEnd(5) +
      'median'.padEnd(10) +
      'pb'.padEnd(10) +
      'lines min/avg/med/max'.padEnd(23) +
      'm19t'.padEnd(9) +
      'post'.padEnd(9) +
      'pp'.padEnd(9) +
      '%19'.padEnd(6) +
      '%29'.padEnd(6) +
      'current'.padEnd(9) +
      'v7 rating',
  );
  const assigned = new Map<string, number>();
  for (const p of BOT_ROSTER) {
    const runs = results.get(p.key)!;
    const scores = runs.map((r) => r.finalScore);
    const level = ratingLevel(p.homeLevels);
    const med = median(scores);
    const rating = v7RatingFromMedian(med, level);
    assigned.set(p.key, rating);
    const seg = segmentStats(runs);
    const lines = runs.map((r) => r.lines);
    const linesAvg = Math.round(lines.reduce((a, b) => a + b, 0) / lines.length);
    console.log(
      p.key.padEnd(14) +
        String(level).padEnd(5) +
        String(med).padEnd(10) +
        String(Math.max(...scores)).padEnd(10) +
        `${Math.min(...lines)}/${linesAvg}/${median(lines)}/${Math.max(...lines)}`.padEnd(23) +
        String(seg.m19t).padEnd(9) +
        String(seg.post).padEnd(9) +
        String(seg.pp).padEnd(9) +
        String(seg.pct19).padEnd(6) +
        String(seg.pct29).padEnd(6) +
        String(p.seedRating).padEnd(9) +
        rating,
    );
  }

  // Only from the median score. Never change these from match results.
  const final = assigned;

  console.log('\npaste into BOT_ROSTER (bot-roster.ts) — seedRating per key:');
  for (const p of BOT_ROSTER) {
    console.log(`  ${p.key}: seedRating ${final.get(p.key)},`);
  }

  console.log('\nhead-to-head (same primary level): actual win% vs v7 expectancy');
  for (let i = 0; i < BOT_ROSTER.length; i++) {
    for (let j = i + 1; j < BOT_ROSTER.length; j++) {
      const a = BOT_ROSTER[i];
      const b = BOT_ROSTER[j];
      if (ratingLevel(a.homeLevels) !== ratingLevel(b.homeLevels)) continue;
      const aRuns = results.get(a.key)!;
      const bRuns = results.get(b.key)!;
      let wins = 0;
      let total = 0;
      for (const seed of seeds) {
        const ag = aRuns.find((r) => r.seed === seed);
        const bg = bRuns.find((r) => r.seed === seed);
        if (!ag || !bg || ag.finalScore === bg.finalScore) continue;
        total++;
        if (ag.finalScore > bg.finalScore) wins++;
      }
      if (total === 0) continue;
      const expected = v7Expected(assigned.get(a.key)! - assigned.get(b.key)!);
      console.log(
        `  ${a.key} vs ${b.key}`.padEnd(28) +
          `${((wins / total) * 100).toFixed(0)}%`.padStart(5) +
          ` (exp ${(expected * 100).toFixed(0)}%, n=${total})`,
      );
    }
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
