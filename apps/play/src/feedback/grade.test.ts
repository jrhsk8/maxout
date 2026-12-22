/** Checks the 12-band letter grade thresholds and score formatting. */

import { describe, expect, it } from 'vitest';

import { CORRECT_SCORE_THRESHOLD } from '@trainer/core';

import { formatScore, letterGrade } from './grade.js';

describe('letterGrade', () => {
  it('maps the half-open bands, A+ coinciding with the 97 win line', () => {
    expect(letterGrade(100)).toBe('A+');
    expect(letterGrade(97)).toBe('A+');
    expect(letterGrade(96.9)).toBe('A');
    expect(letterGrade(93)).toBe('A');
    expect(letterGrade(92.9)).toBe('A-');
    expect(letterGrade(90)).toBe('A-');
    expect(letterGrade(87)).toBe('B+');
    expect(letterGrade(83)).toBe('B');
    expect(letterGrade(80)).toBe('B-');
    expect(letterGrade(77)).toBe('C+');
    expect(letterGrade(73)).toBe('C');
    expect(letterGrade(70)).toBe('C-');
    expect(letterGrade(60)).toBe('D');
    expect(letterGrade(59.9)).toBe('F');
    expect(letterGrade(0)).toBe('F');
  });

  it('grades an unranked (null) score F', () => {
    expect(letterGrade(null)).toBe('F');
  });
});

describe('A+ band', () => {
  it('starts exactly at the core win line', () => {
    expect(letterGrade(CORRECT_SCORE_THRESHOLD)).toBe('A+');
    expect(letterGrade(CORRECT_SCORE_THRESHOLD - 0.1)).not.toBe('A+');
  });
});

describe('formatScore', () => {
  it('shows the letter then the score to one decimal', () => {
    expect(formatScore(97.6)).toBe('A+ 97.6');
    expect(formatScore(100)).toBe('A+ 100.0');
    expect(formatScore(80)).toBe('B- 80.0');
    expect(formatScore(75.25)).toBe('C 75.3');
  });
});
