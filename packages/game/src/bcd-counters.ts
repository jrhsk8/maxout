/** How the NES counts lines and levels, quirks included. */

export function bcdIncrementLines(
  linesLow: number,
  linesHigh: number,
): { linesLow: number; linesHigh: number; tensRolled: boolean; threshold: number } {
  linesLow++;
  if ((linesLow & 0x0f) >= 0x0a) {
    linesLow += 6;
    if ((linesLow & 0xf0) >= 0xa0) {
      linesLow &= 0x0f;
      linesHigh++;
    }
  }
  const tensRolled = (linesLow & 0x0f) === 0;
  const bcd16 = ((linesHigh & 0xff) << 8) | (linesLow & 0xff);
  const threshold = (bcd16 >> 4) & 0xff;
  return { linesLow, linesHigh, tensRolled, threshold };
}

export function transitionStartLines(startLevel: number): number {
  if (startLevel >= 129) return 0;
  let linesLow = 0;
  let linesHigh = 0;
  for (let count = 1; count <= 3000; count++) {
    const step = bcdIncrementLines(linesLow, linesHigh);
    linesLow = step.linesLow;
    linesHigh = step.linesHigh;
    if (step.tensRolled && startLevel < step.threshold) return count - 10;
  }
  return 0;
}

/**
 * The game keeps lines as two decimal digits in one byte, plus a hundreds byte (updatestats.asm).
 */
export interface LineLevelCounters {
  linesLow: number;
  linesHigh: number;
  level: number;
}

/** Level goes up the way the real game does it, bug included. */
export function creditClearedLine(counters: LineLevelCounters): LineLevelCounters {
  let { linesLow, linesHigh, level } = counters;
  const step = bcdIncrementLines(linesLow, linesHigh);
  linesLow = step.linesLow;
  linesHigh = step.linesHigh;
  // The game reads the line count's digits as hex here, so 130 lines looks like 19. That's why an
  // 18 start goes up at 130.
  if (step.tensRolled && level < step.threshold) level++;
  return { linesLow, linesHigh, level };
}

export function bcdToDecimal(byte: number): number {
  return (byte >> 4) * 10 + (byte & 0x0f);
}

export function linesFromCounters(linesLow: number, linesHigh: number): number {
  return linesHigh * 100 + bcdToDecimal(linesLow);
}

/** Convert a 0-99 decimal value to a packed BCD byte. */
export function decimalToBcd(value: number): number {
  return ((Math.floor(value / 10) % 10) << 4) | (value % 10);
}
