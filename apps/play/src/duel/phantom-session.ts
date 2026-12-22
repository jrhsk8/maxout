/** Shows two bots playing when nobody's live. It all runs in the viewer's browser. */

import type { BotGameMeta, BotGameRecord, BotPersonaRecord } from '@trainer/data';
import { DUEL_CAP_LEVEL } from '@trainer/data';
import { createNesGame, gunzipInputs, type NesGame } from '@trainer/game';

import { type BroadcastStatsTracker, createBroadcastStats } from '../game/broadcast-stats.js';
import { BOT_OPPONENT_POLICY, createInputPlayback, type InputPlayback } from './playback.js';
import type { SpectateSession, SpectateSide, SpectateState } from './spectate-session.js';

export interface PhantomBankDb {
  listBotPersonas(): Promise<BotPersonaRecord[]>;
  listBotGameMeta(personaKey: string, startLevel: number): Promise<BotGameMeta[]>;
  getBotGame(id: string): Promise<BotGameRecord | null>;
}

const PHANTOM_LEVEL = 18;

const WIN_BEAT_TICKS = 180;

const QUEUE_TICKS = 100;

/** Each number shows for a second. */
const COUNTDOWN_TICKS = 180;

/** Only seeds that several bots have played. */
export type Cohorts = Map<string, Map<string, string>>;

/** Two bots need the same seed to play each other. */
export function buildCohorts(
  tierKeys: ReadonlySet<string>,
  metas: readonly Pick<BotGameMeta, 'personaKey' | 'seed' | 'id' | 'startLevel'>[],
): Cohorts {
  const bySeed: Cohorts = new Map();
  for (const m of metas) {
    if (m.startLevel !== PHANTOM_LEVEL || !tierKeys.has(m.personaKey)) continue;
    let cohort = bySeed.get(m.seed);
    if (!cohort) bySeed.set(m.seed, (cohort = new Map()));
    // If a bot played a seed twice, use the first.
    if (!cohort.has(m.personaKey)) cohort.set(m.personaKey, m.id);
  }
  for (const [seed, cohort] of bySeed) if (cohort.size < 2) bySeed.delete(seed);
  return bySeed;
}

export interface PhantomCohorts {
  cohorts: Cohorts;
  identity: Map<string, { name: string; rating: number | null }>;
}

export async function loadPhantomCohorts(
  db: PhantomBankDb,
  opts: { tierSize?: number; anchorKey?: string } = {},
): Promise<PhantomCohorts> {
  const tierSize = opts.tierSize ?? 8;
  const personas = await db.listBotPersonas();
  const eligible = personas.filter((p) => p.homeLevels.includes(PHANTOM_LEVEL));
  const anchor = opts.anchorKey ? eligible.find((p) => p.key === opts.anchorKey) : undefined;
  const tier = (
    anchor
      ? eligible
          .slice()
          .sort((x, y) => Math.abs(x.rating - anchor.rating) - Math.abs(y.rating - anchor.rating))
      : eligible.slice().sort((x, y) => y.rating - x.rating)
  ).slice(0, tierSize);
  const identity = new Map<string, { name: string; rating: number | null }>();
  for (const p of tier) identity.set(p.key, { name: p.name, rating: Math.round(p.rating) });
  const tierKeys = new Set(tier.map((p) => p.key));
  const metas = (
    await Promise.all([...tierKeys].map((k) => db.listBotGameMeta(k, PHANTOM_LEVEL)))
  ).flat();
  return { cohorts: buildCohorts(tierKeys, metas), identity };
}

export interface PhantomEntry {
  a: { key: string; name: string };
  b: { key: string; name: string };
}

export function pickPhantomEntry(data: PhantomCohorts, random: () => number): PhantomEntry | null {
  const inCohort = [...data.identity.keys()].filter((k) =>
    [...data.cohorts.values()].some((c) => c.has(k)),
  );
  if (inCohort.length === 0) return null;
  const followKey = inCohort[Math.floor(random() * inCohort.length)];
  return pickPhantomEntryFollowing(data, followKey, random);
}

export function pickPhantomEntryFollowing(
  data: PhantomCohorts,
  followKey: string,
  random: () => number,
): PhantomEntry | null {
  const pick = pickPair(data.cohorts, followKey, null, random);
  if (!pick) return null;
  return {
    a: { key: pick.a.key, name: data.identity.get(pick.a.key)?.name ?? pick.a.key },
    b: { key: pick.b.key, name: data.identity.get(pick.b.key)?.name ?? pick.b.key },
  };
}

export interface PhantomPick {
  seed: string;
  a: { key: string; gameId: string };
  b: { key: string; gameId: string };
}

export function pickPair(
  cohorts: Cohorts,
  followKey: string,
  avoidSeed: string | null,
  random: () => number,
): PhantomPick | null {
  const seeds = [...cohorts.entries()].filter(
    ([, cohort]) => cohort.has(followKey) && cohort.size >= 2,
  );
  if (seeds.length === 0) return null;
  const fresh = seeds.filter(([seed]) => seed !== avoidSeed);
  const pool = fresh.length > 0 ? fresh : seeds;
  const [seed, cohort] = pool[Math.floor(random() * pool.length)];
  const opponents = [...cohort.keys()].filter((k) => k !== followKey);
  const oppKey = opponents[Math.floor(random() * opponents.length)];
  return {
    seed,
    a: { key: followKey, gameId: cohort.get(followKey)! },
    b: { key: oppKey, gameId: cohort.get(oppKey)! },
  };
}

interface PhantomBoard {
  key: string;
  username: string;
  rating: number | null;
  game: NesGame;
  playback: InputPlayback;
  /** Has to see every frame, even the ones it skips past. */
  stats: BroadcastStatsTracker;
}

export function createPhantomSession(deps: {
  db: PhantomBankDb;
  followKey: string;
  tierSize?: number;
  random?: () => number;
  /** About 3 seconds, 1.7 seconds and 3 seconds. Tests use shorter ones. */
  winBeatTicks?: number;
  queueTicks?: number;
  countdownTicks?: number;
}): SpectateSession {
  const { db, followKey } = deps;
  const random = deps.random ?? Math.random;
  const tierSize = deps.tierSize ?? 8;
  const winBeatTicks = deps.winBeatTicks ?? WIN_BEAT_TICKS;
  const queueTicks = deps.queueTicks ?? QUEUE_TICKS;
  const countdownTicks = deps.countdownTicks ?? COUNTDOWN_TICKS;

  let phase: SpectateState['phase'] = 'loading';
  let error: string | null = null;
  let seed: string | null = null;
  let a: PhantomBoard | null = null;
  let b: PhantomBoard | null = null;
  let stopped = false;
  let rolling = false;
  let beatLeft = 0;
  let queueLeft = 0;
  let countLeft = 0;
  /** Loaded early but only shown at the countdown, so the finished boards stay up until then. */
  let pending: { a: PhantomBoard; b: PhantomBoard; seed: string } | null = null;
  let cohorts: Cohorts = new Map();
  const identity = new Map<string, { name: string; rating: number | null }>();

  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((cb) => cb());

  async function loadBoard(
    key: string,
    gameId: string,
    sharedSeed: string,
  ): Promise<PhantomBoard | null> {
    const record = await db.getBotGame(gameId);
    if (!record) return null;
    const game = createNesGame({
      seed: sharedSeed,
      startLevel: PHANTOM_LEVEL,
      capLevel: DUEL_CAP_LEVEL,
    });
    const playback = createInputPlayback(BOT_OPPONENT_POLICY);
    playback.adopt(await gunzipInputs(record.inputsGz));
    const id = identity.get(key);
    return {
      key,
      username: id?.name ?? key,
      rating: id?.rating ?? null,
      game,
      playback,
      stats: createBroadcastStats(),
    };
  }

  async function loadPairing(avoidSeed: string | null, midpoint: boolean): Promise<boolean> {
    const pick = pickPair(cohorts, followKey, avoidSeed, random);
    if (!pick) return false;
    const [nextA, nextB] = await Promise.all([
      loadBoard(pick.a.key, pick.a.gameId, pick.seed),
      loadBoard(pick.b.key, pick.b.gameId, pick.seed),
    ]);
    if (stopped || !nextA || !nextB) return false;
    if (midpoint) {
      // Start in the middle, so it looks like a game that's already going.
      const shortest = Math.min(nextA.playback.length, nextB.playback.length);
      const at = Math.floor((0.2 + random() * 0.3) * shortest);
      // Count the skipped part too, so the numbers cover the whole game.
      nextA.playback.advanceTo(nextA.game, at, () => nextA.stats.observe(nextA.game.state()));
      nextB.playback.advanceTo(nextB.game, at, () => nextB.stats.observe(nextB.game.state()));
    }
    pending = { a: nextA, b: nextB, seed: pick.seed };
    return true;
  }

  function adoptPending(): void {
    if (!pending) return;
    a = pending.a;
    b = pending.b;
    seed = pending.seed;
    pending = null;
  }

  async function start(): Promise<void> {
    try {
      const data = await loadPhantomCohorts(db, { tierSize, anchorKey: followKey });
      cohorts = data.cohorts;
      data.identity.forEach((v, k) => identity.set(k, v));
      if (!identity.has(followKey)) {
        phase = 'error';
        error = 'unknown bot';
        emit();
        return;
      }
      if (stopped) return;
      const ok = await loadPairing(null, true);
      if (stopped) return;
      if (ok) {
        adoptPending();
        phase = 'live';
      } else {
        phase = 'error';
        error = 'no same-seed cohort available';
      }
      emit();
    } catch (e) {
      phase = 'error';
      error = e instanceof Error ? e.message : String(e);
      emit();
    }
  }

  function decide(): void {
    phase = 'ended';
    beatLeft = winBeatTicks;
    emit();
  }

  function tick(): void {
    if (stopped || !a || !b) return;
    if (phase === 'ended') {
      if (--beatLeft > 0 || rolling) return;
      rolling = true;
      phase = 'queueing';
      queueLeft = queueTicks;
      pending = null;
      emit();
      const from = seed;
      void loadPairing(from, false)
        .then((ok) => {
          rolling = false;
          if (stopped) return;
          if (!ok) {
            phase = 'error';
            error = 'no same-seed cohort available';
            emit();
          }
        })
        .catch(() => {
          // The loop above tries again.
          rolling = false;
        });
      return;
    }
    if (phase === 'queueing') {
      queueLeft--;
      if (queueLeft <= 0 && pending) {
        adoptPending();
        phase = 'countdown';
        countLeft = countdownTicks;
        emit();
      }
      return;
    }
    if (phase === 'countdown') {
      if (--countLeft <= 0) {
        phase = 'live';
        emit();
      }
      return;
    }
    if (phase !== 'live') return;
    // TypeScript forgets these aren't null inside the functions below.
    const boardA = a;
    const boardB = b;
    const aDone = boardA.playback.caughtUp();
    const bDone = boardB.playback.caughtUp();
    if (!aDone) boardA.playback.tick(boardA.game, () => boardA.stats.observe(boardA.game.state()));
    if (!bDone) boardB.playback.tick(boardB.game, () => boardB.stats.observe(boardB.game.state()));
    // It's over once someone can't lose, not when both boards are full.
    if (aDone && bDone) {
      decide();
    } else if (aDone && b.game.state().score > a.game.state().score) {
      decide();
    } else if (bDone && a.game.state().score > b.game.state().score) {
      decide();
    }
  }

  function toSide(board: PhantomBoard | null): SpectateSide | null {
    if (!board) return null;
    return {
      userId: board.key,
      username: board.username,
      snapshot: board.game.state(),
      finished: phase === 'ended' || phase === 'queueing' || board.playback.caughtUp(),
      isBot: true,
      rating: board.rating,
      stats: board.stats.read(),
    };
  }

  return {
    start,
    tick,
    state() {
      return {
        phase,
        match: null,
        seed,
        startLevel: seed ? PHANTOM_LEVEL : null,
        a: toSide(a),
        b: toSide(b),
        countdown:
          phase === 'countdown'
            ? Math.min(3, Math.max(1, Math.ceil(countLeft / (countdownTicks / 3))))
            : null,
        error,
      };
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async leave() {
      stopped = true;
    },
  };
}
