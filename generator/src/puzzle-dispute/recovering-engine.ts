/** Restarts the engine and asks once more if it crashes. */

import { isStackRabbitTransientError } from '../engine/index.js';
import type { PuzzleDisputeEngine } from './model.js';

export interface DisputeEngineRecovery {
  recoverEngine(): Promise<boolean>;
}

async function retryTransient<T>(
  run: () => Promise<T>,
  recovery: DisputeEngineRecovery,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isStackRabbitTransientError(error) || !(await recovery.recoverEngine())) throw error;
    return run();
  }
}

/** If the engine crashes, start it again and try once more. */
export function createRecoveringDisputeEngine(
  engine: PuzzleDisputeEngine,
  recovery: DisputeEngineRecovery,
): PuzzleDisputeEngine {
  return {
    getBestMove: (query) => retryTransient(() => engine.getBestMove(query), recovery),
    ...(engine.getBestMoveUnscored
      ? {
          getBestMoveUnscored: (query) =>
            retryTransient(() => engine.getBestMoveUnscored!(query), recovery),
        }
      : {}),
    rateMove: (query, playerBoardAfter, options) =>
      retryTransient(() => engine.rateMove(query, playerBoardAfter, options), recovery),
  };
}
