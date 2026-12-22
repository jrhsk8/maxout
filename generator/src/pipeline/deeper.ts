/** Checks the best answer again with the engine looking further ahead. */

import { applyRestingPlacement } from '@trainer/core';

import type { MoveQuery } from '../engine/client.js';
import type { ComboContext, ComboEngine, ScoredCombo } from './combo.js';
import { CORRECT_GAP_MARGIN, isEngineRefusal } from './combo.js';

export interface DeeperConfirmConfig {
  topN: number;
  /** More than 0 looks ahead. */
  playoutCount: number;
  playoutLength: number;
  /** This much better and we switch to it. */
  rerankMargin: number;
  /** This much better means the first answer was way off, so drop the puzzle. */
  rejectMargin: number;
  /** Eval/deeper rank-1 **inversion** cull. */
  evalInversionGap: number;
}

export const DEFAULT_DEEPER_CONFIRM: DeeperConfirmConfig = {
  // The best and a few close ones. Checking all of them would take too long.
  topN: 4,
  playoutCount: 32,
  playoutLength: 2,
  rerankMargin: 2,
  rejectMargin: 12,
  // If the first look says an answer fails and the deeper look says it's the best, we can't grade
  // it.
  evalInversionGap: CORRECT_GAP_MARGIN,
};

export type DeeperDecision =
  | { kind: 'confirmed'; best: ScoredCombo }
  | { kind: 'reranked'; best: ScoredCombo }
  | { kind: 'reject'; reason: 'deeper-quirk' | 'eval-inversion' | 'deeper-no-combos' };

export type ExplicitDeeperComparison =
  | {
      kind: 'measured';
      firstValue: number;
      secondValue: number;
      secondMinusFirst: number;
    }
  | {
      kind: 'inconclusive';
      firstValue: number | null;
      secondValue: number | null;
      missing: ('first' | 'second')[];
    };

async function deeperValue(
  engine: ComboEngine,
  ctx: ComboContext,
  combo: ScoredCombo,
  timeline: string,
  config: Pick<DeeperConfirmConfig, 'playoutCount' | 'playoutLength'>,
): Promise<number | null> {
  const board1 = applyRestingPlacement(ctx.board, ctx.piece1, combo.p1);
  const query2: MoveQuery = {
    board: board1,
    currentPiece: ctx.piece2,
    nextPiece: null,
    level: ctx.level,
    lines: ctx.lines,
    inputFrameTimeline: timeline,
  };
  try {
    const { playerValue } = await engine.rateMove(query2, combo.board2, {
      playoutCount: config.playoutCount,
      playoutLength: config.playoutLength,
    });
    return Number.isFinite(playerValue) ? playerValue : null;
  } catch (error) {
    if (isEngineRefusal(error)) return null;
    throw error;
  }
}

export async function compareCombosDeeper(
  engine: ComboEngine,
  ctx: ComboContext,
  first: ScoredCombo,
  second: ScoredCombo,
  timeline: string,
  config: Pick<DeeperConfirmConfig, 'playoutCount' | 'playoutLength'> = DEFAULT_DEEPER_CONFIRM,
): Promise<ExplicitDeeperComparison> {
  const [firstValue, secondValue] = await Promise.all([
    deeperValue(engine, ctx, first, timeline, config),
    deeperValue(engine, ctx, second, timeline, config),
  ]);
  if (firstValue !== null && secondValue !== null) {
    return {
      kind: 'measured',
      firstValue,
      secondValue,
      secondMinusFirst: secondValue - firstValue,
    };
  }
  return {
    kind: 'inconclusive',
    firstValue,
    secondValue,
    missing: [
      ...(firstValue === null ? (['first'] as const) : []),
      ...(secondValue === null ? (['second'] as const) : []),
    ],
  };
}

/** Look further ahead and see if the best answer is still the best. */
export async function deeperConfirmBest(
  engine: ComboEngine,
  ctx: ComboContext,
  ranked: readonly ScoredCombo[],
  timeline: string,
  config: DeeperConfirmConfig = DEFAULT_DEEPER_CONFIRM,
): Promise<DeeperDecision> {
  const evalBest = ranked[0];
  if (!evalBest) return { kind: 'reject', reason: 'deeper-no-combos' };

  const top = ranked.slice(0, Math.max(1, config.topN));
  const deep = new Map<ScoredCombo, number>();
  for (const combo of top) {
    const value = await deeperValue(engine, ctx, combo, timeline, config);
    if (value !== null) deep.set(combo, value);
  }

  // Nothing to compare with, so leave it.
  if (!deep.has(evalBest)) return { kind: 'confirmed', best: evalBest };

  let deepBest = evalBest;
  for (const [combo, value] of deep) {
    if (value > (deep.get(deepBest) ?? Number.NEGATIVE_INFINITY)) deepBest = combo;
  }
  if (deepBest === evalBest) return { kind: 'confirmed', best: evalBest };

  const delta = (deep.get(deepBest) ?? 0) - (deep.get(evalBest) ?? 0);
  if (delta >= config.rejectMargin) return { kind: 'reject', reason: 'deeper-quirk' };
  if (delta >= config.rerankMargin) return { kind: 'reranked', best: deepBest };
  // Too close to matter.
  const evalGapOfDeepBest = evalBest.value - deepBest.value;
  if (evalGapOfDeepBest > config.evalInversionGap) {
    return { kind: 'reject', reason: 'eval-inversion' };
  }
  return { kind: 'confirmed', best: evalBest };
}
