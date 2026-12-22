/** Checks the three-way console-recording classification. */
import { describe, expect, it } from 'vitest';

import type { ReplayFrame, ReplayStream } from '../capture/index.js';
import { classifyConsoleRecording } from './console-recording.js';

/** A 200-cell occupancy board with the given cells filled. */
function boardWith(cells: number[]): Uint8Array {
  const b = new Uint8Array(200);
  for (const i of cells) b[i] = 1;
  return b;
}

function streamOf(entries: Array<[number[], string | null, number]>): ReplayStream {
  const frames: ReplayFrame[] = entries.map(([cells, next, lines], k) => ({
    t: k * 100,
    board: boardWith(cells),
    next: next as ReplayFrame['next'],
    score: 0,
    lines,
    level: 18,
  }));
  return { v: 3, startLevel: 18, frames };
}

describe('classifyConsoleRecording', () => {
  it('stamps a stream with a real recoverable placement as a replay', () => {
    const O_TOP = [4, 5, 14, 15];
    const O_FLOOR = [184, 185, 194, 195];
    const T_TOP = [3, 4, 5, 14];
    const stream = streamOf([
      [[], 'O', 0],
      [O_TOP, 'O', 0],
      [O_FLOOR, 'O', 0],
      [[...O_FLOOR, ...T_TOP], 'T', 0],
    ]);
    expect(classifyConsoleRecording(stream)).toEqual({ recording: 'replay' });
  });

  it('stamps a stream with frames but no recoverable placement as a stub', () => {
    const stream = streamOf([[[], null, 0]]);
    expect(classifyConsoleRecording(stream)).toEqual({ recording: 'stub' });
  });

  it('leaves a stream with no captured frames unstamped', () => {
    const stream = streamOf([]);
    expect(classifyConsoleRecording(stream)).toEqual({});
  });
});
