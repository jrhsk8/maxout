/**
 * Records bot games and saves them for the site.
 *
 *   npx tsx generator/src/bot/bank-ghosts.ts [--games 10] [--personas a,b]
 */

import { gzipInputs, toV4SafeSeed } from '@trainer/game';

import { createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';
import { BOT_ROSTER } from './bot-roster.js';
import { type BatchJob, fixedSeeds, runGameBatch, verifyGhostReplay } from './driver.js';
import type { GhostGame } from './pilot.js';
import { PLAYER_MODEL_VERSION } from './player-model.js';

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    games: { type: 'number', default: 10 },
    'dry-run': { type: 'boolean', default: false },
    personas: { type: 'string' },
    levels: { type: 'string' },
  });
  const gamesPer = cli.games;
  const dryRun = cli['dry-run'];
  const personaFilter = cli.personas ? cli.personas.split(',') : null;
  const levelFilter = cli.levels ? cli.levels.split(',').map(Number) : null;

  loadRepoEnv();
  const { db } = createOpsDataAccess('prefer-service');

  const roster = BOT_ROSTER.filter((p) => !personaFilter || personaFilter.includes(p.key));

  if (!dryRun) {
    await db.upsertBotPersonas(
      roster.map((p) => ({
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
    console.log(`personas synced: ${roster.length}`);
  }

  const banked = new Set(
    (await db.listBotGameKeys()).map((k) => `${k.personaKey}:${k.startLevel}:${k.seed}`),
  );

  const jobs: BatchJob[] = [];
  for (const persona of roster) {
    for (const level of persona.homeLevels) {
      if (levelFilter && !levelFilter.includes(level)) continue;
      // Always the same seeds, so running it again only makes the games that are missing.
      const streamKey = persona.seedStreamKey ?? persona.key;
      const seeds = [
        ...new Set(
          fixedSeeds(gamesPer, `bank-${streamKey}-${level}-v${PLAYER_MODEL_VERSION}`).map(
            toV4SafeSeed,
          ),
        ),
      ];
      for (const seed of seeds) {
        if (!banked.has(`${persona.key}:${level}:${seed}`)) jobs.push({ persona, seed, level });
      }
    }
  }
  console.log(`bank plan: ${jobs.length} games to generate (target ${gamesPer}/slot)`);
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
