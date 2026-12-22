/**
 * Catches the case where one side of a denylist or an enum gets edited and the other is forgotten,
 * since nothing else in the type system can.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DOMINANT_TAG_PRIORITY, PIECES, PUZZLE_RATING_MODEL_VERSION } from '@trainer/core';

import {
  CARD_ACCENT_KEYS,
  CARD_STAT_KEYS,
  GLITCH_LEVEL_MAX,
  GLITCH_LEVEL_MIN,
  PLAYER_TAGS,
  SUBSCRIPTION_STATUSES,
} from './types.js';
import { BANNED_TERMS, normalizeUsername } from './username-filter.js';

const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql');
const schema = readFileSync(SCHEMA_PATH, 'utf8');

function quotedLiterals(fragment: string): string[] {
  return [...fragment.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

describe('schema.sql stays in sync with the TypeScript mirrors', () => {
  it('pins the atomic puzzle-skill settlement to the production model version', () => {
    expect(schema).toContain(`'${PUZZLE_RATING_MODEL_VERSION}'`);
    expect(schema).toMatch(/create or replace function public\.settle_puzzle_skill_attempt\(/);
    expect(schema).toMatch(/insert into public\.attempts[\s\S]*?rating_model_version/);
    expect(schema).toMatch(/update public\.user_ratings[\s\S]*?skill_model_version/);
    expect(schema).toMatch(/update public\.puzzles[\s\S]*?skill_model_version/);
    expect(schema).toMatch(/max\(a\.created_at\)[\s\S]*?and a\.rated = true/);
    expect(schema).toMatch(/id = p_attempt_id[\s\S]*?return query/);
    expect(schema).toContain('rating_before');
    expect(schema).toMatch(
      /player_recent_attempts[\s\S]*?returns table\([\s\S]*?rating_before double precision/,
    );
    expect(schema).toMatch(
      /player_puzzle_history[\s\S]*?returns table\([\s\S]*?rating_before double precision/,
    );
    expect(schema).toContain('revoke select on public.user_ratings from anon, authenticated');
  });

  it('handle_is_allowed denylist matches BANNED_TERMS (username-filter.ts)', () => {
    const match = schema.match(
      /create or replace function public\.handle_is_allowed[\s\S]*?unnest\(array\[([\s\S]*?)\]\)/,
    );
    expect(match, 'handle_is_allowed denylist array not found in schema.sql').not.toBeNull();
    expect(quotedLiterals(match![1])).toEqual([...BANNED_TERMS]);
  });

  it('handle_normalize translate() args match normalizeUsername (username-filter.ts)', () => {
    const match = schema.match(
      /translate\(translate\(lower\(h\), '([^']*)', '([^']*)'\), '([^']*)', '([^']*)'\)/,
    );
    expect(match, 'handle_normalize translate() calls not found in schema.sql').not.toBeNull();
    const [, stripFrom, stripTo, leetFrom, leetTo] = match!;
    const sqlNormalize = (username: string): string => {
      let out = username.toLowerCase();
      // translate(x, stripFrom, '') deletes every char of stripFrom.
      for (const separator of stripFrom) out = out.split(separator).join(stripTo);
      return [...out]
        .map((c) => {
          const i = leetFrom.indexOf(c);
          return i >= 0 ? leetTo[i] : c;
        })
        .join('');
    };
    // Every digit that stands for a letter, and the ones that don't.
    const candidates = [
      'ShIt',
      's-h-i-t',
      's_h_i_t',
      'sh1t',
      'a55hole',
      'level29',
      'AB_CD-01345',
      'tYc00n-78',
      '2-6_9',
    ];
    const violations = candidates.filter((c) => normalizeUsername(c) !== sqlNormalize(c));
    expect(violations, 'normalizeUsername diverges from schema handle_normalize').toEqual([]);
  });

  it('player_tags CHECK list matches PLAYER_TAGS (types.ts)', () => {
    const match = schema.match(/tag text not null check \(tag in \(([^)]+)\)\)/);
    expect(match, 'player_tags CHECK list not found in schema.sql').not.toBeNull();
    expect(quotedLiterals(match![1])).toEqual([...PLAYER_TAGS]);
  });

  it('player_profiles avatar_piece CHECK list matches core PIECES', () => {
    const match = schema.match(/avatar_piece text check \(avatar_piece in \(([^)]+)\)\)/);
    expect(match, 'player_profiles avatar_piece CHECK not found in schema.sql').not.toBeNull();
    expect(quotedLiterals(match![1])).toEqual([...PIECES]);
  });

  it('player_profiles glitch_level range matches GLITCH_LEVEL_MIN/MAX (types.ts)', () => {
    const match = schema.match(
      /glitch_level smallint check \(glitch_level between (\d+) and (\d+)\)/,
    );
    expect(match, 'player_profiles glitch_level range not found in schema.sql').not.toBeNull();
    expect(Number(match![1])).toBe(GLITCH_LEVEL_MIN);
    expect(Number(match![2])).toBe(GLITCH_LEVEL_MAX);
  });

  it('player_profiles card slot CHECK lists match CARD_STAT_KEYS (types.ts)', () => {
    const match = schema.match(/player_profiles_card_slots_check check \(([\s\S]*?)\n\);/);
    expect(match, 'player_profiles card slots CHECK not found in schema.sql').not.toBeNull();
    // Three slot columns, each pinned to the same list; every slot's literals must equal
    // CARD_STAT_KEYS.
    const perSlot = [
      ...match![1].matchAll(/card_slot_\d is null or card_slot_\d in \(([\s\S]*?)\)\)/g),
    ];
    expect(perSlot.length, 'expected three slot CHECK clauses').toBe(3);
    for (const clause of perSlot) {
      expect(quotedLiterals(clause[1])).toEqual([...CARD_STAT_KEYS]);
    }
  });

  it('player_profiles card_accent CHECK list matches CARD_ACCENT_KEYS (types.ts)', () => {
    const match = schema.match(/card_accent is null or card_accent in \(([^)]+)\)/);
    expect(match, 'player_profiles card_accent CHECK not found in schema.sql').not.toBeNull();
    expect(quotedLiterals(match![1])).toEqual([...CARD_ACCENT_KEYS]);
  });

  it('subscriptions status CHECK list matches SUBSCRIPTION_STATUSES (types.ts)', () => {
    const match = schema.match(/status text not null check \(status in \(([^)]+)\)\)/);
    expect(match, 'subscriptions status CHECK not found in schema.sql').not.toBeNull();
    expect(quotedLiterals(match![1])).toEqual([...SUBSCRIPTION_STATUSES]);
  });

  it('matchmade_puzzle_skill ranks puzzle types the same way the site does', () => {
    const fn = schema.match(
      /create or replace function public\.matchmade_puzzle_skill\(([\s\S]*?)\n\$\$;/,
    );
    expect(fn, 'matchmade_puzzle_skill function not found in schema.sql').not.toBeNull();
    const body = fn![1];
    const priority = body.match(/from unnest\(array\[([\s\S]*?)\]::text\[\]\) with ordinality/);
    expect(priority, 'skill matchmaker dominant-tag priority not found').not.toBeNull();
    expect(quotedLiterals(priority![1])).toEqual([...DOMINANT_TAG_PRIORITY]);
    expect(body).toContain('where a.user_id = p_user_id\n      and a.rated = true');
    expect(body).toContain('abs(r.predicted_solve_chance - 0.5)');
  });

  it('the public puzzle projection omits precise state and provenance', () => {
    const view = schema.match(
      /create or replace view public\.puzzle_public_rows[\s\S]*?as\nselect([\s\S]*?)\nfrom public\.puzzles;/,
    );
    expect(view, 'puzzle_public_rows view not found').not.toBeNull();
    expect(view![1]).not.toContain('skill_mean');
    expect(view![1]).not.toContain('skill_variance');
    expect(view![1]).not.toContain('skill_model_version');
    expect(view![1]).not.toContain('skill_prior_version');
    expect(schema).toContain('revoke select on public.puzzles from anon, authenticated;');
  });
});
