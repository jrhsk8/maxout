-- The whole database: every table, function and rule, as it is now. Run it on an empty Supabase
-- project to set one up. Running it again is safe and puts the functions and rules back the way they
-- are here. It doesn't change tables that already exist, so a new column also needs a file in
-- `changes/`.

-- ---------------------------------------------------------------------------------------------
-- Admins

-- To add the first one:
--   insert into public.admin_emails (email, note) values ('me@example.com', 'owner');
-- 'owner' can't be removed from the site.
create table if not exists public.admin_emails (
  email text primary key,
  note text,
  created_at timestamptz not null default now()
);

-- The email has to be confirmed in auth.users. Players can edit their own metadata, so what their
-- login says about itself proves nothing.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
        from auth.users u
        join public.admin_emails a on a.email = u.email
       where u.id = auth.uid()
         and u.email_confirmed_at is not null
         and coalesce(u.is_anonymous, false) = false
         and u.email = (auth.jwt() ->> 'email')
    );
$$;

-- ---------------------------------------------------------------------------------------------
-- Players

create or replace function public.handle_normalize(h text)
returns text
language sql
immutable
set search_path = public
as $$
  select translate(translate(lower(h), '_-', ''), '0134578', 'oieastb');
$$;

-- Anyone can write to the database with the site's public key, so usernames get checked here too.
-- The same list is in username-filter.ts.
create or replace function public.handle_is_allowed(h text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select not exists (
    select 1
    from unnest(array[
      'fuck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'bastard', 'wank',
      'twat', 'bollock', 'asshole', 'dickhead', 'cocksuck', 'nigger', 'nigga',
      'faggot', 'kike', 'wetback'
    ]) as t(term)
    where public.handle_normalize(h) like '%' || t.term || '%'
  );
$$;

-- Usernames.
create table if not exists public.user_handles (
  user_id uuid primary key,
  handle text not null check (handle ~ '^[A-Za-z0-9_-]{3,16}$'),
  created_at timestamptz not null default now(),
  constraint user_handles_allowed_check check (public.handle_is_allowed(handle))
);
-- "Ghost" and "ghost" can't both exist.
create unique index if not exists user_handles_handle_key on public.user_handles (lower(handle));

-- Badges next to a username. 'paid' is MAXOUT Pro.
create table if not exists public.player_tags (
  user_id uuid not null,
  tag text not null check (tag in ('paid', 'developer', 'ctm-winner', 'ctwc-winner')),
  granted_at timestamptz not null default now(),
  granted_by uuid,
  primary key (user_id, tag)
);

-- The avatar, flag and calling card. Glitch avatars are Pro only.
create table if not exists public.player_profiles (
  user_id uuid primary key,
  avatar_piece text check (avatar_piece in ('I', 'O', 'T', 'S', 'Z', 'J', 'L')),
  avatar_rotation smallint check (avatar_rotation between 0 and 3),
  avatar_level smallint check (avatar_level between 0 and 9),
  avatar_scale smallint check (avatar_scale between 0 and 5),
  glitch_level smallint check (glitch_level between 138 and 191),
  country text check (country ~ '^[A-Z]{2}$'),
  updated_at timestamptz not null default now(),
  -- The three stats on the calling card. The first one is the big one.
  card_slot_1 text,
  card_slot_2 text,
  card_slot_3 text,
  card_accent text,
  constraint player_profiles_card_slots_check check (
    (card_slot_1 is null or card_slot_1 in (
      'solo.reachedLevel', 'solo.maxouts', 'solo.rollovers', 'solo.bestScore', 'solo.games', 'solo.lines',
      'solo.startLevel', 'ranked.rating', 'ranked.record', 'ranked.games',
      'puzzles.rating', 'puzzles.solved', 'puzzles.rank', 'puzzles.accuracy'))
    and (card_slot_2 is null or card_slot_2 in (
      'solo.reachedLevel', 'solo.maxouts', 'solo.rollovers', 'solo.bestScore', 'solo.games', 'solo.lines',
      'solo.startLevel', 'ranked.rating', 'ranked.record', 'ranked.games',
      'puzzles.rating', 'puzzles.solved', 'puzzles.rank', 'puzzles.accuracy'))
    and (card_slot_3 is null or card_slot_3 in (
      'solo.reachedLevel', 'solo.maxouts', 'solo.rollovers', 'solo.bestScore', 'solo.games', 'solo.lines',
      'solo.startLevel', 'ranked.rating', 'ranked.record', 'ranked.games',
      'puzzles.rating', 'puzzles.solved', 'puzzles.rank', 'puzzles.accuracy'))
  ),
  constraint player_profiles_card_accent_check check (
    card_accent is null or card_accent in ('clay', 'blue', 'teal', 'orange', 'lavender')
  )
);

create table if not exists public.user_prefs (
  user_id uuid primary key,
  bindings jsonb not null default '{}'::jsonb,
  muted boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint user_prefs_bindings_size check (length(bindings::text) <= 5000)
);

-- ---------------------------------------------------------------------------------------------
-- Puzzles

create table if not exists public.puzzles (
  id uuid primary key default gen_random_uuid(),
  -- The number players see. It never changes.
  number serial,
  -- 200 cells, row by row from the top. 1 is filled.
  board text not null,
  -- The same 200 cells with the color of each one.
  colors text,
  piece1 text not null,
  piece2 text not null,
  -- [{rotation, col}, {rotation, col}]
  optimal_line jsonb not null,
  optimal_metrics jsonb not null,
  -- Every pair of placements with its score, best first. The site grades from this.
  combos jsonb,
  -- How many answers pass, and how far ahead the best one is.
  accept_count int,
  margin double precision,
  tags text[] not null default '{}',
  -- Why the puzzle search kept this one: 'trap' or 'lookahead'.
  markers text[] not null default '{}',
  -- Bad puzzles get turned off, never deleted.
  active boolean not null default true,
  -- The rating players see. It's worked out from skill_mean.
  rating double precision not null default 1500,
  deviation double precision not null default 350,
  volatility double precision not null default 0.06,
  skill_mean double precision,
  skill_variance double precision,
  skill_model_version text,
  skill_prior_version text,
  created_at timestamptz not null default now()
);
create unique index if not exists puzzles_number_key on public.puzzles (number);
create index if not exists puzzles_tags_idx on public.puzzles using gin (tags);
create index if not exists puzzles_active_rating_idx
  on public.puzzles (rating, id) where active = true;

-- What the site reads. It leaves out the skill columns.
create or replace view public.puzzle_public_rows
with (security_invoker = true)
as
select
  id,
  board,
  piece1,
  piece2,
  optimal_line,
  optimal_metrics,
  rating,
  deviation,
  volatility,
  created_at,
  colors,
  combos,
  accept_count,
  margin,
  tags,
  markers,
  number,
  active
from public.puzzles;

-- Puzzle ratings.
create table if not exists public.user_ratings (
  user_id uuid primary key,
  -- The rating players see. It's worked out from skill_mean.
  rating double precision not null default 1500,
  deviation double precision not null default 350,
  volatility double precision not null default 0.06,
  skill_mean double precision,
  skill_variance double precision,
  skill_last_at timestamptz,
  skill_model_version text,
  updated_at timestamptz not null default now()
);

-- Which version of the rating math is in use. Ratings made with another version are refused.
create table if not exists public.puzzle_rating_model (
  singleton boolean primary key default true check (singleton),
  active_version text not null,
  prior_version text not null,
  updated_at timestamptz not null default now()
);
insert into public.puzzle_rating_model (singleton, active_version, prior_version)
values (true, 'student-t-v1', 'student-t-prior-v1')
on conflict (singleton) do nothing;

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  -- What they played: [{rotation, col}, {rotation, col}]
  user_line jsonb not null,
  solved boolean not null,
  -- 0 to 100. Empty when the move wasn't in the puzzle's list.
  score double precision,
  -- Only the Play tab is rated.
  rated boolean not null default true,
  rating_before double precision,
  rating_after double precision,
  rating_model_version text,
  created_at timestamptz not null default now(),
  constraint attempts_user_line_size check (length(user_line::text) <= 2000)
);
create index if not exists attempts_user_id_idx on public.attempts (user_id);
create index if not exists attempts_puzzle_id_idx on public.attempts (puzzle_id);
create index if not exists attempts_user_puzzle_created_idx
  on public.attempts (user_id, puzzle_id, created_at desc);

-- "How fun was this", 1 to 5 stars.
create table if not exists public.puzzle_star_ratings (
  user_id uuid not null,
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);
create index if not exists puzzle_star_ratings_puzzle_idx on public.puzzle_star_ratings (puzzle_id);

-- Admin notes. 'cull' means the puzzle got turned off too.
create table if not exists public.puzzle_flags (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  user_id uuid not null,
  action text not null check (action in ('flag', 'cull')),
  comment text,
  created_at timestamptz not null default now()
);
create index if not exists puzzle_flags_puzzle_idx on public.puzzle_flags (puzzle_id);

-- ---------------------------------------------------------------------------------------------
-- Solo games

create table if not exists public.solo_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  -- Gym goes up to 29.
  start_level int not null check (start_level between 0 and 29),
  score bigint not null check (score >= 0),
  lines int not null check (lines >= 0),
  level int not null check (level >= 0),
  -- Empty for console games, because the console picked it.
  seed text check (seed is null or seed ~ '^[0-9A-F]{6}$'),
  source text not null default 'clone' check (source in ('clone', 'console', 'video')),
  -- A Gym mode like 'floor:4' or 'pal'. Empty for a normal game.
  game_type text,
  -- The replay, gzipped.
  inputs_gz text check (inputs_gz is null or length(inputs_gz) <= 1000000),
  -- Whether the replay is worth opening. 'stub' means it's too short or has no board.
  recording text check (recording is null or recording in ('replay', 'stub')),
  -- A bot game put in someone's history to look at. It doesn't count for anything.
  test_game boolean not null default false,
  -- Copied from scores saved in a browser before games were kept here.
  backfilled boolean not null default false,
  played_at timestamptz not null default now()
);
create index if not exists solo_games_user_id_idx on public.solo_games (user_id);
create index if not exists solo_games_leaderboard_idx
  on public.solo_games (user_id, score desc, played_at)
  where test_game = false and game_type is null;

-- Bests from a browser that never had the whole game saved.
create table if not exists public.solo_level_pbs (
  user_id uuid not null,
  start_level int not null check (start_level between 0 and 29),
  score bigint not null check (score >= 0),
  lines int not null check (lines >= 0),
  seed text check (seed is null or seed ~ '^[0-9A-F]{6}$'),
  updated_at timestamptz not null default now(),
  primary key (user_id, start_level)
);

-- ---------------------------------------------------------------------------------------------
-- Matches

-- Turn this on to test ranked as a guest.
create table if not exists public.duel_config (
  id boolean primary key default true check (id),
  allow_guest_ranked boolean not null default false
);
insert into public.duel_config (id) values (true) on conflict (id) do nothing;

create or replace function public.duel_guests_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select allow_guest_ranked from public.duel_config), false);
$$;

create table if not exists public.duel_ratings (
  user_id uuid primary key,
  rating double precision not null default 1500,
  deviation double precision not null default 350,
  volatility double precision not null default 0.06,
  games int not null default 0,
  updated_at timestamptz not null default now()
);

-- A best of 1, 3, 5 or 7.
create table if not exists public.duel_sets (
  id uuid primary key,
  format text not null default 'bo1' check (format in ('bo1', 'bo3', 'bo5', 'bo7')),
  player_a uuid not null,
  player_b uuid not null check (player_b <> player_a),
  a_wins int not null default 0 check (a_wins >= 0),
  b_wins int not null default 0 check (b_wins >= 0),
  status text not null default 'live' check (status in ('live', 'complete', 'abandoned', 'voided')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists duel_sets_player_a_idx on public.duel_sets (player_a);
create index if not exists duel_sets_player_b_idx on public.duel_sets (player_b);

-- One game. The seed and start level decide every piece.
create table if not exists public.duel_matches (
  id uuid primary key,
  seed text not null check (seed ~ '^[0-9A-F]{6}$'),
  start_level int not null check (start_level between 0 and 19),
  cap_level int not null default 49,
  -- 'clone' is the game on the site. 'console' is a real one.
  source text not null default 'clone',
  region text not null default 'ntsc' check (region in ('ntsc', 'pal')),
  -- Friendly matches aren't.
  rated boolean not null default true,
  player_a uuid not null,
  player_b uuid not null check (player_b <> player_a),
  -- Both ratings from before the game.
  a_rating double precision not null default 1500,
  a_deviation double precision not null default 350,
  a_volatility double precision not null default 0.06,
  b_rating double precision not null default 1500,
  b_deviation double precision not null default 350,
  b_volatility double precision not null default 0.06,
  -- Filled in when player_b is a bot. Bots don't get a row in duel_results.
  bot_key text,
  bot_game_id uuid,
  bot_score int,
  set_id uuid references public.duel_sets (id) on delete set null,
  game_number int not null default 1 check (game_number >= 1),
  -- The limit on new matches counts this one. Otherwise someone could use up another player's by
  -- naming them.
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists duel_matches_player_a_idx on public.duel_matches (player_a);
create index if not exists duel_matches_player_b_idx on public.duel_matches (player_b);
create index if not exists duel_matches_set_idx on public.duel_matches (set_id);

-- Each player's side of a game.
create table if not exists public.duel_results (
  match_id uuid not null references public.duel_matches (id) on delete cascade,
  user_id uuid not null,
  -- The replay. Old games have it in `inputs`, without gzip.
  inputs text check (length(inputs) <= 1000000),
  inputs_gz text check (length(inputs_gz) <= 300000),
  score int not null check (score >= 0),
  lines int not null check (lines >= 0),
  level int not null check (level >= 0),
  end_reason text not null check (end_reason in ('topout', 'capped', 'abandoned')),
  source text not null default 'clone',
  -- Whether this player's browser replayed the other side and got the same score.
  verified_opponent boolean not null default false,
  -- Set once the game has been rated, so it can't be rated twice.
  rating_after double precision,
  -- How the two browsers talked: straight to each other, or through Supabase.
  relay text check (relay in ('peer', 'supabase')),
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
create index if not exists duel_results_user_idx on public.duel_results (user_id);

-- ---------------------------------------------------------------------------------------------
-- Bots. generator/src/bot makes these, and a match plays back one of their saved games.

create table if not exists public.bot_personas (
  key text primary key check (key ~ '^[a-z0-9-]{2,24}$'),
  name text not null,
  country text check (country ~ '^[A-Z]{2}$'),
  avatar_piece text check (avatar_piece in ('I', 'O', 'T', 'S', 'Z', 'J', 'L')),
  avatar_rotation smallint check (avatar_rotation between 0 and 3),
  avatar_level smallint check (avatar_level between 0 and 9),
  rating double precision not null,
  deviation double precision not null default 75,
  volatility double precision not null default 0.06,
  -- What its median score says the rating should be.
  anchor_rating double precision,
  home_levels int[] not null,
  -- The settings it was made with, just for the record.
  params jsonb not null default '{}'::jsonb,
  model_version int not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.bot_games (
  id uuid primary key default gen_random_uuid(),
  persona_key text not null references public.bot_personas (key) on delete cascade,
  seed text not null check (seed ~ '^[0-9A-F]{6}$'),
  start_level int not null check (start_level between 0 and 19),
  inputs_gz text not null check (length(inputs_gz) <= 1000000),
  score int not null check (score >= 0),
  lines int not null check (lines >= 0),
  level int not null check (level >= 0),
  end_reason text not null check (end_reason in ('topout', 'capped', 'maxframes')),
  model_version int not null,
  created_at timestamptz not null default now(),
  unique (persona_key, start_level, seed)
);
create index if not exists bot_games_serve_idx on public.bot_games (persona_key, start_level);

-- ---------------------------------------------------------------------------------------------
-- Pro

-- To give someone Pro for free, use the button on their profile, or:
--   insert into public.subscriptions (user_id, provider, status) values ('<uuid>', 'comp', 'comped');
create table if not exists public.subscriptions (
  user_id uuid primary key,
  provider text not null,
  provider_customer_id text,
  provider_subscription_id text,
  status text not null check (status in ('trialing', 'active', 'past_due', 'canceled', 'comped')),
  current_period_end timestamptz,
  cancel_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every Stripe event we've handled, so one that arrives twice does nothing the second time.
create table if not exists public.billing_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

-- Games a player wants to keep. Their replays don't expire.
create table if not exists public.game_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  solo_game_id uuid references public.solo_games (id) on delete cascade,
  duel_match_id uuid references public.duel_matches (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((solo_game_id is null) <> (duel_match_id is null))
);
create unique index if not exists game_favorites_user_solo_uq
  on public.game_favorites (user_id, solo_game_id) where solo_game_id is not null;
create unique index if not exists game_favorites_user_duel_uq
  on public.game_favorites (user_id, duel_match_id) where duel_match_id is not null;
create index if not exists game_favorites_user_idx on public.game_favorites (user_id);

-- ---------------------------------------------------------------------------------------------
-- Crash reports

-- The site adds a row when it breaks. To read them:
--   select created_at, user_id, message, context from public.client_errors order by created_at desc limit 50;
create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  -- Empty when the site broke before they had a session.
  user_id uuid,
  message text not null check (length(message) <= 500),
  stack text check (stack is null or length(stack) <= 5000),
  -- The page they were on. Never anything private from the address.
  context text check (context is null or length(context) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists client_errors_user_id_idx on public.client_errors (user_id);
create index if not exists client_errors_created_at_idx on public.client_errors (created_at);

-- ---------------------------------------------------------------------------------------------
-- Picking and rating puzzles. What a player's rating and a puzzle's rating do to each other is
-- worked out here, so the browser never gets to say what the new rating is.

-- The chance of solving a puzzle, from how far apart the two ratings are.
create or replace function public.puzzle_student_t3_cdf(x double precision)
returns double precision
language sql
immutable
strict
set search_path = public
as $$
  select 0.5 + (atan(x / sqrt(3.0)) + sqrt(3.0) * x / (x * x + 3.0)) / pi();
$$;

-- Picks the next puzzle. First choice is one they haven't seen that they'd solve 20% to 80% of the
-- time. After that, one they played over a week ago.
create or replace function public.matchmade_puzzle_skill(
  p_user_id uuid,
  p_recent_ids uuid[] default '{}',
  p_recent_tags text[] default '{}',
  p_random double precision default 0.5
)
returns setof public.puzzle_public_rows
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_active_version text;
  v_prior_version text;
  v_player_mean double precision;
  v_player_variance double precision;
  v_player_last_at timestamptz;
  v_now timestamptz := clock_timestamp();
  v_chosen uuid;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'matchmaking user does not own session' using errcode = '42501';
  end if;

  select active_version, prior_version
  into v_active_version, v_prior_version
  from public.puzzle_rating_model
  where singleton = true;

  if v_active_version <> 'student-t-v1' then
    raise exception 'puzzle rating model is not active' using errcode = '55000';
  end if;

  select skill_mean, skill_variance, skill_last_at
  into v_player_mean, v_player_variance, v_player_last_at
  from public.user_ratings
  where user_id = p_user_id;

  if not found then
    select coalesce(
      percentile_cont(0.5) within group (order by skill_mean),
      0
    )
    into v_player_mean
    from public.user_ratings
    where skill_model_version = v_active_version
      and skill_mean is not null;
    v_player_variance := 1;
    v_player_last_at := null;
  elsif exists (
    select 1
    from public.user_ratings
    where user_id = p_user_id
      and (
        skill_model_version is distinct from v_active_version
        or skill_mean is null
        or skill_variance is null
      )
  ) then
    raise exception 'player puzzle rating state mismatch' using errcode = '55000';
  end if;

  if exists (
    select 1
    from public.puzzles p
    where p.active = true
      and (
        p.skill_model_version is distinct from v_active_version
        or p.skill_prior_version is distinct from v_prior_version
        or p.skill_mean is null
        or p.skill_variance is null
      )
  ) then
    raise exception 'active puzzle rating state mismatch' using errcode = '55000';
  end if;

  v_player_variance := least(
    1.5,
    v_player_variance
      + case when v_player_last_at is null then 0 else 0.0005 end
      + case
          when v_player_last_at is null then 0
          else least(
            30,
            greatest(0, extract(epoch from (v_now - v_player_last_at)) / 86400)
          ) * 0.0002
        end
  );

  with histories as (
    select a.puzzle_id, max(a.created_at) as last_attempt_at
    from public.attempts a
    where a.user_id = p_user_id
      and a.rated = true
    group by a.puzzle_id
  ),
  evidence as (
    select
      p.id,
      p.tags,
      p.skill_variance as difficulty_variance,
      h.last_attempt_at,
      public.puzzle_student_t3_cdf(
        (v_player_mean - p.skill_mean)
          / sqrt(1 + v_player_variance + p.skill_variance)
      ) as predicted_solve_chance,
      coalesce(
        (
          select priority.tag
          from unnest(array[
            'spintuck',
            't-spin',
            's-spin',
            'z-spin',
            'l-spin',
            'j-spin',
            'spin',
            'tuck',
            'no-accommodation',
            'dig',
            'tetris',
            'burn',
            'tetris-ready',
            'well-maintenance',
            'clean-stacking',
            'avoid-i-dependency',
            'avoid-s-dependency',
            'avoid-z-dependency',
            'avoid-j-dependency',
            'avoid-l-dependency'
          ]::text[]) with ordinality as priority(tag, rank)
          where priority.tag = any(p.tags)
          order by priority.rank
          limit 1
        ),
        'plain'
      ) as dominant_tag
    from public.puzzles p
    left join histories h on h.puzzle_id = p.id
    where p.active = true
  ),
  ranked as (
    select
      e.*,
      case
        when not (e.id = any(coalesce(p_recent_ids, '{}'::uuid[])))
          and e.last_attempt_at is null
          and e.predicted_solve_chance between 0.2 and 0.8
          and e.difficulty_variance < 0.4 then 1
        when not (e.id = any(coalesce(p_recent_ids, '{}'::uuid[])))
          and e.last_attempt_at is null
          and e.predicted_solve_chance between 0.2 and 0.8
          and e.difficulty_variance >= 0.4 then 2
        when not (e.id = any(coalesce(p_recent_ids, '{}'::uuid[])))
          and (
            e.last_attempt_at is null
            or e.last_attempt_at <= v_now - interval '7 days'
          ) then 3
        when not (e.id = any(coalesce(p_recent_ids, '{}'::uuid[]))) then 4
        else 5
      end as lane,
      least(
        5,
        floor((abs(e.predicted_solve_chance - 0.5) + 0.000000000001) / 0.1)
      ) as match_bucket,
      (
        select count(*)
        from unnest(coalesce(p_recent_tags, '{}'::text[])) recent_tag
        where recent_tag = e.dominant_tag
      ) as recent_type_count,
      e.difficulty_variance
        * 4 * e.predicted_solve_chance * (1 - e.predicted_solve_chance)
        as calibration_information
    from evidence e
  )
  select r.id
  into v_chosen
  from ranked r
  order by
    r.lane,
    case
      when r.lane <> 3 then 0
      when least(0.999999999999, greatest(0, p_random)) < 0.2
        then case when r.last_attempt_at is null then 0 else 1 end
      else case when r.last_attempt_at is not null then 0 else 1 end
    end,
    r.match_bucket,
    r.recent_type_count,
    abs(r.predicted_solve_chance - 0.5),
    case when r.lane = 2 then r.calibration_information end desc nulls last,
    coalesce(r.last_attempt_at, v_now),
    r.calibration_information desc,
    r.id
  limit 1;

  if v_chosen is null then
    return;
  end if;

  return query
  select p.*
  from public.puzzle_public_rows p
  where p.id = v_chosen;
end;
$$;

-- Saves a rated attempt and moves both ratings.
create or replace function public.settle_puzzle_skill_attempt(
  p_attempt_id uuid,
  p_model_version text,
  p_user_id uuid,
  p_puzzle_id uuid,
  p_user_line jsonb,
  p_solved boolean,
  p_score double precision
)
returns table(
  attempt_id uuid,
  created_at timestamptz,
  rating_before double precision,
  rating_after double precision
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active_version text;
  v_active_prior_version text;
  v_player_exists boolean;
  v_player_mean double precision;
  v_player_variance double precision;
  v_player_last_at timestamptz;
  v_player_version text;
  v_puzzle_mean double precision;
  v_puzzle_variance double precision;
  v_puzzle_version text;
  v_prior_version text;
  v_previous_at timestamptz;
  v_at timestamptz := clock_timestamp();
  v_elapsed_days double precision;
  v_scale double precision;
  v_standardized double precision;
  v_signed_standardized double precision;
  v_observed_chance double precision;
  v_response double precision;
  v_density_slope double precision;
  v_information double precision;
  v_player_weight double precision;
  v_puzzle_weight double precision;
  v_player_trust double precision;
  v_player_delta double precision;
  v_puzzle_delta double precision;
  v_next_player_mean double precision;
  v_next_player_variance double precision;
  v_next_puzzle_mean double precision;
  v_next_puzzle_variance double precision;
  v_sign double precision;
  v_attempt_id uuid;
  v_existing_at timestamptz;
  v_existing_before double precision;
  v_existing_after double precision;
  v_existing_line jsonb;
  v_existing_solved boolean;
  v_existing_score double precision;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'puzzle_rating_wrong_owner' using errcode = '42501';
  end if;
  if p_attempt_id is null or p_model_version <> 'student-t-v1' then
    raise exception 'puzzle_rating_unknown_model';
  end if;
  if jsonb_typeof(p_user_line) <> 'array'
     or jsonb_array_length(p_user_line) not between 1 and 2
     or p_solved is null
     or (p_score is not null and p_score not between 0 and 100) then
    raise exception 'puzzle_rating_invalid_observation';
  end if;

  -- Two tabs can't rate at the same time.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select a.created_at, a.rating_before, a.rating_after,
         a.user_line, a.solved, a.score
    into v_existing_at, v_existing_before, v_existing_after,
         v_existing_line, v_existing_solved, v_existing_score
    from public.attempts a
   where a.id = p_attempt_id
     and a.user_id = p_user_id
     and a.puzzle_id = p_puzzle_id
     and a.rated = true
     and a.rating_model_version = p_model_version;
  if found then
    if v_existing_line is distinct from p_user_line
       or v_existing_solved is distinct from p_solved
       or v_existing_score is distinct from p_score then
      raise exception 'puzzle_rating_attempt_id_conflict' using errcode = '23505';
    end if;
    return query select p_attempt_id, v_existing_at, v_existing_before, v_existing_after;
    return;
  elsif exists (select 1 from public.attempts where id = p_attempt_id) then
    raise exception 'puzzle_rating_attempt_id_conflict' using errcode = '23505';
  end if;

  select active_version, prior_version
    into v_active_version, v_active_prior_version
    from public.puzzle_rating_model
   where singleton
   for share;
  if v_active_version is distinct from p_model_version then
    raise exception 'puzzle_rating_model_mismatch';
  end if;
  -- Two players on the same puzzle wait for each other here.
  select skill_mean, skill_variance, skill_model_version, skill_prior_version
    into v_puzzle_mean, v_puzzle_variance, v_puzzle_version, v_prior_version
    from public.puzzles
   where id = p_puzzle_id and active = true
   for update;
  if not found
     or v_puzzle_version is distinct from p_model_version
     or v_prior_version is distinct from v_active_prior_version then
    raise exception 'puzzle_rating_state_unavailable';
  end if;

  select skill_mean, skill_variance, skill_last_at, skill_model_version
    into v_player_mean, v_player_variance, v_player_last_at, v_player_version
    from public.user_ratings
   where user_id = p_user_id
   for update;
  v_player_exists := found;
  if v_player_exists then
    if v_player_version is distinct from p_model_version then
      raise exception 'puzzle_rating_player_model_mismatch';
    end if;
  else
    select coalesce(
      percentile_cont(0.5) within group (order by skill_mean),
      0
    )
    into v_player_mean
    from public.user_ratings
    where skill_model_version = p_model_version
      and skill_mean is not null;
    v_player_variance := 1;
  end if;

  if v_player_last_at is not null then
    v_elapsed_days := greatest(0, extract(epoch from v_at - v_player_last_at) / 86400);
    v_player_variance := least(
      1.5,
      v_player_variance + 0.0005 + least(v_elapsed_days, 30) * 0.0002
    );
  end if;
  select max(a.created_at) into v_previous_at
    from public.attempts a
   where a.user_id = p_user_id
     and a.puzzle_id = p_puzzle_id
     and a.rated = true;
  if v_previous_at is null then
    v_player_weight := 1;
    v_puzzle_weight := 1;
  else
    v_elapsed_days := greatest(0, extract(epoch from v_at - v_previous_at) / 86400);
    v_player_weight := 0.15 + 0.85 * (1 - exp(-v_elapsed_days / 7));
    v_puzzle_weight := 0.05;
  end if;

  v_scale := sqrt(1 + v_player_variance + v_puzzle_variance);
  v_standardized := (v_player_mean - v_puzzle_mean) / v_scale;
  v_sign := case when p_solved then 1 else -1 end;
  v_signed_standardized := v_sign * v_standardized;
  v_observed_chance := greatest(
    0.000000000001,
    public.puzzle_student_t3_cdf(v_signed_standardized)
  );
  v_response := (
    2 / (sqrt(3.0) * pi()) * power(1 + v_signed_standardized ^ 2 / 3, -2)
  ) / v_observed_chance;
  v_density_slope := 4 * v_signed_standardized / (3 + v_signed_standardized ^ 2);
  v_information := greatest(0, v_response * (v_response + v_density_slope));
  v_player_trust := least(1, greatest(0.05, 1 - 0.95 * v_puzzle_variance / 1.2));
  v_player_delta :=
    v_sign * (v_player_variance / v_scale) * v_response * v_player_weight * v_player_trust;
  if v_previous_at is not null then
    v_player_delta := least(greatest(v_player_delta, -100.0 / 2400), 100.0 / 2400);
  end if;
  v_puzzle_delta :=
    -v_sign * (v_puzzle_variance / v_scale) * v_response * v_puzzle_weight;
  v_next_player_mean := v_player_mean + v_player_delta;
  v_next_puzzle_mean := v_puzzle_mean + v_puzzle_delta;
  v_next_player_variance := greatest(
    0.05,
    v_player_variance * (
      1 - v_player_variance / v_scale ^ 2 * v_information * v_player_weight * v_player_trust
    )
  );
  v_next_puzzle_variance := greatest(
    0.025,
    v_puzzle_variance * (
      1 - v_puzzle_variance / v_scale ^ 2 * v_information * v_puzzle_weight
    )
  );

  if v_player_exists then
    update public.user_ratings
       set rating = 5000 + v_next_player_mean * 2400,
           skill_mean = v_next_player_mean,
           skill_variance = v_next_player_variance,
           skill_last_at = v_at,
           skill_model_version = p_model_version,
           updated_at = v_at
     where user_id = p_user_id;
  else
    insert into public.user_ratings (
      user_id, rating, skill_mean, skill_variance, skill_last_at, skill_model_version
    ) values (
      p_user_id,
      5000 + v_next_player_mean * 2400,
      v_next_player_mean,
      v_next_player_variance,
      v_at,
      p_model_version
    );
  end if;

  update public.puzzles
     set rating = 5000 + v_next_puzzle_mean * 2400,
         skill_mean = v_next_puzzle_mean,
         skill_variance = v_next_puzzle_variance,
         skill_model_version = p_model_version
   where id = p_puzzle_id;

  insert into public.attempts (
    id, user_id, puzzle_id, user_line, solved, score,
    rating_before, rating_after, rating_model_version, rated, created_at
  ) values (
    p_attempt_id, p_user_id, p_puzzle_id, p_user_line, p_solved, p_score,
    5000 + v_player_mean * 2400, 5000 + v_next_player_mean * 2400,
    p_model_version, true, v_at
  ) returning id into v_attempt_id;

  return query select
    v_attempt_id,
    v_at,
    5000 + v_player_mean * 2400,
    5000 + v_next_player_mean * 2400;
end;
$$;

create or replace function public.puzzle_star_stats(p_puzzle_id uuid)
returns table(avg double precision, count bigint)
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(avg(stars), 0)::double precision, count(*)::bigint
    from public.puzzle_star_ratings
    where puzzle_id = p_puzzle_id;
$$;

create or replace function public.puzzle_solve_stats(p_puzzle_id uuid)
returns table(total bigint, solved bigint)
language sql
security definer
stable
set search_path = public
as $$
  select count(*)::bigint, count(*) filter (where solved)::bigint
    from public.attempts
    where puzzle_id = p_puzzle_id;
$$;

-- ---------------------------------------------------------------------------------------------
-- Profiles and leaderboards. Players can't read each other's attempts or ratings directly, so these
-- hand out only the parts that are public.

create or replace function public.puzzle_rank_percentile()
returns table(rank bigint, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select rating from public.user_ratings where user_id = auth.uid()
  )
  select
    (
      select count(*) + 1
        from public.user_ratings ur, me
       where ur.rating > me.rating
    )::bigint as rank,
    (select count(*) from public.user_ratings)::bigint as total
  where exists (select 1 from me);
$$;

create or replace function public.player_puzzle_summary(p_user_id uuid)
returns table(
  rating double precision,
  rank bigint,
  total bigint,
  rated_count bigint,
  solved bigint,
  all_attempt_count bigint,
  all_solved bigint
)
language sql
security definer
stable
set search_path = public
as $$
  with
    me as (select rating from public.user_ratings where user_id = p_user_id),
    attempt_counts as (
      select
        count(*) filter (where rated)::bigint as rated_count,
        count(*) filter (where rated and solved)::bigint as solved,
        count(*)::bigint as all_attempt_count,
        count(*) filter (where solved)::bigint as all_solved
      from public.attempts
      where user_id = p_user_id
    )
  select
    (select rating from me)::double precision,
    case
      when exists (select 1 from me)
      then (select count(*) + 1 from public.user_ratings ur, me where ur.rating > me.rating)::bigint
      else null
    end,
    (select count(*) from public.user_ratings)::bigint,
    a.rated_count,
    a.solved,
    a.all_attempt_count,
    a.all_solved
  from attempt_counts a;
$$;

-- Only for yourself.
create or replace function public.player_miss_puzzle_ids(p_user_id uuid)
returns table(puzzle_id uuid)
language sql
security definer
stable
set search_path = public
as $$
  select a.puzzle_id
    from public.attempts a
   where a.user_id = p_user_id
     and (p_user_id = auth.uid() or auth.role() = 'service_role')
   group by a.puzzle_id
  having not bool_or(a.solved)
   order by min(a.created_at), a.puzzle_id;
$$;

-- A puzzle with two tags counts for both.
create or replace function public.player_type_accuracy(p_user_id uuid)
returns table(tag text, attempts bigint, solved bigint)
language sql
security definer
stable
set search_path = public
as $$
  select t.tag, count(*)::bigint, count(*) filter (where a.solved)::bigint
    from public.attempts a
    join public.puzzles p on p.id = a.puzzle_id
    cross join lateral unnest(p.tags) as t(tag)
   where a.user_id = p_user_id and a.rated
   group by t.tag;
$$;

create or replace function public.player_puzzle_trend(p_user_id uuid)
returns table(rating_after double precision, created_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select a.rating_after, a.created_at
    from public.attempts a
   where a.user_id = p_user_id and a.rating_after is not null
   order by a.created_at;
$$;

create or replace function public.player_recent_attempts(p_user_id uuid, p_limit int default 10)
returns table(id uuid, solved boolean, rating_before double precision, rating_after double precision, created_at timestamptz, tags text[])
language sql
security definer
stable
set search_path = public
as $$
  select a.id, a.solved, a.rating_before, a.rating_after, a.created_at,
         coalesce(p.tags, '{}'::text[]) as tags
    from public.attempts a
    left join public.puzzles p on p.id = a.puzzle_id
   where a.user_id = p_user_id
   order by a.created_at desc
   limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.player_puzzle_history(p_user_id uuid, p_limit int default 500)
returns table(id uuid, puzzle_id uuid, number int, difficulty double precision, solved boolean, rating_before double precision, rating_after double precision, created_at timestamptz, tags text[])
language sql
security definer
stable
set search_path = public
as $$
  select a.id, a.puzzle_id, p.number, p.rating, a.solved, a.rating_before, a.rating_after, a.created_at,
         coalesce(p.tags, '{}'::text[]) as tags
    from public.attempts a
    left join public.puzzles p on p.id = a.puzzle_id
   where a.user_id = p_user_id
   order by a.created_at desc
   limit least(greatest(p_limit, 1), 1000);
$$;

create or replace function public.puzzle_leaderboard(p_limit int default 50)
returns table(rank bigint, user_id uuid, rating double precision, solved bigint, accuracy double precision)
language sql
security definer
stable
set search_path = public
as $$
  with att as (
    select user_id,
           count(*) as rated_count,
           count(*) filter (where solved) as solved
      from public.attempts
     where rated
     group by user_id
  ),
  per_user as (
    -- You need a username and a rated puzzle to be on it.
    select
      ur.user_id,
      ur.rating,
      a.rated_count,
      a.solved
    from public.user_ratings ur
    join public.user_handles h on h.user_id = ur.user_id
    join att a on a.user_id = ur.user_id
    where a.rated_count > 0
  )
  select
    rank() over (order by rating desc) as rank,
    user_id, rating, solved,
    solved::double precision / rated_count as accuracy
  from per_user
  order by rating desc
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.player_solo_summary(p_user_id uuid)
returns table(best bigint, reached_level int, maxouts bigint, rollovers bigint, start_level int, games bigint, lines bigint)
language sql
security definer
stable
set search_path = public
as $$
  with g as (
    select score, level, start_level, lines
      from public.solo_games
     where user_id = p_user_id and test_game = false and game_type is null
  )
  select
    (select max(score) from g)::bigint,
    -- Topping out on the level you started at doesn't count as reaching it.
    (select max(level) from g where level > start_level)::int,
    (select count(*) from g where score >= 999999)::bigint,
    -- Gym's Classic score display wraps back to zeros here.
    (select count(*) from g where score >= 1600000)::bigint,
    (select mode() within group (order by start_level) from g)::int,
    (select count(*) from g)::bigint,
    (select coalesce(sum(lines), 0) from g)::bigint;
$$;

-- The game with the most lines, and the level it got to.
create or replace function public.player_solo_lines_best(p_user_id uuid)
returns table(lines int, level int)
language sql
security definer
stable
set search_path = public
as $$
  select lines, level
    from public.solo_games
   where user_id = p_user_id and test_game = false and game_type is null
   order by lines desc, score desc, played_at desc
   limit 1;
$$;

create or replace function public.player_pb_trend(p_user_id uuid)
returns table(pb bigint, played_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select
    max(score) over (order by played_at rows between unbounded preceding and current row)::bigint,
    played_at
    from public.solo_games
   where user_id = p_user_id and test_game = false and game_type is null
   order by played_at;
$$;

create or replace function public.player_recent_solo_games(p_user_id uuid, p_limit int default 10)
returns table(id uuid, score bigint, start_level int, game_type text, played_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select id, score, start_level, game_type, played_at
    from public.solo_games
   where user_id = p_user_id and test_game = false
   order by played_at desc
   limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.player_pal_summary(p_user_id uuid)
returns table(best bigint, lines bigint, games bigint)
language sql
security definer
stable
set search_path = public
as $$
  select
    max(score)::bigint,
    coalesce(max(lines), 0)::bigint,
    count(*)::bigint
    from public.solo_games
   where user_id = p_user_id and test_game = false and game_type = 'pal';
$$;

create or replace function public.player_level_pbs(p_user_id uuid)
returns table(start_level int, score bigint, lines int)
language sql
security definer
stable
set search_path = public
as $$
  with all_runs as (
    select start_level, score::bigint as score, lines
      from public.solo_games
     where user_id = p_user_id and test_game = false and game_type is null
    union all
    select m.start_level, r.score::bigint, r.lines
      from public.duel_results r
      join public.duel_matches m on m.id = r.match_id
     where r.user_id = p_user_id and r.end_reason <> 'abandoned'
    union all
    select start_level, score, lines
      from public.solo_level_pbs
     where user_id = p_user_id
  )
  select distinct on (start_level) start_level, score, lines
    from all_runs
   order by start_level, score desc, lines desc;
$$;

create or replace function public.solo_leaderboard(p_limit int default 50, p_l39_only boolean default false)
returns table(rank bigint, user_id uuid, best bigint, maxouts bigint, rollovers bigint, lines int, games bigint)
language sql
security definer
stable
set search_path = public
as $$
  with g as (
    select user_id, score, lines, level, played_at
      from public.solo_games
     where test_game = false and game_type is null
       and (p_l39_only = false or level <= 40)
       and exists (select 1 from public.user_handles h where h.user_id = solo_games.user_id)
  ),
  best_game as (
    select distinct on (user_id) user_id, score as best, lines, played_at
      from g
     order by user_id, score desc, played_at asc
  ),
  counts as (
    select user_id,
      count(*) filter (where score >= 999999) as maxouts,
      count(*) filter (where score >= 1600000) as rollovers,
      count(*) as games
    from g
    group by user_id
  )
  select
    rank() over (order by bg.best desc) as rank,
    bg.user_id, bg.best, c.maxouts, c.rollovers, bg.lines, c.games
  from best_game bg
  join counts c using (user_id)
  where bg.best > 0
  order by bg.best desc
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.player_solo_rank(p_user_id uuid, p_l39_only boolean default false)
returns table(rank bigint, total bigint, best bigint, maxouts bigint, rollovers bigint, lines int, games bigint)
language sql
security definer
stable
set search_path = public
as $$
  with g as (
    select user_id, score, lines, level, played_at
      from public.solo_games
     where test_game = false and game_type is null
       and (p_l39_only = false or level <= 40)
       and exists (select 1 from public.user_handles h where h.user_id = solo_games.user_id)
  ),
  best_game as (
    select distinct on (user_id) user_id, score as best, lines, played_at
      from g
     order by user_id, score desc, played_at asc
  ),
  counts as (
    select user_id,
      count(*) filter (where score >= 999999) as maxouts,
      count(*) filter (where score >= 1600000) as rollovers,
      count(*) as games
    from g
    group by user_id
  ),
  me as (
    select bg.best, bg.lines, c.maxouts, c.rollovers, c.games
      from best_game bg
      join counts c using (user_id)
     where bg.user_id = p_user_id and bg.best > 0
  )
  select
    (select count(*) + 1 from best_game bg2, me where bg2.best > me.best)::bigint,
    (select count(*) from best_game where best > 0)::bigint,
    me.best, me.maxouts, me.rollovers, me.lines, me.games
  from me;
$$;

-- ---------------------------------------------------------------------------------------------
-- Match results

-- Who won. duelOutcomeFor in duels.ts does the same thing, so change them together.
create or replace function public.duel_outcome(
  p_my_end text,
  p_opp_end text,
  p_bot_key text,
  p_bot_score int,
  p_my_score int,
  p_opp_score int,
  p_my_verified boolean,
  p_opp_verified boolean,
  p_created_at timestamptz
)
returns text
language sql
stable
set search_path = public
as $$
  select case
    -- Leaving is a loss for whoever left. If both did, it doesn't count.
    when p_my_end = 'abandoned' and p_opp_end = 'abandoned' then 'abandoned'
    when p_my_end = 'abandoned' then 'loss'
    when p_opp_end = 'abandoned' then 'win'
    when p_bot_key is not null and p_bot_score is not null then
      case
        -- If a result still hasn't come in after an hour, the game doesn't count.
        when p_my_score is null and p_created_at < now() - interval '1 hour' then 'void'
        when p_my_score is null then 'pending'
        when p_my_score > p_bot_score then 'win'
        when p_my_score < p_bot_score then 'loss'
        else 'draw'
      end
    -- Against a person, each side also has to have checked the other's replay.
    when (p_my_score is null or p_opp_score is null) and p_created_at < now() - interval '1 hour' then 'void'
    when p_my_score is null or p_opp_score is null then 'pending'
    when not (coalesce(p_my_verified, false) and coalesce(p_opp_verified, false)) then 'void'
    when p_my_score > p_opp_score then 'win'
    when p_my_score < p_opp_score then 'loss'
    else 'draw'
  end;
$$;

create or replace function public.player_duel_record(p_user_id uuid)
returns table(wins bigint, losses bigint, pending bigint)
language sql
security definer
stable
set search_path = public
as $$
  with my_matches as (
    select
      m.bot_key,
      m.bot_score,
      m.created_at        as created_at,
      mine.score          as my_score,
      mine.end_reason     as my_end,
      mine.verified_opponent as my_verified,
      theirs.score        as opp_score,
      theirs.end_reason   as opp_end,
      theirs.verified_opponent as opp_verified
    from public.duel_matches m
    left join public.duel_results mine
      on mine.match_id = m.id and mine.user_id = p_user_id
    left join lateral (
      select r.score, r.end_reason, r.verified_opponent
        from public.duel_results r
       where r.match_id = m.id and r.user_id <> p_user_id
       order by r.created_at
       limit 1
    ) theirs on true
    where m.rated = true
      and (m.player_a = p_user_id or m.player_b = p_user_id)
  ),
  classified as (
    select public.duel_outcome(
      my_end, opp_end, bot_key, bot_score,
      my_score, opp_score, my_verified, opp_verified, created_at
    ) as outcome
    from my_matches
  )
  select
    count(*) filter (where outcome = 'win')::bigint,
    count(*) filter (where outcome = 'loss')::bigint,
    count(*) filter (where outcome = 'pending')::bigint
  from classified;
$$;

-- The same thing for a whole leaderboard at once.
create or replace function public.player_duel_records(p_user_ids uuid[])
returns table(user_id uuid, wins bigint, losses bigint)
language sql
security definer
stable
set search_path = public
as $$
  with target as (
    -- Asking for the same player twice would double their record without this.
    select distinct unnest(p_user_ids) as user_id
  ),
  my_matches as (
    select
      t.user_id,
      m.bot_key,
      m.bot_score,
      m.created_at        as created_at,
      mine.score          as my_score,
      mine.end_reason     as my_end,
      mine.verified_opponent as my_verified,
      theirs.score        as opp_score,
      theirs.end_reason   as opp_end,
      theirs.verified_opponent as opp_verified
    from target t
    join public.duel_matches m
      on m.rated = true and (m.player_a = t.user_id or m.player_b = t.user_id)
    left join public.duel_results mine
      on mine.match_id = m.id and mine.user_id = t.user_id
    left join lateral (
      select r.score, r.end_reason, r.verified_opponent
        from public.duel_results r
       where r.match_id = m.id and r.user_id <> t.user_id
       order by r.created_at
       limit 1
    ) theirs on true
  ),
  classified as (
    select
      user_id,
      public.duel_outcome(
        my_end, opp_end, bot_key, bot_score,
        my_score, opp_score, my_verified, opp_verified, created_at
      ) as outcome
    from my_matches
  )
  select
    t.user_id,
    count(*) filter (where c.outcome = 'win')::bigint,
    count(*) filter (where c.outcome = 'loss')::bigint
  from target t
  left join classified c on c.user_id = t.user_id
  group by t.user_id;
$$;

-- Saves the new rating after a ranked game. Doing it twice for one game does nothing.
create or replace function public.record_duel_rating(
  p_match_id uuid,
  p_user_id uuid,
  p_rating double precision,
  p_deviation double precision,
  p_volatility double precision
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_stamped boolean;
  v_before double precision;
  v_rating double precision;
begin
  if v_uid is null then
    raise exception 'record_duel_rating: no session';
  end if;
  if p_user_id is distinct from v_uid then
    raise exception 'record_duel_rating: caller/session mismatch';
  end if;
  select rating_after is not null into v_stamped
    from public.duel_results
   where match_id = p_match_id and user_id = v_uid
   for update;
  if v_stamped is null then
    raise exception 'record_duel_rating: no result row for this match';
  end if;
  if v_stamped then
    return false;
  end if;
  -- One game moves a rating 160 points at most. packages/rating has the same limit.
  select rating into v_before from public.duel_ratings where user_id = v_uid for update;
  v_before := coalesce(v_before, 1500);
  v_rating := least(greatest(p_rating, v_before - 160), v_before + 160);
  insert into public.duel_ratings (user_id, rating, deviation, volatility, games, updated_at)
  values (
    v_uid,
    least(greatest(v_rating, 1), 5000),
    least(greatest(p_deviation, 1), 500),
    least(greatest(p_volatility, 0.0001), 1),
    1,
    now()
  )
  on conflict (user_id) do update
     set rating = excluded.rating,
         deviation = excluded.deviation,
         volatility = excluded.volatility,
         games = public.duel_ratings.games + 1,
         updated_at = now();
  update public.duel_results
     set rating_after = least(greatest(v_rating, 1), 5000)
   where match_id = p_match_id and user_id = v_uid;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Pro and admin

create or replace function public.is_premium()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.subscriptions
    where user_id = auth.uid()
      and status in ('trialing', 'active', 'past_due', 'comped')
  );
$$;

-- Keeps the Pro badge matched to the subscription.
create or replace function public.sync_paid_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.player_tags where user_id = old.user_id and tag = 'paid';
    return old;
  end if;
  if new.status in ('trialing', 'active', 'past_due', 'comped') then
    insert into public.player_tags (user_id, tag) values (new.user_id, 'paid')
    on conflict (user_id, tag) do nothing;
  else
    delete from public.player_tags where user_id = new.user_id and tag = 'paid';
  end if;
  return new;
end;
$$;
create or replace trigger subscriptions_sync_paid_tag
  after insert or update or delete on public.subscriptions
  for each row execute function public.sync_paid_tag();

-- Free accounts can keep 3 games.
create or replace function public.game_favorites_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_premium()
     and (select count(*) from public.game_favorites where user_id = new.user_id) >= 3 then
    raise exception 'favorites_full';
  end if;
  return new;
end;
$$;
create or replace trigger game_favorites_cap_trg
  before insert on public.game_favorites
  for each row execute function public.game_favorites_cap();

-- These three are behind the admin buttons on a profile.
create or replace function public.admin_player_grants(target uuid)
returns table (premium boolean, admin boolean, admin_eligible boolean, owner_admin boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select u.email into target_email
    from auth.users u
    where u.id = target
      and u.email_confirmed_at is not null
      and coalesce(u.is_anonymous, false) = false;
  return query select
    exists (
      select 1 from public.subscriptions s
      where s.user_id = target
        and s.status in ('trialing', 'active', 'past_due', 'comped')
    ),
    exists (select 1 from public.admin_emails a where a.email = target_email),
    target_email is not null,
    exists (
      select 1 from public.admin_emails a
      where a.email = target_email and a.note = 'owner'
    );
end;
$$;

create or replace function public.admin_set_comp(target uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if enabled then
    insert into public.subscriptions (user_id, provider, status)
    values (target, 'comp', 'comped')
    on conflict (user_id) do update set
      provider = 'comp', status = 'comped',
      current_period_end = null, cancel_at = null, updated_at = now();
  else
    delete from public.subscriptions where user_id = target and provider = 'comp';
  end if;
end;
$$;

create or replace function public.admin_set_admin(target uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select u.email into target_email
    from auth.users u
    where u.id = target
      and u.email_confirmed_at is not null
      and coalesce(u.is_anonymous, false) = false;
  if target_email is null then
    raise exception 'admin_needs_verified_email';
  end if;
  if enabled then
    insert into public.admin_emails (email, note)
    values (target_email, 'granted from site')
    on conflict (email) do nothing;
  else
    if exists (
      select 1 from public.admin_emails
      where email = target_email and note = 'owner'
    ) then
      raise exception 'owner_admin_locked';
    end if;
    delete from public.admin_emails where email = target_email;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Limits. Anyone can write to the database with the site's public key, so these stop someone from
-- filling it up. They're all well past what a person could do.

-- Used as (user column, time column, most per minute, most per day).
create or replace function public.enforce_insert_rate()
returns trigger as $$
declare
  user_col text := tg_argv[0];
  time_col text := tg_argv[1];
  per_minute int := tg_argv[2]::int;
  per_day int := tg_argv[3]::int;
  uid uuid;
  minute_count int;
  day_count int;
begin
  if auth.uid() is null then
    return new;
  end if;
  execute format('select ($1).%I::uuid', user_col) into uid using new;
  if uid is null then
    return new;
  end if;
  execute format(
    'select count(*) filter (where %1$I > now() - interval ''1 minute''), count(*)
       from public.%2$I where %3$I = $1 and %1$I > now() - interval ''24 hours''',
    time_col, tg_table_name, user_col)
    into minute_count, day_count
    using uid;
  if minute_count >= per_minute or day_count >= per_day then
    raise exception '% insert rate exceeded (caps: %/minute, %/day)',
      tg_table_name, per_minute, per_day;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create or replace trigger attempts_insert_rate
  before insert on public.attempts
  for each row execute function public.enforce_insert_rate('user_id', 'created_at', '60', '10000');
create or replace trigger solo_games_insert_rate
  before insert on public.solo_games
  for each row execute function public.enforce_insert_rate('user_id', 'played_at', '10', '500');
create or replace trigger duel_results_insert_rate
  before insert on public.duel_results
  for each row execute function public.enforce_insert_rate('user_id', 'created_at', '10', '500');
create or replace trigger duel_matches_insert_rate
  before insert on public.duel_matches
  for each row execute function public.enforce_insert_rate('created_by', 'created_at', '6', '300');
create or replace trigger client_errors_insert_rate
  before insert on public.client_errors
  for each row execute function public.enforce_insert_rate('user_id', 'created_at', '5', '50');

-- 20 MB of replays a day.
create or replace function public.enforce_solo_log_bytes()
returns trigger as $$
declare
  total bigint;
begin
  if auth.uid() is null then
    return new;
  end if;
  select coalesce(sum(length(inputs_gz)), 0) into total
    from public.solo_games
   where user_id = new.user_id and played_at > now() - interval '24 hours';
  if total + coalesce(length(new.inputs_gz), 0) > 20000000 then
    raise exception 'solo_games log byte budget exceeded (20MB/day)';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create or replace trigger solo_games_log_bytes
  before insert on public.solo_games
  for each row execute function public.enforce_solo_log_bytes();

create or replace function public.enforce_duel_log_bytes()
returns trigger as $$
declare
  total bigint;
begin
  if auth.uid() is null then
    return new;
  end if;
  select coalesce(sum(coalesce(length(inputs), 0) + coalesce(length(inputs_gz), 0)), 0) into total
    from public.duel_results
   where user_id = new.user_id and created_at > now() - interval '24 hours';
  if total + coalesce(length(new.inputs), 0) + coalesce(length(new.inputs_gz), 0) > 20000000 then
    raise exception 'duel_results log byte budget exceeded (20MB/day)';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create or replace trigger duel_results_log_bytes
  before insert on public.duel_results
  for each row execute function public.enforce_duel_log_bytes();

-- Crash reports with no user on them share one limit.
create or replace function public.enforce_anon_error_rate()
returns trigger as $$
declare
  minute_count int;
  day_count int;
begin
  if auth.role() is distinct from 'anon' then
    return new;
  end if;
  select count(*) filter (where created_at > now() - interval '1 minute'), count(*)
    into minute_count, day_count
    from public.client_errors
   where user_id is null and created_at > now() - interval '24 hours';
  if minute_count >= 30 or day_count >= 500 then
    raise exception 'client_errors anon insert rate exceeded (caps: 30/minute, 500/day)';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create or replace trigger client_errors_anon_rate
  before insert on public.client_errors
  for each row execute function public.enforce_anon_error_rate();

-- ---------------------------------------------------------------------------------------------
-- Who can read and change what. A table with no rule below is closed to everyone but the service
-- role. When a rule blocks an update, Supabase says it worked and changes nothing.

-- Start over each time, so a rule that was taken out of this file is really gone.
do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end;
$$;

grant select, insert, update, delete on all tables in schema public
  to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- Anyone can read these.
create policy puzzles_public_read on public.puzzles for select using (true);
create policy puzzle_rating_model_public_read on public.puzzle_rating_model for select using (true);
create policy user_handles_public_read on public.user_handles for select using (true);
create policy player_tags_public_read on public.player_tags for select using (true);
create policy player_profiles_public_read on public.player_profiles for select using (true);
create policy solo_games_public_read on public.solo_games for select using (true);
create policy duel_config_public_read on public.duel_config for select using (true);
create policy duel_ratings_public_read on public.duel_ratings for select using (true);
create policy duel_sets_public_read on public.duel_sets for select using (true);
create policy duel_matches_public_read on public.duel_matches for select using (true);
create policy duel_results_public_read on public.duel_results for select using (true);
create policy bot_personas_public_read on public.bot_personas for select using (true);
create policy bot_games_public_read on public.bot_games for select using (true);

-- The skill columns stay private.
revoke select on public.puzzles from anon, authenticated;
grant select (
  id, board, piece1, piece2, optimal_line, optimal_metrics, rating, deviation, volatility,
  created_at, colors, combos, accept_count, margin, tags, markers, number, active
) on public.puzzles to anon, authenticated;
revoke select on public.user_ratings from anon, authenticated;
grant select (user_id, rating, deviation, volatility, updated_at)
  on public.user_ratings to anon, authenticated;
revoke select on public.puzzle_rating_model from anon, authenticated;
grant select (singleton, active_version, updated_at)
  on public.puzzle_rating_model to anon, authenticated;

-- Your own things.
create policy user_prefs_select_own on public.user_prefs
  for select using (auth.uid() = user_id);
create policy user_prefs_insert_own on public.user_prefs
  for insert with check (auth.uid() = user_id);
create policy user_prefs_update_own on public.user_prefs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy player_profiles_insert_own on public.player_profiles
  for insert with check (auth.uid() = user_id);
create policy player_profiles_update_own on public.player_profiles
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy solo_games_insert_own on public.solo_games
  for insert with check (auth.uid() = user_id);
create policy solo_games_delete_own on public.solo_games
  for delete using (auth.uid() = user_id);

create policy solo_level_pbs_select_own on public.solo_level_pbs
  for select using (auth.uid() = user_id);
create policy solo_level_pbs_insert_own on public.solo_level_pbs
  for insert with check (auth.uid() = user_id);
create policy solo_level_pbs_update_own on public.solo_level_pbs
  for update using (auth.uid() = user_id);

create policy star_ratings_select_own on public.puzzle_star_ratings
  for select using (auth.uid() = user_id);
create policy star_ratings_insert_own on public.puzzle_star_ratings
  for insert with check (auth.uid() = user_id);
create policy star_ratings_update_own on public.puzzle_star_ratings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy game_favorites_select_own on public.game_favorites
  for select using (auth.uid() = user_id);
create policy game_favorites_insert_own on public.game_favorites
  for insert with check (auth.uid() = user_id);
create policy game_favorites_delete_own on public.game_favorites
  for delete using (auth.uid() = user_id);

create policy subscriptions_select_own on public.subscriptions
  for select using (auth.uid() = user_id);

-- Rated attempts and puzzle ratings only change through settle_puzzle_skill_attempt.
create policy user_ratings_select_own on public.user_ratings
  for select using (auth.uid() = user_id);
create policy attempts_select_own on public.attempts
  for select using (auth.uid() = user_id);
create policy attempts_insert_own on public.attempts
  for insert with check (auth.uid() = user_id and rated = false);

-- You need an account to pick a username or play ranked.
create policy user_handles_insert_own on public.user_handles
  for insert with check (
    auth.uid() = user_id
    and (
      coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
      or public.duel_guests_allowed()
    )
  );
create policy duel_sets_insert_participant on public.duel_sets
  for insert with check (
    auth.uid() in (player_a, player_b)
    and created_by = auth.uid()
    and (
      coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
      or public.duel_guests_allowed()
    )
  );
create policy duel_sets_update_participant on public.duel_sets
  for update using (auth.uid() in (player_a, player_b))
  with check (auth.uid() in (player_a, player_b));
create policy duel_matches_insert_participant on public.duel_matches
  for insert with check (
    auth.uid() in (player_a, player_b)
    and created_by = auth.uid()
    and (
      coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
      or public.duel_guests_allowed()
    )
  );
create policy duel_results_insert_own on public.duel_results
  for insert with check (
    auth.uid() = user_id
    and (
      coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
      or public.duel_guests_allowed()
    )
    and exists (
      select 1 from public.duel_matches m
      where m.id = match_id and auth.uid() in (m.player_a, m.player_b)
    )
  );

-- After a game the only thing you can change is whether the other side checked out.
create policy duel_results_update_own on public.duel_results
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke update on public.duel_results from anon, authenticated;
grant update (verified_opponent) on public.duel_results to anon, authenticated;
-- Match ratings only change through record_duel_rating.
revoke insert, update, delete on public.duel_ratings from anon, authenticated;

create policy client_errors_insert_own on public.client_errors
  for insert with check (auth.uid() = user_id);
create policy client_errors_insert_anon on public.client_errors
  for insert to anon with check (user_id is null);

-- Admins.
create policy admin_emails_select_own on public.admin_emails
  for select using (public.is_admin() and (auth.jwt() ->> 'email') = email);
create policy puzzles_admin_update on public.puzzles
  for update using (public.is_admin()) with check (public.is_admin());
create policy puzzle_flags_admin_insert on public.puzzle_flags
  for insert with check (auth.uid() = user_id and public.is_admin());
create policy puzzle_flags_admin_select on public.puzzle_flags
  for select using (public.is_admin());
create policy player_tags_admin_write on public.player_tags
  for all using (public.is_admin()) with check (public.is_admin());
create policy user_handles_admin_delete on public.user_handles
  for delete using (public.is_admin());

-- Functions the site doesn't call itself. Triggers still work without this permission.
revoke execute on function
  public.puzzle_student_t3_cdf(double precision),
  public.sync_paid_tag(),
  public.game_favorites_cap(),
  public.enforce_insert_rate(),
  public.enforce_solo_log_bytes(),
  public.enforce_duel_log_bytes(),
  public.enforce_anon_error_rate()
from public, anon, authenticated;
revoke execute on function
  public.admin_player_grants(uuid),
  public.admin_set_comp(uuid, boolean),
  public.admin_set_admin(uuid, boolean)
from public, anon;
