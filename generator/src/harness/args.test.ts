/** Checks parseGeneratorArgs's coercion and default-fallback rules. */

import { describe, expect, it } from 'vitest';

import { parseGeneratorArgs } from './args.js';

describe('parseGeneratorArgs', () => {
  it('coerces a string flag', () => {
    const args = parseGeneratorArgs(['--label', 'tuck'], {
      label: { type: 'string', default: 'none' },
    });
    expect(args.label).toBe('tuck');
  });

  it('coerces a number flag', () => {
    const args = parseGeneratorArgs(['--count', '42'], {
      count: { type: 'number', default: 0 },
    });
    expect(args.count).toBe(42);
  });

  it('coerces a boolean flag', () => {
    const args = parseGeneratorArgs(['--dry-run'], {
      'dry-run': { type: 'boolean', default: false },
    });
    expect(args['dry-run']).toBe(true);
  });

  it('falls back to the default when a flag is omitted', () => {
    const args = parseGeneratorArgs([], {
      count: { type: 'number', default: 20 },
    });
    expect(args.count).toBe(20);
  });

  it('falls back to the default when a number flag fails Number() conversion', () => {
    const args = parseGeneratorArgs(['--count', 'abc'], {
      count: { type: 'number', default: 20 },
    });
    expect(args.count).toBe(20);
  });

  it('defaults an omitted boolean flag to false', () => {
    const args = parseGeneratorArgs([], {
      consensus: { type: 'boolean', default: false },
    });
    expect(args.consensus).toBe(false);
  });

  it('throws on an unrecognized flag', () => {
    expect(() =>
      parseGeneratorArgs(['--bogus', '1'], {
        count: { type: 'number', default: 20 },
      }),
    ).toThrow();
  });
});
