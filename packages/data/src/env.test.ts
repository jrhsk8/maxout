/** Checks the Supabase credential-resolution alias chain. */

import { describe, expect, it } from 'vitest';

import { maybeSupabaseCreds, resolveSupabaseCreds } from './env.js';

describe('resolveSupabaseCreds (the one credential-resolution seam)', () => {
  it('resolves the canonical names', () => {
    const env = {
      SUPABASE_URL: 'https://x',
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'svc',
    };
    expect(resolveSupabaseCreds('anon', env)).toEqual({ url: 'https://x', key: 'anon' });
    expect(resolveSupabaseCreds('service', env)).toEqual({ url: 'https://x', key: 'svc' });
  });

  it('honours every historical alias', () => {
    const env = {
      VITE_SUPABASE_URL: 'https://vite',
      SUPABASE_PUBLISHABLE_KEY: 'pub',
      SUPABASE_SECRET_KEY: 'secret',
    };
    expect(resolveSupabaseCreds('anon', env)).toEqual({ url: 'https://vite', key: 'pub' });
    expect(resolveSupabaseCreds('service', env)).toEqual({ url: 'https://vite', key: 'secret' });
  });

  it('prefers the canonical name over an alias when both are set', () => {
    const env = {
      SUPABASE_URL: 'https://x',
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_PUBLISHABLE_KEY: 'pub',
    };
    expect(resolveSupabaseCreds('anon', env).key).toBe('anon');
  });

  it('prefer-service falls back to the anon key for read-mostly ops scripts', () => {
    const env = { SUPABASE_URL: 'https://x', SUPABASE_ANON_KEY: 'anon' };
    expect(resolveSupabaseCreds('prefer-service', env).key).toBe('anon');
    expect(
      resolveSupabaseCreds('prefer-service', { ...env, SUPABASE_SERVICE_ROLE_KEY: 'svc' }).key,
    ).toBe('svc');
  });

  it('fails loudly, naming the accepted spellings, never a downstream type error', () => {
    expect(() => resolveSupabaseCreds('anon', {})).toThrow(/SUPABASE_URL/);
    expect(() => resolveSupabaseCreds('anon', { SUPABASE_URL: 'https://x' })).toThrow(
      /SUPABASE_ANON_KEY/,
    );
    expect(() => resolveSupabaseCreds('service', { SUPABASE_URL: 'https://x' })).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  it('maybeSupabaseCreds returns null instead of throwing (the skipIf gate)', () => {
    expect(maybeSupabaseCreds('service', {})).toBeNull();
    expect(
      maybeSupabaseCreds('service', { SUPABASE_URL: 'https://x', SUPABASE_SERVICE_ROLE_KEY: 's' }),
    ).toEqual({ url: 'https://x', key: 's' });
  });
});
