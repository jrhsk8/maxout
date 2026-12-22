/** Records a console game as it's played. */

import type { Piece } from '@trainer/core';

import { packBoard } from './board-codec.js';
import { createStabilityCounter } from './debounce.js';
import type { ReplayFrame, ReplayStream } from './replay-stream.js';
import { REPLAY_VERSION } from './replay-stream.js';

export interface ReplayReading {
  /** Unclear frames are skipped. */
  readable: boolean;
  /** 200-cell color board (color group per cell), or null when unreadable. */
  board: Uint8Array | null;
  next: Piece | null;
  score: number | null;
  lines: number | null;
  level: number | null;
}

/** Consecutive identical next reads before the value is trusted (mirrors the extractor). */
const NEXT_STABLE_READS = 3;

/** Accumulates the deduped replay stream from a captured game's live readings. */
export interface ReplayRecorder {
  observe(reading: ReplayReading, t: number): void;
  /** Distinct board frames recorded so far. */
  frameCount(): number;
  /** The replay stream so far (live; encode it at game end). */
  stream(): ReplayStream;
}

export function createReplayRecorder(options: { startLevel: number }): ReplayRecorder {
  const frames: ReplayFrame[] = [];
  let lastBoardKey = '';
  // Wait until it's been the same a few times in a row.
  const nextCounter = createStabilityCounter<Piece>(NEXT_STABLE_READS);

  return {
    observe(reading, t) {
      if (reading.next !== null) nextCounter.observe(reading.next);
      if (!reading.readable || !reading.board) return;
      const key = packBoard(reading.board);
      // Only save when the board changes.
      if (key === lastBoardKey) return;
      lastBoardKey = key;
      frames.push({
        t,
        board: Uint8Array.from(reading.board),
        next: nextCounter.stable(),
        score: reading.score,
        lines: reading.lines,
        level: reading.level,
      });
    },
    frameCount: () => frames.length,
    stream: () => ({ v: REPLAY_VERSION, startLevel: options.startLevel, frames }),
  };
}
