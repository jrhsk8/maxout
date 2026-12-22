/**
 * Checks buildEngineQuery's dial gating: which persona and board states switch on the
 * transition-prep query level, the pre-19 tetris greed, the DAS-safety cascade, and the center-well
 * column.
 */

import { describe, expect, it } from 'vitest';

import { flawlessPersona } from './driver.js';
import type { GhostOptions } from './pilot.js';
import { buildEngineQuery, type EngineQueryState } from './plan-stages.js';
import {
  type BotPersona,
  DAS_PREP_LINES,
  DAS_SAFETY_POST19,
  DAS_SAFETY_PRE19,
} from './player-model.js';

const EMPTY = new Uint8Array(200);
const opts = (persona: BotPersona): GhostOptions => ({ seed: 'AAAA01', startLevel: 18, persona });
const state = (over: Partial<EngineQueryState> = {}): EngineQueryState => ({
  cells: EMPTY,
  piece: 'T',
  nextPiece: 'L',
  level: 18,
  lines: 0,
  height: 4,
  holes: 0,
  piecesSinceI: 0,
  ...over,
});
const timeline = (srLevel: number): string => `t${srLevel}`;

const quicktapDas = flawlessPersona({
  speed: { das: true, reactionFrames: [0, 0], softDrop: 'never' },
  quirks: { quickTap: true },
});
const plainTap = flawlessPersona({
  speed: { das: false, tapFrames: 2, reactionFrames: [0, 0], softDrop: 'never' },
  quirks: {},
});

describe('buildEngineQuery dial gating', () => {
  it('sends the injected timeline at the clamped query level (25 -> 19)', () => {
    const q = buildEngineQuery(quicktapDas, opts(quicktapDas), state({ level: 25 }), timeline);
    expect(q.level).toBe(19);
    expect(q.inputFrameTimeline).toBe('t19');
  });

  it('applies pre-19 DAS safety for the quicktap tier on a clean board, not for a tapper', () => {
    const das = buildEngineQuery(quicktapDas, opts(quicktapDas), state({ level: 15 }), timeline);
    const tap = buildEngineQuery(plainTap, opts(plainTap), state({ level: 15 }), timeline);
    expect(das.dasSafety).toBe(DAS_SAFETY_PRE19);
    expect(tap.dasSafety).toBeUndefined();
  });

  it('escalates to the post-19 safety past the transition', () => {
    const q = buildEngineQuery(quicktapDas, opts(quicktapDas), state({ level: 22 }), timeline);
    expect(q.dasSafety).toBe(DAS_SAFETY_POST19);
  });

  it('queries at level 19 once transition prep engages (quicktap DAS reaching prep lines)', () => {
    const q = buildEngineQuery(
      quicktapDas,
      opts(quicktapDas),
      state({ level: 18, lines: DAS_PREP_LINES }),
      timeline,
    );
    expect(q.level).toBe(19);
  });

  it('switches to a center well for the elite DAS tier from level 27', () => {
    expect(
      buildEngineQuery(quicktapDas, opts(quicktapDas), state({ level: 27 }), timeline).wellColumn,
    ).toBe(5);
    expect(
      buildEngineQuery(quicktapDas, opts(quicktapDas), state({ level: 26 }), timeline).wellColumn,
    ).toBeUndefined();
  });

  it('carries a pre-19 tetris greed override and drops it at the transition', () => {
    const greedy: GhostOptions = { ...opts(quicktapDas), tetrisGreed: 100 };
    expect(buildEngineQuery(quicktapDas, greedy, state({ level: 15 }), timeline).tetrisGreed).toBe(
      100,
    );
    expect(
      buildEngineQuery(quicktapDas, greedy, state({ level: 20 }), timeline).tetrisGreed,
    ).toBeUndefined();
  });
});
