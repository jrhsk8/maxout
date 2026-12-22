/** The numbers in the coaching report, like tetris rate and droughts. */

import { columnHeights, type Grid, holes } from '@trainer/core';

import { median } from './execution.js';
import {
  DANGER_HEIGHT,
  type GradedPlacement,
  HIGH_STACK,
  STUDY_MIN_BOARDS,
  type Tier,
  TRANSITION_WINDOW,
} from './model.js';

export type Segment = 'pre-transition' | '19-28' | '29+';

export function segmentOf(level: number): Segment {
  return level >= 29 ? '29+' : level >= 19 ? '19-28' : 'pre-transition';
}

/** How much a mistake's tier counts toward a weighted total. */
export function tierWeight(tier: Tier): number {
  return tier === 'way' ? 9 : tier === 'notable' ? 3 : 1;
}

export function selectStudyBoards(judged: readonly GradedPlacement[]): Set<GradedPlacement> {
  const study = new Set(judged.filter((g) => g.tier !== 'slight'));
  for (const g of [...judged]
    .sort((a, b) => (b.loss ?? 0) - (a.loss ?? 0))
    .slice(0, STUDY_MIN_BOARDS)) {
    study.add(g);
  }
  return study;
}

/** Leaves out moves in games that were already lost. */
function meanLossOf(gs: readonly GradedPlacement[]): number | null {
  const losses = gs
    .filter((g) => !g.lossCapped)
    .map((g) => g.loss)
    .filter((l): l is number => l !== null);
  return losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : null;
}

/** One efficiency metric's whole-game value alongside its three segment values. */
export interface SegmentedStat {
  whole: number | null;
  bySegment: Record<Segment, number | null>;
}

function segmented(
  graded: readonly GradedPlacement[],
  fn: (gs: readonly GradedPlacement[]) => number | null,
): SegmentedStat {
  const segs: Segment[] = ['pre-transition', '19-28', '29+'];
  const bySeg = (seg: Segment) => graded.filter((g) => segmentOf(g.placement.level) === seg);
  const bySegment = Object.fromEntries(
    segs.map((s) => {
      const gs = bySeg(s);
      return [s, gs.length ? fn(gs) : null];
    }),
  ) as Record<Segment, number | null>;
  return { whole: fn(graded), bySegment };
}

export interface BurnStats {
  heightMedian: number | null;
  heightMin: number | null;
  heightMax: number | null;
  bySize: [singles: number, doubles: number, triples: number];
}

/** The first pieces after reaching 19, compared to before. */
export interface TransitionWindowStats {
  windowMeanLoss: number | null;
  preMeanLoss: number | null;
  windowMistakes: number;
}

export interface DeathContext {
  board: Grid;
  segment: Segment;
  holes: number;
}

export interface GameStats {
  levelReached: number;
  tetrisRatePct: SegmentedStat;
  burnedLines: SegmentedStat;
  meanLoss: SegmentedStat;
  mistakeCounts: SegmentedStat;
  burns: BurnStats;
  cleanMeanLoss: number | null;
  troubleMeanLoss: number | null;
  lowStackMeanLoss: number | null;
  highStackMeanLoss: number | null;
  /** Null when the game never reached the 19 transition. */
  transitionWindow: TransitionWindowStats | null;
  droughts: number;
  longestDrought: number;
  closeCalls: number;
  timeHighSharePct: number;
  /** Null if they didn't really top out. */
  deathContext: DeathContext | null;
}

export function gameStats(graded: GradedPlacement[]): GameStats {
  if (graded.length === 0) {
    const noSegments = { 'pre-transition': null, '19-28': null, '29+': null };
    return {
      levelReached: 0,
      tetrisRatePct: { whole: null, bySegment: noSegments },
      burnedLines: { whole: 0, bySegment: noSegments },
      meanLoss: { whole: null, bySegment: noSegments },
      mistakeCounts: { whole: 0, bySegment: noSegments },
      burns: { heightMedian: null, heightMin: null, heightMax: null, bySize: [0, 0, 0] },
      cleanMeanLoss: null,
      troubleMeanLoss: null,
      lowStackMeanLoss: null,
      highStackMeanLoss: null,
      transitionWindow: null,
      droughts: 0,
      longestDrought: 0,
      closeCalls: 0,
      timeHighSharePct: 0,
      deathContext: null,
    };
  }

  const clearsOf = (gs: readonly GradedPlacement[]) => gs.map((g) => g.playerCleared);
  const totalLinesOf = (gs: readonly GradedPlacement[]) => clearsOf(gs).reduce((a, b) => a + b, 0);
  const tetrisLinesOf = (gs: readonly GradedPlacement[]) =>
    clearsOf(gs)
      .filter((c) => c === 4)
      .reduce((a, b) => a + b, 0);
  const burnedLinesOf = (gs: readonly GradedPlacement[]) =>
    clearsOf(gs)
      .filter((c) => c >= 1 && c <= 3)
      .reduce((a, b) => a + b, 0);

  const tetrisRatePct = segmented(graded, (gs) => {
    const total = totalLinesOf(gs);
    return total ? (tetrisLinesOf(gs) / total) * 100 : null;
  });
  const burnedLines = segmented(graded, (gs) => burnedLinesOf(gs));
  const meanLoss = segmented(graded, meanLossOf);
  const mistakeCounts = segmented(graded, (gs) => gs.filter((g) => g.tier !== null).length);

  const burnPlacements = graded.filter((g) => g.playerCleared >= 1 && g.playerCleared <= 3);
  const burnHeights = burnPlacements.map((g) => Math.max(...columnHeights(g.boardBefore)));
  const burns: BurnStats = {
    heightMedian: burnHeights.length ? median(burnHeights) : null,
    heightMin: burnHeights.length ? Math.min(...burnHeights) : null,
    heightMax: burnHeights.length ? Math.max(...burnHeights) : null,
    bySize: [1, 2, 3].map((n) => burnPlacements.filter((g) => g.playerCleared === n).length) as [
      number,
      number,
      number,
    ],
  };

  const clean = graded.filter((g) => holes(g.boardBefore) === 0);
  const trouble = graded.filter((g) => holes(g.boardBefore) > 0);
  const low = graded.filter((g) => Math.max(...columnHeights(g.boardBefore)) < HIGH_STACK);
  const high = graded.filter((g) => Math.max(...columnHeights(g.boardBefore)) >= HIGH_STACK);

  let transitionWindow: TransitionWindowStats | null = null;
  const at19Pos = graded.findIndex((g) => g.placement.level >= 19);
  if (at19Pos !== -1) {
    const windowG = graded.slice(at19Pos, at19Pos + TRANSITION_WINDOW);
    const preG = graded.slice(0, at19Pos);
    transitionWindow = {
      windowMeanLoss: meanLossOf(windowG),
      preMeanLoss: meanLossOf(preG),
      windowMistakes: windowG.filter((g) => g.tier !== null).length,
    };
  }

  // 13 pieces without a longbar. It's only luck, so it isn't in trends.
  let since = 0;
  let droughts = 0;
  let longest = 0;
  for (const g of graded) {
    since = g.placement.piece === 'I' ? 0 : since + 1;
    if (since === 13) droughts++;
    longest = Math.max(longest, since);
  }

  let closeCalls = 0;
  let wasHigh = false;
  for (const g of graded) {
    const h = Math.max(...columnHeights(g.boardBefore));
    if (h >= DANGER_HEIGHT && !wasHigh) closeCalls++;
    wasHigh = h >= DANGER_HEIGHT;
  }
  const timeHigh = graded.filter(
    (g) => Math.max(...columnHeights(g.boardBefore)) >= DANGER_HEIGHT,
  ).length;

  const levelReached = Math.max(...graded.map((g) => g.placement.level));
  const lastBoard = graded[graded.length - 1]?.boardAfterPlayer ?? null;
  // With a low stack, the recording probably just stopped.
  const deathContext: DeathContext | null =
    lastBoard && Math.max(...columnHeights(lastBoard)) >= 16
      ? { board: lastBoard, segment: segmentOf(levelReached), holes: holes(lastBoard) }
      : null;

  return {
    levelReached,
    tetrisRatePct,
    burnedLines,
    meanLoss,
    mistakeCounts,
    burns,
    cleanMeanLoss: meanLossOf(clean),
    troubleMeanLoss: meanLossOf(trouble),
    lowStackMeanLoss: meanLossOf(low),
    highStackMeanLoss: meanLossOf(high),
    transitionWindow,
    droughts,
    longestDrought: longest,
    closeCalls,
    timeHighSharePct: (timeHigh / graded.length) * 100,
    deathContext,
  };
}
