/** What a match session takes in and what it tells the screen. */

import type {
  DataAccess,
  DuelFinishReason,
  DuelFormat,
  DuelFormatChoice,
  Glicko,
  PlayerTag,
} from '@trainer/data';
import type { NesGame, NesGameOptions, NesGameSnapshot } from '@trainer/game';

import type { CaptureDuelReading, CaptureEvent, DuelSource } from '../capture-duel.js';
import type { PeerConnector } from '../duel-peer.js';
import type { MatchProposal } from '../duel-protocol.js';
import type { DuelRealtime } from '../duel-realtime.js';

export type DuelDb = Pick<
  DataAccess,
  | 'getPlayerProfiles'
  // For the calling cards before a match.
  | 'getPlayerProfileStats'
  | 'getPlayerDuelRecord'
  | 'getPlayerTags'
  | 'getDuelRating'
  | 'applyDuelRating'
  | 'insertDuelMatch'
  | 'insertDuelResult'
  | 'updateDuelResult'
  | 'getDuelMatch'
  | 'getRecentDuelSeeds'
  | 'listBotPersonas'
  | 'listBotGameMeta'
  | 'getBotGame'
  | 'insertDuelSet'
  | 'updateDuelSet'
>;

export type DuelPhase =
  | 'idle'
  | 'queued'
  | 'starting'
  | 'playing'
  | 'awaiting-opponent'
  | 'complete'
  | 'intermission'
  | 'error';

export interface DuelVerdict {
  outcome: 'win' | 'loss' | 'draw' | 'void';
  /** The other side didn't check out, or they left. */
  voidReason: 'opponent-unverified' | 'opponent-left' | null;
  myScore: number;
  opponentScore: number | null;
  /**
   * This was a console game that reached 39 without the speed doubling, so only points through 38
   * count.
   */
  myScoreCapped: boolean;
  /** Empty when the game didn't count or the rating didn't save. */
  rating: {
    before: number;
    after: number;
    delta: number;
    placement: boolean;
    capped: boolean;
  } | null;
  /** Still waiting to hear that the other side checked us. */
  ratingPending: boolean;
  /** False when the result didn't save. The score still shows, but no rating moves. */
  recorded: boolean;
}

export interface DuelOpponent {
  userId: string;
  username: string;
  rating: number;
  tags: PlayerTag[];
}

export interface DuelSessionState {
  phase: DuelPhase;
  startLevel: number | null;
  queueSize: number;
  match: MatchProposal | null;
  opponent: DuelOpponent | null;
  me: NesGameSnapshot | null;
  opp: NesGameSnapshot | null;
  verdict: DuelVerdict | null;
  revealReady: boolean;
  error: string | null;
  /** Shown in the queue after the last opponent never showed up. */
  notice: string | null;
  /** How each side plays, set once matched. */
  mySource: DuelSource;
  oppSource: DuelSource;
  /** When the countdown ends. Set once both are ready. */
  goAt: number | null;
  /** Waiting for this player to press Ready. */
  awaitingReady: boolean;
  myCapture: {
    started: boolean;
    latest: CaptureEvent | null;
    awaitingReady: boolean;
    endReason: DuelFinishReason | null;
  } | null;
  /** The opponent's latest capture event when they play from a console. */
  oppCapture: CaptureEvent | null;
  oppIsBot: boolean;
  /** For the rematch button. */
  botKey: string | null;
  /** Enough to pick a console match against a bot back up after a reload. */
  savedBotMatch: SavedBotMatch | null;
  /** Empty for a single game. */
  set: DuelSetStanding | null;
  /** When we stop waiting for an opponent who left in the middle of a set. */
  resumeUntil: number | null;
  rematchRequested: boolean;
  opponentWantsRematch: boolean;
}

/** This player's running view of the best-of-N set standing. */
export interface DuelSetStanding {
  format: DuelFormat;
  target: number;
  /** 1-based number of the game currently being played or just finished. */
  gameNumber: number;
  myWins: number;
  oppWins: number;
  decided: boolean;
  awaitingNextGame: boolean;
}

export interface DuelQueueOptions {
  /** Yes unless this is false. */
  allowBots?: boolean;
  /** Play this bot again right away. */
  rematchBotKey?: string;
  /** Best-of-N format choice: 'bo1' (default), a concrete format, or 'any'. */
  format?: DuelFormatChoice;
}

export interface SavedBotMatch {
  matchId: string;
  seed: string;
  startLevel: number;
  personaKey: string;
  personaName: string;
  personaGlicko: Glicko;
  myGlicko: Glicko;
  botGameId: string;
  botScore: number;
  rated: boolean;
}

export interface DuelSession {
  join(startLevel: number, options?: DuelQueueOptions): Promise<void>;
  /** An unrated match against the bot they picked. */
  playBot(startLevel: number, options: { botKey: string; format?: DuelFormat }): Promise<void>;
  resumeBotMatch(saved: SavedBotMatch): Promise<void>;
  /** For when a console game is over and we didn't notice. */
  declareGameOver(): void;
  /** Both players open the same link. */
  joinChallenge(
    token: string,
    startLevel: number,
    options?: { pal?: boolean; cap?: number; format?: DuelFormat; rated?: boolean },
  ): Promise<void>;
  requestRematch(): void;
  /** Advance one NTSC frame with the local controller byte. */
  tick(buttons: number): void;
  confirmReady(): void;
  /** Stop watching the opponent finish and show the result. */
  skipReveal(): void;
  /** One read of the console's screen. */
  observe(reading: CaptureDuelReading): void;
  state(): DuelSessionState;
  subscribe(cb: () => void): () => void;
  leave(): Promise<void>;
}

export interface DuelSessionDeps {
  db: DuelDb;
  realtime: DuelRealtime;
  userId: string;
  username: string;
  tags?: PlayerTag[];
  isAnonymous?: boolean;
  /** How this player plays: defaults to 'clone'; 'capture' means console OCR. */
  source?: DuelSource;
  /** Injectable for tests; default to the real ones. */
  uuid?: () => string;
  random?: () => number;
  now?: () => number;
  timers?: {
    setTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout>;
    clearTimeout(id: ReturnType<typeof setTimeout>): void;
  };
  createGame?: (options: NesGameOptions) => NesGame;
  /** Connects the two browsers directly. */
  peerConnector?: PeerConnector;
}

export interface FinishClaim {
  score: number;
  lines: number;
  level: number;
  endReason: DuelFinishReason;
  inputs: string;
  source: DuelSource;
}
