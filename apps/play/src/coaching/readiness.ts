/** Works out if a player is fast enough for 19 and 29. */

import { median } from './execution.js';
import {
  type GradedPlacement,
  type PieceExecution,
  READY_19_HZ,
  READY_QUALITY_DRIFT,
  READY_SHARE,
  YARDSTICK_LINES,
} from './model.js';

export type ReadinessGap = 'no-19-play' | 'weak-taps' | 'quality-drift' | 'none';

export interface SpeedReadinessData {
  at19: number;
  at29: number;
  bursts19Count: number;
  bursts19Median: number | null;
  /** Rounded whole percent of 19-speed bursts meeting `READY_19_HZ`; null when none measured. */
  meeting19SharePct: number | null;
  earlyCount: number;
  earlyMean: number;
  lateCount: number;
  lateMean: number;
  /** Null if they never tapped that many in a row. */
  bestHeld: number | null;
  gap: ReadinessGap;
}

export function speedReadinessData(
  graded: GradedPlacement[],
  execs: PieceExecution[],
): SpeedReadinessData {
  const at19 = graded.filter((g) => g.placement.level >= 19 && g.placement.level < 29).length;
  const at29 = graded.filter((g) => g.placement.level >= 29).length;
  // Only count taps made at 19 speed. It's easier when the piece falls slower.
  const bursts19 = execs.filter(
    (e, i) => graded[i] && graded[i].placement.level >= 19 && e.displayHz !== null,
  );
  const meeting19 = bursts19.filter((e) => e.displayHz! >= READY_19_HZ - 0.25);
  const held = execs.filter((e) => e.maxTap >= 5 && e.displayHz !== null).map((e) => e.displayHz!);
  const bestHeld = held.length ? Math.max(...held) : null;

  const lossPool = (filter: (g: GradedPlacement) => boolean) =>
    graded
      .filter((g) => !g.scrambled && !g.lossCapped && g.loss !== null && filter(g))
      .map((g) => g.loss!);
  const early = lossPool((g) => g.placement.lines < YARDSTICK_LINES);
  const late = lossPool((g) => g.placement.lines >= YARDSTICK_LINES);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  let gap: ReadinessGap = 'none';
  if (at19 === 0) gap = 'no-19-play';
  else if (bursts19.length > 0 && meeting19.length / bursts19.length < READY_SHARE)
    gap = 'weak-taps';
  else if (late.length > 0 && mean(late) - mean(early) > READY_QUALITY_DRIFT) gap = 'quality-drift';

  return {
    at19,
    at29,
    bursts19Count: bursts19.length,
    bursts19Median: bursts19.length ? median(bursts19.map((e) => e.displayHz!)) : null,
    meeting19SharePct: bursts19.length
      ? Math.round((meeting19.length / bursts19.length) * 100)
      : null,
    earlyCount: early.length,
    earlyMean: mean(early),
    lateCount: late.length,
    lateMean: mean(late),
    bestHeld,
    gap,
  };
}

/** If they've never gotten to 29, don't talk about it. */
export function speaks29(r: SpeedReadinessData, historyReaches29: boolean): boolean {
  return historyReaches29 || r.at29 > 0;
}
