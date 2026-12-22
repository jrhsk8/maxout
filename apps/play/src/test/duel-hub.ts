/** A fake live connection and database for match tests. */

import type { DuelMatchRecord, DuelRating, NewDuelMatch, NewDuelResult } from '@trainer/data';

import {
  createDuelSession,
  type DuelChannel,
  type DuelDb,
  type DuelMessage,
  type DuelRealtime,
  type DuelSession,
  GO_COUNTDOWN_MS,
  type PeerConnector,
  type PeerLink,
  type PresencePayload,
  type SpectateDb,
} from '../duel/index.js';

// A pretend Supabase that both players connect to.

export class FakeChannel implements DuelChannel {
  private syncCb: ((payloads: PresencePayload[]) => void) | null = null;
  private messageCbs: ((message: DuelMessage) => void)[] = [];
  payload: PresencePayload | null = null;
  deaf = false;
  sent: DuelMessage[] = [];

  constructor(
    private topic: Map<string, Set<FakeChannel>>,
    private name: string,
  ) {
    const members = topic.get(name) ?? new Set();
    members.add(this);
    topic.set(name, members);
  }

  private members(): FakeChannel[] {
    return [...(this.topic.get(this.name) ?? [])];
  }

  async track(payload: PresencePayload): Promise<void> {
    this.payload = payload;
    const payloads = this.members()
      .map((m) => m.payload)
      .filter((p): p is PresencePayload => p !== null);
    for (const member of this.members()) {
      queueMicrotask(() => member.syncCb?.(payloads));
    }
  }

  onSync(cb: (payloads: PresencePayload[]) => void): void {
    this.syncCb = cb;
  }

  async send(message: DuelMessage): Promise<void> {
    this.sent.push(message);
    for (const member of this.members()) {
      if (member === this || member.deaf) continue;
      queueMicrotask(() => member.messageCbs.forEach((cb) => cb(message)));
    }
  }

  onMessage(cb: (message: DuelMessage) => void): void {
    this.messageCbs.push(cb);
  }

  async leave(): Promise<void> {
    this.topic.get(this.name)?.delete(this);
    // Supabase tells everyone when someone leaves, so do the same.
    const payloads = this.members()
      .map((m) => m.payload)
      .filter((p): p is PresencePayload => p !== null);
    for (const member of this.members()) {
      queueMicrotask(() => member.syncCb?.(payloads));
    }
  }
}

export function createDuelTestHub(): {
  realtime: DuelRealtime;
  realtimeFor: (bag?: FakeChannel[]) => DuelRealtime;
  puppet: (name: string) => FakeChannel;
} {
  const topics = new Map<string, Set<FakeChannel>>();
  const realtimeFor = (bag: FakeChannel[] = []): DuelRealtime => {
    const make = (name: string) => {
      const channel = new FakeChannel(topics, name);
      bag.push(channel);
      return channel;
    };
    return {
      joinQueue: (startLevel) => make(`queue:${startLevel}`),
      joinMatch: (matchId) => make(`match:${matchId}`),
      joinChallenge: (token) => make(`challenge:${token}`),
      joinLive: () => make('live'),
      joinSite: () => make('site'),
    };
  };
  const puppet = (name: string) => new FakeChannel(topics, name);
  return { realtime: realtimeFor(), realtimeFor, puppet };
}

// A pretend direct connection between two browsers.

export function createFakePeerNetwork(opts: { refuse?: boolean } = {}) {
  const links = new Map<number, FakePeerLink>();
  let nextId = 1;

  class FakePeerLink implements PeerLink {
    id = nextId++;
    peer: FakePeerLink | null = null;
    open = false;
    closed = false;
    /** Messages this link carried, so a test can prove the stream rode the peer. */
    sentCount = 0;
    // TypeScript won't allow private here.
    openCbs: (() => void)[] = [];
    messageCbs: ((text: string) => void)[] = [];
    closeCbs: (() => void)[] = [];
    signalOut: (payload: unknown) => void;

    constructor(signalOut: (payload: unknown) => void) {
      this.signalOut = signalOut;
      links.set(this.id, this);
    }

    openUp(): void {
      if (this.open || this.closed) return;
      this.open = true;
      queueMicrotask(() => this.openCbs.forEach((cb) => cb()));
    }

    acceptSignal(payload: unknown): void {
      if (opts.refuse || this.closed) return;
      const p = payload as { fake?: string; id?: number };
      const other = typeof p.id === 'number' ? links.get(p.id) : undefined;
      if (!other) return;
      if (p.fake === 'syn') {
        this.peer = other;
        other.peer = this;
        this.signalOut({ fake: 'ack', id: this.id });
        this.openUp();
      } else if (p.fake === 'ack') {
        this.peer = other;
        this.openUp();
      }
    }

    send(text: string): boolean {
      const peer = this.peer;
      if (!this.open || this.closed || !peer || peer.closed) return false;
      this.sentCount++;
      queueMicrotask(() => peer.messageCbs.forEach((cb) => cb(text)));
      return true;
    }

    onOpen(cb: () => void): void {
      this.openCbs.push(cb);
    }

    onMessage(cb: (text: string) => void): void {
      this.messageCbs.push(cb);
    }

    onClose(cb: () => void): void {
      this.closeCbs.push(cb);
    }

    close(): void {
      this.closed = true;
      this.open = false;
    }

    sever(): void {
      for (const end of [this, this.peer]) {
        if (end && !end.closed) {
          end.closed = true;
          end.open = false;
          end.closeCbs.forEach((cb) => cb());
        }
      }
    }
  }

  const connector: PeerConnector = ({ initiator, signal }) => {
    const link = new FakePeerLink(signal);
    if (initiator && !opts.refuse) signal({ fake: 'syn', id: link.id });
    return link;
  };

  return {
    connector,
    links,
    severAll(): void {
      for (const link of [...links.values()]) link.sever();
    },
  };
}

// A pretend database.

type StoredDuelResult = NewDuelResult & { verifiedOpponent: boolean; ratingAfter: number | null };
interface StoredDuelSet {
  id: string;
  format: string;
  playerA: string;
  playerB: string;
  aWins: number;
  bWins: number;
  status: string;
}

export function createFakeDuelDb(overrides: Partial<DuelDb> = {}) {
  const matches = new Map<string, NewDuelMatch>();
  const results = new Map<string, StoredDuelResult>();
  const ratings = new Map<string, DuelRating>();
  const seedsByUser = new Map<string, string[]>();
  const sets = new Map<string, StoredDuelSet>();

  /** The DuelMatchRecord a match id joins to; null for an unknown id. */
  function record(id: string): DuelMatchRecord | null {
    const m = matches.get(id);
    if (!m) return null;
    return {
      match: {
        id: m.id,
        seed: m.seed,
        startLevel: m.startLevel,
        capLevel: m.capLevel ?? 49,
        source: m.source ?? 'clone',
        playerA: m.playerA,
        playerB: m.playerB,
        ratings: m.ratings,
        rated: m.rated ?? true,
        region: m.region ?? 'ntsc',
        botKey: m.botKey ?? null,
        botGameId: m.botGameId ?? null,
        botScore: m.botScore ?? null,
        setId: m.setId ?? null,
        gameNumber: m.gameNumber ?? 1,
        createdAt: '2026-07-03T00:00:00Z',
      },
      results: [...results.values()]
        .filter((r) => r.matchId === id)
        .map((r) => ({ ...r, source: r.source ?? 'clone', createdAt: '2026-07-03T00:00:00Z' })),
    };
  }

  const db: DuelDb = {
    async getDuelRating(userId) {
      return ratings.get(userId) ?? null;
    },
    async applyDuelRating(matchId, userId, rating) {
      const row = results.get(`${matchId}:${userId}`);
      if (!row) throw new Error('applyDuelRating: no result row');
      if (row.ratingAfter !== null) return false;
      const prev = ratings.get(userId);
      ratings.set(userId, { userId, ...rating, games: (prev?.games ?? 0) + 1 });
      row.ratingAfter = rating.rating;
      return true;
    },
    async insertDuelMatch(match) {
      matches.set(match.id, match);
      for (const player of [match.playerA, match.playerB]) {
        seedsByUser.set(player, [match.seed, ...(seedsByUser.get(player) ?? [])]);
      }
    },
    async insertDuelResult(result) {
      results.set(`${result.matchId}:${result.userId}`, {
        ...result,
        verifiedOpponent: false,
        ratingAfter: null,
      });
    },
    async updateDuelResult(matchId, userId, patch) {
      const row = results.get(`${matchId}:${userId}`);
      if (!row) throw new Error('no such result');
      if (patch.verifiedOpponent !== undefined) row.verifiedOpponent = patch.verifiedOpponent;
      if (patch.ratingAfter !== undefined) row.ratingAfter = patch.ratingAfter;
    },
    async getRecentDuelSeeds(userId) {
      return seedsByUser.get(userId) ?? [];
    },
    async insertDuelSet(set) {
      sets.set(set.id, { ...set, aWins: 0, bWins: 0, status: 'live' });
    },
    async updateDuelSet(id, patch) {
      const row = sets.get(id);
      if (!row) return;
      if (patch.aWins !== undefined) row.aWins = patch.aWins;
      if (patch.bWins !== undefined) row.bWins = patch.bWins;
      if (patch.status !== undefined) row.status = patch.status;
    },
    async getDuelMatch() {
      return null;
    },
    async getPlayerProfiles() {
      return new Map();
    },
    async getPlayerProfileStats() {
      return {
        puzzleRating: null,
        rank: null,
        ratedCount: 0,
        solved: 0,
        accuracy: [],
        puzzleTrend: [],
        solo: {
          best: null,
          reachedLevel: null,
          maxouts: 0,
          rollovers: 0,
          startLevel: null,
          games: 0,
          lines: 0,
        },
        pbTrend: [],
        pal: { best: null, bestLines: 0, games: 0 },
      };
    },
    async getPlayerDuelRecord() {
      return { wins: 0, losses: 0, pending: 0 };
    },
    async getPlayerTags() {
      return new Map();
    },
    // The bot bank is empty by default; bot-fallback suites supply their own.
    async listBotPersonas() {
      return [];
    },
    async listBotGameMeta() {
      return [];
    },
    async getBotGame() {
      return null;
    },
    ...overrides,
  };

  const spectateDb: SpectateDb = {
    getDuelMatch: async (id) => record(id),
    async getUsernames(userIds) {
      return new Map(userIds.map((id) => [id, id]));
    },
    async getPlayerProfiles() {
      return new Map();
    },
    async getPlayerProfileStats() {
      return {
        puzzleRating: null,
        rank: null,
        ratedCount: 0,
        solved: 0,
        accuracy: [],
        puzzleTrend: [],
        solo: {
          best: null,
          reachedLevel: null,
          maxouts: 0,
          rollovers: 0,
          startLevel: null,
          games: 0,
          lines: 0,
        },
        pbTrend: [],
        pal: { best: null, bestLines: 0, games: 0 },
      };
    },
    async getPlayerDuelRecord() {
      return { wins: 0, losses: 0, pending: 0 };
    },
    async getPlayerTags() {
      return new Map();
    },
    async getDuelRating(userId) {
      return ratings.get(userId) ?? null;
    },
  };

  return { db, matches, results, ratings, sets, record, spectateDb };
}

// --- timing helpers ---

/** Drain queued microtasks + zero-timers so async handlers settle. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 25; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Timers that never fire, so handshake and grace timeouts stay inert in tests. */
export const inertTimers = {
  setTimeout: () => 0 as unknown as ReturnType<typeof setTimeout>,
  clearTimeout: () => {},
};

/** A clock that only moves when a test moves it. */
export function createManualClock(initial = 1_000_000): { t: number } {
  return { t: initial };
}

/** Timers that only run when a test says so. */
export function manualTime() {
  let clock = 1_000_000;
  const pending: { id: number; due: number; fn: () => void }[] = [];
  let nextId = 1;
  return {
    now: () => clock,
    timers: {
      setTimeout(fn: () => void, ms: number) {
        pending.push({ id: nextId, due: clock + ms, fn });
        return nextId++ as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout(id: ReturnType<typeof setTimeout>) {
        const i = pending.findIndex((p) => p.id === (id as unknown as number));
        if (i >= 0) pending.splice(i, 1);
      },
    },
    async advance(ms: number) {
      clock += ms;
      for (;;) {
        const i = pending.findIndex((p) => p.due <= clock);
        if (i < 0) break;
        const [timer] = pending.splice(i, 1);
        timer.fn();
        await flush();
      }
    },
  };
}

// --- session helpers ---

type DuelTimers = {
  setTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout>): void;
};

export function makeSessionFactory(defaults: {
  now: () => number;
  random: () => number;
  timers: DuelTimers;
}) {
  return function makeSession(
    userId: string,
    db: DuelDb,
    realtime: DuelRealtime,
    uuid: () => string,
  ): DuelSession {
    return createDuelSession({
      db,
      realtime,
      userId,
      username: userId,
      uuid,
      random: defaults.random,
      now: defaults.now,
      timers: defaults.timers,
    });
  };
}

/** Everyone presses Ready and the countdown runs out. */
export function makeReadyUp(defaultAdvance: (ms: number) => Promise<void> | void) {
  return async function readyUp(
    sessions: DuelSession[],
    advance: (ms: number) => Promise<void> | void = defaultAdvance,
  ): Promise<void> {
    for (const s of sessions) s.confirmReady();
    await flush();
    await advance(GO_COUNTDOWN_MS + 20);
    for (const s of sessions) s.tick(0);
    await flush();
  };
}
