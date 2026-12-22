/** The command that makes puzzles. */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  createBetaTetrisJudge,
  createOpsDataAccess,
  createStackRabbitPool,
  loadRepoEnv,
  MAX_ENGINE_POOL,
  parseGeneratorArgs,
  REPO_ROOT,
  runGeneratorMain,
} from './gen-harness.js';
import {
  createGenerationFamily,
  createProductionGenerationRuntime,
  FileGenerationArtifactStore,
  GENERATION_FAMILY_NAMES,
  type GenerationCommand,
  generationEvidenceGuard,
  isGenerationFamilyName,
  loadGenerationBankSnapshot,
  productionGenerationCompatibility,
  runPuzzleGeneration,
} from './puzzle-generation/index.js';

interface GenerationInvocation {
  command: GenerationCommand;
  engines: number;
}

export { GENERATION_FAMILY_NAMES };

function positiveInteger(value: number | undefined, flag: string): number {
  if (value === undefined) throw new Error(`${flag} is required for a new run`);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${flag} must be a positive integer`);
  return value;
}

export function parseGenerationInvocation(argv: readonly string[]): GenerationInvocation {
  const cli = parseGeneratorArgs(argv, {
    family: { type: 'string' },
    seed: { type: 'string' },
    'candidate-budget': { type: 'number' },
    target: { type: 'number' },
    resume: { type: 'string' },
    engines: { type: 'number', default: 4 },
  });
  const engines = positiveInteger(cli.engines, '--engines');
  if (engines > MAX_ENGINE_POOL) {
    throw new Error(`--engines cannot exceed ${MAX_ENGINE_POOL}`);
  }

  if (cli.resume) {
    if (
      cli.family ||
      cli.seed ||
      cli['candidate-budget'] !== undefined ||
      cli.target !== undefined
    ) {
      throw new Error('Resume cannot be combined with family, seed, candidate budget, or target');
    }
    return { command: { kind: 'resume', runId: cli.resume }, engines };
  }
  if (!isGenerationFamilyName(cli.family)) throw new Error(`Unknown puzzle family: ${cli.family}`);
  if (!cli.seed) throw new Error('--seed is required for a new run');
  const candidateBudget = positiveInteger(cli['candidate-budget'], '--candidate-budget');
  const target = cli.target === undefined ? undefined : positiveInteger(cli.target, '--target');
  return {
    command: {
      kind: 'start',
      request: {
        family: cli.family,
        seed: cli.seed,
        candidateBudget,
        ...(target ? { target } : {}),
      },
    },
    engines,
  };
}

async function main(): Promise<void> {
  loadRepoEnv();
  const invocation = parseGenerationInvocation(process.argv.slice(2));
  const store = new FileGenerationArtifactStore(
    join(REPO_ROOT, 'engines', 'generation-runs'),
    generationEvidenceGuard,
  );
  const resumed =
    invocation.command.kind === 'resume' ? await store.load(invocation.command.runId) : null;
  const familyName =
    invocation.command.kind === 'start'
      ? invocation.command.request.family
      : resumed?.request.family;
  if (!isGenerationFamilyName(familyName)) {
    throw new Error(`Run belongs to unknown puzzle family: ${familyName}`);
  }
  const family = createGenerationFamily(familyName);
  const bankSnapshot =
    resumed?.bankSnapshot ??
    (await loadGenerationBankSnapshot(createOpsDataAccess('prefer-service').db));
  const compatibility = await productionGenerationCompatibility(family);
  const pool = createStackRabbitPool(invocation.engines, { manageProcessSignals: false });
  const runtime = createProductionGenerationRuntime({
    family,
    bankSnapshot,
    compatibility,
    store,
    judge: createBetaTetrisJudge('generation-preview'),
    pool,
    emit: (event) => console.log(JSON.stringify(event)),
  });
  const abort = new AbortController();
  const interrupt = (): void => abort.abort();
  process.prependOnceListener('SIGINT', interrupt);
  process.prependOnceListener('SIGTERM', interrupt);
  try {
    const artifact = await runPuzzleGeneration(invocation.command, runtime, {
      signal: abort.signal,
    });
    console.log(
      JSON.stringify({
        kind: artifact.status,
        runId: artifact.runId,
        processed: artifact.records.length,
        wouldInsert: artifact.records.filter((record) => record.disposition === 'accepted').length,
        inserted: 0,
        previewIdentity: artifact.preview.identity || null,
        previewPath: artifact.preview.path ?? null,
      }),
    );
    if (artifact.status === 'interrupted') {
      throw new Error(`Generation interrupted; resume ${artifact.runId}`);
    }
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runGeneratorMain(main);
}
