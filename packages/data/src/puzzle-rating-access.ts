/** Saves a rated puzzle attempt and the ratings it changes, all at once. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRow } from './db-errors.js';
import type { PuzzleSkillSettlementRpcRow } from './row-types.js';
import type { PuzzleSkillSettlementInput, PuzzleSkillSettlementResult } from './types.js';

export function createPuzzleRatingAccess(client: SupabaseClient<Database>) {
  async function settlePuzzleSkillAttempt(
    input: PuzzleSkillSettlementInput,
  ): Promise<PuzzleSkillSettlementResult> {
    const row = rpcRow<PuzzleSkillSettlementRpcRow>(
      'settlePuzzleSkillAttempt',
      await client.rpc('settle_puzzle_skill_attempt', {
        p_attempt_id: input.attemptId,
        p_model_version: input.modelVersion,
        p_user_id: input.userId,
        p_puzzle_id: input.puzzleId,
        p_user_line: input.userLine,
        p_solved: input.solved,
        p_score: input.score,
      }),
    );
    if (!row) throw new Error('settlePuzzleSkillAttempt returned no committed row');
    return {
      attemptId: row.attempt_id,
      createdAt: row.created_at,
      ratingBefore: Number(row.rating_before),
      ratingAfter: Number(row.rating_after),
    };
  }

  return {
    settlePuzzleSkillAttempt,
  };
}
