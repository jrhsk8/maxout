/** Usernames, badges and profiles. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';
import type {
  ClaimedUsername,
  PlayerProfile,
  PlayerProfileRow,
  PlayerTag,
  UserHandleRow,
} from './types.js';
import { isCardAccentKey, isCardStatKey } from './types.js';
import { isBannedUsername } from './username-filter.js';

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,16}$/;

export class UsernameTakenError extends Error {
  constructor(username: string) {
    super(`username already taken: ${username}`);
    this.name = 'UsernameTakenError';
  }
}

/** You can only pick a username once. */
export class UsernameAlreadySetError extends Error {
  constructor(readonly username: string) {
    super(`username already set: ${username}`);
    this.name = 'UsernameAlreadySetError';
  }
}

const UNIQUE_VIOLATION = '23505';

const CHECK_VIOLATION = '23514';

export interface DuelIdentityAccess {
  /** This user's claimed username, or null before the claim flow. */
  getUsername(userId: string): Promise<ClaimedUsername | null>;
  /** Resolves a username (case-insensitive) to its uid; null when unclaimed. */
  getUserIdByUsername(username: string): Promise<string | null>;
  claimUsername(userId: string, username: string): Promise<ClaimedUsername>;
  deleteUsername(userId: string): Promise<void>;
  getUsernames(userIds: readonly string[]): Promise<Map<string, string>>;
  getPlayerTags(userIds: readonly string[]): Promise<Map<string, PlayerTag[]>>;
  /** If they aren't an admin this changes nothing and doesn't give an error. */
  grantTag(userId: string, tag: PlayerTag): Promise<void>;
  /** Revoke a badge from a player (admin only). */
  revokeTag(userId: string, tag: PlayerTag): Promise<void>;
  getPlayerProfile(userId: string): Promise<PlayerProfile | null>;
  getPlayerProfiles(userIds: readonly string[]): Promise<Map<string, PlayerProfile>>;
  upsertPlayerProfile(userId: string, patch: Partial<Omit<PlayerProfile, 'userId'>>): Promise<void>;
}

function rowToUsername(row: UserHandleRow): ClaimedUsername {
  return { userId: row.user_id, username: row.handle, createdAt: row.created_at };
}

function rowToPlayerProfile(row: PlayerProfileRow): PlayerProfile {
  // If we don't know a saved stat, use the default for that slot.
  const slot = (v: string | null) => (isCardStatKey(v) ? v : null);
  const slots = [slot(row.card_slot_1), slot(row.card_slot_2), slot(row.card_slot_3)] as const;
  return {
    userId: row.user_id,
    piece: row.avatar_piece,
    rotation: row.avatar_rotation,
    level: row.avatar_level,
    scale: row.avatar_scale,
    glitchLevel: row.glitch_level,
    country: row.country,
    // They never picked any, so use the defaults.
    cardSlots: slots.some((s) => s !== null) ? slots : null,
    cardAccent: isCardAccentKey(row.card_accent) ? row.card_accent : null,
  };
}

export function createDuelIdentityAccess(client: SupabaseClient<Database>): DuelIdentityAccess {
  async function getUsername(userId: string): Promise<ClaimedUsername | null> {
    const { data, error } = await client
      .from('user_handles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getUsername', error);
    return data ? rowToUsername(data) : null;
  }

  async function getUserIdByUsername(username: string): Promise<string | null> {
    // /player/ addresses work with any capital letters.
    const { data, error } = await client
      .from('user_handles')
      .select('user_id')
      .ilike('handle', username)
      .maybeSingle();
    throwIfDbError('getUserIdByUsername', error);
    return data?.user_id ?? null;
  }

  async function claimUsername(userId: string, username: string): Promise<ClaimedUsername> {
    if (!USERNAME_PATTERN.test(username)) {
      throw new Error('claimUsername failed: 3-16 letters, digits, _ or - only');
    }
    // The database checks this too. Doing it here saves a trip.
    if (isBannedUsername(username)) {
      throw new Error('claimUsername failed: username not allowed');
    }
    const { data, error } = await client
      .from('user_handles')
      .insert({ user_id: userId, handle: username })
      .select('*')
      .single();
    if (error) {
      if (error.code === UNIQUE_VIOLATION) {
        const mine = await getUsername(userId);
        if (mine) {
          if (mine.username.toLowerCase() === username.toLowerCase()) return mine;
          throw new UsernameAlreadySetError(mine.username);
        }
        throw new UsernameTakenError(username);
      }
      if (error.code === CHECK_VIOLATION)
        throw new Error('claimUsername failed: username not allowed');
      throwIfDbError('claimUsername', error);
    }
    return rowToUsername(data!);
  }

  async function deleteUsername(userId: string): Promise<void> {
    const { error } = await client.from('user_handles').delete().eq('user_id', userId);
    throwIfDbError('deleteUsername', error);
  }

  async function getUsernames(userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const { data, error } = await client
      .from('user_handles')
      .select('user_id, handle')
      .in('user_id', userIds);
    throwIfDbError('getUsernames', error);
    return new Map((data ?? []).map((r) => [r.user_id, r.handle]));
  }

  async function getPlayerTags(userIds: readonly string[]): Promise<Map<string, PlayerTag[]>> {
    const map = new Map<string, PlayerTag[]>();
    if (userIds.length === 0) return map;
    const { data, error } = await client
      .from('player_tags')
      .select('user_id, tag')
      .in('user_id', userIds);
    throwIfDbError('getPlayerTags', error);
    for (const r of data ?? []) {
      const tags = map.get(r.user_id);
      if (tags) tags.push(r.tag);
      else map.set(r.user_id, [r.tag]);
    }
    return map;
  }

  async function grantTag(userId: string, tag: PlayerTag): Promise<void> {
    const { error } = await client
      .from('player_tags')
      .upsert({ user_id: userId, tag }, { onConflict: 'user_id,tag' });
    throwIfDbError('grantTag', error);
  }

  async function revokeTag(userId: string, tag: PlayerTag): Promise<void> {
    const { error } = await client
      .from('player_tags')
      .delete()
      .eq('user_id', userId)
      .eq('tag', tag);
    throwIfDbError('revokeTag', error);
  }

  async function getPlayerProfile(userId: string): Promise<PlayerProfile | null> {
    const { data, error } = await client
      .from('player_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError('getPlayerProfile', error);
    return data ? rowToPlayerProfile(data) : null;
  }

  async function getPlayerProfiles(
    userIds: readonly string[],
  ): Promise<Map<string, PlayerProfile>> {
    const map = new Map<string, PlayerProfile>();
    if (userIds.length === 0) return map;
    const { data, error } = await client.from('player_profiles').select('*').in('user_id', userIds);
    throwIfDbError('getPlayerProfiles', error);
    for (const row of data ?? []) {
      map.set(row.user_id, rowToPlayerProfile(row));
    }
    return map;
  }

  async function upsertPlayerProfile(
    userId: string,
    patch: Partial<Omit<PlayerProfile, 'userId'>>,
  ): Promise<void> {
    // Only send what changed, so picking a flag doesn't clear the avatar.
    const row: Partial<PlayerProfileRow> = {
      user_id: userId,
      updated_at: new Date().toISOString(),
    };
    if ('piece' in patch) row.avatar_piece = patch.piece ?? null;
    if ('rotation' in patch) row.avatar_rotation = patch.rotation ?? null;
    if ('level' in patch) row.avatar_level = patch.level ?? null;
    if ('scale' in patch) row.avatar_scale = patch.scale ?? null;
    if ('glitchLevel' in patch) row.glitch_level = patch.glitchLevel ?? null;
    if ('country' in patch) row.country = patch.country ?? null;
    // The three are always saved together.
    if ('cardSlots' in patch) {
      const slots = patch.cardSlots ?? [];
      row.card_slot_1 = slots[0] ?? null;
      row.card_slot_2 = slots[1] ?? null;
      row.card_slot_3 = slots[2] ?? null;
    }
    if ('cardAccent' in patch) row.card_accent = patch.cardAccent ?? null;
    const { error } = await client.from('player_profiles').upsert(row, { onConflict: 'user_id' });
    throwIfDbError('upsertPlayerProfile', error);
  }

  return {
    getUsername,
    getUserIdByUsername,
    claimUsername,
    deleteUsername,
    getUsernames,
    getPlayerTags,
    grantTag,
    revokeTag,
    getPlayerProfile,
    getPlayerProfiles,
    upsertPlayerProfile,
  };
}
