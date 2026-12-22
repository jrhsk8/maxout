/** Deletes old recordings of a bot after its settings change. */

import { PLAYER_MODEL_VERSION } from '../bot/player-model.js';
import { createOpsDataAccess, loadRepoEnv, parseGeneratorArgs } from '../gen-harness.js';

async function main(): Promise<void> {
  const cli = parseGeneratorArgs(process.argv.slice(2), {
    'dry-run': { type: 'boolean', default: false },
    personas: { type: 'string' },
  });
  const dryRun = cli['dry-run'];
  if (cli.personas === undefined) {
    throw new Error('--personas <a,b,c> required (culls are always scoped to the re-tuned set)');
  }
  const personas = cli.personas.split(',');

  loadRepoEnv();
  const { db } = createOpsDataAccess('service');

  const { stale, deleted } = await db.cullStaleBotGames(personas, PLAYER_MODEL_VERSION, dryRun);
  console.log(
    `${stale} stale rows (model_version < ${PLAYER_MODEL_VERSION}) across ${personas.join(', ')}`,
  );
  if (dryRun) console.log('dry run: nothing deleted');
  else if (!stale) console.log('nothing to delete');
  else console.log(`deleted ${deleted} rows`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
