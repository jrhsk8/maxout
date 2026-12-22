/** Checks the deep capture-duel flow. */

import { describe, expect, it } from 'vitest';

import type { DuelRating, NewDuelMatch, NewDuelResult } from '@trainer/data';
import { BUTTON, createNesGame, gzipInputs, type NesGameSnapshot } from '@trainer/game';
import { gymPieceSequence, nesLevelForLines } from '@trainer/game';

import {
  encodeReplayStream,
  packBoard,
  type ReplayFrame,
  SUPER_KILLSCREEN_LEVEL,
  unpackBoard,
} from '../capture/index.js';
import { createDuelTestHub, createFakeDuelDb, flush, inertTimers } from '../test/duel-hub.js';
import {
  type CaptureDuelReading,
  type CaptureEvent,
  createCaptureRecorder,
  decodeCaptureEvents,
  encodeCaptureEvents,
  verifyCaptureStream,
} from './capture-duel.js';
import { createDuelSession, type DuelSession, GO_COUNTDOWN_MS } from './duel-session.js';
import { createSpectateSession } from './spectate-session.js';

// --- In-memory hub + db (mirrors duel-flow.test.ts) ---

const createHub = () => ({ realtime: createDuelTestHub().realtime });
const createFakeDb = createFakeDuelDb;

// --- The console simulator: OCR readings from a real engine game ---

/** What a console's OCR read of an engine snapshot looks like. */
function readingFrom(snapshot: NesGameSnapshot): CaptureDuelReading {
  const occupancy = new Uint8Array(200);
  for (let i = 0; i < 200; i++) occupancy[i] = snapshot.board[i] ? 1 : 0;
  return {
    readable: true,
    board: occupancy,
    next: snapshot.nextPiece,
    score: snapshot.score,
    lines: snapshot.lines,
  };
}

const CURTAIN: CaptureDuelReading = {
  readable: true,
  board: new Uint8Array(200).fill(1),
  next: null,
  score: null,
  lines: null,
};

const FRESH: CaptureDuelReading = {
  readable: true,
  board: new Uint8Array(200),
  next: null,
  score: 0,
  lines: 0,
};

interface Harness {
  clone: DuelSession;
  capture: DuelSession;
  clock: { t: number };
  matches: Map<string, NewDuelMatch>;
  results: Map<string, NewDuelResult & { verifiedOpponent: boolean; ratingAfter: number | null }>;
  ratings: Map<string, DuelRating>;
  realtime: ReturnType<typeof createHub>['realtime'];
  spectateDb: ReturnType<typeof createFakeDb>['spectateDb'];
}

async function matchUp(): Promise<Harness> {
  const { realtime } = createHub();
  const { db, matches, results, ratings, spectateDb } = createFakeDb();
  const clock = { t: 1_000_000 };
  const now = () => clock.t;

  const clone = createDuelSession({
    db,
    realtime,
    userId: 'user-a',
    username: 'user-a',
    uuid: () => 'match-1',
    random: Math.random,
    now,
    timers: inertTimers,
  });
  const capture = createDuelSession({
    db,
    realtime,
    userId: 'user-b',
    username: 'user-b',
    source: 'capture',
    uuid: () => 'match-x',
    random: Math.random,
    now,
    timers: inertTimers,
  });

  await clone.join(18);
  await capture.join(18);
  await flush();

  expect(clone.state().phase).toBe('starting');
  expect(capture.state().phase).toBe('starting');
  expect(clone.state().awaitingReady).toBe(true);
  expect(capture.state().myCapture?.awaitingReady).toBe(true);

  clone.confirmReady();
  await flush();
  // One ready is not enough: no GO instant until the console confirms too.
  expect(clone.state().goAt).toBeNull();

  capture.confirmReady();
  await flush();

  // Both sides hold the same GO instant; play has not begun.
  const goAt = clone.state().goAt;
  expect(goAt).toBe(clock.t + GO_COUNTDOWN_MS);
  expect(capture.state().goAt).toBe(goAt);
  clone.tick(0);
  expect(clone.state().phase).toBe('starting');

  clock.t = goAt! + 20;
  clone.tick(0);
  capture.observe(FRESH);
  expect(clone.state().phase).toBe('playing');
  expect(capture.state().phase).toBe('playing');

  return { clone, capture, clock, matches, results, ratings, realtime, spectateDb };
}

async function playOut(
  h: Harness,
  consoleSeed: string,
  opts: { resetAfterPieces?: number } = {},
): Promise<{ consoleFinalScore: number; consoleScoreAtReset: number }> {
  const console_ = createNesGame({ seed: consoleSeed, startLevel: 18, capLevel: 49 });
  let consoleOver = false;
  let curtainFed = 0;
  let resetFed = 0;
  let consoleScoreAtReset = 0;

  for (let block = 0; block < 3000; block++) {
    const doneA = ['complete', 'error'].includes(h.clone.state().phase);
    const doneB = ['complete', 'error'].includes(h.capture.state().phase);
    if (doneA && doneB) break;

    // ~66ms of wall clock: 4 NTSC frames for the engines, one OCR reading.
    h.clock.t += 66;
    for (let f = 0; f < 4; f++) {
      const t = block * 4 + f;
      h.clone.tick(t % 7 === 0 ? 0 : BUTTON.DOWN);
      if (!consoleOver) {
        console_.advanceFrame(t % 5 === 0 ? 0 : t % 41 === 0 ? BUTTON.A : BUTTON.DOWN);
        if (console_.state().gameOver) consoleOver = true;
      }
    }

    const snapshot = console_.state();
    if (opts.resetAfterPieces && snapshot.spawnCount > opts.resetAfterPieces && resetFed < 6) {
      if (resetFed === 0) consoleScoreAtReset = snapshot.score;
      resetFed++;
      h.capture.observe(FRESH);
    } else if (consoleOver) {
      curtainFed++;
      h.capture.observe(curtainFed < 3 ? readingFrom(snapshot) : CURTAIN);
    } else {
      h.capture.observe(readingFrom(snapshot));
    }
    if (block % 8 === 0) await flush();
  }
  await flush();
  return { consoleFinalScore: console_.state().score, consoleScoreAtReset };
}

describe('capture duel flow (deep, clone vs console over the in-memory hub)', () => {
  it('runs a full ranked match: countdown, event stream, curtain, cross-verify, rating', async () => {
    const h = await matchUp();
    const match = h.matches.get('match-1')!;
    // The persisted match-level source reads 'console'; the per-side session source used for
    // verification/rendering stays 'capture'.
    expect(match.source).toBe('console');

    const { consoleFinalScore } = await playOut(h, match.seed);

    const va = h.clone.state().verdict!;
    const vb = h.capture.state().verdict!;
    expect(va).toBeDefined();
    expect(vb).toBeDefined();
    expect(`a:${va.outcome}/${va.voidReason}`).not.toContain('void');
    expect(`b:${vb.outcome}/${vb.voidReason}`).not.toContain('void');

    // The capture side's claim is the console's real final score.
    expect(vb.myScore).toBe(consoleFinalScore);
    expect(va.opponentScore).toBe(consoleFinalScore);
    expect(vb.opponentScore).toBe(va.myScore);
    const pair = [va.outcome, vb.outcome].sort();
    expect([
      ['loss', 'win'],
      ['draw', 'draw'],
    ]).toContainEqual(pair);

    const ra = h.results.get('match-1:user-a')!;
    const rb = h.results.get('match-1:user-b')!;
    expect(ra.source).toBe('clone');
    expect(rb.source).toBe('capture');
    const events = decodeCaptureEvents(rb.inputs)!;
    expect(events.length).toBeGreaterThan(10);
    expect(events[events.length - 1].score).toBe(consoleFinalScore);
    expect(rb.endReason).toBe('topout');
    expect(rb.level).toBe(Math.min(nesLevelForLines(18, rb.lines), 49));

    expect(ra.verifiedOpponent).toBe(true);
    expect(rb.verifiedOpponent).toBe(true);
    expect(h.ratings.get('user-a')?.games).toBe(1);
    expect(h.ratings.get('user-b')?.games).toBe(1);

    // The clone side saw the console's live board mid-match (streamed events).
    expect(h.clone.state().oppCapture).not.toBeNull();
    expect(unpackBoard(h.clone.state().oppCapture!.board)).toHaveLength(200);
  }, 120_000);

  it('voids on the honest side when the console played a DIFFERENT seed', async () => {
    const h = await matchUp();
    const match = h.matches.get('match-1')!;
    const wrongSeed = match.seed === 'BEEF02' ? 'CAFE01' : 'BEEF02';

    await playOut(h, wrongSeed);

    const va = h.clone.state().verdict!;
    expect(va.outcome).toBe('void');
    expect(va.voidReason).toBe('opponent-unverified');
    expect(va.rating).toBeNull();
    expect(h.ratings.get('user-a')).toBeUndefined();
    expect(h.results.get('match-1:user-a')!.verifiedOpponent).toBe(false);
  }, 120_000);

  it('a console reset ends the game with the pre-reset finals (owner ruling)', async () => {
    const h = await matchUp();
    const match = h.matches.get('match-1')!;

    const { consoleScoreAtReset } = await playOut(h, match.seed, { resetAfterPieces: 12 });

    const vb = h.capture.state().verdict!;
    const rb = h.results.get('match-1:user-b')!;
    expect(rb.endReason).toBe('topout');
    expect(vb.myScore).toBe(consoleScoreAtReset);
    expect(vb.outcome).not.toBe('void');
    expect(h.results.get('match-1:user-a')!.verifiedOpponent).toBe(true);
  }, 120_000);

  it('a spectator sees the capture side paced on its own timeline, not snapped', async () => {
    const h = await matchUp();
    const spectator = createSpectateSession({
      db: h.spectateDb,
      realtime: h.realtime,
      matchId: 'match-1',
      selfId: 'watcher-1',
      now: () => h.clock.t,
    });
    await spectator.start();
    await flush();

    // Four readings that arrive at once, which is what really happens.
    const mkEvent = (t: number, score: number): CaptureEvent => ({
      t,
      board: packBoard(new Uint8Array(200)),
      score,
      lines: 0,
      next: 'T',
    });
    const sender = h.realtime.joinMatch('match-1');
    const t0 = h.clock.t;
    await sender.send({
      kind: 'capture-events',
      from: 'user-b',
      start: 0,
      events: [mkEvent(0, 0), mkEvent(400, 40), mkEvent(800, 80), mkEvent(1200, 120)],
    });
    await flush();

    const captureSide = () => {
      const s = spectator.state();
      return s.a?.userId === 'user-b' ? s.a : s.b;
    };
    expect(captureSide()?.snapshot ?? null).toBeNull();
    h.clock.t = t0 + 400;
    expect(captureSide()!.snapshot!.score).toBe(0);
    h.clock.t = t0 + 1000;
    expect(captureSide()!.snapshot!.score).toBe(40);
    h.clock.t = t0 + 1600;
    expect(captureSide()!.snapshot!.score).toBe(120);
    await spectator.leave();
  });

  it('the self-view board updates at display rate between detector reads', async () => {
    const h = await matchUp();
    h.clock.t += 66;
    h.capture.observe(FRESH);
    const board = new Uint8Array(200);
    board[190] = 1;
    board[199] = 1;
    h.clock.t += 16;
    h.capture.observe({ readable: true, board, next: 'T', score: 0, lines: 0 });
    const shown = h.capture.state().myCapture?.latest;
    expect(shown).not.toBeNull();
    expect(unpackBoard(shown!.board)[190]).toBe(1);
    expect(unpackBoard(shown!.board)[199]).toBe(1);
  });
});

describe('capture-duel pure invariants', () => {
  it('board packing round-trips color groups exactly', () => {
    const cells = new Uint8Array(200);
    for (let i = 0; i < 200; i++) cells[i] = (i * 7) % 4;
    expect([...unpackBoard(packBoard(cells))]).toEqual([...cells]);
  });

  it('still decodes pre-color 25-byte boards as monochrome occupancy', () => {
    // The v1 1-bit format, built by hand: every third cell filled.
    const bytes = new Uint8Array(25);
    for (let i = 0; i < 200; i += 3) bytes[i >> 3] |= 0x80 >> (i & 7);
    const unpacked = unpackBoard(btoa(String.fromCharCode(...bytes)));
    for (let i = 0; i < 200; i++) expect(unpacked[i]).toBe(i % 3 === 0 ? 1 : 0);
  });

  it('NES level progression matches the ROM formula', () => {
    expect(nesLevelForLines(18, 0)).toBe(18);
    expect(nesLevelForLines(18, 129)).toBe(18);
    expect(nesLevelForLines(18, 130)).toBe(19);
    expect(nesLevelForLines(18, 140)).toBe(20);
    expect(nesLevelForLines(0, 9)).toBe(0);
    expect(nesLevelForLines(0, 10)).toBe(1);
    expect(nesLevelForLines(19, 140)).toBe(20);
  });

  it('rejects malformed capture records', () => {
    expect(decodeCaptureEvents('not json')).toBeNull();
    expect(decodeCaptureEvents('{"v":2,"events":[]}')).toBeNull();
    expect(decodeCaptureEvents('{"v":1,"events":[[1,2]]}')).toBeNull();
    expect(decodeCaptureEvents('{"v":1,"events":[],"replay":"gz"}')).toEqual([]);
  });

  it('tolerates an honest mid-start and a rare OCR gap, but never a wrong seed', async () => {
    const options = { seed: 'CAFE01', startLevel: 18, capLevel: 49 };
    const claim = { score: 0, lines: 0, level: 18, endReason: 'topout' as const };
    // The seed's collapsed change-sequence, as an ideal capture would see it.
    const raw = gymPieceSequence('CAFE01', 40).slice(1);
    const collapsed = raw.filter((p, i) => i === 0 || p !== raw[i - 1]);
    const asEvents = (pieces: readonly (typeof raw)[number][]): string =>
      encodeCaptureEvents(
        pieces.map(
          (piece, i): CaptureEvent => ({
            t: i * 400,
            board: packBoard(new Uint8Array(200)),
            score: 0,
            lines: 0,
            next: piece,
          }),
        ),
      );

    expect(await verifyCaptureStream(options, asEvents(collapsed.slice(0, 12)), claim)).toBe(true);
    expect(await verifyCaptureStream(options, asEvents(collapsed.slice(2, 14)), claim)).toBe(true);
    const gappy = [...collapsed.slice(0, 5), ...collapsed.slice(6, 14)];
    expect(await verifyCaptureStream(options, asEvents(gappy), claim)).toBe(true);
    const wrongRaw = gymPieceSequence('BEEF02', 40).slice(1);
    const wrong = wrongRaw.filter((p, i) => i === 0 || p !== wrongRaw[i - 1]);
    expect(await verifyCaptureStream(options, asEvents(wrong.slice(0, 12)), claim)).toBe(false);
  });

  it('a duel crossing 999,999 records and verifies with the true score', async () => {
    const options = { seed: 'CAFE01', startLevel: 19, capLevel: 49 };
    const raw = gymPieceSequence('CAFE01', 40).slice(1);
    const collapsed = raw.filter((p, i) => i === 0 || p !== raw[i - 1]);
    const stack = new Uint8Array(200);
    for (let i = 140; i < 200; i++) stack[i] = 1;

    const recorder = createCaptureRecorder({ ...options, resume: true });
    const scores = [995_000, 997_400, 999_100, 1_000_300, 1_000_900, 1_001_500];
    collapsed.slice(0, 12).forEach((piece, i) => {
      recorder.observe(
        {
          readable: true,
          board: stack,
          next: piece,
          score: scores[Math.min(i, scores.length - 1)],
          lines: 220 + i,
        },
        i * 400,
      );
    });
    recorder.declareOver(12 * 400);

    const claim = recorder.claim()!;
    expect(claim.score).toBe(1_001_500);
    const inputs = encodeCaptureEvents(recorder.events());
    expect(await verifyCaptureStream(options, inputs, claim)).toBe(true);

    // The Classic display wraps at 1.6 million and the game keeps going.
    const wrapped = createCaptureRecorder({ ...options, resume: true });
    const wrapScores = [1_598_800, 1_599_600, 40, 60, 900, 1_800];
    collapsed.slice(0, 12).forEach((piece, i) => {
      wrapped.observe(
        {
          readable: true,
          board: stack,
          next: piece,
          score: wrapScores[Math.min(i, wrapScores.length - 1)],
          lines: 220 + i,
        },
        i * 400,
      );
    });
    wrapped.declareOver(12 * 400);
    const wrapClaim = wrapped.claim()!;
    expect(wrapClaim.score).toBe(1_601_800);
    expect(
      await verifyCaptureStream(options, encodeCaptureEvents(wrapped.events()), wrapClaim),
    ).toBe(true);
  });

  it('caps a console score at the level-38 boundary unless the replay proves doubled gravity (owner ruling 2026-07-22)', async () => {
    const startLevel = 29;
    const options = { seed: 'CAFE01', startLevel, capLevel: 49 };
    const raw = gymPieceSequence('CAFE01', 60).slice(1);
    const collapsed = raw.filter((p, i) => i === 0 || p !== raw[i - 1]);
    const lines39 = (() => {
      for (let l = 0; l < 2000; l++) {
        if (nesLevelForLines(startLevel, l) >= SUPER_KILLSCREEN_LEVEL) return l;
      }
      throw new Error('no level 39 in range');
    })();
    const stack = new Uint8Array(200);
    for (let i = 160; i < 200; i++) stack[i] = 1;
    const events: CaptureEvent[] = collapsed.slice(0, 12).map((piece, i) => ({
      t: i * 400,
      board: packBoard(stack),
      score: 100_000 + i * 10_000,
      lines: i < 6 ? lines39 - 3 : lines39 + (i - 6),
      next: piece,
    }));
    const last = events[events.length - 1];
    const cappedClaim = {
      score: 160_000,
      lines: last.lines,
      level: nesLevelForLines(startLevel, last.lines),
      endReason: 'topout' as const,
    };

    const bare = encodeCaptureEvents(events);
    expect(await verifyCaptureStream(options, bare, cappedClaim)).toBe(true);
    expect(await verifyCaptureStream(options, bare, { ...cappedClaim, score: 210_000 })).toBe(
      false,
    );

    const doubled: ReplayFrame[] = [];
    let t = 0;
    for (let piece = 0; piece < 3; piece++) {
      for (let row = 0; row < 15; row += 8) {
        const board = new Uint8Array(stack);
        board[row * 10 + 4] = 1;
        doubled.push({ t, board, next: 'T', score: null, lines: lines39, level: null });
        t += 66;
      }
      t += 400;
    }
    const replayGz = await gzipInputs(
      new TextEncoder().encode(encodeReplayStream({ v: 4, startLevel, frames: doubled })),
    );
    const withProof = encodeCaptureEvents(events, replayGz);
    expect(await verifyCaptureStream(options, withProof, { ...cappedClaim, score: 210_000 })).toBe(
      true,
    );
    expect(await verifyCaptureStream(options, withProof, cappedClaim)).toBe(false);
  });
});
