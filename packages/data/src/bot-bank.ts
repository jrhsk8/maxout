/** Loads bots and their games, and picks one for a match. */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.js';
import { throwIfDbError } from './db-errors.js';
import { paginateAll } from './pagination.js';
import type {
  BotGameMeta,
  BotGameRecord,
  BotGameRow,
  BotParams,
  BotPersonaRecord,
  BotPersonaRow,
  NewBotGame,
  NewBotPersona,
} from './types.js';

export interface BotBankAccess {
  listBotPersonas(): Promise<BotPersonaRecord[]>;
  getBotPersona(key: string): Promise<BotPersonaRecord | null>;
  /** Newest first, without the replays. */
  listBotGamesForPersona(key: string, limit?: number): Promise<BotGameMeta[]>;
  /** Banked games for one persona at one start level, without input logs. */
  listBotGameMeta(personaKey: string, startLevel: number): Promise<BotGameMeta[]>;
  /** One banked game with its compressed input log; null if unknown. */
  getBotGame(id: string): Promise<BotGameRecord | null>;
  /** Every banked (persona, level, seed) triple: the generator's dedup set. */
  listBotGameKeys(): Promise<{ personaKey: string; startLevel: number; seed: string }[]>;
  upsertBotPersonas(personas: readonly NewBotPersona[]): Promise<void>;
  insertBotGame(game: NewBotGame): Promise<void>;
  /** Really deletes them. Make new ones with bank-ghosts. */
  cullStaleBotGames(
    personaKeys: readonly string[],
    modelVersion: number,
    dryRun?: boolean,
  ): Promise<{ stale: number; deleted: number }>;
}

export type BotBankReads = Pick<BotBankAccess, 'listBotPersonas' | 'listBotGameMeta'>;

export interface ServeBotOptions {
  /** The player's duel rating; the persona band is centred here. */
  rating: number;
  /** The queued start level; only personas banked at it are candidates. */
  startLevel: number;
  recentSeeds?: readonly string[];
  /** Injectable RNG in [0, 1) for deterministic tests (default Math.random). */
  random?: () => number;
  seedFilter?: (seed: string) => boolean;
}

/** How far from the player's rating to look for a game they haven't seen before repeating one. */
export const BOT_SERVE_BAND = 150;

export interface ServedBotMatch {
  persona: BotPersonaRecord;
  game: BotGameMeta;
}

export async function serveBotMatch(
  db: BotBankReads,
  opts: ServeBotOptions,
): Promise<ServedBotMatch | null> {
  const rng = opts.random ?? Math.random;
  const recent = new Set(opts.recentSeeds ?? []);

  const atLevel = (await db.listBotPersonas())
    .filter((p) => p.homeLevels.includes(opts.startLevel))
    .sort((a, b) => Math.abs(a.rating - opts.rating) - Math.abs(b.rating - opts.rating));

  const pick = (games: readonly BotGameMeta[]) => games[Math.floor(rng() * games.length)];
  let nearest: { persona: BotPersonaRecord; games: BotGameMeta[] } | null = null;
  for (const persona of atLevel) {
    const inBand = Math.abs(persona.rating - opts.rating) <= BOT_SERVE_BAND;
    if (!inBand && nearest) break;
    const banked = await db.listBotGameMeta(persona.key, opts.startLevel);
    const games = opts.seedFilter ? banked.filter((g) => opts.seedFilter!(g.seed)) : banked;
    if (games.length === 0) continue;
    const fresh = games.filter((g) => !recent.has(g.seed));
    if (fresh.length > 0) return { persona, game: pick(fresh) };
    nearest ??= { persona, games };
    if (!inBand) break;
  }
  return nearest ? { persona: nearest.persona, game: pick(nearest.games) } : null;
}

function rowToPersona(row: BotPersonaRow): BotPersonaRecord {
  return {
    key: row.key,
    name: row.name,
    rating: row.rating,
    deviation: row.deviation,
    volatility: row.volatility,
    homeLevels: row.home_levels,
    modelVersion: row.model_version,
    country: row.country,
    avatarPiece: row.avatar_piece,
    avatarRotation: row.avatar_rotation,
    avatarLevel: row.avatar_level,
    anchorRating: row.anchor_rating,
    params: (row.params ?? {}) as BotParams,
  };
}

function rowToGame(row: BotGameRow): BotGameRecord {
  return {
    id: row.id,
    personaKey: row.persona_key,
    seed: row.seed,
    startLevel: row.start_level,
    inputsGz: row.inputs_gz,
    score: row.score,
    lines: row.lines,
    level: row.level,
    endReason: row.end_reason,
    modelVersion: row.model_version,
    createdAt: row.created_at,
  };
}

/** Everything but the replay, to keep lists light. */
const META_COLUMNS =
  'id, persona_key, seed, start_level, score, lines, level, end_reason, model_version, created_at';

function rowToGameMeta(row: Omit<BotGameRow, 'inputs_gz'>): BotGameMeta {
  const { inputsGz: _unused, ...meta } = rowToGame({ ...row, inputs_gz: '' });
  return meta;
}

export function createBotBankAccess(client: SupabaseClient<Database>): BotBankAccess {
  return {
    async listBotPersonas(): Promise<BotPersonaRecord[]> {
      const { data, error } = await client.from('bot_personas').select('*');
      throwIfDbError('listBotPersonas', error);
      return (data ?? []).map(rowToPersona);
    },

    async getBotPersona(key: string): Promise<BotPersonaRecord | null> {
      const { data, error } = await client
        .from('bot_personas')
        .select('*')
        .eq('key', key)
        .maybeSingle();
      throwIfDbError('getBotPersona', error);
      return data ? rowToPersona(data) : null;
    },

    async listBotGamesForPersona(key: string, limit = 200): Promise<BotGameMeta[]> {
      const { data, error } = await client
        .from('bot_games')
        .select(META_COLUMNS)
        .eq('persona_key', key)
        .order('created_at', { ascending: false })
        .limit(limit);
      throwIfDbError('listBotGamesForPersona', error);
      return (data ?? []).map(rowToGameMeta);
    },

    async listBotGameMeta(personaKey: string, startLevel: number): Promise<BotGameMeta[]> {
      const { data, error } = await client
        .from('bot_games')
        .select(META_COLUMNS)
        .eq('persona_key', personaKey)
        .eq('start_level', startLevel);
      throwIfDbError('listBotGameMeta', error);
      return (data ?? []).map(rowToGameMeta);
    },

    async getBotGame(id: string): Promise<BotGameRecord | null> {
      const { data, error } = await client.from('bot_games').select('*').eq('id', id).maybeSingle();
      throwIfDbError('getBotGame', error);
      return data ? rowToGame(data) : null;
    },

    async listBotGameKeys(): Promise<{ personaKey: string; startLevel: number; seed: string }[]> {
      const rows = await paginateAll(async (from, to) => {
        const { data, error } = await client
          .from('bot_games')
          .select('persona_key, start_level, seed')
          .order('id')
          .range(from, to);
        throwIfDbError('listBotGameKeys', error);
        return data ?? [];
      });
      return rows.map((r) => ({
        personaKey: r.persona_key,
        startLevel: r.start_level,
        seed: r.seed,
      }));
    },

    async upsertBotPersonas(personas: readonly NewBotPersona[]): Promise<void> {
      if (personas.length === 0) return;
      const rows = personas.map((p) => ({
        key: p.key,
        name: p.name,
        rating: p.rating,
        deviation: p.deviation,
        volatility: p.volatility,
        home_levels: p.homeLevels,
        params: p.params,
        model_version: p.modelVersion,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await client.from('bot_personas').upsert(rows, { onConflict: 'key' });
      throwIfDbError('upsertBotPersonas', error);
    },

    async insertBotGame(game: NewBotGame): Promise<void> {
      const { error } = await client.from('bot_games').insert({
        persona_key: game.personaKey,
        seed: game.seed,
        start_level: game.startLevel,
        inputs_gz: game.inputsGz,
        score: game.score,
        lines: game.lines,
        level: game.level,
        end_reason: game.endReason,
        model_version: game.modelVersion,
      });
      throwIfDbError('insertBotGame', error);
    },

    async cullStaleBotGames(
      personaKeys: readonly string[],
      modelVersion: number,
      dryRun = false,
    ): Promise<{ stale: number; deleted: number }> {
      // This once deleted 35 bots' games because no bots were named. Now that means none.
      if (personaKeys.length === 0) return { stale: 0, deleted: 0 };
      const { count, error: countError } = await client
        .from('bot_games')
        .select('*', { count: 'exact', head: true })
        .in('persona_key', personaKeys)
        .lt('model_version', modelVersion);
      throwIfDbError('cullStaleBotGames count', countError);
      const stale = count ?? 0;
      if (dryRun || stale === 0) return { stale, deleted: 0 };
      const { error } = await client
        .from('bot_games')
        .delete()
        .in('persona_key', personaKeys)
        .lt('model_version', modelVersion);
      throwIfDbError('cullStaleBotGames delete', error);
      return { stale, deleted: stale };
    },
  };
}
