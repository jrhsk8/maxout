/** Tells the Supabase client what each table looks like. Kept up by hand. */

import type {
  AdminEmailRow,
  AttemptRow,
  BotGameRow,
  BotPersonaRow,
  ClientErrorRow,
  DuelConfigRow,
  DuelMatchRow,
  DuelRatingRow,
  DuelResultRow,
  DuelSetRow,
  GameFavoriteRow,
  PlayerProfileRow,
  PlayerTagRow,
  PublicPuzzleRow,
  PuzzleFlagRow,
  PuzzleRatingModelRow,
  PuzzleRow,
  PuzzleStarRatingRow,
  SoloGameRow,
  SoloLevelPbRow,
  SubscriptionRow,
  UserHandleRow,
  UserPrefsRow,
  UserRatingRow,
} from './row-types.js';

type Prettify<T> = { [K in keyof T]: T[K] };

type Table<Row, Relationships extends readonly unknown[] = []> = {
  Row: Prettify<Row>;
  Insert: Record<string, unknown>;
  Update: Record<string, unknown>;
  Relationships: Relationships;
};

/** The public schema's tables, mirroring `schema.sql`. */
export interface Database {
  public: {
    Tables: {
      puzzles: Table<PuzzleRow>;
      puzzle_rating_model: Table<PuzzleRatingModelRow>;
      user_ratings: Table<UserRatingRow>;
      // Supabase needs this foreign key named to work out the type of the one joined read we do.
      attempts: Table<
        AttemptRow,
        [
          {
            foreignKeyName: 'attempts_puzzle_id_fkey';
            columns: ['puzzle_id'];
            isOneToOne: false;
            referencedRelation: 'puzzles';
            referencedColumns: ['id'];
          },
        ]
      >;
      solo_games: Table<SoloGameRow>;
      user_prefs: Table<UserPrefsRow>;
      admin_emails: Table<AdminEmailRow>;
      puzzle_flags: Table<PuzzleFlagRow>;
      puzzle_star_ratings: Table<PuzzleStarRatingRow>;
      user_handles: Table<UserHandleRow>;
      player_tags: Table<PlayerTagRow>;
      player_profiles: Table<PlayerProfileRow>;
      duel_ratings: Table<DuelRatingRow>;
      duel_matches: Table<DuelMatchRow>;
      duel_sets: Table<DuelSetRow>;
      duel_results: Table<DuelResultRow>;
      duel_config: Table<DuelConfigRow>;
      bot_personas: Table<BotPersonaRow>;
      bot_games: Table<BotGameRow>;
      client_errors: Table<ClientErrorRow>;
      subscriptions: Table<SubscriptionRow>;
      game_favorites: Table<GameFavoriteRow>;
      solo_level_pbs: Table<SoloLevelPbRow>;
    };
    Views: {
      puzzle_public_rows: {
        Row: Prettify<PublicPuzzleRow>;
        Relationships: [];
      };
    };
    // An empty map here would stop every rpc call from taking arguments.
    Functions: Record<string, { Args: Record<string, unknown>; Returns: unknown }>;
  };
}
