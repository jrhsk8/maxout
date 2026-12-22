/** Checks the stored-game to Analysis-target rules directly. */

import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import type { DuelMatchRecord, SoloGameRecord } from '@trainer/data';
import { gzipInputs } from '@trainer/game';

import type { ExtractedPlacement } from '../analysis/index.js';
import { encodeReplayStream, type ReplayFrame, type ReplayStream } from '../capture/index.js';
import { encodeCapturePlacements } from '../capture/placement-extract.fixture.js';
import { encodeCaptureEvents } from '../duel/index.js';
import { duelAnalysisTarget, soloAnalysisTarget } from './analysis-target.js';

function replayStream(): ReplayStream {
  const board = (cells: number[]): Uint8Array => {
    const b = new Uint8Array(200);
    for (const i of cells) b[i] = 1;
    return b;
  };
  const O1 = [180, 181, 190, 191];
  const frame = (t: number, cells: number[], next: ReplayFrame['next']): ReplayFrame => ({
    t,
    board: board(cells),
    next,
    score: 0,
    lines: 0,
    level: 9,
  });
  return {
    v: 3,
    startLevel: 9,
    frames: [
      frame(0, [], 'O'),
      frame(100, [4, 5, 14, 15], 'O'),
      frame(200, O1, 'O'),
      frame(300, [...O1, 4, 5, 14, 15], 'T'),
      frame(400, [...O1, 182, 183, 192, 193], 'L'),
    ],
  };
}

function soloGame(overrides: Partial<SoloGameRecord> = {}): SoloGameRecord {
  return {
    id: 'g1',
    userId: 'u1',
    startLevel: 18,
    score: 123_456,
    lines: 42,
    level: 19,
    seed: 'CAFE01',
    source: 'clone',
    backfilled: false,
    testGame: false,
    gameType: null,
    recording: 'replay',
    playedAt: '2026-07-06T00:00:00Z',
    ...overrides,
  };
}

function placement(index: number): ExtractedPlacement {
  return {
    index,
    boardBefore: new Uint8Array(200),
    piece: 'T',
    nextPiece: 'I',
    level: 18,
    lines: 0,
    score: 0,
    boardAfter: new Uint8Array(200),
    scoreAfter: 0,
    frame: index * 60,
  };
}

async function gzipText(text: string): Promise<string> {
  return gzipInputs(new TextEncoder().encode(text));
}

describe('soloAnalysisTarget', () => {
  it('replays a clone game: seed identity plus the gunzipped log', async () => {
    const log = await gzipInputs(Uint8Array.from([1, 2, 3]));
    const result = await soloAnalysisTarget(async () => log, soloGame());
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.options).toEqual({ seed: 'CAFE01', startLevel: 18 });
    expect(Array.from(result.target.inputs!)).toEqual([1, 2, 3]);
    expect(result.target.label).toContain('Solo · L18');
  });

  it('a typed game parses its stored game_type back into options', async () => {
    const log = await gzipInputs(Uint8Array.from([1, 2, 3]));
    const result = await soloAnalysisTarget(async () => log, soloGame({ gameType: 'floor:4' }));
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.options).toEqual({
      seed: 'CAFE01',
      startLevel: 18,
      gameType: { kind: 'floor', height: 4 },
    });
  });

  it('a malformed stored game_type just replays as ordinary play', async () => {
    const log = await gzipInputs(Uint8Array.from([1, 2, 3]));
    const result = await soloAnalysisTarget(async () => log, soloGame({ gameType: 'garbage:9' }));
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.options).toEqual({ seed: 'CAFE01', startLevel: 18 });
  });

  it('offline-extracts placements from a console replay stream, keeping the raw replay', async () => {
    const log = await gzipText(encodeReplayStream(replayStream()));
    const result = await soloAnalysisTarget(
      async () => log,
      soloGame({ seed: null, startLevel: 9 }),
    );
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.placements!.length).toBeGreaterThan(0);
    expect(result.target.placements![0].piece).toBe('O');
    expect(result.target.replay!.frames.length).toBe(5);
    expect(result.target.startLevel).toBe(9);
    expect(result.target.label).toContain('console');
    expect(result.target.inputs).toBeUndefined();
  });

  it('labels a video-reconstructed game with the video suffix, not console', async () => {
    const log = await gzipText(encodeReplayStream(replayStream()));
    const result = await soloAnalysisTarget(
      async () => log,
      soloGame({ seed: null, source: 'video', startLevel: 9 }),
    );
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.label).toContain('video');
    expect(result.target.label).not.toContain('console');
  });

  it('still decodes the older online-extracted placement record (regression)', async () => {
    const log = await gzipText(encodeCapturePlacements([placement(1), placement(2)]));
    const result = await soloAnalysisTarget(async () => log, soloGame({ seed: null }));
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.placements).toHaveLength(2);
    expect(result.target.replay).toBeUndefined();
    expect(result.target.startLevel).toBe(18);
    expect(result.target.label).toContain('console');
  });

  it('a captured Gym PAL Mode game carries the pal flag, so the Analysis PAL gate fires without options', async () => {
    const log = await gzipText(encodeReplayStream(replayStream()));
    const result = await soloAnalysisTarget(
      async () => log,
      soloGame({ seed: null, startLevel: 9, gameType: 'pal' }),
    );
    if ('note' in result) throw new Error(`expected a target, got note: ${result.note}`);
    expect(result.target.pal).toBe(true);
    expect(result.target.options).toBeUndefined();
    const plain = await soloAnalysisTarget(
      async () => log,
      soloGame({ seed: null, startLevel: 9 }),
    );
    if ('note' in plain) throw new Error(`expected a target, got note: ${plain.note}`);
    expect(plain.target.pal).toBeUndefined();
  });

  it('notes a game with no stored recording', async () => {
    const result = await soloAnalysisTarget(async () => null, soloGame());
    expect(result).toHaveProperty('note');
  });

  it('notes a console game whose placement record is unreadable', async () => {
    const log = await gzipText('not placements json');
    const result = await soloAnalysisTarget(async () => log, soloGame({ seed: null }));
    if (!('note' in result)) throw new Error('expected a note');
    expect(result.note).toContain("recording can't be read");
  });
});

describe('duelAnalysisTarget', () => {
  const record = fromPartial<DuelMatchRecord>({
    match: {
      id: 'm1',
      seed: 'BEEF01',
      startLevel: 18,
      capLevel: 49,
    },
    results: [
      { userId: 'me', source: 'clone', score: 500_000, inputs: 'AAECAw==' },
      { userId: 'them', source: 'capture', score: 400_000, inputs: '' },
    ],
  });

  it('builds a capped replay for a clone side', async () => {
    const target = await duelAnalysisTarget(record, 'me');
    expect(target).not.toBeNull();
    expect(target!.options).toEqual({ seed: 'BEEF01', startLevel: 18, capLevel: 49 });
    expect(target!.label).toContain('Ranked · L18');
  });

  it('a PAL duel replays its clone side under the PAL region', async () => {
    const palRecord = fromPartial<DuelMatchRecord>({
      match: { id: 'm3', seed: 'BEEF01', startLevel: 19, capLevel: 49, region: 'pal' },
      results: [{ userId: 'me', source: 'clone', score: 500_000, inputs: 'AAECAw==' }],
    });
    const target = await duelAnalysisTarget(palRecord, 'me');
    expect(target!.options).toEqual({
      seed: 'BEEF01',
      startLevel: 19,
      capLevel: 49,
      region: 'pal',
    });
  });

  it('returns null for a missing side and a capture side with no embedded replay', async () => {
    expect(await duelAnalysisTarget(record, 'them')).toBeNull();
    expect(await duelAnalysisTarget(record, 'nobody')).toBeNull();
  });

  it('offline-extracts a capture side that carries an embedded replay', async () => {
    const replayGz = await gzipInputs(new TextEncoder().encode(encodeReplayStream(replayStream())));
    const captureRecord = fromPartial<DuelMatchRecord>({
      match: { id: 'm2', seed: 'BEEF01', startLevel: 9, capLevel: 49 },
      results: [
        {
          userId: 'me',
          source: 'capture',
          score: 12345,
          inputs: encodeCaptureEvents([], replayGz),
        },
      ],
    });
    const target = await duelAnalysisTarget(captureRecord, 'me');
    if (!target) throw new Error('expected an analyzable target for the capture side');
    expect(target.placements!.length).toBeGreaterThan(0);
    expect(target.placements![0].piece).toBe('O');
    expect(target.replay!.frames.length).toBe(5);
    expect(target.label).toContain('console');
    expect(target.options).toBeUndefined();
  });
});
