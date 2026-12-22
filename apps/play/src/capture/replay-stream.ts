/** The saved form of a console game: each board, with when it first showed. */

import { isPiece, type Piece } from '@trainer/core';

import { packBoard, unpackBoard } from './board-codec.js';
import type { ExecSample } from './gym-display.js';

export interface ReplayFrame {
  /** Milliseconds since recording start (the capture clock's monotonic time). */
  t: number;
  /** The 200-cell color board (color group per cell, 0 = empty). */
  board: Uint8Array;
  next: Piece | null;
  /** Score as read here; null when the digit strip was unreadable. */
  score: number | null;
  /** Lines as read here; null when unreadable. */
  lines: number | null;
  /** Level as read here (the console's own level strip); null when unreadable. */
  level: number | null;
}

export interface ReplayStream {
  /** 4 added the Gym displays. 1 and 2 are the old format. */
  v: number;
  /** 18 when the level couldn't be read. */
  startLevel: number;
  frames: ReplayFrame[];
  exec?: ExecSample[];
  /** How often we could read the hz number. The coach uses it to decide how sure to be. */
  hzReadRate?: number;
}

export const REPLAY_VERSION = 4;

/** The oldest replay-stream version the decoder still opens. */
const MIN_REPLAY_VERSION = 3;

const KIND = 'capture-replay';

type FrameTuple = [
  t: number,
  board: string,
  next: string,
  score: number | null,
  lines: number | null,
  level: number | null,
];

/** One stored execution sample: `[t, heldBits, hz, tap, dly]`. */
type ExecTuple = [
  t: number,
  held: number,
  hz: number | null,
  tap: number | null,
  dly: number | null,
];

function packExec(sample: ExecSample): ExecTuple {
  const held =
    (sample.left ? 1 : 0) |
    (sample.right ? 2 : 0) |
    (sample.down ? 4 : 0) |
    (sample.a ? 8 : 0) |
    (sample.b ? 16 : 0);
  return [sample.t, held, sample.hz, sample.tap, sample.dly];
}

function unpackExec(tuple: ExecTuple): ExecSample {
  const [t, held, hz, tap, dly] = tuple;
  return {
    t,
    left: (held & 1) !== 0,
    right: (held & 2) !== 0,
    down: (held & 4) !== 0,
    a: (held & 8) !== 0,
    b: (held & 16) !== 0,
    hz,
    tap,
    dly,
  };
}

export function encodeReplayStream(stream: ReplayStream): string {
  const frames: FrameTuple[] = stream.frames.map((f) => [
    f.t,
    packBoard(Uint8Array.from(f.board)),
    f.next ?? '',
    f.score,
    f.lines,
    f.level,
  ]);
  return JSON.stringify({
    v: REPLAY_VERSION,
    kind: KIND,
    startLevel: stream.startLevel,
    frames,
    ...(stream.exec ? { exec: stream.exec.map(packExec) } : {}),
    ...(stream.hzReadRate !== undefined ? { hzReadRate: stream.hzReadRate } : {}),
  });
}

/** Decodes a stored replay stream; null when malformed or an unknown version/kind. */
export function decodeReplayStream(json: string): ReplayStream | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const rec = parsed as {
    v?: unknown;
    kind?: unknown;
    startLevel?: unknown;
    frames?: unknown;
    exec?: unknown;
    hzReadRate?: unknown;
  };
  if (
    typeof rec.v !== 'number' ||
    rec.v < MIN_REPLAY_VERSION ||
    rec.v > REPLAY_VERSION ||
    rec.kind !== KIND ||
    typeof rec.startLevel !== 'number' ||
    !Array.isArray(rec.frames)
  ) {
    return null;
  }
  const frames: ReplayFrame[] = [];
  for (const raw of rec.frames) {
    if (!Array.isArray(raw) || raw.length !== 6) return null;
    const [t, boardB64, next, score, lines, level] = raw as FrameTuple;
    if (
      typeof t !== 'number' ||
      typeof boardB64 !== 'string' ||
      typeof next !== 'string' ||
      (next !== '' && !isPiece(next)) ||
      !nullableNumber(score) ||
      !nullableNumber(lines) ||
      !nullableNumber(level)
    ) {
      return null;
    }
    let board: Uint8Array;
    try {
      board = unpackBoard(boardB64);
    } catch {
      return null;
    }
    frames.push({
      t,
      board,
      next: next === '' ? null : (next as Piece),
      score: score ?? null,
      lines: lines ?? null,
      level: level ?? null,
    });
  }
  let exec: ExecSample[] | undefined;
  if (rec.exec !== undefined) {
    if (!Array.isArray(rec.exec)) return null;
    exec = [];
    for (const raw of rec.exec) {
      if (!Array.isArray(raw) || raw.length !== 5) return null;
      const [t, held, hz, tap, dly] = raw as ExecTuple;
      if (
        typeof t !== 'number' ||
        typeof held !== 'number' ||
        !nullableNumber(hz) ||
        !nullableNumber(tap) ||
        !nullableNumber(dly)
      ) {
        return null;
      }
      exec.push(unpackExec([t, held, hz, tap, dly]));
    }
  }
  const hzReadRate = typeof rec.hzReadRate === 'number' ? rec.hzReadRate : undefined;
  return {
    v: rec.v,
    startLevel: rec.startLevel,
    frames,
    ...(exec ? { exec } : {}),
    ...(hzReadRate !== undefined ? { hzReadRate } : {}),
  };
}

function nullableNumber(v: unknown): v is number | null {
  return v === null || typeof v === 'number';
}
