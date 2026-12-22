/**
 * Checks the production family catalog: one fixed policy per public family and no caller-selected
 * consensus relaxation.
 */
import { describe, expect, it } from 'vitest';

import { DAS_SPEED_TIMELINE, ROLL_SPEED_TIMELINE } from '../../pipeline/combo.js';
import { createGenerationFamily, GENERATION_FAMILY_NAMES } from './registry.js';

describe('production generation family catalog', () => {
  it('provides every family through one registry in the public order', () => {
    expect(GENERATION_FAMILY_NAMES).toEqual([
      'spintuck',
      'vits',
      'tuck',
      'varied',
      'tspin',
      'szdig',
      'forcedspin',
      'noaccom',
      'buried',
      'hunted',
    ]);
    expect(GENERATION_FAMILY_NAMES.map((name) => createGenerationFamily(name).name)).toEqual(
      GENERATION_FAMILY_NAMES,
    );
  });

  it('fixes strict consensus for every family except rank-three VITS', () => {
    expect(
      Object.fromEntries(
        GENERATION_FAMILY_NAMES.map((name) => [name, createGenerationFamily(name).consensus]),
      ),
    ).toEqual({
      spintuck: { kind: 'strict' },
      vits: { kind: 'relaxed-rank', maxRank: 3 },
      tuck: { kind: 'strict' },
      varied: { kind: 'strict' },
      tspin: { kind: 'strict' },
      szdig: { kind: 'strict' },
      forcedspin: { kind: 'strict' },
      noaccom: { kind: 'strict' },
      buried: { kind: 'strict' },
      hunted: { kind: 'strict' },
    });
  });

  it('keeps each family speed and quality policy out of CLI control', () => {
    const config = Object.fromEntries(
      GENERATION_FAMILY_NAMES.map((name) => [name, createGenerationFamily(name).config]),
    );

    expect(config.spintuck).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 8,
      maxBumpiness: 50,
    });
    expect(config.vits).toMatchObject({
      valuationTimeline: ROLL_SPEED_TIMELINE,
      maxHoles: 8,
      maxBumpiness: 60,
      deeperConfirm: null,
    });
    expect(config.tuck).toMatchObject({ valuationTimeline: ROLL_SPEED_TIMELINE, maxHoles: 2 });
    expect(config.varied).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 6,
      maxBumpiness: 44,
    });
    expect(config.tspin).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 2,
      maxBumpiness: 20,
    });
    expect(config.szdig).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 5,
      maxBumpiness: 40,
    });
    expect(config.forcedspin).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 2,
      maxBumpiness: 20,
    });
    expect(config.noaccom).toMatchObject({ maxHoles: 2, maxBumpiness: 20 });
    expect(config.buried).toMatchObject({
      valuationTimeline: DAS_SPEED_TIMELINE,
      maxHoles: 6,
      maxBumpiness: 45,
    });
    expect(config.hunted).toMatchObject({ keepLookaheadQuirks: true });
  });
});
