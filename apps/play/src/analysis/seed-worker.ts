/**
 * Works out a console game's seed by trying all 16 million. Runs in a worker so the page doesn't
 * freeze.
 */

/// <reference lib="webworker" />

import type { Piece } from '@trainer/core';
import { recoverGymSeed } from '@trainer/game';

export interface SeedWorkerRequest {
  observed: Piece[];
}
export interface SeedWorkerResponse {
  seed: string | null;
}

// TypeScript thinks `self` is the page, not a worker.
const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<SeedWorkerRequest>) => {
  const seed = recoverGymSeed(e.data.observed);
  ctx.postMessage({ seed } satisfies SeedWorkerResponse);
};
