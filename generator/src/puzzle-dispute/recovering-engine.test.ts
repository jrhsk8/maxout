/** Checks the dispute engine's single transient retry. */

import { describe, expect, it } from 'vitest';

import { emptyBoard } from '@trainer/core';

import { StackRabbitTransientError } from '../engine/index.js';
import type { PuzzleDisputeEngine } from './model.js';
import { createRecoveringDisputeEngine } from './recovering-engine.js';

const query = {
  board: emptyBoard(),
  currentPiece: 'I' as const,
  nextPiece: 'O' as const,
  level: 18,
  lines: 0,
  inputFrameTimeline: 'X',
};

describe('createRecoveringDisputeEngine', () => {
  it('recovers and retries one transient call', async () => {
    let moveCalls = 0;
    let recoveryCalls = 0;
    const engine = createRecoveringDisputeEngine(
      {
        async getBestMove() {
          moveCalls++;
          if (moveCalls === 1) {
            throw new StackRabbitTransientError('get-move-cpp', 'reset');
          }
          return null;
        },
        async rateMove() {
          return { playerValue: 0, bestValue: 0 };
        },
      },
      {
        async recoverEngine() {
          recoveryCalls++;
          return true;
        },
      },
    );

    await expect(engine.getBestMove(query)).resolves.toBeNull();
    expect(moveCalls).toBe(2);
    expect(recoveryCalls).toBe(1);
  });

  it('propagates a second transient failure', async () => {
    const failure = new StackRabbitTransientError('rate-move-cpp', 'reset again');
    const base: PuzzleDisputeEngine = {
      async getBestMove() {
        return null;
      },
      async rateMove() {
        throw failure;
      },
    };
    const engine = createRecoveringDisputeEngine(base, {
      async recoverEngine() {
        return true;
      },
    });

    await expect(engine.rateMove(query, emptyBoard())).rejects.toBe(failure);
  });
});
