/** Finds the Supabase keys. */

export interface SupabaseCreds {
  url: string;
  key: string;
}

export type SupabaseRole = 'anon' | 'service' | 'prefer-service';

const URL_NAMES = ['SUPABASE_URL', 'VITE_SUPABASE_URL'] as const;
const ANON_NAMES = [
  'SUPABASE_ANON_KEY',
  'SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_ANON_KEY',
] as const;
const SERVICE_NAMES = ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'] as const;

function firstOf(
  env: Record<string, string | undefined>,
  names: readonly string[],
): string | undefined {
  for (const name of names) {
    const v = env[name];
    if (v) return v;
  }
  return undefined;
}

export function resolveSupabaseCreds(
  role: SupabaseRole = 'anon',
  env: Record<string, string | undefined> = process.env,
): SupabaseCreds {
  const url = firstOf(env, URL_NAMES);
  if (!url) throw new Error(`Supabase URL missing: set one of ${URL_NAMES.join(' / ')}`);
  const anon = firstOf(env, ANON_NAMES);
  const service = firstOf(env, SERVICE_NAMES);
  const key = role === 'anon' ? anon : role === 'service' ? service : (service ?? anon);
  if (!key) {
    const wanted =
      role === 'anon'
        ? ANON_NAMES.join(' / ')
        : role === 'service'
          ? SERVICE_NAMES.join(' / ')
          : [...SERVICE_NAMES, ...ANON_NAMES].join(' / ');
    throw new Error(`Supabase ${role} key missing: set one of ${wanted}`);
  }
  return { url, key };
}

export function maybeSupabaseCreds(
  role: SupabaseRole = 'anon',
  env: Record<string, string | undefined> = process.env,
): SupabaseCreds | null {
  try {
    return resolveSupabaseCreds(role, env);
  } catch {
    return null;
  }
}
