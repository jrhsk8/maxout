/** Checks the captured-game replay codec. */

import { describe, expect, it } from 'vitest';

import { packBoard } from './board-codec.js';
import type { ExecSample } from './gym-display.js';
import {
  decodeReplayStream,
  encodeReplayStream,
  REPLAY_VERSION,
  type ReplayStream,
} from './replay-stream.js';

/** A 200-cell color board with the given cells set to color group `g`. */
function board(cells: number[], g = 1): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = g;
  return b;
}

function sampleStream(): ReplayStream {
  return {
    v: REPLAY_VERSION,
    startLevel: 9,
    frames: [
      { t: 0, board: board([180, 181, 190, 191], 2), next: 'I', score: 0, lines: 0, level: 9 },
      {
        t: 250,
        board: board([180, 181, 190, 191, 178, 188, 198, 199], 3),
        next: 'T',
        score: 40,
        lines: 0,
        level: 9,
      },
      // A frame whose digits went unreadable: counters read null but the board is real.
      {
        t: 500,
        board: board([178, 188, 198, 199], 1),
        next: null,
        score: null,
        lines: 1,
        level: null,
      },
    ],
  };
}

const occ = (b: Uint8Array) => Array.from(b);

describe('replay-stream codec', () => {
  it('round-trips a stream losslessly (boards, next, counters, timestamps)', () => {
    const stream = sampleStream();
    const decoded = decodeReplayStream(encodeReplayStream(stream));
    expect(decoded).not.toBeNull();
    expect(decoded!.v).toBe(REPLAY_VERSION);
    expect(decoded!.startLevel).toBe(9);
    expect(decoded!.frames).toHaveLength(3);
    for (let i = 0; i < stream.frames.length; i++) {
      const a = stream.frames[i];
      const b = decoded!.frames[i];
      expect(b.t).toBe(a.t);
      expect(occ(b.board)).toEqual(occ(a.board));
      expect(b.next).toBe(a.next);
      expect(b.score).toBe(a.score);
      expect(b.lines).toBe(a.lines);
      expect(b.level).toBe(a.level);
    }
  });

  it('preserves the exact color groups so replays render in real piece colors', () => {
    const stream: ReplayStream = {
      v: REPLAY_VERSION,
      startLevel: 18,
      frames: [{ t: 0, board: board([0, 1, 2, 3], 3), next: 'O', score: 0, lines: 0, level: 18 }],
    };
    const decoded = decodeReplayStream(encodeReplayStream(stream))!;
    expect(decoded.frames[0].board[0]).toBe(3);
  });

  it('still opens a stored v3 stream (games recorded before the execution track)', () => {
    const v3 = JSON.stringify({
      v: 3,
      kind: 'capture-replay',
      startLevel: 18,
      frames: [[0, packBoard(board([180, 181])), 'L', 0, 0, 18]],
    });
    const decoded = decodeReplayStream(v3);
    expect(decoded).not.toBeNull();
    expect(decoded!.frames).toHaveLength(1);
    expect(decoded!.frames[0].next).toBe('L');
    expect(decoded!.exec).toBeUndefined();
    expect(decoded!.hzReadRate).toBeUndefined();
  });

  it('rejects malformed, truncated, and unknown-version input with null (never throws)', () => {
    expect(decodeReplayStream('{broken')).toBeNull();
    expect(decodeReplayStream('null')).toBeNull();
    expect(
      decodeReplayStream('{"v":99,"kind":"capture-replay","startLevel":9,"frames":[]}'),
    ).toBeNull();
    // Right version, wrong kind (a capture-analysis record must not decode here).
    expect(decodeReplayStream('{"v":2,"kind":"capture-analysis","placements":[]}')).toBeNull();
    expect(
      decodeReplayStream(
        JSON.stringify({
          v: 3,
          kind: 'capture-replay',
          startLevel: 9,
          frames: [[0, packBoard(new Uint8Array(200))]],
        }),
      ),
    ).toBeNull();
    expect(
      decodeReplayStream(
        JSON.stringify({
          v: 3,
          kind: 'capture-replay',
          startLevel: 9,
          frames: [[0, packBoard(new Uint8Array(200)), 'X', 0, 0, 9]],
        }),
      ),
    ).toBeNull();
  });

  it('decodes an empty stream (a game that produced no distinct boards)', () => {
    const decoded = decodeReplayStream(
      encodeReplayStream({ v: REPLAY_VERSION, startLevel: 18, frames: [] }),
    );
    expect(decoded).not.toBeNull();
    expect(decoded!.frames).toHaveLength(0);
  });
});

describe('replay-stream execution track', () => {
  const samples: ExecSample[] = [
    {
      t: 0,
      left: false,
      right: false,
      down: false,
      a: false,
      b: false,
      hz: null,
      tap: 0,
      dly: null,
    },
    { t: 133, left: true, right: false, down: false, a: false, b: false, hz: 11.5, tap: 1, dly: 2 },
    {
      t: 350,
      left: false,
      right: true,
      down: false,
      a: true,
      b: false,
      hz: 13.02,
      tap: 2,
      dly: -2,
    },
  ];

  it('round-trips the execution track and the hz read rate', () => {
    const stream: ReplayStream = { ...sampleStream(), exec: samples, hzReadRate: 0.87 };
    const decoded = decodeReplayStream(encodeReplayStream(stream));
    expect(decoded).not.toBeNull();
    expect(decoded!.exec).toEqual(samples);
    expect(decoded!.hzReadRate).toBe(0.87);
  });

  it('omits the track entirely for games recorded without readable displays', () => {
    const encoded = encodeReplayStream(sampleStream());
    expect(encoded).not.toContain('exec');
    const decoded = decodeReplayStream(encoded)!;
    expect(decoded.exec).toBeUndefined();
  });

  it('rejects a malformed execution track with null (never throws)', () => {
    const good = JSON.parse(encodeReplayStream({ ...sampleStream(), exec: samples })) as {
      exec: unknown[];
    };
    expect(decodeReplayStream(JSON.stringify({ ...good, exec: 'not-a-list' }))).toBeNull();
    expect(decodeReplayStream(JSON.stringify({ ...good, exec: [[0, 1]] }))).toBeNull();
    expect(
      decodeReplayStream(JSON.stringify({ ...good, exec: [[0, 'held', null, null, null]] })),
    ).toBeNull();
  });
});
