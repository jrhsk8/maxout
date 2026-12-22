/** Plays batches of bot games. Every script uses this one, so their numbers can be compared. */

import { DUEL_CAP_LEVEL } from '@trainer/data';
import { replayNesGame } from '@trainer/game';

import { StackRabbitClient } from '../engine/client.js';
import { createStackRabbitPool, type ManagedEngine } from '../gen-harness.js';
import { type GhostGame, type GhostOptions, type PilotEngine, playGhostGame } from './pilot.js';
import { type BotPersona, createRng } from './player-model.js';

// --- Seeds + medians ---

export function seedFromBytes(bytes: readonly number[]): string {
  return bytes
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** Always the same seeds, so results before and after a change can be compared. */
export function fixedSeeds(count: number, streamKey = 'batch-stats-seeds-v1'): string[] {
  const rng = createRng(streamKey);
  const seeds: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = [1 + Math.floor(rng() * 255), Math.floor(rng() * 256), Math.floor(rng() * 256)];
    seeds.push(seedFromBytes(bytes));
  }
  return seeds;
}

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

// --- Oracle pseudo-personas (the calibration instrument) ---

/** Bots that never make a mistake. They show how good the engine is by itself. */
export const ORACLE_KEYS = [
  'oracle',
  'oracle-roll',
  'oracle-burn',
  'oracle-das',
  'oracle-das-burn',
  'oracle-po',
  'oracle-das-po',
] as const;

export function isOracleKey(key: string): boolean {
  return (ORACLE_KEYS as readonly string[]).includes(key);
}

export function flawlessPersona(over: Partial<BotPersona>): BotPersona {
  return {
    key: 'flawless',
    name: 'flawless',
    seedRating: 0,
    homeLevels: [18],
    baseErrorRate: 0,
    recoveryFactor: 1,
    perGameVolatility: 0,
    secondGuessRate: 0,
    tuckSkill: 1,
    burnHeight: 99,
    readyTolerance: 8,
    speed: { das: true, reactionFrames: [0, 0], softDrop: 'never' },
    quirks: {},
    ...over,
  };
}

export function oraclePersona(key: string): BotPersona {
  return flawlessPersona({
    key,
    name: key,
    burnHeight: key.endsWith('burn') ? 18 : 99,
    speed: key.includes('das')
      ? { das: true, reactionFrames: [0, 0], softDrop: 'never' }
      : { das: false, tapFrames: 2, reactionFrames: [0, 0], softDrop: 'never' },
  });
}

export function oracleGhostOptions(
  key: string,
): Pick<GhostOptions, 'pureEngine' | 'interventions'> {
  return {
    // The '-burn' ones still get our extra burning rules.
    pureEngine: isOracleKey(key) && !key.endsWith('burn'),
    interventions: key === 'oracle-roll' ? 'roll-only' : 'all',
  };
}

/** The playout count an oracle key implies (the '-po' lookahead variants). */
export function oraclePlayoutCount(key: string): number | undefined {
  return key.endsWith('-po') ? 49 : undefined;
}

// --- The pool driver ---

/** One (persona, seed, level) unit of work for `runGameBatch`. */
export interface BatchJob {
  persona: BotPersona;
  seed: string;
  level: number;
}

export interface ClientConfig {
  playoutCount?: number;
  playoutLength?: number;
  topMovesPlayoutCount?: number;
  topMovesPlayoutLength?: number;
  pruningBreadth?: number;
}

export function clientForConfig(
  baseEngine: PilotEngine,
  config: ClientConfig | null | undefined,
): PilotEngine {
  if (!config || !config.playoutCount) return baseEngine;
  const baseUrl =
    baseEngine instanceof StackRabbitClient
      ? baseEngine.baseUrl
      : (process.env.STACKRABBIT_URL ?? 'http://127.0.0.1:3000');
  return new StackRabbitClient({
    baseUrl,
    playoutCount: config.playoutCount,
    playoutLength: config.playoutLength ?? 2,
    ...(config.topMovesPlayoutCount !== undefined
      ? {
          topMovesPlayoutCount: config.topMovesPlayoutCount,
          topMovesPlayoutLength: config.topMovesPlayoutLength ?? config.playoutLength ?? 2,
        }
      : {}),
    ...(config.pruningBreadth !== undefined ? { pruningBreadth: config.pruningBreadth } : {}),
  });
}

/** Checks that the replay gives the same score. If it doesn't, the game isn't saved. */
export function verifyGhostReplay(
  ghost: GhostGame,
  seed: string,
): {
  ok: boolean;
  replayed: { score: number; lines: number };
} {
  const replayed = replayNesGame(
    { seed, startLevel: ghost.startLevel, capLevel: DUEL_CAP_LEVEL },
    ghost.inputs,
  );
  return {
    ok: replayed.score === ghost.finalScore && replayed.lines === ghost.lines,
    replayed: { score: replayed.score, lines: replayed.lines },
  };
}

/** Configuration for `runGameBatch`: the jobs plus per-job overrides. */
export interface RunBatchOptions {
  jobs: BatchJob[];
  poolSize?: number;
  /** Client tuning per job; null/undefined = the pool's plain eval-only engine. */
  clientConfigFor?(job: BatchJob): ClientConfig | null | undefined;
  /** Extra GhostOptions per job (oracle semantics, probe dials). */
  ghostOptionsFor?(job: BatchJob): Partial<GhostOptions>;
  /** Called after every finished game (verbose lines). */
  onGame?(job: BatchJob, ghost: GhostGame, engineIndex: number): void;
  progressEvery?: number;
}

export async function runGameBatch(opts: RunBatchOptions): Promise<Map<string, GhostGame[]>> {
  const pool = createStackRabbitPool(opts.poolSize ?? 14);
  try {
    for (const m of pool.engines) {
      if (!(await m.ensureEngine())) {
        throw new Error('engine pool failed to start; is engines/stackrabbit built?');
      }
    }
    const results = new Map<string, GhostGame[]>();
    for (const job of opts.jobs)
      if (!results.has(job.persona.key)) results.set(job.persona.key, []);
    let next = 0;
    let done = 0;
    const progressEvery = opts.progressEvery ?? 10;
    const started = performance.now();
    await Promise.all(
      pool.engines.map(async (m: ManagedEngine, engineIndex: number) => {
        // Lookahead-enabled clients are cached per (engine, config).
        const clientCache = new Map<string, PilotEngine>();
        const clientFor = (config: ClientConfig | null | undefined): PilotEngine => {
          if (!config || !config.playoutCount) return m.engine;
          const key = JSON.stringify(config);
          if (!clientCache.has(key)) {
            clientCache.set(key, clientForConfig(m.engine, config));
          }
          return clientCache.get(key)!;
        };
        for (;;) {
          const job = opts.jobs[next++];
          if (!job) return;
          const config = opts.clientConfigFor
            ? opts.clientConfigFor(job)
            : job.persona.playoutCount
              ? { playoutCount: job.persona.playoutCount, playoutLength: job.persona.playoutLength }
              : null;
          let ghost: GhostGame | null = null;
          for (let attempt = 0; attempt < 3 && !ghost; attempt++) {
            try {
              ghost = await playGhostGame(clientFor(config), {
                seed: job.seed,
                startLevel: job.level,
                persona: job.persona,
                ...(opts.ghostOptionsFor ? opts.ghostOptionsFor(job) : {}),
              });
            } catch {
              // The engine crashes on some boards. Start it again and try up to 3 times.
              await m.ensureEngine();
            }
          }
          if (!ghost) {
            console.error(`  engine kept crashing on ${job.persona.key} ${job.seed} — skipped`);
            done++;
            continue;
          }
          opts.onGame?.(job, ghost, engineIndex);
          results.get(job.persona.key)!.push(ghost);
          done++;
          if (done % progressEvery === 0) {
            const secs = ((performance.now() - started) / 1000).toFixed(0);
            console.error(`  ${done}/${opts.jobs.length} games (${secs}s)`);
          }
        }
      }),
    );
    return results;
  } finally {
    pool.killAll();
  }
}

// --- Segment stats + pre-19 anatomy ---

/** FMS-style efficiency segments over a persona's finished games. */
export interface SegmentStats {
  /** Median score to the 19 transition (games that got there). */
  m19t: number;
  /** Median 19→29 segment score. */
  post: number;
  /** Median 29+ segment score. */
  pp: number;
  /** % of games reaching 19 / 29 / 38. */
  pct19: number;
  pct29: number;
  pct38: number;
  /** Max lines survived past the 39 super killscreen. */
  past39max: number;
}

/** The transition score, points after it, and how often they get to 19, 29 and 38. */
export function segmentStats(runs: GhostGame[]): SegmentStats {
  const at19 = runs.filter((r) => r.scoreAt19 !== null);
  const at29 = runs.filter((r) => r.scoreAt29 !== null);
  const at38 = runs.filter((r) => r.scoreAt38 !== null);
  const at39 = runs.filter((r) => r.linesAt39 !== null);
  return {
    m19t: at19.length ? median(at19.map((r) => r.scoreAt19!)) : 0,
    post: at19.length ? median(at19.map((r) => (r.scoreAt29 ?? r.finalScore) - r.scoreAt19!)) : 0,
    pp: at29.length ? median(at29.map((r) => r.finalScore - r.scoreAt29!)) : 0,
    pct19: runs.length ? Math.round((at19.length / runs.length) * 100) : 0,
    pct29: runs.length ? Math.round((at29.length / runs.length) * 100) : 0,
    pct38: runs.length ? Math.round((at38.length / runs.length) * 100) : 0,
    past39max: at39.length ? Math.max(...at39.map((r) => r.lines - r.linesAt39!)) : 0,
  };
}

export function pre19AnatomyLine(runs: GhostGame[]): string {
  const g = runs.length;
  if (g === 0) return '  pre19: (no games)';
  const sum = (f: (r: GhostGame) => number) => runs.reduce((a, r) => a + f(r), 0);
  const c = [1, 2, 3, 4].map((n) => sum((r) => r.stats.pre19.clears[n]));
  const burnedLines = (c[0] + 2 * c[1] + 3 * c[2]) / g;
  const crossed = runs.filter((r) => r.stats.pre19.crossing > 0);
  const crossTetris = crossed.filter((r) => r.stats.pre19.crossing === 4).length;
  const gaps = runs.flatMap((r) => r.stats.pre19.ptDeclinedGaps).sort((a, b) => a - b);
  const pct = (q: number) =>
    gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))].toFixed(1) : '-';
  return (
    `  pre19: s/d/t/T per game ${(c[0] / g).toFixed(1)}/${(c[1] / g).toFixed(1)}/${(c[2] / g).toFixed(1)}/${(c[3] / g).toFixed(1)}` +
    ` burnedLines ${burnedLines.toFixed(1)}` +
    ` crossing=T ${crossed.length ? Math.round((crossTetris / crossed.length) * 100) : 0}%` +
    ` holePieces ${(sum((r) => r.stats.pre19.holePieces) / g).toFixed(1)}` +
    ` digBurn ${(sum((r) => r.stats.pre19.digBurnLines) / g).toFixed(1)}` +
    ` overshoot ${(sum((r) => r.stats.pre19.overshoot) / g).toFixed(1)}` +
    ` takes/dodges ${(sum((r) => r.stats.pre19.holeTakes) / g).toFixed(1)}/${(sum((r) => r.stats.pre19.holeDodges) / g).toFixed(1)}` +
    ` | pt seen/ovr/dwn/noClean per game ${(sum((r) => r.stats.pre19.ptSeen) / g).toFixed(1)}/${(sum((r) => r.stats.pre19.ptOverridden) / g).toFixed(1)}/${(sum((r) => r.stats.pre19.ptDowngraded) / g).toFixed(1)}/${(sum((r) => r.stats.pre19.ptNoClean) / g).toFixed(1)}` +
    ` declinedGap med/p90/max ${pct(0.5)}/${pct(0.9)}/${gaps.length ? gaps[gaps.length - 1].toFixed(1) : '-'} (n=${gaps.length})`
  );
}
