/**
 * The composite player model's pure formulas: the board-reactive error rate, the gravity-pressure
 * curve, and the per-game form roll.
 */

import { describe, expect, it } from 'vitest';

import { BOT_ROSTER } from './bot-roster.js';
import {
  type BotPersona,
  createBotRandom,
  createRng,
  type ErrorContext,
  errorRate,
  gravityPressure,
  primaryHomeLevel,
  rollForm,
  TILT_WINDOW_PIECES,
} from './player-model.js';

const calm: ErrorContext = {
  stackHeight: 4,
  holes: 0,
  piecesSinceError: Number.POSITIVE_INFINITY,
  form: 1,
  gravityPressure: 1,
};

const persona = (over: Partial<BotPersona>): BotPersona => ({
  ...BOT_ROSTER[0],
  quirks: {},
  ...over,
});

describe('errorRate — board-reactive, capped psychology, uncapped physics', () => {
  const mid = persona({ baseErrorRate: 0.02, recoveryFactor: 2 });

  it('ramps with stack height (pressure past ~half stack)', () => {
    const low = errorRate(mid, calm);
    const tall = errorRate(mid, { ...calm, stackHeight: 18 });
    expect(tall).toBeGreaterThan(low * 2);
  });

  it('tilts for a few pieces after an error, then settles', () => {
    const tilted = errorRate(mid, { ...calm, piecesSinceError: TILT_WINDOW_PIECES - 1 });
    const settled = errorRate(mid, { ...calm, piecesSinceError: TILT_WINDOW_PIECES });
    expect(tilted).toBeGreaterThan(settled);
  });

  it('dirty boards punish crumblers more than grinders (recoveryFactor)', () => {
    const grinder = persona({ baseErrorRate: 0.02, recoveryFactor: 1 });
    const crumbler = persona({ baseErrorRate: 0.02, recoveryFactor: 2.5 });
    const dirty = { ...calm, holes: 3 };
    expect(errorRate(crumbler, dirty) / errorRate(crumbler, calm)).toBeGreaterThan(
      errorRate(grinder, dirty) / errorRate(grinder, calm),
    );
  });

  it('caps the psychological spiral but lets killscreen gravity blow past it', () => {
    const nervous = persona({ baseErrorRate: 0.15, recoveryFactor: 3 });
    const spiral = errorRate(nervous, {
      ...calm,
      stackHeight: 19,
      holes: 6,
      piecesSinceError: 0,
      form: 1.5,
    });
    expect(spiral).toBeLessThanOrEqual(0.25);
    const doubledGravity = errorRate(mid, { ...calm, gravityPressure: 50 });
    expect(doubledGravity).toBeGreaterThanOrEqual(0.35); // 39+ floor: nobody pilots
  });
});

describe('gravityPressure — the speed-vs-gravity stress curve', () => {
  const das = persona({ speed: { das: true, reactionFrames: [10, 20], softDrop: 'never' } });
  const roller = persona({
    speed: { das: false, tapFrames: 2, reactionFrames: [5, 10], softDrop: 'never' },
  });

  it('a DAS player: comfortable at 18, stressed at 19, overwhelmed at 29', () => {
    const at18 = gravityPressure(das, 3, 18);
    const at19 = gravityPressure(das, 2, 19);
    const at29 = gravityPressure(das, 1, 29);
    expect(at18).toBeLessThan(at19);
    expect(at19).toBeLessThan(at29);
    expect(at29).toBeGreaterThan(at18 * 2);
  });

  it('a roller shrugs off 19 but still feels the killscreen', () => {
    expect(gravityPressure(roller, 2, 19)).toBeLessThan(gravityPressure(das, 2, 19));
    expect(gravityPressure(roller, 1, 29)).toBeGreaterThan(gravityPressure(roller, 2, 19));
  });

  it('deepens with level past 29 (the depth ramp) and explodes at 39+ double gravity', () => {
    expect(gravityPressure(roller, 1, 35)).toBeGreaterThan(gravityPressure(roller, 1, 29));
    expect(gravityPressure(roller, 0.5, 39)).toBeGreaterThan(40);
  });
});

describe('createRng / rollForm — deterministic per-game randomness', () => {
  it('the same seed text reproduces the same stream (recordings replay exactly)', () => {
    const a = createRng('CAFE01:newt:18');
    const b = createRng('CAFE01:newt:18');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(createRng('CAFE01:newt:19')()).not.toBe(createRng('CAFE01:newt:18')());
  });

  it('form spreads with volatility and never collapses below the floor', () => {
    const steady = persona({ perGameVolatility: 0 });
    expect(rollForm(steady, createRng('x'))).toBe(1);
    const wild = persona({ perGameVolatility: 0.5 });
    const rng = createRng('form-roll');
    for (let i = 0; i < 50; i++) {
      const f = rollForm(wild, rng);
      expect(f).toBeGreaterThanOrEqual(0.4);
      expect(f).toBeLessThanOrEqual(1.5);
    }
  });
});

describe('createBotRandom — per-purpose, per-piece streams', () => {
  it('the same (seed, purpose, piece) reproduces the same draws', () => {
    const a = createBotRandom('CAFE01:newt:18').piece(47);
    const b = createBotRandom('CAFE01:newt:18').piece(47);
    expect([a.mistakes(), a.mistakes(), a.tucks()]).toEqual([
      b.mistakes(),
      b.mistakes(),
      b.tucks(),
    ]);
  });

  it('extra draws in one purpose leave every other purpose byte-identical', () => {
    const clean = createBotRandom('CAFE01:newt:18');
    const noisy = createBotRandom('CAFE01:newt:18');
    for (let piece = 1; piece <= 20; piece++) {
      const c = clean.piece(piece);
      const n = noisy.piece(piece);
      // The inert change: a draw the clean run never makes.
      n.timing();
      expect(n.mistakes()).toBe(c.mistakes());
      expect(n.tucks()).toBe(c.tucks());
      expect(n.reaction()).toBe(c.reaction());
      expect(n.secondGuess()).toBe(c.secondGuess());
      expect(n.pushdown()).toBe(c.pushdown());
    }
    expect(noisy.form()).toBe(clean.form());
  });

  it('a purpose draw on one piece never shifts the same purpose on another piece', () => {
    const clean = createBotRandom('CAFE01:newt:18');
    const noisy = createBotRandom('CAFE01:newt:18');
    noisy.piece(1).mistakes();
    expect(noisy.piece(2).mistakes()).toBe(clean.piece(2).mistakes());
  });
});

describe('roster invariants', () => {
  it('every persona has a primary home level ≤ 18 and a positive base error rate', () => {
    for (const p of BOT_ROSTER) {
      expect(primaryHomeLevel(p)).toBeLessThanOrEqual(18);
      expect(p.baseErrorRate).toBeGreaterThan(0);
    }
  });

  it('persona keys are unique (the recording/dedup key)', () => {
    const keys = BOT_ROSTER.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('nobody rated 2000+ ever soft-drops (the pushdown ruling)', () => {
    for (const p of BOT_ROSTER) {
      if (p.seedRating >= 2000) expect(`${p.key}:${p.speed.softDrop}`).toBe(`${p.key}:never`);
    }
  });
});
