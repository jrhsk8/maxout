/**
 * Checks StackRabbit response parsing, HTTP failure containment, and rateMove plumbing, plus a
 * live-engine smoke suite that skips loudly when no local StackRabbit is reachable.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { describe, expect, it } from 'vitest';

import { emptyBoard, encodeBoard, type Grid } from '@trainer/core';

import {
  DEFAULT_BASE_URL,
  parseMoveResponse,
  parseRateResponse,
  parseTopMovesResponse,
  StackRabbitClient,
  type StackRabbitFetch,
  StackRabbitRefusalError,
  StackRabbitTransientError,
} from './client.js';

// A realistic mid-game board: bottom four rows filled in the left six columns only.
function midGameBoard(): Grid {
  const board = emptyBoard();
  for (let row = 16; row < 20; row++) {
    for (let col = 0; col < 6; col++) board[row][col] = 1;
  }
  return board;
}

async function withStackRabbitServer(
  respond: (request: IncomingMessage, response: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer(respond);
  await new Promise<void>((resolve, reject) => {
    const failed = (error: Error): void => reject(error);
    server.once('error', failed);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', failed);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('test engine has no TCP address');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

describe('parseMoveResponse', () => {
  it('parses a get-move-cpp response into placement + resulting board', () => {
    const board = encodeBoard(midGameBoard());
    const move = parseMoveResponse(`2,-1,18|X.....R...***|${board}|18|0`);
    expect(move).not.toBeNull();
    expect(move).toMatchObject({ rotation: 2, x: -1, y: 18 });
    expect(move!.board).toHaveLength(20);
    expect(move!.board[0]).toHaveLength(10);
  });

  it('returns null for the "No legal moves" sentinel', () => {
    expect(parseMoveResponse('No legal moves')).toBeNull();
    expect(parseMoveResponse('No legal moves D')).toBeNull();
  });

  it('throws on a malformed response', () => {
    expect(() => parseMoveResponse('garbage')).toThrow();
    expect(() => parseMoveResponse('  ')).toThrow('unexpected empty get-move response');
  });
});

describe('parseRateResponse', () => {
  it('prefers the after-adjustment figures when a next piece was supplied', () => {
    const result = parseRateResponse(
      '{"playerMoveNoAdjustment":-37.25, "bestMoveNoAdjustment":-30.00, ' +
        '"playerMoveAfterAdjustment":-1.5, "bestMoveAfterAdjustment":-0.28}',
    );
    expect(result).toEqual({ playerValue: -1.5, bestValue: -0.28 });
  });

  it('falls back to the no-adjustment figures with no next piece', () => {
    const result = parseRateResponse(
      '{"playerMoveNoAdjustment":-12.5, "bestMoveNoAdjustment":-10.0}',
    );
    expect(result).toEqual({ playerValue: -12.5, bestValue: -10.0 });
  });

  it('throws when the engine reports an error', () => {
    expect(() => parseRateResponse('Error: player move not found')).toThrow(
      StackRabbitRefusalError,
    );
  });

  it('throws on a malformed body rather than carrying a bad value into a rating', () => {
    for (const bad of [
      'not json',
      'null',
      '[1,2,3]',
      '{"playerMoveNoAdjustment":1}',
      '{"playerMoveNoAdjustment":"x","bestMoveNoAdjustment":2}', // player not a number
      '{"playerMoveNoAdjustment":1,"bestMoveNoAdjustment":2,"bestMoveAfterAdjustment":"nan"}',
      '{"playerMoveNoAdjustment":1e309,"bestMoveNoAdjustment":2}',
      '{"playerMoveNoAdjustment":1,"bestMoveNoAdjustment":2,"playerMoveAfterAdjustment":1e309}',
    ]) {
      expect(() => parseRateResponse(bad)).toThrow();
    }
  });
});

describe('parseTopMovesResponse', () => {
  it('returns an empty list only for the "No legal moves" sentinel', () => {
    expect(parseTopMovesResponse('No legal moves')).toEqual([]);
    expect(parseTopMovesResponse('No legal moves D')).toEqual([]);
    expect(() => parseTopMovesResponse('  ')).toThrow('unexpected empty engine-movelist response');
  });

  it('parses ranked entries, sorted best-first', () => {
    const body = JSON.stringify([
      { firstPlacement: [0, 1, 18], playoutScore: -5 },
      { firstPlacement: [2, -1, 18], playoutScore: 10 },
    ]);
    expect(parseTopMovesResponse(body)).toEqual([
      { rotation: 2, x: -1, y: 18, totalValue: 10 },
      { rotation: 0, x: 1, y: 18, totalValue: -5 },
    ]);
  });

  it('throws on a malformed body rather than carrying a bad move into the fairness gate', () => {
    for (const bad of [
      'not json',
      '{"a":1}', // not an array
      '[{"playoutScore":5}]',
      '[{"firstPlacement":[1,2],"playoutScore":5}]',
      '[{"firstPlacement":[1,2,3],"playoutScore":"bad"}]',
    ]) {
      expect(() => parseTopMovesResponse(bad)).toThrow();
    }
  });
});

describe('rateMove deeper-search plumbing', () => {
  const query = {
    board: midGameBoard(),
    currentPiece: 'T' as const,
    nextPiece: 'L' as const,
    level: 18,
    lines: 0,
    inputFrameTimeline: 'X.....',
  };
  const body = '{"playerMoveNoAdjustment":-1,"bestMoveNoAdjustment":0}';

  function recordingFetch() {
    const urls: string[] = [];
    const fetchImpl: StackRabbitFetch = async (input) => {
      urls.push(String(input));
      return new Response(body);
    };
    return { fetchImpl, urls };
  }

  it('defaults to the client eval-only playoutCount', async () => {
    const { fetchImpl, urls } = recordingFetch();
    const client = new StackRabbitClient({ fetch: fetchImpl });
    await client.rateMove(query, midGameBoard());
    expect(new URL(urls[0]).searchParams.get('playoutCount')).toBe('0');
  });

  it('passes a per-call deeper playoutCount/playoutLength through to the query', async () => {
    const { fetchImpl, urls } = recordingFetch();
    const client = new StackRabbitClient({ fetch: fetchImpl });
    await client.rateMove(query, midGameBoard(), { playoutCount: 32, playoutLength: 3 });
    const params = new URL(urls[0]).searchParams;
    expect(params.get('playoutCount')).toBe('32');
    expect(params.get('playoutLength')).toBe('3');
  });
});

describe('getBestMove scoring failures', () => {
  it('does not turn an empty move response into a no-legal-move result', async () => {
    await withStackRabbitServer(
      (_request, response) => response.end(''),
      async (baseUrl) => {
        const client = new StackRabbitClient({ baseUrl });
        await expect(
          client.getBestMove({
            board: midGameBoard(),
            currentPiece: 'I',
            nextPiece: null,
            level: 18,
            lines: 0,
            inputFrameTimeline: 'X.....',
          }),
        ).rejects.toMatchObject({
          name: 'StackRabbitTransientError',
          operation: 'get-move-cpp response',
          retryable: true,
        });
      },
    );
  });

  it('types a raw connection reset as retryable engine machinery', async () => {
    await withStackRabbitServer(
      (request) => request.socket.destroy(),
      async (baseUrl) => {
        const client = new StackRabbitClient({ baseUrl });
        await expect(
          client.rateMove(
            {
              board: midGameBoard(),
              currentPiece: 'I',
              nextPiece: null,
              level: 18,
              lines: 0,
              inputFrameTimeline: 'X.....',
            },
            midGameBoard(),
          ),
        ).rejects.toMatchObject({
          name: 'StackRabbitTransientError',
          operation: 'rate-move-cpp',
          retryable: true,
        });
      },
    );
  });

  it('propagates a refusal while scoring the move the engine just selected', async () => {
    const board = midGameBoard();
    await withStackRabbitServer(
      (request, response) => {
        const body = request.url?.startsWith('/get-move-cpp')
          ? `0,0,18|X.....|${encodeBoard(board)}|18|0`
          : 'Error: player move not found';
        response.end(body);
      },
      async (baseUrl) => {
        const client = new StackRabbitClient({ baseUrl });
        const request = client.getBestMove({
          board,
          currentPiece: 'I',
          nextPiece: null,
          level: 18,
          lines: 0,
          inputFrameTimeline: 'X.....',
        });

        await expect(request).rejects.toMatchObject({
          name: 'StackRabbitTransientError',
          operation: 'selected-move rating',
          retryable: true,
          cause: expect.any(StackRabbitRefusalError),
        });
        await expect(request).rejects.toBeInstanceOf(StackRabbitTransientError);
      },
    );
  });

  it('does not type no-legal-moves as an unreachable placement verdict', async () => {
    await withStackRabbitServer(
      (_request, response) => response.end('Error: no legal moves found'),
      async (baseUrl) => {
        const client = new StackRabbitClient({ baseUrl });
        const request = client.rateMove(
          {
            board: midGameBoard(),
            currentPiece: 'I',
            nextPiece: null,
            level: 18,
            lines: 0,
            inputFrameTimeline: 'X.....',
          },
          midGameBoard(),
        );

        await expect(request).rejects.toMatchObject({
          name: 'StackRabbitTransientError',
          operation: 'rate-move-cpp response',
        });
        await expect(request).rejects.not.toBeInstanceOf(StackRabbitRefusalError);
      },
    );
  });
});

const baseUrl = process.env.STACKRABBIT_URL ?? DEFAULT_BASE_URL;
const engineUp = await new StackRabbitClient({ baseUrl }).ping();

describe.skipIf(!engineUp)('StackRabbitClient (live engine)', () => {
  const client = new StackRabbitClient({ baseUrl });

  it('reports the engine as healthy', async () => {
    expect(await client.ping()).toBe(true);
  });

  it('returns a valid best move that actually places the piece', async () => {
    const board = midGameBoard();
    const move = await client.getBestMove({
      board,
      currentPiece: 'T',
      nextPiece: 'L',
      level: 18,
      lines: 0,
      inputFrameTimeline: 'X.....',
    });

    expect(move).not.toBeNull();
    expect(move!.rotation).toBeGreaterThanOrEqual(0);
    expect(move!.board).toHaveLength(20);

    const filled = (g: Grid) => g.flat().filter((c) => c).length;
    expect(filled(move!.board)).toBe(filled(board) + 4);
    expect(Number.isFinite(move!.totalValue)).toBe(true);
  });

  it('scores a placement, ranking the engine best at least as high as a player move', async () => {
    const board = midGameBoard();
    const query = {
      board,
      currentPiece: 'T' as const,
      nextPiece: 'L' as const,
      level: 18,
      lines: 0,
      inputFrameTimeline: 'X.....',
    };
    const best = await client.getBestMove(query);
    expect(best).not.toBeNull();

    const rated = await client.rateMove(query, best!.board);
    expect(rated.bestValue).toBeGreaterThanOrEqual(rated.playerValue - 1e-3);
  });
});
