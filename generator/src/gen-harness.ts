import { isPiece, type Piece } from '@trainer/core';

export function asPiece(value: string, context?: string): Piece {
  if (!isPiece(value)) {
    throw new Error(context ? `invalid piece "${value}" ${context}` : `invalid piece "${value}"`);
  }
  return value;
}

export { REPO_ROOT, OPS_ENV_PATH, loadRepoEnv } from './harness/repo-env.js';
export { createOpsDataAccess } from './harness/ops-access.js';
export { createBetaTetrisJudge } from './harness/betatetris-judge.js';
export {
  createManagedStackRabbit,
  createStackRabbitPool,
  MAX_ENGINE_POOL,
  type ManagedEngine,
} from './harness/stackrabbit-process.js';
export { loadActiveBankKeys } from './harness/bank-keys.js';
export {
  type GeneratorArgOption,
  type GeneratorArgs,
  type GeneratorArgSpec,
  parseGeneratorArgs,
} from './harness/args.js';
export { runGeneratorMain } from './harness/generator-main.js';
