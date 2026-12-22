#!/usr/bin/env node
/**
 * `npm run dev:local`: runs the site against the database `npx supabase start` made on this
 * computer, even if apps/play/.env.local names a real one. Extra arguments go to Vite.
 */
import { spawn } from 'node:child_process';

const LOCAL_URL = 'http://127.0.0.1:54321';
// Supabase gives every local database this same key. It isn't a secret.
const LOCAL_ANON_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

const env = {
  ...process.env,
  VITE_SUPABASE_URL: process.env.LOCAL_SUPABASE_URL || LOCAL_URL,
  VITE_SUPABASE_ANON_KEY: process.env.LOCAL_SUPABASE_ANON_KEY || LOCAL_ANON_KEY,
};
console.log(`using ${env.VITE_SUPABASE_URL}`);

const child = spawn(
  'npm',
  ['run', 'dev', '--workspace', '@trainer/play', '--', ...process.argv.slice(2)],
  { stdio: 'inherit', env, shell: process.platform === 'win32' },
);
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
