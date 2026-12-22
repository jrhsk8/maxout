-- Takes out things nothing uses anymore. Run schema.sql first.

-- From before puzzle ratings were worked out in the database. Anyone could call the first one and set
-- a puzzle's rating to whatever they wanted.
drop function if exists public.update_puzzle_rating(
  uuid, double precision, double precision, double precision
);
drop function if exists public.matchmade_puzzle(
  double precision, uuid[], uuid[], text[], double precision, double precision, int,
  double precision, double precision
);
drop function if exists public.player_seen_puzzle_ids(uuid);

-- Used once, to switch every rating to the new math in August.
drop function if exists public.puzzle_rating_source_snapshot();
drop function if exists public.apply_puzzle_rating_rebuild(jsonb, jsonb, text);
drop function if exists public.restore_puzzle_rating_snapshot(jsonb, jsonb, text);

-- Copies made before a big change on July 11.
drop table if exists public.puzzles_bak_20260711;
drop table if exists public.duel_matches_bak_20260711;
drop table if exists public.duel_ratings_bak_20260711;
drop table if exists public.duel_results_bak_20260711;

-- Puzzles are graded from `combos` now.
alter table public.puzzles drop column if exists first_values;
alter table public.puzzles drop column if exists second_values;
