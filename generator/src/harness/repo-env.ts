/** Finds the repo and loads the passwords file. */

import { lstatSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ws from 'ws';

export const REPO_ROOT = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));

/** Outside the repo, so the keys can never end up in a commit. */
export const OPS_ENV_PATH = join(
  process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'),
  'nes-tetris-trainer',
  'env',
);

// Parses KEY=value lines into process.env without overwriting vars that are already set.
function loadEnvFile(path: string): boolean {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return false;
  }
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const key = t.slice(0, i).trim();
    if (!process.env[key])
      process.env[key] = t
        .slice(i + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '');
  }
  return true;
}

/** Adds WebSocket on Node versions that don't have it, because supabase-js needs one. */
export function loadRepoEnv(): string {
  Object.assign(globalThis, { WebSocket: (globalThis as { WebSocket?: unknown }).WebSocket ?? ws });
  loadEnvFile(OPS_ENV_PATH);
  const legacy = join(REPO_ROOT, '.env');
  if (loadEnvFile(legacy) && !isSymlink(legacy)) {
    console.error(
      `WARN: live secrets sit in the repo tree (${legacy}); move them to ${OPS_ENV_PATH}`,
    );
  }
  return REPO_ROOT;
}

// A link to a file somewhere else is fine.
function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}
