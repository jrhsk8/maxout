/** How well a bot plays: its speed, mistakes and habits. */

export interface BotSpeed {
  /** DAS-only pilot (hold directions) vs tapping every `tapFrames`. */
  das: boolean;
  /** Frames per tap press-release cycle when not DAS-only (lower = faster). */
  tapFrames?: number;
  /** Think time before the first input of each piece, [min, max] frames. */
  reactionFrames: readonly [number, number];
  /** How readily the bot soft-drops once aligned. Almost every persona is 'never'. */
  softDrop: 'never' | 'rare' | 'often' | 'always';
}

export interface BotQuirks {
  overBurner?: boolean;
  pureTetris?: boolean | PureTetrisTuning;
  /** How careful it plays before 29. 100 is normal and 150 is very careful. */
  caution?: number;
  /** The same thing from 19 to 28. */
  cautionPost?: number;
  /** Makes this many times more mistakes from 19 to 28. */
  errorPost?: number;
  tallStacker?: boolean;
  leftLean?: boolean;
  /** Fast taps past 19 that still count as DAS. */
  quickTap?: boolean;
  /** Keeps the well in the middle all game. */
  centerWell?: boolean;
  /** Won't burn while the stack is low, even when it should. */
  burnShy?: boolean;
  /** Freezes when two moves are close. */
  hesitator?: boolean;
}

/** How much it wants tetrises before 19. Needs our patched engine. */
export const PURE_TETRIS_GREED = 100;

export const PURE_TETRIS_PRE19_ERROR_SCALE = 0.15;

/** Per-persona dose of the pureTetris package. */
export interface PureTetrisTuning {
  /** Engine tetrisCoef below 19. */
  greed?: number;
  /** Before 19. 0.15 is the best players, and 1 is no change. */
  errorScale?: number;
  refusals?: boolean;
  /** Near-tie bar for the override pair, in engine value units. */
  gap?: number;
}

export function pureTetrisDose(quirks: BotQuirks): Required<PureTetrisTuning> | null {
  const q = quirks.pureTetris;
  if (!q) return null;
  const o = q === true ? {} : q;
  return {
    greed: o.greed ?? PURE_TETRIS_GREED,
    errorScale: o.errorScale ?? PURE_TETRIS_PRE19_ERROR_SCALE,
    refusals: o.refusals ?? true,
    gap: o.gap ?? 10,
  };
}

/** How low DAS bots keep the board, as a percent. Needs our patched engine. */
export const DAS_SAFETY_PRE19 = 125;
export const DAS_SAFETY_POST19 = 250;

export function dasReachCeiling(quickTap: boolean): number {
  return quickTap ? 10 : 8;
}

/** From this many lines, play like 19 has already started. */
export const DAS_PREP_LINES = 120;

/** How careful it gets while there's a hole. */
export const DAS_DIRTY_SAFETY = 300;

/**
 * How much it gives up to avoid a small burn, and how high the stack gets before it stops doing
 * that.
 */
export const BURN_SHY_GAP = 25;
export const BURN_SHY_HEIGHT = 12;

/** How often it checks for close moves, and how long it freezes. */
export const HESITATOR_CHECK_RATE = 0.35;
export const HESITATOR_DITHER_MIN = 24;
export const HESITATOR_DITHER_SPAN = 36;

export const SECOND_GUESS_DITHER_MIN = 12;
export const SECOND_GUESS_DITHER_SPAN = 20;

export const SKIM_SHAPE_GAP = 10;

export const TUCK_SEE_BASE = 0.55;
export const TUCK_SEE_SCALE = 0.45;
export const TUCK_EXEC_BASE = 0.94;
export const TUCK_EXEC_SCALE = 0.05;

/** Goes up when we change how the bots play, so old games can be found and replaced. */
export const PLAYER_MODEL_VERSION = 10;

export interface BotPersona {
  key: string;
  name: string;
  /** Used when a bot was renamed, so it keeps its seeds. */
  seedStreamKey?: string;
  seedRating: number;
  /** The ranked starts it plays. 0 and 3 are only for beginners. */
  homeLevels: readonly number[];
  /** Per-piece error probability on a calm, clean, low board. */
  baseErrorRate: number;
  /** How much worse it plays with holes on the board. 1 is no worse. */
  recoveryFactor: number;
  /** How much its games differ. 0 is the same every time. */
  perGameVolatility: number;
  /** P(take the engine's #2 move) when the top two are near-tied. */
  secondGuessRate: number;
  tuckSkill: number;
  burnHeight: number;
  /** Ready (9-filled) rows the persona banks before burning one cleanly. */
  readyTolerance: number;
  /** 0 doesn't look ahead at all. */
  playoutCount?: number;
  /** Playout length (pieces per playout) for the move source; default 2. */
  playoutLength?: number;
  speed: BotSpeed;
  quirks: BotQuirks;
}

/** Mulberry32: deterministic PRNG so recordings reproduce exactly. */
export function createRng(seedText: string): () => number {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PieceRandom {
  /** Reaction-time roll (think frames before the first input). */
  reaction: () => number;
  mistakes: () => number;
  /** Close-call second-guessing: the check roll and the dither length. */
  secondGuess: () => number;
  tucks: () => number;
  timing: () => number;
  pushdown: () => number;
}

/** The per-game randomness bundle: one-off game draws plus per-piece streams. */
export interface BotRandom {
  /** The per-game form roll's stream (drawn once, before any piece). */
  form: () => number;
  /** The purpose streams for the piece with this 1-based index. */
  piece(index: number): PieceRandom;
}

/** Per-purpose, per-piece random streams. */
export function createBotRandom(seedText: string): BotRandom {
  const purpose = (key: string): (() => number) => {
    let stream: (() => number) | null = null;
    return () => (stream ??= createRng(`${seedText}:${key}`))();
  };
  return {
    form: purpose('form'),
    piece(index: number): PieceRandom {
      return {
        reaction: purpose(`reaction:${index}`),
        mistakes: purpose(`mistakes:${index}`),
        secondGuess: purpose(`second-guess:${index}`),
        tucks: purpose(`tucks:${index}`),
        timing: purpose(`timing:${index}`),
        pushdown: purpose(`pushdown:${index}`),
      };
    },
  };
}

export interface ErrorContext {
  /** Max column height of the stack (0-20). */
  stackHeight: number;
  holes: number;
  /** Pieces since the bot's last error (Infinity if none yet). */
  piecesSinceError: number;
  /** This game's form roll. */
  form: number;
  /** How outmatched the persona's input speed is by gravity (`gravityPressure`). */
  gravityPressure: number;
}

/** 6 frames on DAS. */
export function personaCadence(persona: BotPersona): number {
  return persona.speed.das ? 6 : (persona.speed.tapFrames ?? 4);
}

/** 1 when the speed is comfortable, and more when it isn't. */
export function gravityPressure(persona: BotPersona, framesPerRow: number, level: number): number {
  const cadence = personaCadence(persona);
  // 29 is hard for everyone.
  const killscreen = Math.max(0, 1.5 - framesPerRow) ** 2 * cadence * 11;
  // Nobody lasts more than a few lines at 39.
  const superKillscreen = Math.max(0, 1 - framesPerRow) * cadence * 30;
  const speedStress =
    1 + Math.max(0, cadence / 2 - framesPerRow) * 0.6 + killscreen + superKillscreen;
  // It gets harder the longer they're there. Half of the people who get to 29 don't get to 38.
  const depthRamp = 1 + Math.max(0, level - 29) * 0.15;
  return speedStress * depthRamp;
}

export const TILT_WINDOW_PIECES = 4;
export const TILT_MULTIPLIER = 1.7;

export function errorRate(persona: BotPersona, ctx: ErrorContext): number {
  // Height pressure: floor below half board, ramping to ~3x near the top.
  const rampStart = persona.quirks.tallStacker ? 13 : 10;
  const rampMax = persona.quirks.tallStacker ? 2 : 3;
  const over = Math.max(0, ctx.stackHeight - rampStart);
  const heightPressure = 1 + Math.min(rampMax - 1, (over / (20 - rampStart)) * (rampMax - 1) * 1.6);
  const tilt = ctx.piecesSinceError < TILT_WINDOW_PIECES ? TILT_MULTIPLIER : 1;
  // One hole is fine. Three is a problem.
  const recovery = 1 + (persona.recoveryFactor - 1) * Math.min(1, ctx.holes / 3);
  // These add up fast. Without a limit an ordinary bot misdrops every third piece.
  const psych = Math.min(4, heightPressure * tilt * recovery * ctx.form);
  // At 39 nobody plays cleanly, so there's a minimum too.
  const cap = ctx.gravityPressure > 8 ? 0.5 : 0.25;
  const floor = ctx.gravityPressure > 40 ? 0.35 : 0;
  return Math.min(cap, Math.max(floor, persona.baseErrorRate * psych * ctx.gravityPressure));
}

/** The per-game form multiplier (rolled once per game). */
export function rollForm(persona: BotPersona, rng: () => number): number {
  // Usually close to 1 and never far from it.
  const spread = persona.perGameVolatility;
  return Math.max(0.4, 1 + (rng() + rng() - 1) * spread);
}

export const CLOSE_CALL_GAP = 4;

/** The persona's primary home level: highest listed level that is ≤ 18. */
export function primaryHomeLevel(persona: BotPersona): number {
  return Math.max(...persona.homeLevels.filter((l) => l <= 18));
}
