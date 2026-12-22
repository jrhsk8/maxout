/** Talks to StackRabbit on this computer. The site never uses this. */

import { decodeBoard, encodeBoard, type Grid, type Piece } from '@trainer/core';

/** StackRabbit's spawn column (`INITIAL_X`): reported x-offsets are relative to it. */
export const SPAWN_COLUMN = 3;

export const DEFAULT_BASE_URL = 'http://127.0.0.1:3000';

export const STACKRABBIT_OPERATIONS = [
  'ping',
  'get-move-cpp',
  'get-move-cpp response',
  'engine-movelist-cpp',
  'engine-movelist-cpp response',
  'rate-move-cpp',
  'rate-move-cpp response',
  'selected-move rating',
] as const;

export type StackRabbitOperation = (typeof STACKRABBIT_OPERATIONS)[number];

export type StackRabbitFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

/** The engine says the piece can't get there. */
export class StackRabbitRefusalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StackRabbitRefusalError';
  }
}

/** Something went wrong, but trying again might work. */
export class StackRabbitTransientError extends Error {
  readonly retryable = true;

  constructor(
    readonly operation: StackRabbitOperation,
    message: string,
    options?: ErrorOptions,
  ) {
    super(`StackRabbit ${operation} failed: ${message}`, options);
    this.name = 'StackRabbitTransientError';
  }
}

export function isStackRabbitTransientError(error: unknown): error is StackRabbitTransientError {
  return error instanceof StackRabbitTransientError;
}

function transientError(
  operation: StackRabbitOperation,
  error: unknown,
): StackRabbitTransientError {
  if (isStackRabbitTransientError(error)) return error;
  return new StackRabbitTransientError(
    operation,
    error instanceof Error ? error.message : String(error),
    { cause: error },
  );
}

export interface MoveQuery {
  board: Grid;
  currentPiece: Piece;
  /** The piece visible after the current one, or `null` for no-lookahead. */
  nextPiece: Piece | null;
  /** NES level (>= 18; StackRabbit supports 18/19/29 starts). */
  level: number;
  /** Lines cleared so far in the game. */
  lines: number;
  /** 'X.....' is DAS and 'X.' is 30Hz. */
  inputFrameTimeline: string;
  tetrisGreed?: number;
  /** DAS-safety percent multiplier for queries on the patched local engine build. */
  dasSafety?: number;
  /** Moves the well. Needs our patched engine. */
  wellColumn?: number;
}

/** A placement the engine returned, in StackRabbit's native coordinates. */
export interface EngineMove {
  /** Rotation index (StackRabbit's numbering). */
  rotation: number;
  x: number;
  y: number;
  /** The board after the current piece locks and any full rows clear. */
  board: Grid;
  totalValue: number;
}

export interface ScoredMove {
  /** Rotation index (StackRabbit's numbering). */
  rotation: number;
  x: number;
  y: number;
  totalValue: number;
}

/** The valuations from scoring a specific placement against the engine's best. */
export interface RateMoveResult {
  playerValue: number;
  /** Value of the engine's best move from the same position. */
  bestValue: number;
}

/** Per-call overrides for `StackRabbitClient.rateMove`. */
export interface RateMoveOptions {
  /** Playout count for this rating (`> 0` enables the deeper search). */
  playoutCount?: number;
  /** Playout length for this rating (only meaningful when `playoutCount > 0`). */
  playoutLength?: number;
}

export interface StackRabbitClientOptions {
  /** Base URL of the engine; defaults to `DEFAULT_BASE_URL`. */
  baseUrl?: string;
  /** Injectable HTTP capability; defaults to the global `fetch`. */
  fetch?: StackRabbitFetch;
  playoutCount?: number;
  /** Playout length for value queries (only used when `playoutCount > 0`). */
  playoutLength?: number;
  /** The list is empty without this. */
  topMovesPlayoutCount?: number;
  topMovesPlayoutLength?: number;
  /** Higher plays better and takes longer. The engine uses 20. */
  pruningBreadth?: number;
  /** Milliseconds a single request may run before it counts as a hang. */
  requestTimeoutMs?: number;
}

export interface ParsedMove {
  rotation: number;
  x: number;
  y: number;
  board: Grid;
}

export function parseMoveResponse(body: string): ParsedMove | null {
  const trimmed = body.trim();
  if (trimmed.startsWith('No legal moves')) return null;
  if (trimmed === '') throw new Error('unexpected empty get-move response');

  const parts = trimmed.split('|');
  if (parts.length < 3) {
    throw new Error(`unexpected get-move response: ${trimmed.slice(0, 80)}`);
  }
  const placement = parts[0].split(',');
  if (placement.length !== 3) {
    throw new Error(`unexpected placement field: ${parts[0]}`);
  }
  const [rotation, x, y] = placement.map((n) => Number.parseInt(n, 10));
  if ([rotation, x, y].some(Number.isNaN)) {
    throw new Error(`non-numeric placement: ${parts[0]}`);
  }
  // The second part is the inputs and the third is the board.
  return { rotation, x, y, board: decodeBoard(parts[2]) };
}

/** The JSON shape StackRabbit's `rate-move-cpp` returns. */
interface RateMoveJson {
  playerMoveNoAdjustment: number;
  bestMoveNoAdjustment: number;
  playerMoveAfterAdjustment?: number;
  bestMoveAfterAdjustment?: number;
}

function parseRateMoveJson(body: string): RateMoveJson {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error(`rate-move body is not JSON: ${body.slice(0, 80)}`);
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`rate-move body is not an object: ${body.slice(0, 80)}`);
  }
  const e = raw as Record<string, unknown>;
  if (
    typeof e.playerMoveNoAdjustment !== 'number' ||
    !Number.isFinite(e.playerMoveNoAdjustment) ||
    typeof e.bestMoveNoAdjustment !== 'number' ||
    !Number.isFinite(e.bestMoveNoAdjustment)
  ) {
    throw new Error(`rate-move body missing numeric values: ${body.slice(0, 80)}`);
  }
  const player = e.playerMoveAfterAdjustment;
  const best = e.bestMoveAfterAdjustment;
  if (player !== undefined && (typeof player !== 'number' || !Number.isFinite(player))) {
    throw new Error(`rate-move playerMoveAfterAdjustment not a number: ${body.slice(0, 80)}`);
  }
  if (best !== undefined && (typeof best !== 'number' || !Number.isFinite(best))) {
    throw new Error(`rate-move bestMoveAfterAdjustment not a number: ${body.slice(0, 80)}`);
  }
  return {
    playerMoveNoAdjustment: e.playerMoveNoAdjustment,
    bestMoveNoAdjustment: e.bestMoveNoAdjustment,
    playerMoveAfterAdjustment:
      typeof player === 'number' && Number.isFinite(player) ? player : undefined,
    bestMoveAfterAdjustment: typeof best === 'number' && Number.isFinite(best) ? best : undefined,
  };
}

/** With a next piece, use the numbers that look ahead. */
export function parseRateResponse(body: string): RateMoveResult {
  const trimmed = body.trim();
  if (trimmed.startsWith('Error')) {
    const message = `rate-move failed: ${trimmed}`;
    if (trimmed.includes('player move not found')) throw new StackRabbitRefusalError(message);
    throw new Error(message);
  }
  const json = parseRateMoveJson(trimmed);
  const hasAdjustment =
    json.playerMoveAfterAdjustment !== undefined && json.bestMoveAfterAdjustment !== undefined;
  return {
    playerValue: hasAdjustment ? json.playerMoveAfterAdjustment! : json.playerMoveNoAdjustment,
    bestValue: hasAdjustment ? json.bestMoveAfterAdjustment! : json.bestMoveNoAdjustment,
  };
}

interface TopMoveJson {
  firstPlacement: [number, number, number];
  playoutScore: number;
}

function parseTopMoveEntry(raw: unknown, index: number): TopMoveJson {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`engine-movelist entry ${index} is not an object`);
  }
  const e = raw as Record<string, unknown>;
  const placement = e.firstPlacement;
  if (
    !Array.isArray(placement) ||
    placement.length !== 3 ||
    placement.some((n) => typeof n !== 'number')
  ) {
    throw new Error(`engine-movelist entry ${index} has a malformed firstPlacement`);
  }
  if (typeof e.playoutScore !== 'number') {
    throw new Error(`engine-movelist entry ${index} has a non-numeric playoutScore`);
  }
  return { firstPlacement: placement as [number, number, number], playoutScore: e.playoutScore };
}

/** Best first. Empty when there are no legal moves. */
export function parseTopMovesResponse(body: string): ScoredMove[] {
  const trimmed = body.trim();
  if (trimmed.startsWith('No legal moves')) return [];
  if (trimmed === '') throw new Error('unexpected empty engine-movelist response');
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    throw new Error(`engine-movelist body is not JSON: ${trimmed.slice(0, 80)}`);
  }
  if (!Array.isArray(raw)) {
    throw new Error(`engine-movelist body is not an array: ${trimmed.slice(0, 80)}`);
  }
  const parsed = raw.map((entry, i) => parseTopMoveEntry(entry, i));
  return parsed
    .map((move) => ({
      rotation: move.firstPlacement[0],
      x: move.firstPlacement[1],
      y: move.firstPlacement[2],
      totalValue: move.playoutScore,
    }))
    .sort((a, b) => b.totalValue - a.totalValue);
}

function buildQuery(
  query: MoveQuery,
  playoutCount: number,
  playoutLength: number,
  secondBoard?: Grid,
  pruningBreadth?: number,
): string {
  const params = new URLSearchParams({
    board: encodeBoard(query.board),
    currentPiece: query.currentPiece,
    level: String(query.level),
    lines: String(query.lines),
    inputFrameTimeline: query.inputFrameTimeline,
    playoutCount: String(playoutCount),
    playoutLength: String(playoutLength),
  });
  if (pruningBreadth !== undefined) params.set('pruningBreadth', String(pruningBreadth));
  if (query.tetrisGreed) params.set('tetrisGreed', String(query.tetrisGreed));
  if (query.dasSafety) params.set('dasSafety', String(query.dasSafety));
  if (query.wellColumn !== undefined) params.set('wellColumn', String(query.wellColumn));
  if (query.nextPiece) params.set('nextPiece', query.nextPiece);
  if (secondBoard) params.set('secondBoard', encodeBoard(secondBoard));
  return params.toString();
}

/** Typed client over the local StackRabbit server, for offline use only. */
export class StackRabbitClient {
  /** Public so derived clients can target the same server. */
  readonly baseUrl: string;
  private readonly fetchImpl: StackRabbitFetch;
  private readonly playoutCount: number;
  private readonly playoutLength: number;
  private readonly topMovesPlayoutCount: number;
  private readonly topMovesPlayoutLength: number;
  private readonly pruningBreadth: number | undefined;
  private readonly requestTimeoutMs: number;

  constructor(options: StackRabbitClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.playoutCount = options.playoutCount ?? 0;
    this.playoutLength = options.playoutLength ?? 2;
    this.topMovesPlayoutCount = options.topMovesPlayoutCount ?? 30;
    this.topMovesPlayoutLength = options.topMovesPlayoutLength ?? 2;
    this.pruningBreadth = options.pruningBreadth;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 60_000;
  }

  private async get(
    operation: StackRabbitOperation,
    path: string = operation,
    timeoutMs = this.requestTimeoutMs,
  ): Promise<string> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/${path}`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        throw new StackRabbitTransientError(operation, `timed out after ${timeoutMs}ms`, {
          cause: e,
        });
      }
      throw transientError(operation, e);
    }
    if (!res.ok) {
      throw new StackRabbitTransientError(operation, `returned HTTP ${res.status}`);
    }
    try {
      return await res.text();
    } catch (error) {
      throw transientError(operation, error);
    }
  }

  async ping(): Promise<boolean> {
    try {
      const body = await this.get('ping', 'ping', 4_000);
      return body.trim() === 'pong';
    } catch {
      return false;
    }
  }

  async getBestMove(query: MoveQuery): Promise<EngineMove | null> {
    const body = await this.get(
      'get-move-cpp',
      `get-move-cpp?${buildQuery(query, this.playoutCount, this.playoutLength, undefined, this.pruningBreadth)}`,
    );
    let move: ParsedMove | null;
    try {
      move = parseMoveResponse(body);
    } catch (error) {
      throw transientError('get-move-cpp response', error);
    }
    if (!move) return null;

    // The engine doesn't send a score with this, so ask for it.
    try {
      const totalValue = (await this.rateMove(query, move.board)).playerValue;
      return { ...move, totalValue };
    } catch (error) {
      // It picked this move, so refusing to rate it means something went wrong.
      throw transientError('selected-move rating', error);
    }
  }

  /** Skips asking for the score, so it's twice as fast. */
  async getBestMoveUnscored(query: MoveQuery): Promise<ParsedMove | null> {
    const body = await this.get(
      'get-move-cpp',
      `get-move-cpp?${buildQuery(query, this.playoutCount, this.playoutLength, undefined, this.pruningBreadth)}`,
    );
    try {
      return parseMoveResponse(body);
    } catch (error) {
      throw transientError('get-move-cpp response', error);
    }
  }

  async getTopMoves(query: MoveQuery): Promise<ScoredMove[]> {
    const body = await this.get(
      'engine-movelist-cpp',
      `engine-movelist-cpp?${buildQuery(query, this.topMovesPlayoutCount, this.topMovesPlayoutLength, undefined, this.pruningBreadth)}`,
    );
    try {
      return parseTopMovesResponse(body);
    } catch (error) {
      throw transientError('engine-movelist-cpp response', error);
    }
  }

  async rateMove(
    query: MoveQuery,
    playerBoardAfter: Grid,
    options?: RateMoveOptions,
  ): Promise<RateMoveResult> {
    const playoutCount = options?.playoutCount ?? this.playoutCount;
    const playoutLength = options?.playoutLength ?? this.playoutLength;
    const body = await this.get(
      'rate-move-cpp',
      `rate-move-cpp?${buildQuery(query, playoutCount, playoutLength, playerBoardAfter, this.pruningBreadth)}`,
    );
    try {
      return parseRateResponse(body);
    } catch (error) {
      if (error instanceof StackRabbitRefusalError) throw error;
      throw transientError('rate-move-cpp response', error);
    }
  }
}
