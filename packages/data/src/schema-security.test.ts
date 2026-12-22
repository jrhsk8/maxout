/** Security pins on schema.sql, read as text. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql');
const schema = readFileSync(SCHEMA_PATH, 'utf8');

function functionBody(name: string): string {
  const start = schema.indexOf(`create or replace function public.${name}(`);
  expect(start, `${name} not found in schema.sql`).toBeGreaterThanOrEqual(0);
  const open = schema.indexOf('as $$', start);
  return schema.slice(open, schema.indexOf('$$;', open + 5));
}

describe('schema.sql security rules', () => {
  it('reads admin email verification from auth.users, never from player-writable metadata', () => {
    const body = functionBody('is_admin');
    expect(body).not.toContain('user_metadata');
    expect(body).toContain('email_confirmed_at is not null');
    expect(body).toContain('u.id = auth.uid()');
  });

  it('gives clients no direct write path onto duel_ratings', () => {
    expect(schema).not.toMatch(
      /create policy \w+ on public\.duel_ratings\s+for (insert|update|all)/,
    );
    expect(schema).toContain(
      'revoke insert, update, delete on public.duel_ratings from anon, authenticated;',
    );
  });

  it('lets a player update only verified_opponent on their own duel result', () => {
    expect(schema).toContain('revoke update on public.duel_results from anon, authenticated;');
    expect(schema).toContain(
      'grant update (verified_opponent) on public.duel_results to anon, authenticated;',
    );
  });
});
