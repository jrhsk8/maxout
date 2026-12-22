/** Contract tests for the puzzle-rating RPC seam. */

import type { SupabaseClient } from '@supabase/supabase-js';
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';

import type { Database } from './database.js';
import { createPuzzleRatingAccess } from './puzzle-rating-access.js';
import type { PuzzleSkillSettlementInput } from './types.js';

describe('settlePuzzleSkillAttempt', () => {
  it('crosses the data seam once without hidden state and maps the committed movement', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const client = fromPartial<SupabaseClient<Database>>({
      async rpc(name: string, args?: Record<string, unknown>) {
        calls.push({ name, args: args ?? {} });
        return {
          data: [
            {
              attempt_id: '00000000-0000-0000-0000-000000000003',
              created_at: '2026-08-07T12:00:00.000Z',
              rating_before: 5000,
              rating_after: 5012.5,
            },
          ],
          error: null,
        };
      },
    });
    const access = createPuzzleRatingAccess(client);
    const input: PuzzleSkillSettlementInput = {
      attemptId: '00000000-0000-0000-0000-000000000003',
      modelVersion: 'student-t-v1',
      userId: '00000000-0000-0000-0000-000000000001',
      puzzleId: '00000000-0000-0000-0000-000000000002',
      userLine: [
        { rotation: 0, col: 3 },
        { rotation: 1, col: 4 },
      ],
      solved: true,
      score: 100,
    };

    await expect(access.settlePuzzleSkillAttempt(input)).resolves.toEqual({
      attemptId: '00000000-0000-0000-0000-000000000003',
      createdAt: '2026-08-07T12:00:00.000Z',
      ratingBefore: 5000,
      ratingAfter: 5012.5,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      name: 'settle_puzzle_skill_attempt',
      args: expect.objectContaining({
        p_attempt_id: input.attemptId,
        p_model_version: 'student-t-v1',
        p_user_id: input.userId,
        p_puzzle_id: input.puzzleId,
      }),
    });
  });
});
