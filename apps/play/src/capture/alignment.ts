/**
 * Notices when the board is being read slightly off to one side, and fixes it during the game.
 */

import { countCenterFillMatches, type FrameLike, type Region } from './ocr.js';

export type GrazedEdge = 'left' | 'right';

export interface GuardReading {
  board: Uint8Array | null;
  lines: number | null;
  level: number;
  t: number;
}

/** The cell has to have been filled this recently before the line cleared. */
const LOOKBACK_MS = 2000;
/** How many times an edge has to be wrong before we look for a better region. */
const CONTRADICTIONS_TO_SEARCH = 2;
const SEARCH_FRAMES = 40;
const NUDGES = [1, 2, 3, 4, 5];
/** A new region has to be clearly better, or a bad read could move it. */
const WIN_FACTOR = 1.15;
const WIN_MARGIN = 5;

export interface AlignmentGuard {
  /** The board region reads should use right now (re-locked once proven). */
  board(): Region;
  /** True once a re-lock has been applied (drives the mirror note). */
  relocked(): boolean;
  /** Feed every digitized frame; the frame is only read during a search. */
  observe(frame: FrameLike, reading: GuardReading): void;
}

export function createAlignmentGuard(initial: Region): AlignmentGuard {
  let region = initial;
  let relocked = false;

  // Recent boards, newest last.
  const history: Array<{ t: number; board: Uint8Array }> = [];
  let lastLines: number | null = null;
  let lastBoard: Uint8Array | null = null;
  const contradictions: Record<GrazedEdge, number> = { left: 0, right: 0 };

  let search: {
    edge: GrazedEdge;
    candidates: Region[];
    scores: number[];
    current: number;
    frames: number;
  } | null = null;

  function edgeCellEverFilled(row: number, col: number, before: number): boolean {
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (before - h.t > LOOKBACK_MS) break;
      if (h.board[row * 10 + col]) return true;
    }
    return false;
  }

  /**
   * A row that cleared was full, so an edge cell we never saw filled means we can't see that
   * column.
   */
  function recordContradictions(pre: Uint8Array, t: number): void {
    const seen: Record<GrazedEdge, boolean> = { left: false, right: false };
    for (let row = 0; row < 20; row++) {
      let filled = 0;
      for (let col = 0; col < 10; col++) if (pre[row * 10 + col]) filled++;
      if (filled !== 9) continue;
      if (!pre[row * 10] && !edgeCellEverFilled(row, 0, t)) seen.left = true;
      if (!pre[row * 10 + 9] && !edgeCellEverFilled(row, 9, t)) seen.right = true;
    }
    // A tetris counts once, not four times.
    for (const edge of ['left', 'right'] as const) {
      if (seen[edge]) contradictions[edge]++;
    }
  }

  function startSearch(edge: GrazedEdge): void {
    const candidates: Region[] = [];
    for (const dx of NUDGES) {
      if (edge === 'left') {
        // It reaches too far left.
        candidates.push({ ...region, x: region.x + dx, w: region.w - dx });
        candidates.push({ ...region, x: region.x + dx });
      } else {
        candidates.push({ ...region, w: region.w - dx });
        candidates.push({ ...region, x: region.x - dx });
      }
    }
    search = { edge, candidates, scores: candidates.map(() => 0), current: 0, frames: 0 };
  }

  function scoreSearch(frame: FrameLike, level: number): void {
    if (!search) return;
    const col = search.edge === 'left' ? 0 : 9;
    search.current += countCenterFillMatches(frame, region, col, level);
    search.candidates.forEach((candidate, i) => {
      search!.scores[i] += countCenterFillMatches(frame, candidate, col, level);
    });
    search.frames++;
    if (search.frames < SEARCH_FRAMES) return;
    let best = 0;
    for (let i = 1; i < search.scores.length; i++) {
      if (search.scores[i] > search.scores[best]) best = i;
    }
    if (search.scores[best] >= search.current * WIN_FACTOR + WIN_MARGIN) {
      region = search.candidates[best];
      relocked = true;
      history.length = 0;
      lastBoard = null;
    }
    contradictions.left = 0;
    contradictions.right = 0;
    search = null;
  }

  return {
    board: () => region,
    relocked: () => relocked,
    observe(frame, reading) {
      if (search) scoreSearch(frame, reading.level);
      if (!reading.board) return;
      if (reading.lines !== null && lastLines !== null && reading.lines > lastLines && lastBoard) {
        recordContradictions(lastBoard, reading.t);
        if (!search) {
          if (contradictions.left >= CONTRADICTIONS_TO_SEARCH) startSearch('left');
          else if (contradictions.right >= CONTRADICTIONS_TO_SEARCH) startSearch('right');
        }
      }
      if (reading.lines !== null) lastLines = reading.lines;
      lastBoard = reading.board;
      history.push({ t: reading.t, board: reading.board });
      while (history.length > 0 && reading.t - history[0].t > LOOKBACK_MS + 500) history.shift();
    },
  };
}
