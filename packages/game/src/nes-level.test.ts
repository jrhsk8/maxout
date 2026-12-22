/** Checks nesLevelForLines against the frame engine's own BCD line/level routine. */

import { describe, expect, it } from 'vitest';

import { creditClearedLine, type LineLevelCounters } from './bcd-counters.js';
import { cappedLevel, nesLevelForLines } from './nes-tables.js';

describe('nesLevelForLines vs the frame engine', () => {
  it('agrees with the frame engine for every 0-128 start across 0-1500 lines', () => {
    // 1500 lines stays below the counter's 1600-line read wrap, which is past where the console
    // crashes.
    for (let start = 0; start <= 128; start++) {
      let counters: LineLevelCounters = { linesLow: 0, linesHigh: 0, level: start };
      for (let lines = 0; lines <= 1500; lines++) {
        const closed = nesLevelForLines(start, lines);
        if (closed !== counters.level) {
          expect.fail(
            `start ${start}, lines ${lines}: closed form says ${closed}, engine says ${counters.level}`,
          );
        }
        counters = creditClearedLine(counters);
      }
    }
  });

  it('pins the documented transition landmarks', () => {
    // The 18-start quirk: BCD 130 reads as $013 = 19, so 130 lines, not 190.
    expect(nesLevelForLines(18, 129)).toBe(18);
    expect(nesLevelForLines(18, 130)).toBe(19);
    // A 9-or-below start transitions at 10*(start+1) or 100, whichever holds.
    expect(nesLevelForLines(0, 10)).toBe(1);
    expect(nesLevelForLines(9, 99)).toBe(9);
    expect(nesLevelForLines(9, 100)).toBe(10);
    // 19 start: 140 lines.
    expect(nesLevelForLines(19, 139)).toBe(19);
    expect(nesLevelForLines(19, 140)).toBe(20);
    // Every start from 26 to 31 goes up at 200, because of how the game reads the digits.
    expect(nesLevelForLines(29, 199)).toBe(29);
    expect(nesLevelForLines(29, 200)).toBe(30);
    expect(nesLevelForLines(26, 200)).toBe(27);
    expect(nesLevelForLines(31, 200)).toBe(32);
    expect(nesLevelForLines(32, 200)).toBe(32);
    expect(nesLevelForLines(32, 210)).toBe(33);
  });
});

describe('cappedLevel clamps the level rule to the match cap', () => {
  it('tracks nesLevelForLines below the cap and never exceeds it', () => {
    expect(cappedLevel(18, 0, 49)).toBe(18);
    expect(cappedLevel(18, 130, 49)).toBe(19);
    // At and past the cap: clamped, so a runaway line count still reads 49.
    expect(cappedLevel(18, 100000, 49)).toBe(49);
    expect(cappedLevel(0, 100000, 29)).toBe(29);
  });
});
