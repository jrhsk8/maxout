/**
 * Runs StackRabbit in the browser. It's about 6MB, so it only loads when Analysis first needs it.
 */

import type { Piece } from '@trainer/core';

import { analysisCopy } from '../copy/analysis.js';
import { boardCharString, reconstructPlacementBoard } from './top-moves.js';

/** One input-speed grading lens, in the community's terms. */
export interface SpeedLens {
  label: string;
  timeline: string;
}

export const SPEED_LENSES: readonly SpeedLens[] = [
  { label: analysisCopy.lensDasLabel, timeline: 'X.....' },
  { label: analysisCopy.lens12HzLabel, timeline: 'X....' },
  { label: analysisCopy.lens15HzLabel, timeline: 'X...' },
  { label: analysisCopy.lens20HzLabel, timeline: 'X..' },
  { label: analysisCopy.lens30HzLabel, timeline: 'X.' },
];

/** How they play: rolling, tapping or DAS. */
export interface Playstyle {
  id: 'das' | 'tap' | 'roll';
  label: string;
  timeline: string;
}

export const PLAYSTYLES: readonly Playstyle[] = [
  { id: 'das', label: analysisCopy.playstyleDasLabel, timeline: 'X.....' },
  { id: 'tap', label: analysisCopy.playstyleTapLabel, timeline: 'X...' },
  { id: 'roll', label: analysisCopy.playstyleRollLabel, timeline: 'X..' },
];

/** Null for 12Hz and 30Hz, which don't have one. */
export function playstyleForLens(timeline: string): Playstyle | null {
  return PLAYSTYLES.find((p) => p.timeline === timeline) ?? null;
}

/** One analysis position: the board before the piece, and what is known. */
export interface AnalysisQuery {
  /** 200 cells, row by row from the top. 0 is empty. */
  board: ArrayLike<number>;
  currentPiece: Piece;
  nextPiece: Piece | null;
  level: number;
  lines: number;
  timeline: string;
  /** 0 doesn't look ahead. It's much faster on a phone. */
  playoutCount?: number;
}

export interface MoveRating {
  playerValue: number;
  bestValue: number;
  breakdown?: FactorBreakdown;
}

export type FactorBreakdown = Readonly<Record<string, number>>;

/** Parses the engine's `factor=value;factor=value` explanation string. */
export function parseFactorBreakdown(raw: unknown): FactorBreakdown {
  const out: Record<string, number> = {};
  if (typeof raw !== 'string') return out;
  for (const part of raw.split(';')) {
    const [name, value] = part.split('=');
    const n = Number(value);
    if (name && value !== undefined && Number.isFinite(n)) out[name.trim()] = n;
  }
  return out;
}

/** The engine gives this number when you top out whatever you do. */
export const DEAD_SENTINEL = -999999999;

/** They top out with this next piece. */
export function isDoomedRating(rating: MoveRating): boolean {
  return rating.playerValue <= DEAD_SENTINEL && rating.bestValue > DEAD_SENTINEL;
}

export interface RateMoveJson {
  playerMoveNoAdjustment: number;
  bestMoveNoAdjustment: number;
  playerMoveAfterAdjustment?: number;
  bestMoveAfterAdjustment?: number;
  /** The played move's `factor=value;...` explanation, present only when the query asked. */
  playerExplanation?: string;
}

/** Use the value that looks ahead when there is one. */
export function selectRating(json: RateMoveJson): MoveRating {
  const adjusted =
    json.playerMoveAfterAdjustment !== undefined && json.bestMoveAfterAdjustment !== undefined;
  const breakdown =
    json.playerExplanation !== undefined
      ? { breakdown: parseFactorBreakdown(json.playerExplanation) }
      : {};
  if (adjusted) {
    return {
      playerValue: json.playerMoveAfterAdjustment!,
      bestValue: json.bestMoveAfterAdjustment!,
      ...breakdown,
    };
  }
  return {
    playerValue: json.playerMoveNoAdjustment,
    bestValue: json.bestMoveNoAdjustment,
    ...breakdown,
  };
}

/** The engine's own preferred move for a position. */
export interface BestMove {
  /** The board after just this piece. 200 characters. */
  resultingBoard: string | null;
}

const BOARD_ENCODING = 'abcdefghijklmnopqrstuvwxyzABCDEF';

/**
 * The engine's short way of writing a board: empty rows at the top, two letters a row, then how
 * many rows at the bottom are full except the well.
 */
export function decodeCompactBoard(compact: string): string | null {
  const parts = compact.split(',');
  if (parts.length !== 3) return null;
  const top = Number(parts[0]);
  const wellRows = Number(parts[2]);
  const mid = parts[1];
  if (!Number.isInteger(top) || !Number.isInteger(wellRows) || mid.length % 2 !== 0) return null;
  const midRows = mid.length / 2;
  if (top < 0 || wellRows < 0 || top + midRows + wellRows !== 20) return null;
  const rows: number[] = Array<number>(20).fill(0);
  for (let r = 0; r < midRows; r++) {
    const left = BOARD_ENCODING.indexOf(mid[r * 2]);
    const right = BOARD_ENCODING.indexOf(mid[r * 2 + 1]);
    if (left < 0 || right < 0) return null;
    rows[top + r] = (left << 5) | right;
  }
  for (let r = 20 - wellRows; r < 20; r++) rows[r] = 0b1111111110;
  let out = '';
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 10; c++) out += (rows[r] >> (9 - c)) & 1 ? '1' : '0';
  }
  return out;
}

/** [rotation, x - 3, y - the row it starts on] */
export type EnginePlacement = readonly [number, number, number];

/** The engine gives at most 5. */
export interface TopMove {
  firstPlacement: EnginePlacement;
  playoutScore: number;
  breakdown: FactorBreakdown;
}

function isEnginePlacement(v: unknown): v is EnginePlacement {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function parseTopMoveEntry(raw: unknown): TopMove | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const e = raw as Record<string, unknown>;
  if (!isEnginePlacement(e.firstPlacement)) return null;
  if (typeof e.playoutScore !== 'number') return null;
  return {
    firstPlacement: e.firstPlacement,
    playoutScore: e.playoutScore,
    breakdown: parseFactorBreakdown(e.evalExplanation),
  };
}

export function parseTopMoves(body: string): TopMove[] {
  const trimmed = body.trim();
  if (trimmed === '' || trimmed.startsWith('No legal moves')) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(trimmed);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  const out: TopMove[] = [];
  for (const raw of entries) {
    const parsed = parseTopMoveEntry(raw);
    if (parsed) out.push(parsed);
  }
  return out;
}

export type RateRefusal = 'played-move-unreachable' | 'position-over' | 'engine-error';

export function selectBestMove(query: AnalysisQuery, moves: readonly TopMove[]): BestMove {
  const top = moves[0];
  if (!top) return { resultingBoard: null };
  const board = reconstructPlacementBoard(query.board, query.currentPiece, top.firstPlacement);
  return { resultingBoard: board ? boardCharString(board) : null };
}

export class RateRefusedError extends Error {
  constructor(
    readonly refusal: RateRefusal,
    detail: string,
  ) {
    super(`rateMove refused (${refusal}): ${detail}`);
  }
}

export function rateRefusalOf(body: string): RateRefusal {
  if (body.includes('player move not found')) return 'played-move-unreachable';
  if (body.includes('no legal moves')) return 'position-over';
  return 'engine-error';
}

export function parseRateMoveJson(body: string): RateMoveJson {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new RateRefusedError('engine-error', `unparseable rate-move body: ${body.slice(0, 120)}`);
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new RateRefusedError(
      'engine-error',
      `rate-move body is not an object: ${body.slice(0, 120)}`,
    );
  }
  const e = raw as Record<string, unknown>;
  if (typeof e.playerMoveNoAdjustment !== 'number' || typeof e.bestMoveNoAdjustment !== 'number') {
    throw new RateRefusedError(
      'engine-error',
      `rate-move body missing numeric values: ${body.slice(0, 120)}`,
    );
  }
  // It can be missing, but if it's there it has to be a number.
  const player = e.playerMoveAfterAdjustment;
  const best = e.bestMoveAfterAdjustment;
  if (player !== undefined && typeof player !== 'number') {
    throw new RateRefusedError(
      'engine-error',
      `rate-move playerMoveAfterAdjustment not a number: ${body.slice(0, 120)}`,
    );
  }
  if (best !== undefined && typeof best !== 'number') {
    throw new RateRefusedError(
      'engine-error',
      `rate-move bestMoveAfterAdjustment not a number: ${body.slice(0, 120)}`,
    );
  }
  return {
    playerMoveNoAdjustment: e.playerMoveNoAdjustment,
    bestMoveNoAdjustment: e.bestMoveNoAdjustment,
    playerMoveAfterAdjustment: typeof player === 'number' ? player : undefined,
    bestMoveAfterAdjustment: typeof best === 'number' ? best : undefined,
    playerExplanation: typeof e.playerExplanation === 'string' ? e.playerExplanation : undefined,
  };
}

/** The loaded engine: typed wrappers over the WASM module's raw calls. */
export interface AnalysisEngine {
  /** Rate a played placement: the post-move board versus the engine's best. */
  rateMove(
    query: AnalysisQuery,
    boardAfter: ArrayLike<number>,
    options?: { explain?: boolean },
  ): MoveRating;
  /** The engine's preferred move for the position: the top entry of `topMoves`. */
  bestMove(query: AnalysisQuery): BestMove;
  /** The engine's ranked placements for the position, best-first, at most 5. */
  topMoves(query: AnalysisQuery): TopMove[];
}

function boardCells(board: string): Uint8Array {
  const out = new Uint8Array(200);
  for (let i = 0; i < 200; i++) out[i] = board[i] === '1' ? 1 : 0;
  return out;
}

/** A board is worth whatever its best next move is worth. */
export function continuationValue(
  engine: AnalysisEngine,
  board: ArrayLike<number>,
  piece: Piece,
  level: number,
  lines: number,
  timeline: string,
): number | null {
  const query: AnalysisQuery = {
    board,
    currentPiece: piece,
    nextPiece: null,
    level,
    lines,
    timeline,
  };
  const best = engine.bestMove(query);
  if (!best.resultingBoard) return null;
  return engine.rateMove(query, boardCells(best.resultingBoard)).playerValue;
}

interface WasmModule {
  getTopMoves(input: string): string;
  rateMove(input: string): string;
}

const PIECE_INDEX: Record<string, number> = { I: 0, O: 1, L: 2, J: 3, T: 4, S: 5, Z: 6 };

/** Has to match what the engine on this computer gets, or their answers will differ. */
function encode(
  query: AnalysisQuery,
  secondBoard?: ArrayLike<number>,
  distinctPlacements = false,
  explain = false,
): string {
  const boards = secondBoard
    ? `${boardCharString(query.board)}|${boardCharString(secondBoard)}`
    : boardCharString(query.board);
  const next = query.nextPiece ? PIECE_INDEX[query.nextPiece] : -1;
  return (
    `${boards}|${query.level}|${query.lines}|${PIECE_INDEX[query.currentPiece]}|${next}|` +
    `${query.timeline}|${query.playoutCount ?? 0}|2|20|0|0|0|` +
    (distinctPlacements || explain ? `0|-2|${distinctPlacements ? 1 : 0}|` : '') +
    (explain ? '1|' : '')
  );
}

let enginePromise: Promise<AnalysisEngine> | null = null;

/** About 6.5 MB. The browser keeps it after the first time. */
export function loadAnalysisEngine(): Promise<AnalysisEngine> {
  enginePromise ??= (async () => {
    const assetUrl = (file: string) =>
      new URL(`${import.meta.env.BASE_URL}engine/${file}`, window.location.origin).toString();
    const factory = (await import(/* @vite-ignore */ assetUrl('stackrabbit.mjs')))
      .default as (options: {
      locateFile(file: string): string;
      print(text: string): void;
      printErr(text: string): void;
    }) => Promise<WasmModule>;
    const wasm = await factory({
      locateFile: (file) => assetUrl(file),
      // The engine prints a lot while it works.
      print: () => {},
      printErr: () => {},
    });
    // The coach asks about the same board twice in a row, so keep the last answer.
    let lastList: { input: string; moves: TopMove[] } | null = null;
    const wasmEngine: AnalysisEngine = {
      rateMove(query, boardAfter, options): MoveRating {
        const body = wasm
          .rateMove(encode(query, boardAfter, false, options?.explain ?? false))
          .trim();
        if (body.startsWith('Error')) {
          throw new RateRefusedError(rateRefusalOf(body), body.slice(0, 120));
        }
        return selectRating(parseRateMoveJson(body));
      },
      topMoves(query): TopMove[] {
        // Always look ahead. The list is empty otherwise, and it only takes a few milliseconds.
        const input = encode({ ...query, playoutCount: 49 }, undefined, true);
        if (lastList?.input === input) return lastList.moves;
        const body = wasm.getTopMoves(input).trim();
        if (body.startsWith('Error')) throw new Error(`getTopMoves failed: ${body.slice(0, 120)}`);
        const moves = parseTopMoves(body);
        lastList = { input, moves };
        return moves;
      },
      bestMove(query): BestMove {
        return selectBestMove(query, wasmEngine.topMoves(query));
      },
    };
    return wasmEngine;
  })();
  return enginePromise;
}
