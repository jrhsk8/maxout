/**
 * Checks the severity banding: the calibrated cut-points that turn an engine loss into CLEAN /
 * MINOR / MISTAKE / BLUNDER, and the meter fill that grows toward the blunder threshold.
 */

import { describe, expect, it } from 'vitest';

import { BLUNDER_FLOOR, CLEAN_MAX, severityFor, severityMeterFill } from './severity.js';

describe('severityFor', () => {
  it('reads an approved move as CLEAN', () => {
    expect(severityFor(0).key).toBe('clean');
    expect(severityFor(CLEAN_MAX).key).toBe('clean');
    expect(severityFor(-3).key).toBe('clean');
  });

  it('bands losses just past each cut-point', () => {
    expect(severityFor(CLEAN_MAX + 0.01).key).toBe('minor');
    expect(severityFor(100).key).toBe('minor');
    expect(severityFor(100.01).key).toBe('mistake');
    expect(severityFor(BLUNDER_FLOOR - 0.01).key).toBe('mistake');
    expect(severityFor(BLUNDER_FLOOR).key).toBe('blunder');
    expect(severityFor(900).key).toBe('blunder');
  });

  it('tones clean green and a blunder red', () => {
    expect(severityFor(0).tone).toBe('var(--good)');
    expect(severityFor(50).tone).toBe('var(--warn)');
    expect(severityFor(500).tone).toBe('var(--bad)');
  });
});

describe('severityMeterFill', () => {
  it('grows to full at the blunder threshold and clamps', () => {
    expect(severityMeterFill(0)).toBe(0);
    expect(severityMeterFill(-5)).toBe(0);
    expect(severityMeterFill(BLUNDER_FLOOR / 2)).toBeCloseTo(0.5, 6);
    expect(severityMeterFill(BLUNDER_FLOOR)).toBe(1);
    expect(severityMeterFill(BLUNDER_FLOOR * 3)).toBe(1);
  });
});
