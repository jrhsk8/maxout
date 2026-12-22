/**
 * Works out the real score, lines and level when the console can't show them, like past a maxout.
 */

import { nesLevelForLines, POINTS_TABLE } from '@trainer/game';

import { countFilledCells } from './board-codec.js';

/** A frame's nullable counter reads (the replay-stream frame shape suffices). */
export interface CounterFrame {
  board: Uint8Array;
  score: number | null;
  lines: number | null;
  level: number | null;
}

/** The derived per-frame truth, index-aligned with the input frames. */
export interface TrueCounters {
  score: number[];
  lines: number[];
  level: number[];
}

export const LEVEL_STRIP_GLITCH = 30;

/** The stock game stops counting here. */
export const STOCK_PIN = 999_999;

/** If the score drops and there's still a stack, it wrapped. A new game has an empty board. */
const WRAP_MIN_CELLS = 30;

export function carryCounter<F>(frames: readonly F[], pick: (f: F) => number | null): number[] {
  return carryValues(frames.map(pick)).map((v) => v ?? 0);
}

/** Null until we've read a number we trust. */
function carryCounterNullable<F>(
  frames: readonly F[],
  pick: (f: F) => number | null,
): Array<number | null> {
  return carryValues(frames.map(pick));
}

function carryValues(values: ReadonlyArray<number | null>): Array<number | null> {
  const next: Array<number | null> = new Array(values.length).fill(null);
  let ahead: number | null = null;
  for (let i = values.length - 1; i >= 0; i--) {
    next[i] = ahead;
    if (values[i] !== null) ahead = values[i];
  }
  const out: Array<number | null> = [];
  let current: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && (next[i] === null || next[i] === v)) current = v;
    out.push(current);
  }
  return out;
}

/** The most a soft drop could add between two saved boards. */
const FRAME_DRIBBLE = 60;

/** The live reader has the same check. */
function guardScoreJumps(
  frames: readonly CounterFrame[],
  rawScore: number[],
  lines: number[],
  startLevel: number,
): number[] {
  const out: number[] = [];
  let accepted = 0;
  let linesAtAccept = 0;
  for (let i = 0; i < rawScore.length; i++) {
    const candidate = rawScore[i];
    if (i === 0) {
      accepted = candidate;
      linesAtAccept = lines[i];
    } else if (candidate < accepted) {
      // A drop is either the display wrapping or a new game. Anything else is a misread.
      const cells = countFilledCells(frames[i].board);
      const wrapShaped = accepted - candidate > 900_000 && cells > WRAP_MIN_CELLS;
      if (wrapShaped || cells <= WRAP_MIN_CELLS) {
        accepted = candidate;
        linesAtAccept = lines[i];
      }
    } else if (candidate > accepted) {
      let allowance = FRAME_DRIBBLE;
      let gain = lines[i] - linesAtAccept;
      while (gain > 0) {
        const cleared = Math.min(gain, 4);
        allowance += POINTS_TABLE[cleared] * (nesLevelForLines(startLevel, lines[i]) + 1);
        gain -= cleared;
      }
      if (candidate - accepted <= allowance) {
        accepted = candidate;
        linesAtAccept = lines[i];
      }
    }
    out.push(accepted);
  }
  return out;
}

export function deriveTrueCounters(
  frames: readonly CounterFrame[],
  startLevel: number,
): TrueCounters {
  const lines = carryCounter(frames, (f) => f.lines);
  const rawScore = guardScoreJumps(
    frames,
    carryCounter(frames, (f) => f.score),
    lines,
    startLevel,
  );
  const stripLevel = carryCounterNullable(frames, (f) => f.level);

  const score: number[] = [];
  const level: number[] = [];
  let wrapBase = 0;
  let pinExtra = 0;
  let pinDeficit = 0;

  for (let i = 0; i < frames.length; i++) {
    const raw = rawScore[i];
    const prevRaw = i > 0 ? rawScore[i - 1] : 0;

    if (raw < prevRaw) {
      const drop = prevRaw - raw;
      if (drop > 900_000 && countFilledCells(frames[i].board) > WRAP_MIN_CELLS) {
        // The display wrapped, so keep counting.
        wrapBase += Math.ceil(drop / 100_000) * 100_000;
      } else {
        wrapBase = 0;
        pinExtra = 0;
        pinDeficit = 0;
      }
    }

    if (wrapBase === 0 && raw === STOCK_PIN) {
      if (prevRaw < STOCK_PIN) pinDeficit = STOCK_PIN - prevRaw;
      const jump = i > 0 ? lines[i] - lines[i - 1] : 0;
      if (jump > 0) {
        // More than 4 lines at once means we missed some.
        let left = jump;
        while (left > 0) {
          const cleared = Math.min(left, 4);
          pinExtra += POINTS_TABLE[cleared] * (nesLevelForLines(startLevel, lines[i]) + 1);
          left -= cleared;
        }
        pinExtra -= Math.min(pinExtra, pinDeficit);
        pinDeficit = 0;
      }
    }

    score.push(raw + wrapBase + pinExtra);
    const derived = nesLevelForLines(startLevel, lines[i]);
    level.push(derived >= LEVEL_STRIP_GLITCH ? derived : (stripLevel[i] ?? derived));
  }

  return { score, lines, level };
}
