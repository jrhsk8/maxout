/** Starts StackRabbit, restarts it when it crashes, and stops it. */

import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';

import { StackRabbitClient } from '../engine/index.js';
import { REPO_ROOT } from './repo-env.js';

export interface ManagedEngine {
  engine: StackRabbitClient;
  ensureEngine(): Promise<boolean>;
  recoverEngine(): Promise<boolean>;
  /** Leaves it alone if it was already running. */
  killEngine(): void;
  diagnostic(): string | null;
  stats(): ManagedEngineStats;
}

export interface ManagedEngineStats {
  starts: number;
  restarts: number;
}

// So they all get closed when this ends.
const liveManagedEngines = new Set<{ killEngine(): void }>();
let shutdownHandlersRegistered = false;

function registerShutdownHandlersOnce(): void {
  if (shutdownHandlersRegistered) return;
  shutdownHandlersRegistered = true;
  process.on('exit', () => {
    for (const e of liveManagedEngines) e.killEngine();
  });
  process.on('SIGINT', () => {
    for (const e of liveManagedEngines) e.killEngine();
    process.exit(1);
  });
  process.on('SIGTERM', () => {
    for (const e of liveManagedEngines) e.killEngine();
    process.exit(1);
  });
}

/** The engine crashes on some boards, so this starts it again. It gives up after a few in a row. */
export function createManagedStackRabbit(
  port = 3000,
  urlOverride?: string,
  manageProcessSignals = true,
): ManagedEngine {
  const engineUrl =
    urlOverride ??
    (port === 3000
      ? (process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000')
      : `http://127.0.0.1:${port}`);
  // Has to be the port the client uses.
  if (port === 3000) port = Number(new URL(engineUrl).port || '3000');
  const engine = new StackRabbitClient({ baseUrl: engineUrl });
  // For trying another version next to this one.
  const srDir = join(REPO_ROOT, 'engines', process.env.STACKRABBIT_DIR ?? 'stackrabbit');
  const srApp = join(srDir, 'built', 'src', 'server', 'app.js');
  const sr: { proc: ChildProcess | null } = { proc: null };
  let consecutiveCrashes = 0;
  let lastDiagnostic: string | null = null;
  let childOutput = '';
  let starts = 0;
  let restarts = 0;
  let observedOnline = false;
  const MAX_CONSECUTIVE_CRASHES = 5;

  const rememberOutput = (chunk: unknown): void => {
    childOutput = `${childOutput}${String(chunk)}`.slice(-4_000);
  };

  // Only stops it for a restart. `killEngine` stops it for good.
  function killSpawnedProcess(): void {
    if (!sr.proc) return;
    const pid = sr.proc.pid;
    sr.proc.kill('SIGKILL');
    sr.proc = null;
    if (pid && process.platform === 'win32') {
      try {
        spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        // Best-effort: the process may already be gone.
      }
    }
  }
  function killEngine(): void {
    killSpawnedProcess();
    liveManagedEngines.delete(managedEngine);
  }
  async function ensureEngine(): Promise<boolean> {
    if (await engine.ping()) {
      observedOnline = true;
      consecutiveCrashes = 0;
      lastDiagnostic = null;
      return true;
    }
    consecutiveCrashes++;
    if (consecutiveCrashes > MAX_CONSECUTIVE_CRASHES) return false;
    killSpawnedProcess();
    if (observedOnline || starts > 0) restarts++;
    starts++;
    console.log(`(re)starting StackRabbit :${port}… (crash #${consecutiveCrashes})`);
    try {
      const child = spawn(process.execPath, [srApp], {
        cwd: srDir,
        env: { ...process.env, PORT: String(port) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      sr.proc = child;
      childOutput = '';
      child.stdout?.on('data', rememberOutput);
      child.stderr?.on('data', rememberOutput);
      child.on('error', (error) => {
        lastDiagnostic = `child spawn error: ${error.message}`;
        if (sr.proc === child) sr.proc = null;
      });
      child.on('exit', (code, signal) => {
        lastDiagnostic = `child exited ${code ?? signal ?? 'unknown'}${childOutput ? `: ${childOutput.trim()}` : ''}`;
        if (sr.proc === child) sr.proc = null;
      });
    } catch (error) {
      lastDiagnostic = `child spawn threw: ${error instanceof Error ? error.message : String(error)}`;
      return false;
    }
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (await engine.ping()) {
        observedOnline = true;
        consecutiveCrashes = 0;
        lastDiagnostic = null;
        return true;
      }
    }
    lastDiagnostic ??= `startup timed out on ${engineUrl}${childOutput ? `: ${childOutput.trim()}` : ''}`;
    return false;
  }
  async function recoverEngine(): Promise<boolean> {
    const retiredOwnedProcess = sr.proc !== null;
    killSpawnedProcess();
    if (retiredOwnedProcess) {
      for (let attempt = 0; attempt < 10 && (await engine.ping()); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    return ensureEngine();
  }
  const managedEngine: ManagedEngine = {
    engine,
    ensureEngine,
    recoverEngine,
    killEngine,
    diagnostic: () => lastDiagnostic,
    stats: () => ({ starts, restarts }),
  };
  liveManagedEngines.add(managedEngine);
  if (manageProcessSignals) registerShutdownHandlersOnce();
  return managedEngine;
}

export const MAX_ENGINE_POOL = 14;

export function stackRabbitPoolUrls(
  size: number,
  configuredUrl = process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000',
): string[] {
  const n = Math.max(1, Math.min(MAX_ENGINE_POOL, Math.floor(size)));
  const base = new URL(configuredUrl);
  const basePort = Number(base.port || (base.protocol === 'https:' ? '443' : '80'));
  return Array.from({ length: n }, (_, index) => {
    const url = new URL(base);
    url.port = String(basePort + index);
    return url.toString().replace(/\/$/, '');
  });
}

export function createStackRabbitPool(size: number): {
  engines: ManagedEngine[];
  killAll(): void;
};
export function createStackRabbitPool(
  size: number,
  options: { manageProcessSignals?: boolean },
): {
  engines: ManagedEngine[];
  killAll(): void;
};
export function createStackRabbitPool(
  size: number,
  options: { manageProcessSignals?: boolean } = {},
): {
  engines: ManagedEngine[];
  killAll(): void;
} {
  const urls = stackRabbitPoolUrls(size);
  const engines = urls.map((url) =>
    createManagedStackRabbit(Number(new URL(url).port), url, options.manageProcessSignals ?? true),
  );
  return {
    engines,
    killAll: () => {
      for (const e of engines) e.killEngine();
    },
  };
}
