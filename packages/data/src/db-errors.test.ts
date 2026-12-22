/** Checks the shared error-wrap helper. */

import { describe, expect, it } from 'vitest';

import { PermissionDeniedError, RateLimitedError, rpcRow, throwIfDbError } from './db-errors.js';

describe('throwIfDbError', () => {
  it('does nothing when error is null', () => {
    expect(() => throwIfDbError('getPuzzle', null)).not.toThrow();
  });

  it('throws the same generic "X failed: message" shape for an unrecognized error', () => {
    expect(() => throwIfDbError('getPuzzle', { message: 'connection reset' })).toThrow(
      'getPuzzle failed: connection reset',
    );
  });

  it('throws PermissionDeniedError for a Postgres RLS-denial SQLSTATE (42501)', () => {
    expect(() =>
      throwIfDbError('insertAttempt', { message: 'row-level security', code: '42501' }),
    ).toThrow(PermissionDeniedError);
  });

  it('throws RateLimitedError for the insert-rate and byte-budget triggers', () => {
    expect(() =>
      throwIfDbError('insertAttempt', {
        message: 'attempts insert rate exceeded (caps: 60/minute, 3000/day)',
      }),
    ).toThrow(RateLimitedError);
    expect(() =>
      throwIfDbError('insertSoloGame', {
        message: 'solo_games log byte budget exceeded (20MB/day)',
      }),
    ).toThrow(RateLimitedError);
  });
});

describe('rpcRow', () => {
  it('returns the first row when the RPC succeeds', () => {
    expect(rpcRow('getStarStats', { data: [{ avg: 4 }, { avg: 5 }], error: null })).toEqual({
      avg: 4,
    });
  });

  it('returns null for an empty or null result', () => {
    expect(rpcRow('getStarStats', { data: [], error: null })).toBeNull();
    expect(rpcRow('getStarStats', { data: null, error: null })).toBeNull();
  });

  it('throws (via throwIfDbError) when the RPC errors', () => {
    expect(() => rpcRow('getStarStats', { data: null, error: { message: 'boom' } })).toThrow(
      'getStarStats failed: boom',
    );
  });
});
