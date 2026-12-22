/**
 * Checks the one-command generation surface: a new run has explicit reproducible inputs, while
 * resume names only the immutable run it continues.
 */
import { describe, expect, it } from 'vitest';

import { GENERATION_FAMILY_NAMES, parseGenerationInvocation } from './generate-puzzles.js';

describe('parseGenerationInvocation', () => {
  it('parses the required single-family start inputs', () => {
    expect(
      parseGenerationInvocation([
        '--family',
        'tspin',
        '--seed',
        '20260808',
        '--candidate-budget',
        '500',
        '--target',
        '20',
        '--engines',
        '6',
      ]),
    ).toEqual({
      command: {
        kind: 'start',
        request: { family: 'tspin', seed: '20260808', candidateBudget: 500, target: 20 },
      },
      engines: 6,
    });
  });

  it('parses resume without accepting a second set of run inputs', () => {
    expect(parseGenerationInvocation(['--resume', 'abc123', '--engines', '3'])).toEqual({
      command: { kind: 'resume', runId: 'abc123' },
      engines: 3,
    });
    expect(() => parseGenerationInvocation(['--resume', 'abc123', '--seed', 'different'])).toThrow(
      'Resume cannot be combined',
    );
  });

  it('accepts every fixed production family through the same start surface', () => {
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
    for (const family of GENERATION_FAMILY_NAMES) {
      expect(
        parseGenerationInvocation(['--family', family, '--seed', 'x', '--candidate-budget', '20'])
          .command,
      ).toEqual({
        kind: 'start',
        request: { family, seed: 'x', candidateBudget: 20 },
      });
    }
  });

  it('rejects an implicit seed, budget, or unknown family', () => {
    expect(() =>
      parseGenerationInvocation(['--family', 'tspin', '--candidate-budget', '20']),
    ).toThrow('--seed is required');
    expect(() => parseGenerationInvocation(['--family', 'tspin', '--seed', 'x'])).toThrow(
      '--candidate-budget is required',
    );
    expect(() =>
      parseGenerationInvocation(['--family', 'unknown', '--seed', 'x', '--candidate-budget', '20']),
    ).toThrow('Unknown puzzle family');
  });
});
