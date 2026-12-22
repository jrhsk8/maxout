/**
 * Plays a fixed set of games with some bots and prints how they did.
 *
 *   npx tsx generator/src/bot/batch-stats.ts [--personas rosie,chill] [--games 20] [--level N]
 */

import { parseGeneratorArgs } from '../gen-harness.js';
import { BOT_ROSTER } from './bot-roster.js';
import {
  type BatchJob,
  fixedSeeds,
  isOracleKey,
  median,
  oracleGhostOptions,
  oraclePersona,
  oraclePlayoutCount,
  pre19AnatomyLine,
  runGameBatch,
  segmentStats,
} from './driver.js';
import type { GhostGame } from './pilot.js';
import { primaryHomeLevel } from './player-model.js';

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    games: { type: 'number', default: 20 },
    // Leave it out to use each bot's own level.
    level: { type: 'number' },
    personas: { type: 'string' },
    'pt-gap': { type: 'number' },
    'ranked-po': { type: 'boolean', default: false },
    plen: { type: 'number' },
    po: { type: 'number' },
    breadth: { type: 'number' },
    greed: { type: 'number' },
    'err-scale': { type: 'number' },
    safety: { type: 'number' },
    verbose: { type: 'boolean', default: false },
    pre19: { type: 'boolean', default: false },
  });
  const games = cli.games;
  const levelArg = cli.level ?? null;
  const personaFilter = cli.personas !== undefined ? cli.personas.split(',') : null;
  const ptGap = cli['pt-gap'];
  const rankedPo = cli['ranked-po'];
  const plen = cli.plen ?? 2;
  const poOverride = cli.po;
  const breadth = cli.breadth;
  const greed = cli.greed;
  const errScale = cli['err-scale'];
  const safety = cli.safety;
  const verbose = cli.verbose;

  const roster = [
    ...BOT_ROSTER.filter((p) => !personaFilter || personaFilter.includes(p.key)),
    ...(personaFilter ?? []).filter(isOracleKey).map(oraclePersona),
  ];
  const seeds = fixedSeeds(games);

  const jobs: BatchJob[] = [];
  for (const persona of roster) {
    const level = levelArg ?? primaryHomeLevel(persona);
    for (const seed of seeds) jobs.push({ persona, seed, level });
  }

  const results = await runGameBatch({
    jobs,
    clientConfigFor: ({ persona }) => {
      const po = isOracleKey(persona.key)
        ? oraclePlayoutCount(persona.key) !== undefined
          ? (poOverride ?? oraclePlayoutCount(persona.key))
          : undefined
        : persona.playoutCount
          ? (poOverride ?? persona.playoutCount)
          : undefined;
      if (!po) return null;
      const usePlen = cli.plen !== undefined ? plen : (persona.playoutLength ?? plen);
      return {
        playoutCount: po,
        playoutLength: usePlen,
        ...(rankedPo ? { topMovesPlayoutCount: po, topMovesPlayoutLength: usePlen } : {}),
        ...(breadth !== undefined ? { pruningBreadth: breadth } : {}),
      };
    },
    ghostOptionsFor: ({ persona }) => ({
      ...(isOracleKey(persona.key) ? oracleGhostOptions(persona.key) : {}),
      ...(ptGap !== undefined ? { pureTetrisGap: ptGap } : {}),
      ...(greed !== undefined ? { tetrisGreed: greed } : {}),
      ...(errScale !== undefined ? { errorScale: errScale } : {}),
      ...(safety !== undefined ? { dasSafety: safety } : {}),
    }),
    onGame: verbose
      ? (job, ghost, engineIndex) => {
          console.error(
            `  [e${engineIndex}] ${job.persona.key} ${job.seed} lvl${job.level}: ` +
              `${ghost.lines} lines ${ghost.finalScore} pts ${ghost.stats.pieces}p ${ghost.endReason}`,
          );
        }
      : undefined,
  });

  console.log(
    'persona'.padEnd(14) +
      'rating'.padEnd(8) +
      'lvl'.padEnd(5) +
      'lines med (min-max)'.padEnd(22) +
      'score avg'.padEnd(11) +
      'score med'.padEnd(11) +
      'score min'.padEnd(11) +
      'score max'.padEnd(11) +
      'm19t'.padEnd(9) +
      'post'.padEnd(9) +
      'pp'.padEnd(9) +
      '%19'.padEnd(6) +
      '%29'.padEnd(6) +
      '%38'.padEnd(6) +
      'p39max'.padEnd(8) +
      'pieces med'.padEnd(12) +
      'err/100p'.padEnd(10) +
      'burns/g'.padEnd(9) +
      'topout%',
  );
  for (const p of roster) {
    const runs: GhostGame[] = results.get(p.key) ?? [];
    if (runs.length === 0) continue;
    const lines = runs.map((r) => r.lines);
    const scores = runs.map((r) => r.finalScore);
    const level = levelArg ?? primaryHomeLevel(p);
    const pieces = runs.map((r) => r.stats.pieces);
    const totalPieces = pieces.reduce((a, b) => a + b, 0);
    const totalErrors = runs.reduce((a, r) => a + r.stats.errors, 0);
    const totalBurns = runs.reduce((a, r) => a + r.stats.burns, 0);
    const topouts = runs.filter((r) => r.endReason === 'topout').length;
    const seg = segmentStats(runs);
    console.log(
      p.key.padEnd(14) +
        String(p.seedRating).padEnd(8) +
        String(level).padEnd(5) +
        `${median(lines)} (${Math.min(...lines)}-${Math.max(...lines)})`.padEnd(22) +
        String(Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)).padEnd(11) +
        String(median(scores)).padEnd(11) +
        String(Math.min(...scores)).padEnd(11) +
        String(Math.max(...scores)).padEnd(11) +
        String(seg.m19t).padEnd(9) +
        String(seg.post).padEnd(9) +
        String(seg.pp).padEnd(9) +
        String(seg.pct19).padEnd(6) +
        String(seg.pct29).padEnd(6) +
        String(seg.pct38).padEnd(6) +
        String(seg.past39max).padEnd(8) +
        String(median(pieces)).padEnd(12) +
        ((totalErrors / totalPieces) * 100).toFixed(1).padEnd(10) +
        (totalBurns / runs.length).toFixed(1).padEnd(9) +
        Math.round((topouts / runs.length) * 100),
    );
    if (cli.pre19) console.log(pre19AnatomyLine(runs));
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
