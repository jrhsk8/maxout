/** What admins can do in the database. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { rpcRow, throwIfDbError } from './db-errors.js';
import type { PlayerGrants } from './types.js';

/** The `admin_player_grants` RPC's raw row. */
interface PlayerGrantsRow {
  premium: boolean;
  admin: boolean;
  admin_eligible: boolean;
  owner_admin: boolean;
}

export function createAdminAccess(client: SupabaseClient<Database>) {
  async function isAdmin(): Promise<boolean> {
    // The database only shows admins this row, so getting anything back means they're one.
    const { data, error } = await client.from('admin_emails').select('email').limit(1);
    // Throw if the request failed. Otherwise an outage looks like "not an admin".
    throwIfDbError('isAdmin', error);
    return (data ?? []).length > 0;
  }
  async function flagPuzzle(input: {
    puzzleId: string;
    userId: string;
    comment: string;
  }): Promise<void> {
    const { error } = await client.from('puzzle_flags').insert({
      puzzle_id: input.puzzleId,
      user_id: input.userId,
      action: 'flag',
      comment: input.comment,
    });
    throwIfDbError('flagPuzzle', error);
  }
  async function setPuzzleActive(puzzleId: string, active: boolean): Promise<void> {
    const { error } = await client.from('puzzles').update({ active }).eq('id', puzzleId);
    throwIfDbError('setPuzzleActive', error);
  }
  async function cullPuzzle(input: {
    puzzleId: string;
    userId: string;
    reason?: string;
  }): Promise<void> {
    // Turn it off first. If the second write fails, it's off with no note, and never noted but
    // still showing.
    await setPuzzleActive(input.puzzleId, false);
    const { error } = await client.from('puzzle_flags').insert({
      puzzle_id: input.puzzleId,
      user_id: input.userId,
      action: 'cull',
      comment: input.reason ?? null,
    });
    throwIfDbError('cullPuzzle', error);
  }
  async function getPlayerGrants(userId: string): Promise<PlayerGrants> {
    const row = rpcRow<PlayerGrantsRow>(
      'getPlayerGrants',
      await client.rpc('admin_player_grants', { target: userId }),
    );
    // It always returns a row, so nothing back means schema.sql hasn't been run.
    if (!row) throw new Error('getPlayerGrants: admin_player_grants returned no row');
    return {
      isPro: row.premium,
      admin: row.admin,
      adminEligible: row.admin_eligible,
      ownerAdmin: row.owner_admin,
    };
  }
  async function setComp(userId: string, enabled: boolean): Promise<void> {
    const { error } = await client.rpc('admin_set_comp', { target: userId, enabled });
    throwIfDbError('setComp', error);
  }
  async function setAdmin(userId: string, enabled: boolean): Promise<void> {
    const { error } = await client.rpc('admin_set_admin', { target: userId, enabled });
    throwIfDbError('setAdmin', error);
  }
  return {
    isAdmin,
    flagPuzzle,
    cullPuzzle,
    setPuzzleActive,
    getPlayerGrants,
    setComp,
    setAdmin,
  };
}
