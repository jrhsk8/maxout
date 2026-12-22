/** Watches a live match and rebuilds both boards from what the players send. */

import type { BotGameRecord, BotPersonaRecord, DataAccess, DuelMatch } from '@trainer/data';
import {
  createNesGame,
  FRAME_MS,
  frameMsForRegion,
  gunzipInputs,
  type NesGame,
  type NesGameOptions,
  type NesGameSnapshot,
  regionOption,
} from '@trainer/game';

import {
  type BroadcastStatsTracker,
  type BroadcastStatsView,
  createBroadcastStats,
} from '../game/broadcast-stats.js';
import { type CaptureEvent, captureSnapshot, decodeCaptureEvents } from './capture-duel.js';
import { type CapturePacer, createCapturePacer } from './capture-pacer.js';
import type { DuelChannel, DuelRealtime } from './duel-realtime.js';
import {
  BOT_OPPONENT_POLICY,
  createInputPlayback,
  type InputPlayback,
  SPECTATE_POLICY,
} from './playback.js';
import { decodeInputs } from './verify.js';

/** For watching a match against a bot. The bot's inputs come from its saved game. */
export interface SpectateBankDb {
  listBotPersonas(): Promise<BotPersonaRecord[]>;
  getBotGame(id: string): Promise<BotGameRecord | null>;
}

export type SpectateDb = Pick<
  DataAccess,
  | 'getDuelMatch'
  | 'getUsernames'
  | 'getPlayerProfiles'
  | 'getPlayerProfileStats'
  | 'getPlayerDuelRecord'
  | 'getPlayerTags'
  | 'getDuelRating'
>;

export interface SpectateSide {
  userId: string;
  username: string;
  snapshot: NesGameSnapshot | null;
  /** True once their game is over and we have all of it. */
  finished: boolean;
  isBot: boolean;
  /** The side's ranked rating, when known, for the watch nameplate. */
  rating: number | null;
  /** The board's tetris rate and I-piece drought. */
  stats: BroadcastStatsView;
}

export interface SpectateState {
  /** Only for bot games, between one and the next. */
  phase: 'loading' | 'waiting-sync' | 'live' | 'ended' | 'queueing' | 'countdown' | 'error';
  match: DuelMatch | null;
  seed: string | null;
  startLevel: number | null;
  a: SpectateSide | null;
  b: SpectateSide | null;
  /** The 3-2-1 number during the 'countdown' phase; null otherwise. */
  countdown?: number | null;
  error: string | null;
}

export interface SpectateSession {
  start(): Promise<void>;
  tick(): void;
  state(): SpectateState;
  subscribe(cb: () => void): () => void;
  leave(): Promise<void>;
}

interface SideState {
  userId: string;
  username: string;
  game: NesGame | null;
  playback: InputPlayback;
  finished: boolean;
  /** We have the bot's whole game, so play it alongside the person's. */
  isBot: boolean;
  /** Smooths out readings that arrive in clumps, like in the match itself. */
  capturePacer: CapturePacer;
  /** Counts one frame at a time, so catching up doesn't miss anything. */
  stats: BroadcastStatsTracker;
}

export function createSpectateSession(deps: {
  db: SpectateDb;
  realtime: DuelRealtime;
  matchId: string;
  /** Without it the bot's board stays empty. */
  bank?: SpectateBankDb;
  /** Tells the players someone is watching, so they send their game. */
  selfId: string;
  now?: () => number;
  createGame?: (options: NesGameOptions) => NesGame;
}): SpectateSession {
  const { db, realtime, matchId, bank, selfId, now = Date.now, createGame = createNesGame } = deps;
  let phase: SpectateState['phase'] = 'loading';
  let match: DuelMatch | null = null;
  let channel: DuelChannel | null = null;
  let error: string | null = null;
  // Matches what the player sees. Once the bot has passed their final score it stops playing and
  // tops out.
  let botClinched = false;
  const sides = new Map<string, SideState>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((cb) => cb());

  function side(userId: string): SideState | undefined {
    return sides.get(userId);
  }

  function makeGame(): NesGame {
    return createGame({
      seed: match!.seed,
      startLevel: match!.startLevel,
      capLevel: match!.capLevel,
      ...regionOption(match!.region === 'pal'),
    });
  }

  function acceptFullLog(userId: string, inputsB64: string, finished: boolean): void {
    const s = side(userId);
    if (!s) return;
    s.playback.adoptIfLonger(decodeInputs(inputsB64));
    if (finished) s.finished = true;
    if (!s.game && match) {
      s.game = makeGame();
    }
    if (phase === 'waiting-sync') {
      phase = 'live';
      emit();
    }
  }

  /** Live readings play at their own speed. A finished game jumps to the end. */
  function acceptCaptureEvents(
    userId: string,
    events: readonly CaptureEvent[],
    finished: boolean,
  ): void {
    const s = side(userId);
    if (!s || events.length === 0) return;
    if (finished) s.capturePacer.adoptFinal(events, now());
    else s.capturePacer.push(events, now());
    if (finished) s.finished = true;
    if (phase === 'waiting-sync') {
      phase = 'live';
      emit();
    }
  }

  async function start(): Promise<void> {
    try {
      const record = await db.getDuelMatch(matchId);
      if (!record) {
        phase = 'error';
        error = 'unknown match';
        emit();
        return;
      }
      match = record.match;
      const usernames = await db.getUsernames([match.playerA, match.playerB]);
      for (const userId of [match.playerA, match.playerB]) {
        sides.set(userId, {
          userId,
          username: usernames.get(userId) ?? '(unknown)',
          game: null,
          playback: createInputPlayback(SPECTATE_POLICY),
          finished: false,
          isBot: false,
          capturePacer: createCapturePacer(),
          stats: createBroadcastStats(),
        });
      }
      // If the bot's game won't load, the person's board is still worth watching.
      if (bank && match.botKey !== null && match.botGameId !== null) {
        const botSide = sides.get(match.playerB);
        const [personas, banked] = await Promise.all([
          bank.listBotPersonas().catch(() => []),
          bank.getBotGame(match.botGameId).catch(() => null),
        ]);
        if (botSide) {
          botSide.isBot = true;
          botSide.username =
            personas.find((p) => p.key === match!.botKey)?.name ?? botSide.username;
          // Never speeds up, so the bot's game plays in real time after the person is done.
          botSide.playback = createInputPlayback(BOT_OPPONENT_POLICY);
          if (banked) botSide.playback.adopt(await gunzipInputs(banked.inputsGz));
        }
      }
      channel = realtime.joinMatch(matchId);
      void channel.track({ userId: selfId, watching: true }).catch(() => {});
      channel.onMessage((message) => {
        if (message.kind === 'frames') {
          // Someone who joined late is missing the start, so wait for the next full copy.
          const s = side(message.from);
          if (s && s.playback.appendChunk(message.start, decodeInputs(message.bytes))) {
            if (phase === 'waiting-sync' && s.playback.length > 0) {
              phase = 'live';
              emit();
            }
          }
        } else if (message.kind === 'capture-events') {
          acceptCaptureEvents(message.from, message.events, false);
        } else if (message.kind === 'sync') {
          acceptFullLog(message.from, message.inputs, false);
        } else if (message.kind === 'finished') {
          if (message.source === 'capture') {
            acceptCaptureEvents(message.from, decodeCaptureEvents(message.inputs) ?? [], true);
          } else {
            acceptFullLog(message.from, message.inputs, true);
          }
        }
      });
      for (const result of record.results) {
        if (result.source === 'capture') {
          acceptCaptureEvents(result.userId, decodeCaptureEvents(result.inputs) ?? [], true);
        } else {
          acceptFullLog(result.userId, result.inputs, true);
        }
      }
      phase = phase === 'live' ? 'live' : 'waiting-sync';
      // If they were here from the first frame they don't need a full copy.
      emit();
    } catch (e) {
      phase = 'error';
      error = e instanceof Error ? e.message : String(e);
      emit();
    }
  }

  function streamDone(s: SideState): boolean {
    return s.finished && s.playback.caughtUp();
  }

  function humanFrames(s: SideState): number {
    if (s.playback.length > 0) return s.playback.applied;
    const event = s.capturePacer.current(now());
    return event ? Math.round(event.t / (frameMsForRegion(match?.region) ?? FRAME_MS)) : 0;
  }

  function humanScore(s: SideState): number {
    if (s.game) return s.game.state().score;
    if (!match) return 0;
    return (
      captureSnapshot(s.capturePacer.current(now()), {
        startLevel: match.startLevel,
        capLevel: match.capLevel,
        gameOver: s.finished,
      })?.score ?? 0
    );
  }

  function tickBotSide(bot: SideState, human: SideState): void {
    if (!match || bot.playback.length === 0) return;
    if (!bot.game) bot.game = makeGame();
    const game = bot.game;
    if (game.state().gameOver) {
      bot.finished = true;
      return;
    }
    if (botClinched) {
      game.advanceFrame(0);
      bot.stats.observe(game.state());
    } else {
      const target = humanFrames(human);
      if (bot.playback.applied < target) {
        // The bot has to catch up to the person's frame before we check who's ahead.
        bot.playback.advanceTo(game, target, () => bot.stats.observe(game.state()));
      } else if (streamDone(human)) {
        if (game.state().score > humanScore(human)) {
          botClinched = true;
        } else {
          bot.playback.tick(game, () => bot.stats.observe(game.state()));
        }
      }
    }
    if (game.state().gameOver) bot.finished = true;
  }

  function tick(): void {
    if (phase !== 'live' && phase !== 'ended') return;
    let allDone = sides.size > 0;
    for (const s of sides.values()) {
      if (s.isBot) {
        // The bot's board follows the person's.
        const human = [...sides.values()].find((h) => !h.isBot);
        if (human) tickBotSide(s, human);
        if (!s.finished) allDone = false;
        continue;
      }
      if (!s.game && match && s.playback.length > 0) {
        s.game = makeGame();
      }
      if (s.game) {
        // Count every frame, even when several play at once.
        const game = s.game;
        s.playback.tick(game, () => s.stats.observe(game.state()));
      } else if (match) {
        // A console sends readings and not frames, so count each one.
        s.stats.observe(
          captureSnapshot(s.capturePacer.current(now()), {
            startLevel: match.startLevel,
            capLevel: match.capLevel,
            gameOver: s.finished,
          }),
        );
      }
      const caughtUp = s.playback.caughtUp();
      if (!(s.finished && caughtUp)) allDone = false;
    }
    if (allDone && phase === 'live') {
      phase = 'ended';
      emit();
    }
  }

  function ratingFor(userId: string): number | null {
    if (!match) return null;
    if (userId === match.playerA) return Math.round(match.ratings.a.rating);
    if (userId === match.playerB) return Math.round(match.ratings.b.rating);
    return null;
  }

  function toSide(s: SideState | undefined): SpectateSide | null {
    if (!s) return null;
    const snapshot =
      s.game?.state() ??
      (match
        ? captureSnapshot(s.capturePacer.current(now()), {
            startLevel: match.startLevel,
            capLevel: match.capLevel,
            gameOver: s.finished,
          })
        : null);
    return {
      userId: s.userId,
      username: s.username,
      snapshot,
      finished: s.finished,
      isBot: s.isBot,
      rating: ratingFor(s.userId),
      stats: s.stats.read(),
    };
  }

  return {
    start,
    tick,
    state() {
      const ids = match ? [match.playerA, match.playerB] : [];
      return {
        phase,
        match,
        seed: match?.seed ?? null,
        startLevel: match?.startLevel ?? null,
        a: toSide(side(ids[0] ?? '')),
        b: toSide(side(ids[1] ?? '')),
        error,
      };
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async leave() {
      const c = channel;
      channel = null;
      if (c) await c.leave().catch(() => {});
    },
  };
}
