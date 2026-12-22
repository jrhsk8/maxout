/** Builds one game's coaching report from start to finish. */

import { COLS, columnHeights, emptyBoard, type Grid, ROWS } from '@trainer/core';
import type { NesGameOptions } from '@trainer/game';

import { type ExtractedPlacement, extractPlacements } from '../analysis/index.js';
import type { ReplayStream } from '../capture/index.js';
import { execTrackFromLog } from '../game/exec-from-log.js';
import { pieceExecutions } from './execution.js';
import { type FiveTapStats, fiveTapStats } from './five-tap.js';
import { type CoachEngineOps, escapeBenchmark, gradeGame } from './grade.js';
import {
  type Category,
  type CoachPlacement,
  type EscapeIncident,
  type GradedPlacement,
  HIGH_STACK,
  type Lens,
  NTSC_HZ,
  type PieceExecution,
  type Tier,
} from './model.js';
import { type SpeedReadinessData, speedReadinessData } from './readiness.js';
import { type GameStats, gameStats, selectStudyBoards, tierWeight } from './stats.js';
import { attribute, categorize, headline, inferredWell, markScramble } from './taxonomy.js';

export interface CoachGameInput {
  label: string;
  options?: NesGameOptions;
  inputs?: Uint8Array;
  placements?: ExtractedPlacement[];
  startLevel?: number;
  replay?: ReplayStream;
}

export type EvidenceGrade = 'native' | 'display' | 'none';

/** One headline category's tier-weighted count in this game. */
export interface CategoryCount {
  category: Category;
  count: number;
}

export interface CoachReport {
  label: string;
  lens: Lens;
  evidenceGrade: EvidenceGrade;
  /** Share of frames whose hz cell read whole; only meaningful at 'display'. */
  hzReadRate: number | null;
  firstT: number | null;
  graded: GradedPlacement[];
  execs: PieceExecution[];
  escapes: EscapeIncident[];
  judged: GradedPlacement[];
  /** The engine topped out here too, so these don't count against you. */
  scramble: GradedPlacement[];
  studyBoards: GradedPlacement[];
  /** Judged misses below the study floor, for the trend counts only. */
  slightMisses: GradedPlacement[];
  topCategories: CategoryCount[];
  /** The engine only liked another shape a little better. */
  shapeOnlyCount: number;
  biggestMiss: GradedPlacement | null;
  /** Where the game was lost. Not even the engine got out. */
  decidedAt: EscapeIncident | null;
  stats: GameStats;
  fiveTaps: FiveTapStats;
  readiness: SpeedReadinessData;
}

/** Only one, so there's one thing to work on. */
export type Recommendation =
  | { kind: 'clean' }
  | { kind: 'all-scramble' }
  | { kind: 'habit'; category: Category; count: number }
  | { kind: 'biggest-miss'; pieceIndex: number; tier: Tier; category: Category };

/** Picks the game's one lead recommendation from an already-built report. */
export function topRecommendation(report: CoachReport): Recommendation {
  const anyMistake = report.graded.some((g) => g.tier !== null);
  if (!anyMistake) return { kind: 'clean' };
  if (report.judged.length === 0) return { kind: 'all-scramble' };
  const top = report.topCategories[0];
  if (top && top.count >= 2) return { kind: 'habit', category: top.category, count: top.count };
  const miss = report.biggestMiss;
  if (miss) {
    return {
      kind: 'biggest-miss',
      pieceIndex: miss.placement.index,
      tier: miss.tier!,
      category: headline(miss.categories),
    };
  }
  // There's always a biggest miss here. A clean game was handled above.
  return { kind: 'clean' };
}

/** For a habit, the most expensive time it happened with a low stack. */
export function recommendationExample(report: CoachReport, rec: Recommendation): number | null {
  if (rec.kind === 'biggest-miss') return rec.pieceIndex;
  if (rec.kind !== 'habit') return null;
  const instances = report.judged.filter((g) => g.categories.includes(rec.category));
  const calm = instances.filter((g) => Math.max(...columnHeights(g.boardBefore)) < HIGH_STACK);
  const pool = calm.length > 0 ? calm : instances;
  const example = [...pool].sort((a, b) => (b.loss ?? 0) - (a.loss ?? 0))[0];
  return example?.placement.index ?? null;
}

const FRAME_MS = 1000 / NTSC_HZ;

function toGrid(flat: Uint8Array): Grid {
  const grid = emptyBoard();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) if (flat[r * COLS + c]) grid[r][c] = 1;
  }
  return grid;
}

/** We don't know how they played this one. */
function blankExecution(index: number): PieceExecution {
  return { index, presses: [], bursts: [], displayHz: null, maxTap: 0, dly: null, idleTailMs: 0 };
}

export async function buildCoachReport(
  input: CoachGameInput,
  lens: Lens,
  ops: CoachEngineOps,
  onProgress?: (graded: number, total: number) => void,
): Promise<CoachReport> {
  const isClone = Boolean(input.options && input.inputs);
  const extracted: ExtractedPlacement[] =
    input.placements ?? (isClone ? extractPlacements(input.options!, input.inputs!) : []);

  const coachPlacements: CoachPlacement[] = extracted.map((p) => ({
    index: p.index,
    boardBefore: toGrid(p.boardBefore),
    piece: p.piece,
    nextPiece: p.nextPiece,
    level: p.level,
    lines: p.lines,
    score: p.score,
    boardAfter: toGrid(p.boardAfter),
    scoreAfter: p.scoreAfter,
    spawnT: isClone ? p.frame * FRAME_MS : (input.replay?.frames[p.frame]?.t ?? p.frame * FRAME_MS),
    ...(p.gapBefore ? { gapBefore: p.gapBefore } : {}),
  }));

  let execs: PieceExecution[];
  let evidenceGrade: EvidenceGrade;
  let hzReadRate: number | null = null;
  if (input.replay?.exec) {
    evidenceGrade = 'display';
    hzReadRate = input.replay.hzReadRate ?? null;
    const lastT =
      input.replay.frames[input.replay.frames.length - 1]?.t ??
      coachPlacements[coachPlacements.length - 1]?.spawnT ??
      0;
    execs = pieceExecutions(coachPlacements, input.replay.exec, lastT);
  } else if (isClone) {
    evidenceGrade = 'native';
    const track = execTrackFromLog(input.options!, input.inputs!);
    const lastT = input.inputs!.length * FRAME_MS;
    execs = pieceExecutions(coachPlacements, track, lastT);
  } else {
    evidenceGrade = 'none';
    execs = coachPlacements.map((p) => blankExecution(p.index));
  }

  const firstT = input.replay ? (input.replay.frames[0]?.t ?? null) : null;

  const graded: GradedPlacement[] = [];
  for (const p of coachPlacements) {
    const [g] = await gradeGame(ops, [p], lens);
    graded.push(g);
    onProgress?.(graded.length, coachPlacements.length);
  }

  const escapes = await escapeBenchmark(ops, graded, lens);
  markScramble(graded, escapes);

  const grids = graded.map((g) => g.boardBefore);
  for (let i = 0; i < graded.length; i++) {
    categorize(graded[i], inferredWell(grids, i));
    if (evidenceGrade !== 'none') attribute(graded[i], execs[i], lens);
  }

  const mistakes = graded.filter((g) => g.tier !== null);
  const judged = mistakes.filter((g) => !g.scrambled);
  const scramble = mistakes.filter((g) => g.scrambled);

  const catWeights = new Map<Category, number>();
  for (const g of judged) {
    for (const c of g.categories) catWeights.set(c, (catWeights.get(c) ?? 0) + tierWeight(g.tier!));
  }
  const topCategories: CategoryCount[] = [...catWeights.entries()]
    .filter(([cat]) => cat !== 'better shape')
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([category]) => ({
      category,
      count: judged.filter((g) => g.categories.includes(category)).length,
    }));
  const shapeOnlyCount = judged.filter((g) => headline(g.categories) === 'better shape').length;
  const biggestMiss = [...judged].sort((a, b) => (b.loss ?? 0) - (a.loss ?? 0))[0] ?? null;
  const decidedAt = escapes.find((e) => e.engineToppedOut && e.playerPieces === null) ?? null;

  const study = selectStudyBoards(judged);
  const studyBoards = judged.filter((g) => study.has(g));
  const slightMisses = judged.filter((g) => !study.has(g));

  return {
    label: input.label,
    lens,
    evidenceGrade,
    hzReadRate,
    firstT,
    graded,
    execs,
    escapes,
    judged,
    scramble,
    studyBoards,
    slightMisses,
    topCategories,
    shapeOnlyCount,
    biggestMiss,
    decidedAt,
    stats: gameStats(graded),
    fiveTaps: fiveTapStats(graded, execs),
    readiness: speedReadinessData(graded, execs),
  };
}
