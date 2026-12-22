#!/usr/bin/env node
/**
 * Runs the tests. Vitest sometimes crashes after everything has passed, so a crash gets another try.
 * A real failure never does.
 *
 *   npm test -- packages/core
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkgJsonPath = require.resolve('vitest/package.json');
const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
const binRel = typeof pkgJson.bin === 'string' ? pkgJson.bin : pkgJson.bin.vitest;
const vitestBin = join(dirname(pkgJsonPath), binRel);

const forwarded = process.argv.slice(2);
const MAX_ATTEMPTS = 3;
// ERR_IPC_CHANNEL_CLOSED is Vitest losing touch with one of its workers.
const CRASH =
  /RepresentationChangerError|Fatal error in|Native stack trace|V8_Fatal|FailureMessage Object|SIGSEGV|SIGABRT|ERR_IPC_CHANNEL_CLOSED/;

/** Says up front whether the database and engine tests can run. Otherwise they skip without a word. */
async function liveGates() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anyKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY;
  const creds = Boolean(url && anyKey);
  let engine = false;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const base = process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000';
    const res = await fetch(`${base.replace(/\/$/, '')}/ping`, { signal: ctl.signal });
    clearTimeout(timer);
    engine = res.ok;
  } catch {
    engine = false;
  }
  console.error(
    `[run-tests] live gates: Supabase creds ${creds ? 'PRESENT' : 'ABSENT (RLS/persistence suites will skip)'}` +
      ` · StackRabbit ${engine ? 'UP' : 'DOWN (live-engine suites will skip)'}`,
  );
  return { creds, engine };
}

/** Runs Vitest once and keeps what it printed. */
function runOnce() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [vitestBin, 'run', ...forwarded], {
      stdio: ['inherit', 'pipe', 'pipe'],
    });
    let out = '';
    const tee = (stream, dest) => {
      stream.on('data', (d) => {
        out += d.toString();
        dest.write(d);
      });
    };
    tee(child.stdout, process.stdout);
    tee(child.stderr, process.stderr);
    child.on('close', (code, signal) => resolve({ code, signal, out }));
  });
}

/** Whether a run crashed, rather than failed. */
function isV8Crash({ code, signal, out }) {
  return code !== 0 && (signal != null || CRASH.test(out));
}

/** Says how many tests were skipped, and why. */
function reportSkips(out, gates) {
  const m = out.match(/Tests\s+.*?(\d+)\s+skipped/);
  const skipped = m ? Number(m[1]) : 0;
  if (skipped === 0) return;
  const why = [!gates.creds ? 'no Supabase creds' : null, !gates.engine ? 'no StackRabbit' : null]
    .filter(Boolean)
    .join(' + ');
  console.error(
    `\n[run-tests] NOTE: ${skipped} tests skipped${why ? ` (${why})` : ''}. ` +
      `The database and engine tests did not run.`,
  );
}

/** Runs the tests, trying again after a crash. Returns the exit code. */
async function main() {
  const gates = await liveGates();
  let result;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    result = await runOnce();
    if (result.code === 0) {
      reportSkips(result.out, gates);
      return 0;
    }
    if (!isV8Crash(result)) return result.code ?? 1;
    console.error(
      `\n[run-tests] vitest aborted with a flaky V8 crash (attempt ${attempt}/${MAX_ATTEMPTS}); retrying...\n`,
    );
  }
  console.error('[run-tests] V8 crash persisted across retries; reporting failure.');
  return result.code ?? 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
