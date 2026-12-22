/** Checks two solo copy behaviors follow-up review sweep. */

import { describe, expect, it } from 'vitest';

import { soloCopy } from './solo.js';

describe('paceReadoutDelta', () => {
  it('renders plain digits even when the value would abbreviate cleanly', () => {
    expect(soloCopy.paceReadoutDelta(5000)).toBe('+5000');
    expect(soloCopy.paceReadoutDelta(-5000)).toBe('-5000');
  });

  it('renders plain digits for an arbitrary mid-game gap', () => {
    expect(soloCopy.paceReadoutDelta(12340)).toBe('+12340');
    expect(soloCopy.paceReadoutDelta(-12340)).toBe('-12340');
  });

  it('keeps the sign on zero', () => {
    expect(soloCopy.paceReadoutDelta(0)).toBe('+0');
  });
});

describe('paceReadoutTarget', () => {
  it('still abbreviates the target score', () => {
    expect(soloCopy.paceReadoutTarget(600000)).toBe('Target 600K');
  });
});

describe('transitionModifierOption', () => {
  it('shows the abbreviated head-start score for an ordinary modifier', () => {
    expect(soloCopy.transitionModifierOption(6)).toBe('600K');
    expect(soloCopy.transitionModifierOption(0)).toBe('0');
  });

  it('names the no-head-start modifier in words, not a score', () => {
    expect(soloCopy.transitionModifierOption(16)).toBe('No head start');
  });
});
