/**
 * Lets Analysis play back any game the same way. Console games are saved as boards, and browser
 * games as button presses.
 */

import {
  boardOnlySnapshot,
  createNesGame,
  type NesGameOptions,
  type NesGameSnapshot,
  nesLevelForLines,
  PAL_FRAME_MS,
} from '@trainer/game';

import { deriveTrueCounters, type ReplayStream } from '../capture/index.js';
import { FRAME_MS } from '../game/draw.js';
import type { ExtractedPlacement } from './extract.js';

export interface ReplaySource {
  /** The maximum frame index; frames run [0, totalFrames] inclusive. */
  readonly totalFrames: number;
  /** The game's placements, one per piece, in play order. */
  readonly placements: ExtractedPlacement[];
  /** The fractional frame position at game-time `gameMs` (0 at gameMs 0). */
  frameAtTime(gameMs: number): number;
  /** The game-time in milliseconds at integer `frame` (0 at frame 0). */
  timeAtFrame(frame: number): number;
  snapshotAtFrame(frame: number): NesGameSnapshot | null;
  /** The frame index where piece `pieceIndex` (0-based) is at spawn. */
  frameForPiece(pieceIndex: number): number;
  pieceAtFrame(frame: number): number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pieceAtFrame(placements: ExtractedPlacement[], frame: number): number {
  let found = 0;
  for (let i = 0; i < placements.length; i++) {
    if (placements[i].frame <= frame) found = i;
    else break;
  }
  return found;
}

function frameForPiece(placements: ExtractedPlacement[], pieceIndex: number): number {
  return placements[clamp(pieceIndex, 0, placements.length - 1)]?.frame ?? 0;
}

export function consoleReplaySource(
  replay: ReplayStream,
  placements: ExtractedPlacement[],
): ReplaySource {
  const frames = replay.frames;
  const last = Math.max(0, frames.length - 1);
  const t0 = frames[0]?.t ?? 0;
  // What's on screen can be stuck at 999,999 or wrapped, so work out the real numbers.
  const counters = deriveTrueCounters(frames, replay.startLevel);
  // Start from the last spot, because frames are usually asked for in order.
  let cursor = 0;

  return {
    totalFrames: last,
    placements,
    timeAtFrame(frame) {
      const f = frames[clamp(Math.round(frame), 0, last)];
      return (f?.t ?? t0) - t0;
    },
    frameAtTime(gameMs) {
      if (frames.length === 0) return 0;
      const target = t0 + gameMs;
      if (target <= frames[0].t) return 0;
      if (target >= frames[last].t) return last;
      let i = cursor;
      while (i > 0 && frames[i].t > target) i--;
      while (i + 1 <= last && frames[i + 1].t <= target) i++;
      cursor = i;
      const span = frames[i + 1].t - frames[i].t;
      return span <= 0 ? i : i + (target - frames[i].t) / span;
    },
    snapshotAtFrame(frame) {
      const at = clamp(Math.round(frame), 0, last);
      const f = frames[at];
      if (!f) return null;
      return boardOnlySnapshot({
        board: f.board,
        nextPiece: f.next,
        score: counters.score[at] ?? 0,
        lines: counters.lines[at] ?? 0,
        level: counters.level[at] ?? nesLevelForLines(replay.startLevel, counters.lines[at] ?? 0),
        frame: at,
      });
    },
    frameForPiece: (i) => frameForPiece(placements, i),
    pieceAtFrame: (frame) => pieceAtFrame(placements, frame),
  };
}

/** Plays the inputs again, so the board has to be worked out each time. */
export function cloneReplaySource(
  options: NesGameOptions,
  inputs: ArrayLike<number>,
  placements: ExtractedPlacement[],
): ReplaySource {
  const total = inputs.length;
  const frameMs = options.region === 'pal' ? PAL_FRAME_MS : FRAME_MS;
  let game = createNesGame(options);
  let at = 0;

  const stateAt = (frame: number): NesGameSnapshot => {
    const target = clamp(Math.round(frame), 0, total);
    if (target < at) {
      game = createNesGame(options);
      at = 0;
    }
    while (at < target) {
      game.advanceFrame(inputs[at] ?? 0);
      at++;
    }
    return game.state();
  };

  return {
    totalFrames: total,
    placements,
    timeAtFrame: (frame) => clamp(Math.round(frame), 0, total) * frameMs,
    frameAtTime: (gameMs) => clamp(gameMs / frameMs, 0, total),
    snapshotAtFrame: (frame) => (frame < 0 || frame > total ? null : stateAt(frame)),
    frameForPiece: (i) => frameForPiece(placements, i),
    pieceAtFrame: (frame) => pieceAtFrame(placements, frame),
  };
}
