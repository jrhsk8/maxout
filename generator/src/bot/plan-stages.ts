/** Decides where a bot puts each piece. */

import { type Piece } from '@trainer/core';
import { BUTTON, type NesGameSnapshot } from '@trainer/game';

import type { ScoredMove } from '../engine/client.js';
import {
  afterHardDrop,
  bailPlacement,
  burnPlacement,
  type Cells,
  cellsToGrid,
  clearsFromBoards,
  COLS,
  gridToCells,
  isReachable,
  matchHardDrop,
  matchResting,
  PIECE_ORIENTATIONS,
  type ReachContext,
  readyRows,
  restRow,
  safePlacement,
  simulateSteer,
  skimLedgeGap,
  stackMetrics,
  structureDebt,
  structureFixPlacement,
  wellAccessMargin,
  wellBurialPlacement,
  wellColumn,
  wellStaysOpen,
} from './board-judgment.js';
import type { GhostGame, GhostOptions, PilotEngine } from './pilot.js';
import type { GameState } from './pilot-executor.js';
import {
  type BotPersona,
  BURN_SHY_GAP,
  BURN_SHY_HEIGHT,
  CLOSE_CALL_GAP,
  DAS_DIRTY_SAFETY,
  DAS_PREP_LINES,
  DAS_SAFETY_POST19,
  DAS_SAFETY_PRE19,
  dasReachCeiling,
  errorRate,
  HESITATOR_CHECK_RATE,
  HESITATOR_DITHER_MIN,
  HESITATOR_DITHER_SPAN,
  personaCadence,
  type PieceRandom,
  pureTetrisDose,
  SECOND_GUESS_DITHER_MIN,
  SECOND_GUESS_DITHER_SPAN,
  SKIM_SHAPE_GAP,
  TUCK_EXEC_BASE,
  TUCK_EXEC_SCALE,
  TUCK_SEE_BASE,
  TUCK_SEE_SCALE,
} from './player-model.js';

/** On a stack this high, missing next to the well covers it, and that usually ends the game. */
const WELL_GUARD_HEIGHT = 12;
const WELL_GUARD_SKILL = 0.7;
const WELL_GUARD_BANK = 4;

/** After this many pieces without a longbar, start burning. */
const DROUGHT_PATIENCE = 12;

/** Drought length that reverts pre-19 greedy valuation to stock. */
const GREED_DROUGHT_DROP = 15;

/** The engine query planPiece builds once per piece. */
type PilotQuery = Parameters<PilotEngine['getTopMoves']>[0];

export interface EngineQueryState {
  cells: Cells;
  piece: Piece;
  nextPiece: Piece;
  /** The real level. The engine only knows 18, 19 and 29. */
  level: number;
  lines: number;
  height: number;
  holes: number;
  piecesSinceI: number;
}

export function buildEngineQuery(
  persona: BotPersona,
  opts: GhostOptions,
  state: EngineQueryState,
  timeline: (srLevel: number) => string,
): PilotQuery {
  const { cells, piece, nextPiece, level, lines, holes, piecesSinceI } = state;
  // On DAS, play like 19 has already started for the last few lines before it.
  const quickTapDas = persona.speed.das && Boolean(persona.quirks.quickTap);
  const prepping = quickTapDas && level < 19 && lines >= DAS_PREP_LINES;
  // StackRabbit only accepts levels 18/19/29; clamp the query level to those.
  const srLevel = level >= 29 ? 29 : level >= 19 || prepping ? 19 : 18;
  // The best bots want tetrises more before 19.
  const greed =
    level < 19 && piecesSinceI < GREED_DROUGHT_DROP
      ? (opts.tetrisGreed ?? pureTetrisDose(persona.quirks)?.greed ?? 0)
      : 0;
  // Only for good DAS bots. It doubles their score but halves the weaker ones'.
  const cautionDial = opts.dasSafety ?? persona.quirks.caution;
  const probeSafety =
    cautionDial !== undefined ||
    opts.dasSafetyPost !== undefined ||
    persona.quirks.cautionPost !== undefined;
  const dasSafety =
    (!probeSafety && !quickTapDas) || level >= 29
      ? 0
      : level < 19 && !prepping
        ? (cautionDial ?? DAS_SAFETY_PRE19)
        : (opts.dasSafetyPost ?? persona.quirks.cautionPost ?? cautionDial ?? DAS_SAFETY_POST19);
  const safety =
    dasSafety > 0 && quickTapDas && level < 19 && holes > 0
      ? Math.max(dasSafety, DAS_DIRTY_SAFETY)
      : dasSafety;
  // The best DAS bots move the well to the middle around 27 or 28 to survive.
  const centerWell = (quickTapDas && level >= 27) || persona.quirks.centerWell;
  return {
    board: cellsToGrid(cells),
    currentPiece: piece,
    nextPiece,
    level: srLevel,
    lines,
    inputFrameTimeline: timeline(srLevel),
    ...(safety > 0 && safety !== 100 ? { dasSafety: safety } : {}),
    ...(centerWell ? { wellColumn: 5 } : {}),
    ...(greed > 0 ? { tetrisGreed: greed } : {}),
  };
}

// Each step below can change where the piece goes or leave it alone.

/** Read-only inputs every plan stage shares. */
export interface PlanEnv {
  sr: PilotEngine;
  query: PilotQuery;
  /** The piece's ranked engine move list, fetched at most once. */
  topMoves: () => Promise<ScoredMove[]>;
  cells: Cells;
  piece: Piece;
  reach: ReachContext;
  persona: BotPersona;
  opts: GhostOptions;
  rand: PieceRandom;
  calibration: Map<string, { orient: number; dx: number }>;
  stats: GhostGame['stats'];
  level: number;
  height: number;
  holes: number;
  piecesSinceI: number;
}

/** The calibration map's key for a (piece, StackRabbit rotation) pair. */
function calibKey(piece: Piece, rotation: number): string {
  return `${piece}:${rotation}`;
}

/** Which step picked the move, for debugging. */
export type PlanWhy =
  | 'engine'
  | 'nomatch'
  | 'nullbest'
  | 'veto'
  | 'dodge'
  | 'lean'
  | 'shape'
  | 'greed'
  | 'bankcap'
  | 'redline'
  | 'skim'
  | 'burn'
  | 'bury'
  | 'fix'
  | 'bail'
  | 'guess'
  | 'shy'
  | 'botch'
  | 'tuck'
  | 'declined'
  | 'declined-rest'
  | 'lastresort'
  | 'spawn'
  | 'simfix';

export type ProvenanceTag = PlanWhy | 'misdrop' | `tuck-${PlanWhy}`;

export interface Plan {
  target: { orient: number; x: number } | null;
  /** The engine's resulting board for `target`, null once self-chosen. */
  srBoard: Cells | null;
  why: PlanWhy;
}

/** Stage 1: source the engine's move. */
export async function sourceEngineMove(env: PlanEnv): Promise<Plan> {
  const best = await env.sr.getBestMoveUnscored(env.query);
  const srBoard: Cells | null = best ? gridToCells(best.board) : null;
  const target = srBoard ? matchHardDrop(env.cells, env.piece, srBoard) : null;
  if (target && best) {
    env.calibration.set(calibKey(env.piece, best.rotation), {
      orient: target.orient,
      dx: target.x - best.x,
    });
  }
  return { target, srBoard, why: best ? (target ? 'engine' : 'nomatch') : 'nullbest' };
}

/** One engine-ranked move resolved into the pilot's own placement space. */
interface NearTieCandidate {
  mv: ScoredMove;
  cand: { orient: number; x: number };
  after: Cells;
}

async function nearTieCandidates(
  env: PlanEnv,
): Promise<{ bestValue: number; candidates: NearTieCandidate[] }> {
  const ranked = await env.topMoves();
  const bestValue = ranked[0]?.totalValue ?? Number.NEGATIVE_INFINITY;
  const candidates: NearTieCandidate[] = [];
  for (const mv of ranked) {
    const known = env.calibration.get(calibKey(env.piece, mv.rotation));
    if (!known) continue;
    const cand = { orient: known.orient, x: mv.x + known.dx };
    if (!isReachable(env.cells, cand.orient, cand.x, env.reach)) continue;
    const after = afterHardDrop(env.cells, cand.orient, cand.x);
    if (!after) continue;
    candidates.push({ mv, cand, after });
  }
  return { bestValue, candidates };
}

/** Best-ranked reachable hard-drop from the engine movelist, or null. */
async function rankedFallback(
  env: PlanEnv,
  clearMode: 'any' | 'clear' | 'noclear',
  maxDirt: number,
  preserveWellCol?: number,
): Promise<{ orient: number; x: number } | null> {
  try {
    const before = stackMetrics(env.cells);
    const { candidates } = await nearTieCandidates(env);
    for (const { cand, after } of candidates) {
      const clears = clearsFromBoards(env.cells, after);
      if (clearMode === 'clear' && clears < 1) continue;
      if (clearMode === 'noclear' && clears > 0) continue;
      if (stackMetrics(after).holes - before.holes > maxDirt) continue;
      if (preserveWellCol !== undefined && !wellStaysOpen(after, preserveWellCol)) continue;
      return cand;
    }
  } catch {
    // The engine failed, so use our own search.
  }
  return null;
}

/**
 * The engine's best clear if it's clean enough, then our own cleanest one. Null when both make too
 * much of a mess.
 */
async function bestBurnWithinDirt(
  env: PlanEnv,
  maxDirt: number,
): Promise<{ orient: number; x: number } | null> {
  const target = await rankedFallback(env, 'clear', maxDirt);
  if (target) return target;
  const burn = burnPlacement(env.cells, env.piece, env.reach);
  if (burn && burn.newHoles <= maxDirt) return { orient: burn.orient, x: burn.x };
  return null;
}

/** Stage 2: reachability veto. */
async function applyReachabilityVeto(env: PlanEnv, plan: Plan): Promise<void> {
  if (plan.target && !isReachable(env.cells, plan.target.orient, plan.target.x, env.reach)) {
    const alt =
      (await rankedFallback(env, 'any', 1)) ?? safePlacement(env.cells, env.piece, env.reach);
    if (alt) {
      plan.target = { orient: alt.orient, x: alt.x };
      plan.srBoard = null;
      plan.why = 'veto';
    }
  }
}

/** If the engine's move makes a hole and a clean one is almost as good, take the clean one. */
async function applyHoleDodge(env: PlanEnv, plan: Plan): Promise<void> {
  const { persona, opts, stats } = env;
  // DAS bots do this too. They get pushed into holes a lot, and each one costs about 2 burns to dig
  // out.
  const dodges = (pureTetrisDose(persona.quirks)?.refusals ?? false) || persona.speed.das;
  const heightGate = persona.speed.das ? 12 : 10;
  const holeGate = persona.speed.das ? 2 : 0;
  if (
    !(
      dodges &&
      env.level < 19 &&
      plan.target &&
      plan.srBoard &&
      env.height <= heightGate &&
      env.holes <= holeGate &&
      clearsFromBoards(env.cells, plan.srBoard) === 0
    )
  ) {
    return;
  }
  const before = stackMetrics(env.cells);
  if (stackMetrics(plan.srBoard).holes > before.holes) {
    stats.pre19.holeTakes++;
    const ptGap = opts.pureTetrisGap ?? pureTetrisDose(persona.quirks)?.gap ?? 10;
    try {
      const { bestValue, candidates } = await nearTieCandidates(env);
      for (const { mv, cand, after } of candidates) {
        if (bestValue - mv.totalValue > ptGap) break;
        if (stackMetrics(after).holes > before.holes) continue;
        // Even if it burns. One line now is better than two later.
        stats.pre19.holeDodges++;
        plan.target = cand;
        plan.srBoard = null;
        plan.why = 'dodge';
        break;
      }
    } catch {
      // Engine hiccup: the hole stands
    }
  }
}

/** With no longbar coming, keep the stack next to the well at a height that can be burned. */
async function applySkimShaping(env: PlanEnv, plan: Plan): Promise<void> {
  const { persona, opts } = env;
  if (
    opts.pureEngine ||
    !persona.speed.das ||
    env.piecesSinceI < 6 ||
    !plan.target ||
    !plan.srBoard
  ) {
    return;
  }
  const ready = readyRows(env.cells);
  if (ready < 2) return;
  const engineClears = clearsFromBoards(env.cells, plan.srBoard);
  if (engineClears > 0) return;
  const gapAfter = skimLedgeGap(plan.srBoard);
  if (gapAfter === null || gapAfter <= 1) return;
  const before = stackMetrics(env.cells);
  const wellCol = wellColumn(env.cells);
  if (wellCol === null) return;
  try {
    const { bestValue, candidates } = await nearTieCandidates(env);
    for (const { mv, cand, after } of candidates) {
      if (bestValue - mv.totalValue > SKIM_SHAPE_GAP) break;
      if (stackMetrics(after).holes > before.holes) continue;
      if (!wellStaysOpen(after, wellCol)) continue;
      const gap = skimLedgeGap(after);
      if (gap !== null && gap <= 1) {
        plan.target = cand;
        plan.srBoard = null;
        plan.why = 'shape';
        break;
      }
    }
  } catch {
    // Engine hiccup: the engine move stands
  }
}

async function applyTetrisGreed(env: PlanEnv, plan: Plan): Promise<void> {
  const { persona, opts, stats } = env;
  if (!(pureTetrisDose(persona.quirks)?.refusals && env.level < 19 && plan.target && plan.srBoard))
    return;
  const engineClears = clearsFromBoards(env.cells, plan.srBoard);
  if (engineClears >= 1 && engineClears <= 3) {
    stats.pre19.ptSeen++;
    const ptGap = opts.pureTetrisGap ?? pureTetrisDose(persona.quirks)?.gap ?? 10;
    try {
      const { bestValue, candidates } = await nearTieCandidates(env);
      const before = stackMetrics(env.cells);
      // Clear as few lines as possible.
      let bestCand: { orient: number; x: number; clears: number } | null = null;
      let cleanAltGap: number | null = null;
      for (const { mv, cand, after } of candidates) {
        const clears = clearsFromBoards(env.cells, after);
        if (clears >= engineClears) continue;
        if (stackMetrics(after).holes - before.holes > 0) continue;
        const gap = bestValue - mv.totalValue;
        if (clears === 0 && cleanAltGap === null) cleanAltGap = gap;
        if (gap > ptGap) continue;
        if (!bestCand || clears < bestCand.clears) bestCand = { ...cand, clears };
        if (bestCand.clears === 0) break;
      }
      if (bestCand) {
        plan.target = { orient: bestCand.orient, x: bestCand.x };
        plan.srBoard = null;
        plan.why = 'greed';
        if (bestCand.clears === 0) stats.pre19.ptOverridden++;
        else stats.pre19.ptDowngraded++;
      }
      if (cleanAltGap === null) stats.pre19.ptNoClean++;
      else if (cleanAltGap > ptGap) stats.pre19.ptDeclinedGaps.push(cleanAltGap);
    } catch {
      // Engine hiccup: the burn stands
    }
  }
}

export interface BurnDecision {
  burned: boolean;
  panic: boolean;
  ready: number;
  tolerance: number;
}

interface BurnState {
  rolling: boolean;
  ready: number;
  panic: boolean;
  deepPanic: boolean;
  inDrought: boolean;
  tolerance: number;
  split: boolean;
  interveneHere: boolean;
  dasCeiling: number;
}

function computeBurnState(env: PlanEnv): BurnState {
  const { persona, opts } = env;
  const ready = readyRows(env.cells);
  // At 29 a tall stack stops the piece before it can move.
  const rolling = env.level >= 29;
  // At 19 on DAS the piece falls faster than it can move, so the well closes once the stack gets
  // high.
  const outpaced = rolling || (persona.speed.das && env.level >= 19);
  // 39 is seconds away, so go for one last tetris.
  const sellOut = env.level >= 38;
  const trustRaw =
    !!persona.playoutCount &&
    (persona.speed.das ? Boolean(persona.quirks.quickTap) && !rolling : !outpaced);
  // One extra gap is normal and fixes itself. Only worry when there are more.
  const debtPenalty = 2 * Math.max(0, structureDebt(env.cells) - 2);
  // Above this it can't reach the well, so burn down.
  const dasCeiling = dasReachCeiling(Boolean(persona.quirks.quickTap));
  const effectiveBurnHeight = Math.max(
    8,
    (rolling
      ? Math.min(persona.burnHeight, 11)
      : outpaced
        ? Math.min(persona.burnHeight, dasCeiling)
        : persona.burnHeight) - debtPenalty,
  );
  const panic = env.height >= effectiveBurnHeight;
  const deepPanic = env.height >= effectiveBurnHeight + 3;
  // Burn while other pieces can still fill the bottom of the well.
  const inDrought =
    env.piecesSinceI >= DROUGHT_PATIENCE &&
    ready >= 2 &&
    (outpaced || persona.speed.das || !persona.playoutCount);
  // The faster it falls, the fewer rows it saves up.
  const paceStress = Math.max(0, personaCadence(persona) / 2 - env.reach.framesPerRow) * 0.6;
  const greedLoss = Math.floor(paceStress * 2);
  // After 29 real players only get tetrises on about 45% of their lines, so don't save up for many.
  const greedCap = rolling ? 2 : outpaced ? 4 : Number.POSITIVE_INFINITY;
  const tolerance = sellOut
    ? 4 // one last tetris, because nothing else is worth it at 38
    : inDrought
      ? 0
      : Math.max(0, Math.min(greedCap, persona.readyTolerance - greedLoss));
  // Only step in when the stack is really tall. The engine fixes most things better than we do.
  const split = env.height >= 12 && structureDebt(env.cells) >= 2;
  // These bots play the engine's move as is before 29.
  const interveneHere =
    !trustRaw && (opts.interventions === 'roll-only' ? rolling : !opts.pureEngine);
  return {
    rolling,
    ready,
    panic,
    deepPanic,
    inDrought,
    tolerance,
    split,
    interveneHere,
    dasCeiling,
  };
}

/**
 * When to burn: the stack is too high, the well is split, or too many rows are waiting on a
 * longbar.
 */
async function applyMainLadder(env: PlanEnv, plan: Plan, state: BurnState): Promise<boolean> {
  const { persona } = env;
  const { panic, split, ready, tolerance, deepPanic, inDrought, dasCeiling } = state;
  if (!(state.interveneHere && (panic || split || ready > tolerance))) return false;
  const engineClears = plan.srBoard ? clearsFromBoards(env.cells, plan.srBoard) : 0;
  if (engineClears !== 0) return false;
  let didBurn = false;
  // The worse it gets, the messier a burn it accepts.
  const dasLimit = persona.speed.das ? (env.level >= 19 ? dasCeiling : 11) : null;
  const dasDirt = dasLimit ? Math.max(0, Math.min(4, env.height - (dasLimit - 2))) : 0;
  const maxDirt = deepPanic
    ? 99
    : Math.max(panic ? 2 : inDrought || ready >= tolerance + 2 ? 1 : 0, dasDirt);
  const burnTarget = await bestBurnWithinDirt(env, maxDirt);
  if (burnTarget) {
    plan.target = burnTarget;
    plan.srBoard = null;
    plan.why = 'burn';
    didBurn = true;
  }
  if (
    !didBurn &&
    persona.speed.das &&
    ready >= 5 &&
    env.height >= (env.level >= 19 ? dasCeiling + 1 : 12)
  ) {
    // Too deep to burn and too high to wait. Cover the well, get low again, and dig it out when a
    // longbar comes.
    const burial = wellBurialPlacement(env.cells, env.piece, env.reach);
    if (burial) {
      plan.target = { orient: burial.orient, x: burial.x };
      plan.srBoard = null;
      plan.why = 'bury';
      didBurn = true;
    }
  }
  if (!didBurn && (panic || split)) {
    // Nothing to clear, so lay it flat instead of stacking higher.
    let fix = split
      ? structureFixPlacement(env.cells, env.piece, env.reach)
      : bailPlacement(env.cells, env.piece, env.reach);
    if (split && !panic && fix) {
      // Only if this piece really helps.
      const after = afterHardDrop(env.cells, fix.orient, fix.x);
      if (!after || structureDebt(after) >= structureDebt(env.cells)) fix = null;
    }
    const engineHeight = plan.srBoard
      ? stackMetrics(plan.srBoard).height
      : Number.POSITIVE_INFINITY;
    if (fix && (deepPanic || split || fix.height + 1 < engineHeight)) {
      plan.target = { orient: fix.orient, x: fix.x };
      plan.srBoard = null;
      plan.why = split ? 'fix' : 'bail';
      didBurn = true;
    }
  }
  if (didBurn) env.stats.burns++;
  return didBurn;
}

/** By itself the engine never burns early. With no longbars it stacks up and dies. */
async function applyBurnDiscipline(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const burnState = computeBurnState(env);
  const burned = await applyMainLadder(env, plan, burnState);
  ctx.burn = {
    burned,
    panic: burnState.panic,
    ready: burnState.ready,
    tolerance: burnState.tolerance,
  };
}

/** When two moves are close, it sometimes changes its mind like a person does. */
async function applySecondGuess(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const { persona, opts, rand, stats } = env;
  const burned = ctx.burn?.burned ?? false;
  const checkRate = persona.quirks.hesitator
    ? Math.max(persona.secondGuessRate, HESITATOR_CHECK_RATE)
    : persona.secondGuessRate;
  let ranked: ScoredMove[] = [];
  if (!opts.pureEngine && !burned && plan.target && rand.secondGuess() < checkRate) {
    try {
      ranked = await env.topMoves();
    } catch {
      // No list means there's nothing to compare it with.
      ranked = [];
    }
    if (
      ranked.length > 1 &&
      Math.abs(ranked[0].totalValue - ranked[1].totalValue) < CLOSE_CALL_GAP
    ) {
      const alt = ranked[1];
      const known = env.calibration.get(calibKey(env.piece, alt.rotation));
      if (known) {
        const altTarget = { orient: known.orient, x: alt.x + known.dx };
        // Thinking takes time, so the other move still has to be reachable after.
        const dither = persona.quirks.hesitator
          ? HESITATOR_DITHER_MIN + Math.floor(rand.secondGuess() * HESITATOR_DITHER_SPAN)
          : SECOND_GUESS_DITHER_MIN + Math.floor(rand.secondGuess() * SECOND_GUESS_DITHER_SPAN);
        const altReach = { ...env.reach, delayFrames: env.reach.delayFrames + dither };
        if (
          (altTarget.orient !== plan.target.orient || altTarget.x !== plan.target.x) &&
          restRow(env.cells, altTarget.orient, altTarget.x) !== null &&
          isReachable(env.cells, altTarget.orient, altTarget.x, altReach)
        ) {
          plan.target = altTarget;
          plan.srBoard = null;
          plan.why = 'guess';
          stats.secondGuesses++;
          ctx.guessDither = dither;
          ctx.state.thinkFrames += dither;
          return;
        }
        // It freezes even when it sticks with its first choice, if there's still time to get there.
        if (
          persona.quirks.hesitator &&
          isReachable(env.cells, plan.target.orient, plan.target.x, altReach)
        ) {
          stats.secondGuesses++;
          ctx.guessDither = dither;
          ctx.state.thinkFrames += dither;
          return;
        }
      }
    }
  }
}

/** It doesn't like burning, until the stack gets too high. */
async function applyBurnShy(env: PlanEnv, plan: Plan): Promise<void> {
  const { persona } = env;
  if (!(persona.quirks.burnShy && plan.target && plan.srBoard && env.height <= BURN_SHY_HEIGHT)) {
    return;
  }
  const engineClears = clearsFromBoards(env.cells, plan.srBoard);
  if (engineClears < 1 || engineClears > 2) return;
  try {
    const { bestValue, candidates } = await nearTieCandidates(env);
    const before = stackMetrics(env.cells);
    for (const { mv, cand, after } of candidates) {
      // Ranked is sorted best-first, so the first over-gap move ends the scan.
      if (bestValue - mv.totalValue > BURN_SHY_GAP) break;
      if (clearsFromBoards(env.cells, after) !== 0) continue;
      if (stackMetrics(after).holes > before.holes) continue;
      plan.target = cand;
      plan.srBoard = null;
      plan.why = 'shy';
      return;
    }
  } catch {
    // Engine hiccup: the clear stands
  }
}

export interface TuckState {
  tuck: boolean;
  /** They were too late, so it lands where it was. */
  botched: boolean;
  stagingX: number | null;
  dir: -1 | 0 | 1;
  tuckY: number;
}

/** Stage 7: tuck-or-fallback. */
async function resolveTuck(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const { persona, opts, rand, stats } = env;
  const out: TuckState = { tuck: false, botched: false, stagingX: null, dir: 0, tuckY: 0 };
  if (!plan.target && plan.srBoard) {
    const resting = matchResting(env.cells, env.piece, plan.srBoard);
    const seen =
      resting !== null &&
      (opts.pureEngine || rand.tucks() < TUCK_SEE_BASE + TUCK_SEE_SCALE * persona.tuckSkill);
    if (resting && seen) {
      // Missing next to the well covers it. That's fatal when the stack is high.
      const wellCol = wellColumn(env.cells);
      const guardActive =
        !opts.pureEngine &&
        persona.tuckSkill >= WELL_GUARD_SKILL &&
        env.height >= WELL_GUARD_HEIGHT &&
        readyRows(env.cells) >= WELL_GUARD_BANK &&
        wellCol !== null &&
        wellStaysOpen(env.cells, wellCol);
      // Fall down the column beside it and then slide in.
      for (const side of [-1, 1] as const) {
        const sx = resting.x + side;
        const sRest = restRow(env.cells, resting.orient, sx);
        if (
          sRest !== null &&
          sRest >= resting.y &&
          isReachable(env.cells, resting.orient, sx, env.reach)
        ) {
          if (guardActive) {
            const missRest = afterHardDrop(env.cells, resting.orient, sx);
            if (!missRest || !wellStaysOpen(missRest, wellCol!)) continue;
          }
          out.stagingX = sx;
          out.dir = -side as -1 | 1;
          out.tuck = true;
          // People almost never miss a tuck at 18. They miss them at 19 and up.
          const gravityMissScale =
            env.reach.framesPerRow >= 3 ? 1 : env.reach.framesPerRow >= 2 ? 2.5 : 5;
          const missOdds =
            (1 - (TUCK_EXEC_BASE + TUCK_EXEC_SCALE * persona.tuckSkill)) * gravityMissScale;
          out.botched = !opts.pureEngine && rand.tucks() < missOdds;
          out.tuckY = resting.y;
          plan.target = { orient: resting.orient, x: resting.x };
          plan.why = out.botched ? 'botch' : 'tuck';
          stats.tucksAttempted++;
          break;
        }
      }
    }
    if (!out.tuck && resting) {
      // They didn't see the tuck, so they play the best normal move.
      stats.tucksDeclined++;
      const alt =
        (await rankedFallback(env, 'any', 1)) ?? safePlacement(env.cells, env.piece, env.reach);
      if (alt) {
        plan.target = { orient: alt.orient, x: alt.x };
        plan.why = 'declined';
      } else if (restRow(env.cells, resting.orient, resting.x) !== null) {
        plan.target = { orient: resting.orient, x: resting.x };
        plan.why = 'declined-rest';
      }
    }
  }
  ctx.tuckState = out;
}

/** Stage 8: last resort. */
async function ensureTarget(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  if (!plan.target) {
    const alt =
      (await rankedFallback(env, 'any', 2)) ?? safePlacement(env.cells, env.piece, env.reach);
    plan.target = alt
      ? { orient: alt.orient, x: alt.x }
      : { orient: ctx.spawn.orientationId, x: ctx.spawn.x };
    plan.why = alt ? 'lastresort' : 'spawn';
  }
}

/** Mistakes happen here. More of them at speed and with a messy board. */
async function applyMisdrop(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const { persona, opts, rand, stats } = env;
  const { form, gPressure } = ctx;
  const rate = errorRate(persona, {
    stackHeight: env.height,
    holes: env.holes,
    piecesSinceError: ctx.state.piecesSinceError,
    form,
    gravityPressure: gPressure,
  });
  // The best players catch their own mistakes before 19.
  const eliteCorrection =
    env.level < 19
      ? (pureTetrisDose(persona.quirks)?.errorScale ?? 1)
      : env.level < 29
        ? (persona.quirks.errorPost ?? 1)
        : 1;
  if (!opts.pureEngine && rand.mistakes() < rate * eliteCorrection * (opts.errorScale ?? 1)) {
    stats.errors++;
    const target = plan.target!;
    if (rand.mistakes() < 0.6) {
      // ±1 column; left-leaners drift left more often.
      const leftBias = persona.quirks.leftLean ? 0.7 : 0.5;
      const step = rand.mistakes() < leftBias ? -1 : 1;
      if (restRow(env.cells, target.orient, target.x + step) !== null) target.x += step;
    } else {
      const others = PIECE_ORIENTATIONS[env.piece].filter((o) => o !== target.orient);
      if (others.length > 0) {
        const wrong = others[Math.floor(rand.mistakes() * others.length)];
        if (restRow(env.cells, wrong, target.x) !== null) target.orient = wrong;
      }
    }
    if (ctx.tuckState) ctx.tuckState.tuck = false; // if they fumbled the piece, they don't make the tuck either
    ctx.errored = true;
    return;
  }
  ctx.errored = false;
}

/** The per-piece scratchpad the plan stages share. */
export interface StageCtx {
  state: GameState;
  spawn: NonNullable<NesGameSnapshot['piece']>;
  form: number;
  gPressure: number;
  burn: BurnDecision | null;
  guessDither: number;
  tuckState: TuckState | null;
  errored: boolean;
}

type PlanStage = (env: PlanEnv, plan: Plan, ctx: StageCtx) => Promise<void>;

async function emitPlanDebug(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const { opts, persona, stats, cells, reach } = env;
  const burn = ctx.burn;
  if (!burn) return;
  opts.debug?.(
    `piece ${stats.pieces} ${env.piece}: target=${plan.target ? `o${plan.target.orient},x${plan.target.x}` : 'NONE'} ` +
      `why=${plan.why} srBoard=${plan.srBoard ? 'yes' : 'no'} guesses=${stats.secondGuesses} ` +
      `h=${env.height} ready=${burn.ready} sinceI=${env.piecesSinceI}` +
      (persona.speed.das
        ? ` wm=${wellAccessMargin(cells, { ...reach, delayFrames: 0 }, wellColumn(cells) ?? COLS - 1)}`
        : '') +
      `${burn.burned ? ' BURN' : burn.panic ? ' panic-noburn' : burn.ready > burn.tolerance ? ' want-burn' : ''}`,
  );
}

async function applyExecutorSimGuard(env: PlanEnv, plan: Plan, ctx: StageCtx): Promise<void> {
  const { opts, persona, cells, reach } = env;
  const { state, spawn } = ctx;
  if (!opts.pureEngine && persona.speed.das && plan.target && !ctx.tuckState?.tuck) {
    const delay = state.thinkFrames + reach.delayFrames;
    const simTo = (orient: number, x: number) =>
      simulateSteer(cells, spawn.orientationId, spawn.x, spawn.y, orient, x, {
        framesPerRow: reach.framesPerRow,
        tapPeriod: state.tapPeriodThisPiece,
        delayFrames: delay,
        // They have to let go of the direction before they can press it again.
        lateralStartDelay:
          delay === 0 &&
          persona.speed.das &&
          state.lastLateral !== 0 &&
          Math.sign(x - spawn.x) === (state.lastLateral === BUTTON.RIGHT ? 1 : -1)
            ? 1
            : 0,
      });
    const predicted = simTo(plan.target.orient, plan.target.x);
    if (!predicted || predicted.orient !== plan.target.orient || predicted.x !== plan.target.x) {
      try {
        const before = stackMetrics(cells);
        const { candidates } = await nearTieCandidates(env);
        for (const { cand, after } of candidates) {
          if (cand.orient === plan.target.orient && cand.x === plan.target.x) continue;
          if (stackMetrics(after).holes - before.holes > 2) continue;
          const landed = simTo(cand.orient, cand.x);
          if (landed && landed.orient === cand.orient && landed.x === cand.x) {
            plan.target = cand;
            plan.srBoard = after;
            plan.why = 'simfix';
            break;
          }
        }
      } catch {
        // The engine failed, so keep the first plan, mistake and all
      }
    }
  }
}

export const PLAN_STAGES: PlanStage[] = [
  applyReachabilityVeto,
  applyHoleDodge,
  applySkimShaping,
  applyTetrisGreed,
  applyBurnShy,
  applyBurnDiscipline,
  applySecondGuess,
  emitPlanDebug,
  resolveTuck,
  ensureTarget,
  applyExecutorSimGuard,
  applyMisdrop,
];
