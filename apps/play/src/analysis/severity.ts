/** Turns points lost into clean, minor, mistake or blunder. */

import { analysisCopy } from '../copy/analysis.js';
import { NOTABLE_LOSS, SEVERE_LOSS } from './loss-cutpoints.js';

export type SeverityKey = 'clean' | 'minor' | 'mistake' | 'blunder';

export interface Severity {
  key: SeverityKey;
  label: string;
  tone: string;
}

/** Nothing worth mentioning. */
export const CLEAN_MAX = 0.5;
const MINOR_MAX = NOTABLE_LOSS;
export const BLUNDER_FLOOR = SEVERE_LOSS;

export function severityFor(loss: number): Severity {
  if (loss <= CLEAN_MAX)
    return { key: 'clean', label: analysisCopy.severityCleanLabel, tone: 'var(--good)' };
  if (loss <= MINOR_MAX)
    return { key: 'minor', label: analysisCopy.severityMinorLabel, tone: 'var(--warn)' };
  if (loss < BLUNDER_FLOOR) {
    return { key: 'mistake', label: analysisCopy.severityMistakeLabel, tone: 'var(--bad)' };
  }
  return { key: 'blunder', label: analysisCopy.severityBlunderLabel, tone: 'var(--bad)' };
}

/** 0 to 1. Full is a blunder. */
export function severityMeterFill(loss: number): number {
  return Math.min(Math.max(loss, 0) / BLUNDER_FLOOR, 1);
}
