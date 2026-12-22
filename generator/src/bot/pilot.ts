/** Plays a whole game as a bot, one frame of button presses at a time. */

import { DUEL_CAP_LEVEL } from '@trainer/data';
import { createNesGame } from '@trainer/game';

import type { StackRabbitClient } from '../engine/client.js';
import { type GameContext, type GameState, stepFrame } from './pilot-executor.js';
import type { ProvenanceTag } from './plan-stages.js';
import { type BotPersona, createBotRandom, rollForm } from './player-model.js';

export interface GhostGame {
  seed: string;
  startLevel: number;
  personaKey: string;
  inputs: number[];
  finalScore: number;
  lines: number;
  level: number;
  frames: number;
  endReason: 'topout' | 'capped' | 'maxframes';
  /** Score when the level first reached 19 (null if it never did). */
  scoreAt19: number | null;
  /** Score when the level first reached 29 (null if it never did). */
  scoreAt29: number | null;
  /** Score when the level first reached 38 (null if it never did). */
  scoreAt38: number | null;
  /** Null if it never got to 39. */
  linesAt39: number | null;
  stats: {
    pieces: number;
    errors: number;
    secondGuesses: number;
    tucksAttempted: number;
    tucksDeclined: number;
    tetrises: number;
    burns: number;
    lastBoard: {
      level: number;
      height: number;
      holes: number;
      ready: number;
      sinceI: number;
    } | null;
    holesBy: Partial<Record<ProvenanceTag, number>>;
    pre19: {
      /** Clears before the 19 transition, indexed by size (1-4). */
      clears: [number, number, number, number, number];
      /** Size of the clear that crossed the transition (0 = never crossed). */
      crossing: number;
      /** pureTetris quirk: engine burns seen / overridden below 19. */
      ptSeen: number;
      ptOverridden: number;
      ptDowngraded: number;
      ptNoClean: number;
      ptDeclinedGaps: number[];
      /** Pieces planned with covered holes on the board (engine digs = burns). */
      holePieces: number;
      holeTakes: number;
      holeDodges: number;
      digBurnLines: number;
      /** Lines banked past the transition by the crossing clear (0-3). */
      overshoot: number;
    };
  };
}

export type PilotEngine = Pick<StackRabbitClient, 'getBestMoveUnscored' | 'getTopMoves'>;

/** Settings batch-stats.ts can try out. Recording games for the site never sets them. */
export interface GhostProbeOverrides {
  /** How close a cleaner move has to be for a `pureTetris` bot to take it instead. */
  pureTetrisGap?: number;
  /** How much the engine holds out for tetrises before 19. */
  tetrisGreed?: number;
  /** Multiplies the bot's mistake rate. 0 plays perfectly. */
  errorScale?: number;
  /** How low and flat the engine keeps the board, as a percent. The second one is for 19 to 28. */
  dasSafety?: number;
  dasSafetyPost?: number;
}

export interface GhostOptions extends GhostProbeOverrides {
  seed: string;
  startLevel: number;
  persona: BotPersona;
  capLevel?: number;
  maxFrames?: number;
  inputFrameTimeline?: string;
  /** The engine with no mistakes and none of our rules. For testing. */
  pureEngine?: boolean;
  /**
   * Where our extra burning rules run. The engine alone does fine before 29 and stacks too high
   * after.
   */
  interventions?: 'all' | 'roll-only';
  /** Dev diagnostics: called once per piece after planning. */
  debug?: (message: string) => void;
}

export async function playGhostGame(sr: PilotEngine, opts: GhostOptions): Promise<GhostGame> {
  const { persona } = opts;
  const capLevel = opts.capLevel ?? DUEL_CAP_LEVEL;
  const maxFrames = opts.maxFrames ?? 60 * 60 * 45; // 45 min hard safety
  // Rate moves at the speed they really tap, but never faster than 20Hz before 29.
  const cadence = persona.speed.das ? 0 : (persona.speed.tapFrames ?? 4);
  const timelineFor = (srLevel: number): string => {
    if (opts.inputFrameTimeline) return opts.inputFrameTimeline;
    if (persona.speed.das) return persona.quirks.quickTap && srLevel >= 19 ? 'X....' : 'X.....';
    const tap = srLevel >= 29 || persona.playoutCount ? cadence : Math.max(cadence, 3);
    return `X${'.'.repeat(tap - 1)}`;
  };
  const game = createNesGame({ seed: opts.seed, startLevel: opts.startLevel, capLevel });
  // Per-purpose, per-piece random streams.
  const rand = createBotRandom(`${opts.seed}:${persona.key}:${opts.startLevel}`);
  const form = rollForm(persona, rand.form);

  const inputs: number[] = [];
  const stats: GhostGame['stats'] = {
    pieces: 0,
    errors: 0,
    secondGuesses: 0,
    tucksAttempted: 0,
    tucksDeclined: 0,
    tetrises: 0,
    burns: 0,
    lastBoard: null,
    holesBy: {},
    pre19: {
      clears: [0, 0, 0, 0, 0],
      crossing: 0,
      ptSeen: 0,
      ptOverridden: 0,
      ptDowngraded: 0,
      ptNoClean: 0,
      ptDeclinedGaps: [],
      holePieces: 0,
      digBurnLines: 0,
      overshoot: 0,
      holeTakes: 0,
      holeDodges: 0,
    },
  };
  const calibration = new Map<string, { orient: number; dx: number }>();

  const ctx: GameContext = { sr, opts, persona, rand, form, stats, calibration, timelineFor };
  const state: GameState = {
    planCurrent: null,
    pieceRand: rand.piece(0),
    lastSpawn: 0,
    gapFrames: 0,
    lastLateral: 0,
    entryRelease: false,
    lastLock: '',
    thinkFrames: 0,
    softDropThisPiece: false,
    tapPeriodThisPiece: 6,
    rotWaits: [0, 0],
    rotWaitIdx: 0,
    rotWait: 0,
    tapBase: 0,
    tapNextAt: 0,
    holdLateral: false,
    jitterThisPiece: false,
    piecesSinceError: Number.POSITIVE_INFINITY,
    piecesSinceI: 0,
    nullBestStreak: 0,
    lastPlannedHoles: 0,
    lastPlanWhy: '',
    prevButtons: 0,
    lastLines: 0,
    scoreAt19: opts.startLevel >= 19 ? 0 : null,
    scoreAt29: null,
    scoreAt38: null,
    linesAt39: null,
    tapPhase: 0,
  };

  while (game.state().frame < maxFrames) {
    const s = game.state();
    if (s.gameOver) break;
    const buttons = await stepFrame(ctx, state, s);
    game.advanceFrame(buttons);
    inputs.push(buttons);
    state.prevButtons = buttons;
  }

  const end = game.state();
  return {
    seed: opts.seed,
    startLevel: opts.startLevel,
    personaKey: persona.key,
    inputs,
    finalScore: end.score,
    lines: end.lines,
    level: end.level,
    frames: end.frame,
    endReason:
      end.endReason === 'topout' || end.endReason === 'capped' ? end.endReason : 'maxframes',
    scoreAt19: state.scoreAt19,
    scoreAt29: state.scoreAt29,
    scoreAt38: state.scoreAt38,
    linesAt39: state.linesAt39,
    stats,
  };
}
