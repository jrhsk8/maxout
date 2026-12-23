/** What the parts of a match share. */

import type { DuelFormat, DuelFormatChoice, Glicko } from '@trainer/data';
import type { NesGame } from '@trainer/game';
import { createNesGame } from '@trainer/game';

import type { ReplayRecorder } from '../../capture/index.js';
import type { CaptureRecorder, DuelSource } from '../capture-duel.js';
import { createCapturePacer } from '../capture-pacer.js';
import type { PeerTransport } from '../duel-peer.js';
import { rtcPeerConnector } from '../duel-peer.js';
import type { MatchProposal, QueueTicket } from '../duel-protocol.js';
import type { DuelChannel, DuelMessage } from '../duel-realtime.js';
import { createInputPlayback, LIVE_OPPONENT_POLICY } from '../playback.js';
import type { createBots } from './bots.js';
import type { createPlay } from './play.js';
import type { createQueue } from './queue.js';
import type { createResult } from './result.js';
import type { createSet } from './set.js';
import type {
  DuelOpponent,
  DuelPhase,
  DuelSessionDeps,
  DuelVerdict,
  FinishClaim,
  SavedBotMatch,
} from './types.js';

export class DuelCore {
  readonly db: DuelSessionDeps['db'];
  readonly realtime: DuelSessionDeps['realtime'];
  readonly userId: DuelSessionDeps['userId'];
  readonly username: DuelSessionDeps['username'];
  readonly myTags: NonNullable<DuelSessionDeps['tags']>;
  readonly isAnonymous: NonNullable<DuelSessionDeps['isAnonymous']>;
  readonly mySource: NonNullable<DuelSessionDeps['source']>;
  readonly uuid: NonNullable<DuelSessionDeps['uuid']>;
  readonly random: NonNullable<DuelSessionDeps['random']>;
  readonly now: NonNullable<DuelSessionDeps['now']>;
  readonly timers: NonNullable<DuelSessionDeps['timers']>;
  readonly createGame: NonNullable<DuelSessionDeps['createGame']>;
  readonly peerConnector: DuelSessionDeps['peerConnector'];

  queue!: ReturnType<typeof createQueue>;
  bots!: ReturnType<typeof createBots>;
  play!: ReturnType<typeof createPlay>;
  set!: ReturnType<typeof createSet>;
  result!: ReturnType<typeof createResult>;

  readonly listeners = new Set<() => void>();
  phase: DuelPhase = 'idle';
  /** They left, so anything still loading has to stop. */
  left = false;
  error: string | null = null;
  /** Shown while waiting for an opponent, when the last one never showed up. */
  notice: string | null = null;

  startLevel: number | null = null;
  queueFormat: DuelFormatChoice = 'bo1';
  ratedMode = true;
  palMode = false;
  capMode: number | null = null;
  /** A friend link or a rematch. They already picked each other, so ratings don't matter. */
  inviteChannel = false;
  myTicket: QueueTicket | null = null;
  lastTickets: QueueTicket[] = [];
  queueSize = 0;
  queueChannel: DuelChannel | null = null;
  queueChannelFactory: (() => DuelChannel) | null = null;
  recheckTimer: ReturnType<typeof setTimeout> | null = null;
  pendingProposal: MatchProposal | null = null;
  handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Goes back to the queue if the opponent never gets ready. */
  startingTimer: ReturnType<typeof setTimeout> | null = null;

  allowBots = true;
  rematchKey: string | null = null;
  /** Since when nobody else has been waiting. A bot steps in after a while. */
  aloneSince: number | null = null;
  botServeStarted = false;
  botMatch: { personaKey: string; score: number } | null = null;
  savedBot: SavedBotMatch | null = null;
  /** The bot passed your final score, so it stops playing. */
  botClinched = false;
  /** Every seed they've played, newest first, so a bot game doesn't come up twice. */
  playedSeeds: string[] = [];

  match: MatchProposal | null = null;
  opponent: DuelOpponent | null = null;
  matchChannel: DuelChannel | null = null;
  /** How the two browsers are talking. Saved with the result so we can see how often each happens. */
  matchTransport: PeerTransport | null = null;
  liveChannel: DuelChannel | null = null;
  readySent = false;
  readyEchoed = false;
  opponentReady = false;
  goAt: number | null = null;
  goSent = false;
  myGame: NesGame | null = null;
  oppGame: NesGame | null = null;
  readonly myInputs: number[] = [];
  sentFrames = 0;
  oppPlayback = createInputPlayback(LIVE_OPPONENT_POLICY);

  /** Reads a few times a second. It decides when the game ends and what gets sent. */
  recorder: CaptureRecorder | null = null;
  lastRecorderReadT = -Infinity;
  /** Keeps every board it sees, so the replay is as good as a solo one. */
  replayRec: ReplayRecorder | null = null;
  /** The newest board, for the player's own screen. The recorder's would look choppy. */
  myDisplayBoard: string | null = null;
  /** Set right away, because zipping the replay takes a moment and the end can be seen twice. */
  captureEndStarted = false;
  /** The score that counts, which is lower than the real one if level 39 didn't speed up. */
  myCaptureEffectiveScore: number | null = null;
  myCaptureCapped = false;
  readonly oppCapturePacer = createCapturePacer();

  myDone = false;
  /** We tried to save the result, whether or not it worked. */
  myClaimSettled = false;
  myResultRecorded = true;
  opponentAbandoned = false;
  opponentClaim: FinishClaim | null = null;
  completionStarted = false;
  graceTimer: ReturnType<typeof setTimeout> | null = null;
  verdict: DuelVerdict | null = null;
  verdictAt: number | null = null;
  // Ratings move once each side has checked the other's replay and saved that it did.
  myVerifyFlagWritten = false;
  opponentVerifiedMe = false;
  ratingWritten = false;
  ratingConfirmTimer: ReturnType<typeof setTimeout> | null = null;
  /** The player chose not to watch the opponent finish. */
  revealSkipped = false;
  revealOpenedAt: number | null = null;
  rematchRequested = false;
  opponentWantsRematch = false;

  // Best of 3, 5 or 7.

  setId: string | null = null;
  setFormat: DuelFormat = 'bo1';
  gameNumber = 1;
  // A and B are the match's player A and player B, for the whole set.
  setAWins = 0;
  setBWins = 0;
  setEnded = false;
  gameOutcomeRecorded = false;
  intermissionEntered = false;
  nextGameStarting = false;
  readonly usedSeeds: string[] = [];
  myNextGlicko: Glicko | null = null;
  oppNextGlicko: Glicko | null = null;
  resumeWaiting = false;
  resumeUntil: number | null = null;
  resumeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: DuelSessionDeps) {
    this.db = deps.db;
    this.realtime = deps.realtime;
    this.userId = deps.userId;
    this.username = deps.username;
    this.myTags = deps.tags ?? [];
    this.isAnonymous = deps.isAnonymous ?? false;
    this.mySource = deps.source ?? 'clone';
    this.uuid = deps.uuid ?? (() => crypto.randomUUID());
    this.random = deps.random ?? Math.random;
    this.now = deps.now ?? Date.now;
    this.timers = deps.timers ?? {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
    };
    this.createGame = deps.createGame ?? createNesGame;
    this.peerConnector = deps.peerConnector ?? rtcPeerConnector();
  }

  emit(): void {
    this.listeners.forEach((cb) => cb());
  }

  setError(message: string): void {
    this.phase = 'error';
    this.error = message;
    this.emit();
  }

  clearTimer(id: ReturnType<typeof setTimeout> | null): null {
    if (id !== null) this.timers.clearTimeout(id);
    return null;
  }

  async sendBestEffort(channel: DuelChannel | null, message: DuelMessage): Promise<void> {
    await channel?.send(message).catch(() => {});
  }

  oppSource(): DuelSource {
    // Older versions of the site don't say.
    if (!this.match?.sources) return 'clone';
    return this.match.playerA === this.userId ? this.match.sources.b : this.match.sources.a;
  }

  matchInvolvesCapture(): boolean {
    return this.mySource === 'capture' || this.oppSource() === 'capture';
  }
}
