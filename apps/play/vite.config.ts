/** Builds the site. The base has to stay `/`, or deep links load broken files. */

import { readFileSync, writeFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * The browser blocks any address that isn't listed in `_headers`, so the database this build uses
 * has to go in there.
 */
function allowDatabase(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'allow-database',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir) return;
      const host = supabaseUrl ? new URL(supabaseUrl).host : '';
      const file = `${dir}/_headers`;
      const text = readFileSync(file, 'utf8');
      if (!text.includes('DATABASE')) throw new Error('_headers has no DATABASE to fill in');
      writeFileSync(file, text.replaceAll('DATABASE', host ? `https://${host} wss://${host}` : ''));
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: '/',
  plugins: [react(), allowDatabase(loadEnv(mode, import.meta.dirname).VITE_SUPABASE_URL)],
  build: {
    outDir: 'dist',
  },
}));
