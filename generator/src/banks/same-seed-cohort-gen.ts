/**
 * Records groups of bots on the same seed, for the match Watch shows when nobody's live.
 *
 *   npx tsx generator/src/banks/same-seed-cohort-gen.ts [--top 8 | --around tytris --span 6] [--seeds 6] [--dry-run]
 */

import { gzipInputs, toV4SafeSeed } from '@trainer/game';

import { BOT_ROSTER } from '../bot/bot-roster.js';
import { type BatchJob, fixedSeeds, runGameBatch, verifyGhostReplay } from '../bot/driver.js';
import type { GhostGame } from '../bot/pilot.js';
import { PLAYER_MODEL_VERSION } from '../bot/player-model.js';
import { createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';

/** The phantom always starts a same-seed exhibition at level 18. */
const COHORT_LEVEL = 18;

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    top: { type: 'number', default: 8 },
    around: { type: 'string' },
    span: { type: 'number', default: 6 },
    seeds: { type: 'number', default: 6 },
    'dry-run': { type: 'boolean', default: false },
  });
  const top = cli.top;
  const around = cli.around ?? null;
  const span = cli.span;
  const seedCount = cli.seeds;
  const dryRun = cli['dry-run'];

  loadRepoEnv();
  const { db } = createOpsDataAccess('prefer-service');

  // The strongest bots that start at 18, or the ones closest to the one you name.
  const eligible = BOT_ROSTER.filter((p) => p.homeLevels.includes(COHORT_LEVEL));
  let tier;
  if (around) {
    const anchor = eligible.find((p) => p.key === around);
    if (!anchor)
      throw new Error(`--around ${around}: no level-${COHORT_LEVEL} persona with that key`);
    tier = eligible
      .slice()
      .sort(
        (a, b) =>
          Math.abs(a.seedRating - anchor.seedRating) - Math.abs(b.seedRating - anchor.seedRating),
      )
      .slice(0, span);
  } else {
    tier = eligible
      .slice()
      .sort((a, b) => b.seedRating - a.seedRating)
      .slice(0, top);
  }

  // Every bot plays every seed.
  const seeds = [...new Set(fixedSeeds(seedCount, 'always-alive-cohort-v1').map(toV4SafeSeed))];

  console.log(
    `tier (top ${tier.length} @ L${COHORT_LEVEL}): ${tier.map((p) => `${p.key}(${p.seedRating})`).join(', ')}`,
  );
  console.log(`seeds (${seeds.length}): ${seeds.join(', ')}`);

  if (!dryRun) {
    await db.upsertBotPersonas(
      tier.map((p) => ({
        key: p.key,
        name: p.name,
        rating: p.seedRating,
        deviation: 75,
        volatility: 0.06,
        homeLevels: p.homeLevels,
        params: p,
        modelVersion: PLAYER_MODEL_VERSION,
      })),
    );
    console.log(`personas synced: ${tier.length}`);
  }

  const banked = new Set(
    (await db.listBotGameKeys()).map((k) => `${k.personaKey}:${k.startLevel}:${k.seed}`),
  );

  const jobs: BatchJob[] = [];
  for (const seed of seeds) {
    for (const persona of tier) {
      if (!banked.has(`${persona.key}:${COHORT_LEVEL}:${seed}`)) {
        jobs.push({ persona, seed, level: COHORT_LEVEL });
      }
    }
  }
  console.log(
    `cohort plan: ${jobs.length} games (${tier.length} bots x ${seeds.length} seeds, minus already-banked)`,
  );
  if (dryRun || jobs.length === 0) return;

  let inserted = 0;
  let failed = 0;
  let chain = Promise.resolve();
  const results = await runGameBatch({
    jobs,
    onGame: (job, ghost: GhostGame) => {
      // One at a time, so they save in order.
      chain = chain.then(async () => {
        if (!verifyGhostReplay(ghost, job.seed).ok) {
          failed++;
          console.error(
            `  REPLAY MISMATCH ${job.persona.key} ${job.seed} lvl${job.level} — not banked`,
          );
          return;
        }
        try {
          await db.insertBotGame({
            personaKey: job.persona.key,
            seed: job.seed,
            startLevel: job.level,
            inputsGz: await gzipInputs(Uint8Array.from(ghost.inputs)),
            score: ghost.finalScore,
            lines: ghost.lines,
            level: ghost.level,
            endReason: ghost.endReason,
            modelVersion: PLAYER_MODEL_VERSION,
          });
          inserted++;
        } catch (error) {
          failed++;
          console.error(`  insert failed ${job.persona.key} ${job.seed}: ${String(error)}`);
        }
      });
    },
  });
  await chain;

  const played = [...results.values()].reduce((a, r) => a + r.length, 0);
  console.log(`banked ${inserted}/${jobs.length} (played ${played}, failed ${failed})`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
