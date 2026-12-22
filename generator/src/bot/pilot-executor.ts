/**
 * The frame-level executor: turns a plan-stage pipeline's settled target into button presses on the
 * real frame engine. `pilot-game.test.ts` pins the emitted input stream per persona, so a change
 * here that alters any frame fails loudly.
 */

import { BUTTON, framesPerDrop, type NesGameSnapshot, ORIENTATION_CELLS } from '@trainer/game';

import type { ScoredMove } from '../engine/client.js';
import {
  type Cells,
  isReachable,
  type ReachContext,
  readyRows,
  restRow,
  rotationPress,
  ROWS,
  stackMetrics,
  validAt,
} from './board-judgment.js';
import type { GhostGame, GhostOptions, PilotEngine } from './pilot.js';
import {
  buildEngineQuery,
  type Plan,
  PLAN_STAGES,
  type PlanEnv,
  type ProvenanceTag,
  sourceEngineMove,
  type StageCtx,
} from './plan-stages.js';
import {
  type BotPersona,
  type BotRandom,
  gravityPressure,
  type PieceRandom,
} from './player-model.js';

/** How fast good hands tap when they aren't in a hurry, about 15Hz. */
const RELAXED_TAP_PERIOD = 4;

const EMPTY_BOARD: Cells = new Uint8Array(200);

function toBinary(board: Uint8Array): Cells {
  const out = new Uint8Array(200);
  for (let i = 0; i < 200; i++) out[i] = board[i] ? 1 : 0;
  return out;
}

interface Target {
  orient: number;
  x: number;
  /** Tuck plan: approach in `stagingX`, tap `dir` once descending near `tuckY`. */
  stagingX: number;
  dir: -1 | 0 | 1;
  tuck: boolean;
  /** They go for the tuck and miss it. */
  botched: boolean;
  /** Moving sideways before this row would land on top of the overhang. */
  tuckY: number;
}

/** The read-only per-game deps `planPiece` and `stepFrame` both need. */
export interface GameContext {
  sr: PilotEngine;
  opts: GhostOptions;
  persona: BotPersona;
  rand: BotRandom;
  form: number;
  stats: GhostGame['stats'];
  calibration: Map<string, { orient: number; dx: number }>;
  timelineFor: (srLevel: number) => string;
}

export interface GameState {
  planCurrent: Target | null;
  pieceRand: PieceRandom;
  lastSpawn: number;
  /** Frames between pieces. People plan ahead here, so it counts as thinking time. */
  gapFrames: number;
  lastLateral: number;
  entryRelease: boolean;
  lastLock: string;
  thinkFrames: number;
  softDropThisPiece: boolean;
  /** 6 frames on DAS (10Hz) and 5 with fast DAS taps (12Hz). */
  tapPeriodThisPiece: number;
  /** People don't press rotate at perfect intervals. */
  rotWaits: [number, number];
  rotWaitIdx: number;
  rotWait: number;
  tapBase: number;
  tapNextAt: number;
  /** Hold the direction and let the wall stop it. */
  holdLateral: boolean;
  /** False when there's no time, so shaky hands never cause a mistake we didn't mean. */
  jitterThisPiece: boolean;
  piecesSinceError: number;
  piecesSinceI: number;
  /** When the engine says there are no moves on a low board, something is wrong with the engine. */
  nullBestStreak: number;
  lastPlannedHoles: number;
  lastPlanWhy: ProvenanceTag | '';
  prevButtons: number;
  lastLines: number;
  scoreAt19: number | null;
  scoreAt29: number | null;
  scoreAt38: number | null;
  linesAt39: number | null;
  tapPhase: number;
}

export async function planPiece(
  ctx: GameContext,
  state: GameState,
  s: NesGameSnapshot,
): Promise<void> {
  const { sr, opts, persona, rand, form, stats, calibration, timelineFor } = ctx;
  stats.pieces++;
  state.pieceRand = rand.piece(stats.pieces);
  const pieceRand = state.pieceRand;
  const cells = toBinary(s.board);
  const { height, holes } = stackMetrics(cells);
  const piece = s.piece!.piece;
  state.piecesSinceI = piece === 'I' ? 0 : state.piecesSinceI + 1;
  const piecesSinceI = state.piecesSinceI;
  // The piece falls the whole time they're thinking.
  const [minReact, maxReact] = persona.speed.reactionFrames;
  // With a low stack before 19, people take their time.
  const chillRoll =
    !opts.pureEngine && s.level < 19 && height < 8
      ? Math.floor(pieceRand.reaction() * (12 - height))
      : 0;
  const rolledReaction = minReact + Math.floor(pieceRand.reaction() * (maxReact - minReact + 1));
  // People aren't perfect. The first press comes a little late and the rotations are uneven.
  const jitters = !opts.pureEngine && !persona.speed.das;
  const motorDelay = jitters ? Math.floor(pieceRand.timing() * 3) : 0;
  const rotJitter: [number, number] = jitters
    ? [Math.floor(pieceRand.timing() * 3), Math.floor(pieceRand.timing() * 3)]
    : [0, 0];
  const thinkLeft = opts.pureEngine ? 0 : Math.max(0, rolledReaction - state.gapFrames);
  // From 39 it falls two rows a frame.
  const effectiveFpr = s.level >= 39 ? 0.5 : framesPerDrop(s.level);
  state.tapPeriodThisPiece =
    persona.speed.tapFrames ??
    (!persona.quirks.quickTap || s.level < 19
      ? 6
      : s.level >= 29
        ? pieceRand.timing() < 0.2
          ? 4
          : 5
        : 5);
  // Only when there's time. A late rotation at 29 is a misdrop.
  state.rotWaits = effectiveFpr >= 2 && height <= 10 ? rotJitter : [0, 0];
  state.rotWaitIdx = 0;
  state.rotWait = 0;
  const reach: ReachContext = {
    spawnX: s.piece!.x,
    framesPerRow: effectiveFpr,
    tapPeriod: state.tapPeriodThisPiece,
    delayFrames: thinkLeft,
  };
  const gPressure = gravityPressure(persona, effectiveFpr, s.level);
  if (s.level < 19 && state.scoreAt19 === null && holes > 0) stats.pre19.holePieces++;
  stats.lastBoard = {
    level: s.level,
    height,
    holes,
    ready: readyRows(cells),
    sinceI: piecesSinceI,
  };
  if (holes > state.lastPlannedHoles && state.lastPlanWhy) {
    stats.holesBy[state.lastPlanWhy] =
      (stats.holesBy[state.lastPlanWhy] ?? 0) + (holes - state.lastPlannedHoles);
  }
  state.lastPlannedHoles = holes;
  // The engine only knows 18, 19 and 29.
  const query = buildEngineQuery(
    persona,
    opts,
    {
      cells,
      piece,
      nextPiece: s.nextPiece!,
      level: s.level,
      lines: s.lines,
      height,
      holes,
      piecesSinceI,
    },
    timelineFor,
  );
  // Ask the engine once and use the same answer for everything.
  let cachedTopMoves: ScoredMove[] | null = null;
  const env: PlanEnv = {
    sr,
    query,
    topMoves: async () => {
      if (cachedTopMoves === null) cachedTopMoves = await sr.getTopMoves(query);
      return cachedTopMoves;
    },
    cells,
    piece,
    reach,
    persona,
    opts,
    rand: pieceRand,
    calibration,
    stats,
    level: s.level,
    height,
    holes,
    piecesSinceI,
  };

  const plan: Plan = await sourceEngineMove(env);
  if (!plan.srBoard && height < 12) {
    if (++state.nullBestStreak >= 3)
      throw new Error('engine returned no best move 3 pieces running on a low board');
  } else {
    state.nullBestStreak = 0;
  }
  const stageCtx: StageCtx = {
    state,
    spawn: s.piece!,
    form,
    gPressure,
    burn: null,
    guessDither: 0,
    tuckState: null,
    errored: false,
  };
  for (const stage of PLAN_STAGES) await stage(env, plan, stageCtx);
  const tuckState = stageCtx.tuckState!;
  const guessDither = stageCtx.guessDither;
  const errored = stageCtx.errored;
  state.piecesSinceError = errored ? 0 : state.piecesSinceError + 1;
  state.lastPlanWhy = errored ? 'misdrop' : tuckState.tuck ? `tuck-${plan.why}` : plan.why;

  const target = plan.target!;
  state.planCurrent = {
    orient: target.orient,
    x: target.x,
    stagingX: tuckState.tuck && tuckState.stagingX !== null ? tuckState.stagingX : target.x,
    dir: tuckState.tuck ? tuckState.dir : 0,
    tuck: tuckState.tuck,
    botched: tuckState.tuck && tuckState.botched,
    tuckY: tuckState.tuckY,
  };
  // Only when it's going to the wall, because the wall stops it.
  const jitterBudget =
    motorDelay + state.rotWaits[0] + state.rotWaits[1] + 2 + state.tapPeriodThisPiece;
  state.jitterThisPiece =
    jitters &&
    !tuckState.tuck &&
    isReachable(cells, target.orient, state.planCurrent.stagingX, {
      ...reach,
      delayFrames: thinkLeft + guessDither + jitterBudget,
    });
  // Only if it still gets there in time.
  const chillDelay =
    chillRoll > 0 &&
    !tuckState.tuck &&
    isReachable(cells, target.orient, state.planCurrent.stagingX, {
      ...reach,
      delayFrames: thinkLeft + guessDither + jitterBudget + chillRoll,
    })
      ? chillRoll
      : 0;
  // `tapFrames` is the fastest they can tap. They don't always tap that fast.
  if (
    jitters &&
    !tuckState.tuck &&
    persona.speed.tapFrames !== undefined &&
    persona.speed.tapFrames <= 3
  ) {
    for (let p = RELAXED_TAP_PERIOD; p > persona.speed.tapFrames; p--) {
      if (
        isReachable(cells, target.orient, state.planCurrent.stagingX, {
          ...reach,
          tapPeriod: p,
          delayFrames:
            thinkLeft + guessDither + chillDelay + (state.jitterThisPiece ? motorDelay + 1 : 0) + p,
        })
      ) {
        state.tapPeriodThisPiece = p;
        break;
      }
    }
  }
  state.holdLateral = false;
  if (!persona.speed.das && !opts.pureEngine && !tuckState.tuck && !errored) {
    const trip = state.planCurrent.stagingX - s.piece!.x;
    const dir = Math.sign(trip);
    if (Math.abs(trip) >= 2) {
      const offBoard =
        restRow(EMPTY_BOARD, target.orient, state.planCurrent.stagingX + dir) === null;
      if (
        offBoard &&
        isReachable(cells, target.orient, state.planCurrent.stagingX, {
          ...reach,
          tapPeriod: 6,
          delayFrames:
            thinkLeft + guessDither + chillDelay + (state.jitterThisPiece ? motorDelay : 0) + 16,
        })
      ) {
        state.holdLateral = true;
      }
    }
  }
  state.thinkFrames += thinkLeft + chillDelay + (state.jitterThisPiece ? motorDelay : 0);
  // People only push a piece down for the last few rows, and only on a low stack.
  const restY = restRow(cells, target.orient, target.x);
  const lowestRow =
    restY === null ? null : restY + Math.max(...ORIENTATION_CELLS[target.orient].map(([dy]) => dy));
  const landsLow = lowestRow !== null && ROWS - lowestRow <= 4;
  state.softDropThisPiece =
    landsLow &&
    (persona.speed.softDrop === 'always'
      ? true
      : persona.speed.softDrop === 'often'
        ? pieceRand.pushdown() < 0.7
        : persona.speed.softDrop === 'rare'
          ? pieceRand.pushdown() < 0.04
          : false);
}

export async function stepFrame(
  ctx: GameContext,
  state: GameState,
  s: NesGameSnapshot,
): Promise<number> {
  const { opts, persona, stats } = ctx;
  if (s.lines > state.lastLines) {
    const size = Math.min(4, s.lines - state.lastLines);
    if (size === 4) stats.tetrises++;
    // Count the clear that reaches 19 as before it, like the score does.
    if (state.scoreAt19 === null) {
      stats.pre19.clears[size]++;
      if (size < 4 && state.lastPlannedHoles > 0) stats.pre19.digBurnLines += size;
      if (s.level >= 19) {
        stats.pre19.crossing = size;
        stats.pre19.overshoot = Math.max(0, Math.min(3, s.lines - 130));
      }
    }
  }
  state.lastLines = Math.max(state.lastLines, s.lines);
  if (state.scoreAt19 === null && s.level >= 19) state.scoreAt19 = s.score;
  if (state.scoreAt29 === null && s.level >= 29) state.scoreAt29 = s.score;
  if (state.scoreAt38 === null && s.level >= 38) state.scoreAt38 = s.score;
  if (state.linesAt39 === null && s.level >= 39) state.linesAt39 = s.lines;

  let buttons = 0;
  if (s.piece) {
    if (s.spawnCount !== state.lastSpawn) {
      state.lastSpawn = s.spawnCount;
      if (opts.debug && state.planCurrent) {
        const p = state.planCurrent;
        opts.debug(
          `  locked at ${state.lastLock} (planned o${p.orient},x${p.x}${p.tuck ? ' tuck' : ''}) ` +
            `${state.lastLock === `o${p.orient},x${p.x}` ? 'HIT' : 'MISS'}`,
        );
      }
      await planPiece(ctx, state, s);
      state.gapFrames = 0;
      state.tapPhase = 0;
      state.tapBase = 0;
      state.tapNextAt = 0;
      // A button held since the last piece isn't a new press, so the piece can sit still for up to
      // 16 frames.
      const planned = state.planCurrent;
      state.entryRelease =
        persona.speed.das &&
        planned !== null &&
        !planned.tuck &&
        state.thinkFrames === 0 &&
        state.lastLateral !== 0 &&
        s.piece !== null &&
        planned.stagingX !== s.piece.x &&
        Math.sign(planned.stagingX - s.piece.x) === (state.lastLateral === BUTTON.RIGHT ? 1 : -1);
    }
    state.lastLock = `o${s.piece.orientationId},x${s.piece.x}`;
    const plan = state.planCurrent;
    if (state.thinkFrames > 0) {
      state.thinkFrames--;
      state.entryRelease = false;
    } else if (plan) {
      const p = s.piece;
      const needsRotation = p.orientationId !== plan.orient;
      if (needsRotation && (state.prevButtons & (BUTTON.A | BUTTON.B)) === 0) {
        // Leaves 2 to 4 frames between presses.
        if (state.rotWait > 0) {
          state.rotWait--;
        } else {
          buttons |= rotationPress(p.orientationId, plan.orient);
          state.rotWait = state.jitterThisPiece ? (state.rotWaits[state.rotWaitIdx] ?? 0) : 0;
          state.rotWaitIdx++;
        }
      }
      // Let go once it's lined up, not once it's in the right column.
      const settledInPocket = (() => {
        if (!plan.tuck || p.x !== plan.x || p.orientationId !== plan.orient) return false;
        const cellsNow = toBinary(s.board);
        let ry = p.y;
        while (validAt(cellsNow, p.orientationId, p.x, ry + 1)) ry++;
        return ry === plan.tuckY;
      })();
      if (settledInPocket) {
        // Gravity finishes the tuck.
      } else if (p.x !== plan.stagingX) {
        // Tap instead of holding. Holding waits 16 frames before it moves.
        const lateral = p.x < plan.stagingX ? BUTTON.RIGHT : BUTTON.LEFT;
        if (state.entryRelease) {
          state.entryRelease = false;
          state.lastLateral = 0;
        } else if (state.holdLateral) {
          buttons |= lateral;
          state.lastLateral = lateral;
        } else if (state.jitterThisPiece) {
          // Every tap is a frame early or late, but it doesn't add up over a long move.
          if (state.tapPhase >= state.tapNextAt) {
            buttons |= lateral;
            state.tapBase += state.tapPeriodThisPiece;
            const wobble =
              state.tapPeriodThisPiece >= 4
                ? Math.floor(state.pieceRand.timing() * 3) - 1
                : state.tapPeriodThisPiece === 2
                  ? 0
                  : Math.floor(state.pieceRand.timing() * 2);
            state.tapNextAt = Math.max(state.tapBase + wobble, state.tapPhase + 2);
          }
          state.tapPhase++;
          state.lastLateral = lateral;
        } else {
          if (state.tapPhase % state.tapPeriodThisPiece === 0) buttons |= lateral;
          state.tapPhase++;
          state.lastLateral = lateral;
        }
      } else if (plan.tuck) {
        // Botched attempt: the mistimed slide never fires.
        if (plan.botched) {
          state.tapPhase++;
        } else if (p.y >= plan.tuckY - 2) {
          const lateral = plan.dir === -1 ? BUTTON.LEFT : plan.dir === 1 ? BUTTON.RIGHT : 0;
          if (persona.speed.das) {
            buttons |= lateral;
          } else if (plan.dir !== 0) {
            const cellsNow = toBinary(s.board);
            const tx = p.x + plan.dir;
            if (validAt(cellsNow, p.orientationId, tx, p.y)) {
              let ry = p.y;
              while (validAt(cellsNow, p.orientationId, tx, ry + 1)) ry++;
              if (ry === plan.tuckY) buttons |= lateral;
            }
          }
          state.tapPhase++;
        }
      } else if (!needsRotation && state.softDropThisPiece) {
        buttons |= BUTTON.DOWN;
        state.lastLateral = 0;
      }
    }
  } else {
    // On DAS they keep holding between pieces to stay charged.
    state.gapFrames++;
    if (persona.speed.das) buttons |= state.lastLateral;
  }
  return buttons;
}
