/** Plays a game from button presses, and catches up when it falls behind. */

import type { NesGame } from '@trainer/game';

export interface PlaybackPolicy {
  catchupBacklog: number;
  /** Frames applied per tick while catching up (1/tick at parity). */
  catchupSteps: number;
}

/** The live opponent view: near-live, never running ahead, with gentle catch-up. */
export const LIVE_OPPONENT_POLICY: PlaybackPolicy = { catchupBacklog: 120, catchupSteps: 2 };

export const SPECTATE_POLICY: PlaybackPolicy = { catchupBacklog: 240, catchupSteps: 240 };

/** We have the bot's whole game already, so never speed it up. */
export const BOT_OPPONENT_POLICY: PlaybackPolicy = {
  catchupBacklog: Number.POSITIVE_INFINITY,
  catchupSteps: 1,
};

/** A growable controller-byte buffer driving one NesGame, at the caller's chosen pace. */
export interface InputPlayback {
  readonly length: number;
  readonly applied: number;
  appendChunk(start: number, bytes: ArrayLike<number>): boolean;
  /** Adopt a full log when it extends the buffer (a 'sync' rebroadcast). */
  adoptIfLonger(log: ArrayLike<number>): void;
  /** Adopt a full log unconditionally (the authoritative 'finished' log). */
  adopt(log: ArrayLike<number>): void;
  /** One display tick: 1 frame at parity, `catchupSteps` beyond the backlog. */
  tick(game: NesGame, onFrame?: (game: NesGame) => void): void;
  advanceTo(game: NesGame, frame: number, onFrame?: (game: NesGame) => void): void;
  caughtUp(): boolean;
}

/** Builds an `InputPlayback` that catches up per the given `PlaybackPolicy`. */
export function createInputPlayback(policy: PlaybackPolicy): InputPlayback {
  let buffer: number[] = [];
  let applied = 0;

  const apply = (game: NesGame, upTo: number, onFrame?: (game: NesGame) => void): void => {
    while (applied < Math.min(upTo, buffer.length)) {
      game.advanceFrame(buffer[applied++]);
      onFrame?.(game);
    }
  };

  return {
    get length() {
      return buffer.length;
    },
    get applied() {
      return applied;
    },
    appendChunk(start, bytes) {
      if (start !== buffer.length) return false;
      for (let i = 0; i < bytes.length; i++) buffer.push(bytes[i]);
      return true;
    },
    adoptIfLonger(log) {
      if (log.length > buffer.length) buffer = Array.from(log);
    },
    adopt(log) {
      buffer = Array.from(log);
    },
    tick(game, onFrame) {
      const backlog = buffer.length - applied;
      const steps = backlog > policy.catchupBacklog ? policy.catchupSteps : 1;
      apply(game, applied + steps, onFrame);
    },
    advanceTo(game, frame, onFrame) {
      apply(game, frame, onFrame);
    },
    caughtUp() {
      return applied >= buffer.length;
    },
  };
}
