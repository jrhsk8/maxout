/** The rules for best of 3, 5 and 7. */

import type { DuelFormat, DuelFormatChoice } from './types.js';

const TARGET_WINS: Record<DuelFormat, number> = { bo1: 1, bo3: 2, bo5: 3, bo7: 4 };

export function setTargetWins(format: DuelFormat): number {
  return TARGET_WINS[format];
}

export function isDuelFormat(raw: unknown): raw is DuelFormat {
  return typeof raw === 'string' && raw in TARGET_WINS;
}

/** Anything we don't know is a single game. */
export function parseDuelFormat(raw: unknown): DuelFormat {
  return isDuelFormat(raw) ? raw : 'bo1';
}

export function multiGameSet(format: DuelFormat): boolean {
  return setTargetWins(format) > 1;
}

/** A draw gives nobody a point, and they play again. */
export function setWinsAfterGame(
  wins: { aWins: number; bWins: number },
  winner: 'a' | 'b' | null,
): { aWins: number; bWins: number } {
  return {
    aWins: wins.aWins + (winner === 'a' ? 1 : 0),
    bWins: wins.bWins + (winner === 'b' ? 1 : 0),
  };
}

export function formatsCompatible(a: DuelFormatChoice, b: DuelFormatChoice): boolean {
  if (a === 'any' || b === 'any') return true;
  return a === b;
}

/** If both picked "any", it's a single game. */
export function agreedFormat(a: DuelFormatChoice, b: DuelFormatChoice): DuelFormat {
  if (a !== 'any') return a;
  if (b !== 'any') return b;
  return 'bo1';
}

export function setDecidedSide(format: DuelFormat, aWins: number, bWins: number): 'a' | 'b' | null {
  const target = setTargetWins(format);
  if (aWins >= target) return 'a';
  if (bWins >= target) return 'b';
  return null;
}
