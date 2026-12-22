/**
 * Turns what's read from a console into a record of the match that the other player can check.
 */

import { isPiece, type Piece } from '@trainer/core';
import type { DuelFinishReason } from '@trainer/data';
import {
  boardOnlySnapshot,
  cappedLevel,
  FRAME_MS,
  gunzipInputs,
  gymPieceSequence,
  type NesGameSnapshot,
  nesLevelForLines,
  POINTS_TABLE,
} from '@trainer/game';

import {
  decodeReplayStream,
  detectDoubledGravity,
  packBoard,
  type ReplayReading,
  STOCK_PIN,
  SUPER_KILLSCREEN_LEVEL,
  unpackBoard,
  VERIFY_PIECES,
} from '../capture/index.js';

/** In the browser, or on a real console. */
export type DuelSource = 'clone' | 'capture';

export type CaptureDuelReading = Omit<ReplayReading, 'level'>;

export interface CaptureEvent {
  t: number;
  /** 200-bit occupancy, base64-encoded (25 bytes). */
  board: string;
  score: number;
  lines: number;
  /** Last trusted next-piece read; null before the first one. */
  next: Piece | null;
}

export interface CaptureClaim {
  score: number;
  lines: number;
  level: number;
  endReason: DuelFinishReason;
}

export const EVENT_INTERVAL_MS = 250;
/** The checks for the end of a game expect about 15 reads a second. */
export const OCR_READ_INTERVAL_MS = 66;
/** This many filled cells means the topout curtain. Real play gets to about 170. */
const CURTAIN_CELLS = 190;
/** A full top row and nothing moving for this long means the game is over. */
export const FREEZE_TOPOUT_MS = 4_000;
/** It has to stay that way for a few reads before we believe it. */
const STABLE_READS = 3;
/** A new game has at most this many filled cells. */
const FRESH_CELLS = 30;
/** About 2.8 hours. Nobody plays a match that long, so anything bigger is junk. */
const MAX_EVENTS = 40_000;

export interface CaptureRecorder {
  observe(reading: CaptureDuelReading, t: number): void;
  /** True once a fresh game has been seen and events are flowing. */
  started(): boolean;
  /** Events not yet pulled for broadcast (the pull advances the cursor). */
  pullPending(): { start: number; events: CaptureEvent[] } | null;
  /** The full stream so far. */
  events(): readonly CaptureEvent[];
  latest(): CaptureEvent | null;
  live(): CaptureEvent | null;
  /** Non-null once the game ended (curtain / reset / cap). */
  claim(): CaptureClaim | null;
  /** For when a console game is over and we didn't notice. */
  declareOver(t: number): void;
}

export function createCaptureRecorder(options: {
  startLevel: number;
  capLevel: number;
  /** Rejoining a game that's already going, so don't wait for an empty board. */
  resume?: boolean;
}): CaptureRecorder {
  const { startLevel, capLevel } = options;
  const stream: CaptureEvent[] = [];
  let flushed = 0;
  let begun = options.resume ?? false;
  let lastEventT = -Infinity;
  let score = 0;
  let lines = 0;
  // Added on after the score display wraps back to zero.
  let scoreBase = 0;
  let linesBase = 0;
  let rolloverReads = 0;
  // The stock game stops counting at 999,999, so count the points past that ourselves.
  let pinExtra = 0;
  let pinDeficit = 0;
  const totalScore = () => score + pinExtra;
  // The score can only jump when lines clear, so a big jump without lines is a misread.
  let linesAtScoreAccept = 0;
  let scoreAcceptT = -Infinity;
  const scoreGainAllowance = (t: number, linesNow: number) => {
    // The most soft dropping could have added in that time.
    let allowance = 40 + ((t - scoreAcceptT) / 250) * 20;
    // The most those lines could be worth, if they were all tetrises.
    let gain = linesNow - linesAtScoreAccept;
    while (gain > 0) {
      const cleared = Math.min(gain, 4);
      allowance += POINTS_TABLE[cleared] * (nesLevelForLines(startLevel, linesNow) + 1);
      gain -= cleared;
    }
    return allowance;
  };
  let next: Piece | null = null;
  let curtainReads = 0;
  let resetReads = 0;
  let done: CaptureClaim | null = null;
  let liveBoard: string | null = null;
  let liveT = 0;
  // Watch which cells are filled, not their colors. Colors flicker between reads.
  let frozenKey = '';
  let frozenSince: number | null = null;

  function finish(endReason: DuelFinishReason, t: number, board: string | null): void {
    done = {
      score: totalScore(),
      lines,
      level: cappedLevel(startLevel, lines, capLevel),
      endReason,
    };
    // The last entry has to match the score we claim, or the other side won't accept it.
    stream.push({
      t,
      board: board ?? stream[stream.length - 1]?.board ?? packBoard(new Uint8Array(200)),
      score: totalScore(),
      lines,
      next,
    });
  }

  return {
    observe(reading, t) {
      if (done || !reading.readable || !reading.board) return;
      const occupied = reading.board.reduce((sum, cell) => sum + (cell ? 1 : 0), 0);

      // Wait for a new game. Anything before that is a menu or the last game.
      if (!begun) {
        const zeroed = reading.lines === 0 && reading.score === 0;
        if (occupied <= FRESH_CELLS && zeroed) begun = true;
        else return;
      }

      // A number going down means the display wrapped, a new game started, or we misread it.
      const scoreDrop = reading.score !== null && scoreBase + reading.score < score;
      const linesDrop = reading.lines !== null && linesBase + reading.lines < lines;
      if (scoreDrop || linesDrop) {
        const rolloverShaped =
          occupied > FRESH_CELLS &&
          (!scoreDrop || score - (scoreBase + reading.score!) > 900_000) &&
          (!linesDrop || lines - (linesBase + reading.lines!) > 900);
        if (rolloverShaped) {
          resetReads = 0;
          if (++rolloverReads < STABLE_READS) return;
          rolloverReads = 0;
          // The display wraps at 1,000,000, or 1,600,000 in Classic mode.
          if (scoreDrop)
            scoreBase += Math.ceil((score - (scoreBase + reading.score!)) / 100_000) * 100_000;
          if (linesDrop) linesBase += Math.ceil((lines - (linesBase + reading.lines!)) / 100) * 100;
          if (scoreDrop) {
            score = Math.max(score, scoreBase + reading.score!);
            linesAtScoreAccept = lines;
            scoreAcceptT = t;
          }
        } else {
          rolloverReads = 0;
          // A new game has an empty board. If there's still a stack, we misread the number.
          if (occupied <= FRESH_CELLS) {
            if (++resetReads >= STABLE_READS) {
              finish('topout', t, null);
            }
          } else {
            resetReads = 0;
          }
          return;
        }
      } else {
        resetReads = 0;
        rolloverReads = 0;
      }
      // The display is stuck at 999,999, so add up the lines ourselves.
      const readScore = reading.score !== null ? scoreBase + reading.score : null;
      const readLines = reading.lines !== null ? linesBase + reading.lines : null;
      // Going straight to 999,999 from a much lower score is a misread.
      const linesPreview = readLines !== null ? Math.max(lines, readLines) : lines;
      if (
        readScore === STOCK_PIN &&
        (score >= STOCK_PIN || STOCK_PIN - score <= scoreGainAllowance(t, linesPreview))
      ) {
        if (score < STOCK_PIN) pinDeficit = STOCK_PIN - score;
        if (readLines !== null && readLines > lines) {
          // More than 4 lines at once means we missed some reads.
          let jump = readLines - lines;
          while (jump > 0) {
            const cleared = Math.min(jump, 4);
            pinExtra += POINTS_TABLE[cleared] * (nesLevelForLines(startLevel, readLines) + 1);
            jump -= cleared;
          }
          pinExtra -= Math.min(pinExtra, pinDeficit);
          pinDeficit = 0;
        }
      }
      if (reading.next !== null) next = reading.next;
      // Read the lines first, so the score check knows about them.
      if (reading.lines !== null) lines = Math.max(lines, linesBase + reading.lines);
      if (reading.score !== null) {
        const candidate = Math.max(score, scoreBase + reading.score);
        if (candidate - score <= scoreGainAllowance(t, lines)) {
          score = candidate;
          linesAtScoreAccept = lines;
          scoreAcceptT = t;
        }
      }
      liveBoard = packBoard(reading.board);
      liveT = t;

      if (occupied >= CURTAIN_CELLS) {
        if (++curtainReads >= STABLE_READS) {
          finish('topout', t, null);
          return;
        }
      } else {
        curtainReads = 0;
      }

      let occupancyKey = '';
      for (let i = 0; i < 200; i++) occupancyKey += reading.board[i] ? '1' : '0';
      const topRowOccupied = occupancyKey.slice(0, 10).includes('1');
      if (occupancyKey === frozenKey && topRowOccupied) {
        if (frozenSince === null) frozenSince = t;
        else if (t - frozenSince >= FREEZE_TOPOUT_MS) {
          finish('topout', t, packBoard(reading.board));
          return;
        }
      } else {
        frozenSince = null;
      }
      frozenKey = occupancyKey;

      // The match cap ends the game exactly like our engine's capLevel.
      if (nesLevelForLines(startLevel, lines) >= capLevel) {
        finish('capped', t, packBoard(reading.board));
        return;
      }

      if (t - lastEventT >= EVENT_INTERVAL_MS && stream.length < MAX_EVENTS) {
        lastEventT = t;
        stream.push({ t, board: packBoard(reading.board), score: totalScore(), lines, next });
      }
    },
    started: () => begun,
    live() {
      if (done) return stream[stream.length - 1] ?? null;
      if (!begun || liveBoard === null) return null;
      return { t: liveT, board: liveBoard, score: totalScore(), lines, next };
    },
    pullPending() {
      if (flushed >= stream.length) return null;
      const start = flushed;
      const events = stream.slice(flushed);
      flushed = stream.length;
      return { start, events };
    },
    events: () => stream,
    latest: () => stream[stream.length - 1] ?? null,
    claim: () => done,
    declareOver(t) {
      if (done || !begun) return;
      finish('topout', t, null);
    },
  };
}

// --- Wire/record encoding: compact JSON tuples ---

type EventTuple = [t: number, score: number, lines: number, next: string, board: string];

/** Encodes a stream as the duel_results.inputs record (JSON, source='capture'). */
export function encodeCaptureEvents(events: readonly CaptureEvent[], replayGz?: string): string {
  const tuples: EventTuple[] = events.map((e) => [e.t, e.score, e.lines, e.next ?? '', e.board]);
  return JSON.stringify({ v: 1, events: tuples, ...(replayGz ? { replay: replayGz } : {}) });
}

/** The embedded gzipped replay stream in a capture record, or null. */
export function decodeCaptureReplayGz(inputs: string): string | null {
  try {
    const parsed = JSON.parse(inputs) as { replay?: unknown };
    return typeof parsed.replay === 'string' ? parsed.replay : null;
  } catch {
    return null;
  }
}

/** Decodes a capture record's event stream; null when malformed (unverifiable). */
export function decodeCaptureEvents(inputs: string): CaptureEvent[] | null {
  try {
    const parsed = JSON.parse(inputs) as { v?: number; events?: unknown[] };
    if (parsed.v !== 1 || !Array.isArray(parsed.events)) return null;
    if (parsed.events.length > MAX_EVENTS) return null;
    const out: CaptureEvent[] = [];
    for (const raw of parsed.events) {
      if (!Array.isArray(raw) || raw.length !== 5) return null;
      const [t, score, lines, next, board] = raw as EventTuple;
      if (
        typeof t !== 'number' ||
        typeof score !== 'number' ||
        typeof lines !== 'number' ||
        typeof next !== 'string' ||
        typeof board !== 'string' ||
        (next !== '' && !isPiece(next))
      ) {
        return null;
      }
      out.push({ t, score, lines, next: next === '' ? null : (next as Piece), board });
    }
    return out;
  } catch {
    return null;
  }
}

// --- The super-killscreen score cap ---

/** The score at the moment level 39 started, counting the clear that got there. */
export function captureScoreCap(
  events: readonly CaptureEvent[],
  startLevel: number,
): number | null {
  for (const event of events) {
    if (nesLevelForLines(startLevel, event.lines) >= SUPER_KILLSCREEN_LEVEL) return event.score;
  }
  return null;
}

export async function enforcedCaptureScore(
  options: { startLevel: number },
  inputs: string,
): Promise<number | null> {
  const events = decodeCaptureEvents(inputs);
  if (!events || events.length === 0) return null;
  const finalScore = events[events.length - 1].score;
  const cap = captureScoreCap(events, options.startLevel);
  if (cap === null) return finalScore;
  const replayGz = decodeCaptureReplayGz(inputs);
  if (replayGz) {
    try {
      const raw = await gunzipInputs(replayGz);
      const stream = decodeReplayStream(new TextDecoder().decode(raw));
      if (stream && detectDoubledGravity(stream, options.startLevel) === 'doubled') {
        return finalScore;
      }
    } catch {
      // We can't tell if it sped up, so only count points through 38.
    }
  }
  return Math.min(finalScore, cap);
}

// --- Opponent-side verification ---

export async function verifyCaptureStream(
  options: { seed: string; startLevel: number; capLevel: number },
  inputs: string,
  claimed: CaptureClaim,
): Promise<boolean> {
  const events = decodeCaptureEvents(inputs);
  if (!events || events.length === 0) return false;

  let prev: CaptureEvent | null = null;
  for (const event of events) {
    if (prev && (event.t < prev.t || event.score < prev.score || event.lines < prev.lines)) {
      return false;
    }
    prev = event;
  }

  const last = events[events.length - 1];
  if (claimed.score !== (await enforcedCaptureScore(options, inputs))) return false;
  if (last.lines !== claimed.lines) return false;
  if (claimed.level !== cappedLevel(options.startLevel, claimed.lines, options.capLevel)) {
    return false;
  }
  if (claimed.endReason !== 'topout' && claimed.endReason !== 'capped') return false;

  const seen: Piece[] = [];
  for (const event of events) {
    if (event.next !== null && event.next !== seen[seen.length - 1]) seen.push(event.next);
  }
  if (seen.length < VERIFY_PIECES) return false;

  const needed = seen.length + MAX_START_OFFSET + Math.ceil(seen.length / 8) + 8;
  const raw = gymPieceSequence(options.seed, needed * 3 + 32).slice(1);
  const expected: Piece[] = [];
  for (const piece of raw) {
    if (piece !== expected[expected.length - 1]) expected.push(piece);
    if (expected.length >= needed) break;
  }
  return alignsWithSeed(seen, expected);
}

/** A console player who presses Start late begins a few pieces in. */
const MAX_START_OFFSET = 8;

/** Checks the pieces we saw against the seed. A few can be missing. */
function alignsWithSeed(seen: readonly Piece[], expected: readonly Piece[]): boolean {
  const totalGapBudget = Math.max(2, Math.ceil(seen.length / 8));
  for (let start = 0; start <= MAX_START_OFFSET; start++) {
    let at = start;
    let budget = totalGapBudget;
    let ok = true;
    for (const piece of seen) {
      let skipped = 0;
      while (at < expected.length && expected[at] !== piece && skipped < 2 && budget > 0) {
        at++;
        skipped++;
        budget--;
      }
      if (at >= expected.length || expected[at] !== piece) {
        ok = false;
        break;
      }
      at++;
    }
    if (ok) return true;
  }
  return false;
}

// --- Rendering ---

export function captureSnapshot(
  event: CaptureEvent | null,
  options: {
    startLevel: number;
    capLevel: number;
    gameOver?: boolean;
    endReason?: DuelFinishReason | null;
  },
): NesGameSnapshot | null {
  if (!event) return null;
  const board = unpackBoard(event.board);
  return boardOnlySnapshot({
    board,
    nextPiece: event.next ?? 'T',
    score: event.score,
    lines: event.lines,
    level: cappedLevel(options.startLevel, event.lines, options.capLevel),
    frame: Math.round(event.t / FRAME_MS),
    gameOver: options.gameOver ?? false,
    endReason: options.endReason ?? null,
  });
}
