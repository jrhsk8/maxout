/** The game itself, from Ready to game over, and what the two browsers send each other. */

import type { DuelFinishReason } from '@trainer/data';
import type { NesGameOptions, NesGameSnapshot } from '@trainer/game';
import { regionOption } from '@trainer/game';
import { gzipInputs } from '@trainer/game';

import { createReplayRecorder, encodeReplayStream, packBoard } from '../../capture/index.js';
import type { CaptureDuelReading } from '../capture-duel.js';
import {
  createCaptureRecorder,
  decodeCaptureEvents,
  encodeCaptureEvents,
  enforcedCaptureScore,
  OCR_READ_INTERVAL_MS,
} from '../capture-duel.js';
import { withWatchedOnlySend } from '../duel-peer.js';
import { proposalCap, proposalRegion } from '../duel-protocol.js';
import type { DuelMessage } from '../duel-realtime.js';
import { decodeInputs, encodeInputs } from '../verify.js';
import type { DuelCore } from './core.js';
import {
  CHUNK_FRAMES,
  GO_COUNTDOWN_MS,
  OPPONENT_FINISH_GRACE_MS,
  RESULT_INSERT_ATTEMPTS,
  SYNC_FRAMES,
} from './timing.js';
import type { FinishClaim } from './types.js';

export function createPlay(s: DuelCore) {
  /** For when the console game is over and we didn't notice. */
  function declareGameOver(): void {
    if (s.mySource !== 'capture' || !s.recorder || s.myDone || s.goAt === null) return;
    if (s.phase !== 'playing') return;
    s.recorder.declareOver(s.now() - s.goAt);
    const claim = s.recorder.claim();
    if (claim) void onMyCaptureGameOver(claim);
  }

  function confirmReady(): void {
    if (s.phase === 'intermission') {
      s.set.confirmReadyForNextGame();
      return;
    }
    // Bots don't have a channel to tell.
    if (s.phase !== 'starting' || s.readySent || (!s.matchChannel && !s.botMatch)) return;
    s.readySent = true;
    void s.sendBestEffort(s.matchChannel, { kind: 'ready', from: s.userId });
    maybeBeginPlay();
    s.emit();
  }

  /** Both sides count down to the same moment. */
  function maybeBeginPlay(): void {
    if (!s.match || s.myGame || s.recorder || !s.readySent || !s.opponentReady) return;
    if (s.goAt === null && s.match.playerA === s.userId && !s.goSent) {
      s.goSent = true;
      s.goAt = s.now() + GO_COUNTDOWN_MS;
      void s.sendBestEffort(s.matchChannel, { kind: 'go', from: s.userId, at: s.goAt });
      s.emit();
    }
  }

  function beginPlayNow(): void {
    if (!s.match || s.myGame || s.recorder) return;
    const options: NesGameOptions = {
      seed: s.match.seed,
      startLevel: s.match.startLevel,
      capLevel: proposalCap(s.match),
      ...regionOption(proposalRegion(s.match) === 'pal'),
    };
    if (s.mySource === 'capture') {
      s.recorder = createCaptureRecorder({
        startLevel: s.match.startLevel,
        capLevel: proposalCap(s.match),
      });
      s.replayRec = createReplayRecorder({ startLevel: s.match.startLevel });
    } else {
      s.myGame = s.createGame(options);
    }
    if (s.oppSource() === 'clone') s.oppGame = s.createGame(options);
    s.phase = 'playing';
    // Watchers rebuild the game from the saved match, and games with guests aren't saved.
    if (s.match.persisted) {
      if (s.botMatch) {
        // A bot match has no channel yet, so open one for watchers.
        const oldChannel = s.matchChannel;
        if (oldChannel) void oldChannel.leave().catch(() => {});
        s.matchChannel = withWatchedOnlySend(s.realtime.joinMatch(s.match.matchId));
      }
      const entry = s.match;
      s.liveChannel = s.realtime.joinLive();
      void s.liveChannel
        .track({
          userId: s.userId,
          matchId: entry.matchId,
          startLevel: entry.startLevel,
          rated: entry.rated,
          sides: [
            {
              userId: entry.playerA,
              handle: entry.handles.a,
              rating: Math.round(entry.ratings.a.rating),
              isBot: false,
            },
            {
              userId: entry.playerB,
              handle: entry.handles.b,
              rating: Math.round(entry.ratings.b.rating),
              isBot: s.botMatch !== null,
            },
          ],
        })
        .catch(() => {
          // Showing up under Watch is optional, so keep playing if it fails.
        });
    }
    s.emit();
  }

  function leaveLive(): void {
    const channel = s.liveChannel;
    s.liveChannel = null;
    if (channel) void channel.leave().catch(() => {});
  }

  async function onMatchMessage(message: DuelMessage): Promise<void> {
    try {
      if (message.kind === 'ready' && message.from !== s.userId) {
        s.opponentReady = true;
        if (message.glicko) s.oppNextGlicko = message.glicko;
        if (s.phase === 'intermission') {
          await s.set.maybeStartNextGame();
          s.emit();
        } else {
          // Answer once, in case ours went out before they were listening. Never answer for a
          // console player who hasn't pressed Ready.
          if (!s.readyEchoed && s.readySent) {
            s.readyEchoed = true;
            await s.matchChannel?.send({ kind: 'ready', from: s.userId });
          }
          maybeBeginPlay();
          s.emit();
        }
      } else if (message.kind === 'next-game' && message.from !== s.userId) {
        s.set.adoptNextGame(message);
      } else if (message.kind === 'go' && message.from !== s.userId) {
        s.goAt = message.at;
        s.emit();
      } else if (message.kind === 'capture-events' && message.from !== s.userId) {
        s.oppCapturePacer.push(message.events, s.now());
      } else if (message.kind === 'frames' && message.from !== s.userId) {
        const bytes = decodeInputs(message.bytes);
        // If one goes missing, the next full copy fixes it.
        s.oppPlayback.appendChunk(message.start, bytes);
      } else if (message.kind === 'sync' && message.from !== s.userId) {
        s.oppPlayback.adoptIfLonger(decodeInputs(message.inputs));
      } else if (message.kind === 'finished' && message.from !== s.userId) {
        s.opponentClaim = {
          score: message.score,
          lines: message.lines,
          level: message.level,
          endReason: message.endReason,
          inputs: message.inputs,
          source: message.source ?? 'clone',
        };
        if (s.opponentClaim.source === 'clone') {
          s.oppPlayback.adopt(decodeInputs(message.inputs));
        } else {
          s.oppCapturePacer.adoptFinal(decodeCaptureEvents(message.inputs) ?? [], s.now());
        }
        void s.result.tryComplete();
      } else if (message.kind === 'verified' && message.from !== s.userId) {
        s.opponentVerifiedMe = true;
        await s.result.maybeRate();
      } else if (message.kind === 'abandoned' && message.from !== s.userId) {
        // They left, so it's a win as soon as our side is done.
        s.opponentAbandoned = true;
        if (s.myDone && s.myClaimSettled && !s.completionStarted) {
          s.completionStarted = true;
          s.result.finishOpponentAbandoned();
        }
        s.emit();
      } else if (message.kind === 'rematch' && message.from !== s.userId) {
        s.opponentWantsRematch = true;
        s.emit();
      }
    } catch (e) {
      s.setError(e instanceof Error ? e.message : String(e));
    }
  }

  function maybeGo(): void {
    if (s.phase === 'starting' && s.goAt !== null && s.now() >= s.goAt) {
      beginPlayNow();
      s.emit();
    }
  }

  function tick(buttons: number): void {
    maybeGo();
    s.set.maybeEnterIntermission();
    // We can know the result while the opponent's board is still playing, so let it finish.
    const spectacle = s.phase === 'complete' && s.oppGame !== null && !s.oppGame.state().gameOver;
    if (s.phase !== 'playing' && s.phase !== 'awaiting-opponent' && !spectacle) return;

    if (s.myGame && !s.myDone) {
      s.myGame.advanceFrame(buttons);
      s.myInputs.push(buttons & 0xff);
      const snapshot = s.myGame.state();
      if (s.myInputs.length - s.sentFrames >= CHUNK_FRAMES || snapshot.gameOver) {
        flushFrames();
      }
      if (!snapshot.gameOver && s.myInputs.length % SYNC_FRAMES === 0) {
        void s.sendBestEffort(s.matchChannel, {
          kind: 'sync',
          from: s.userId,
          inputs: encodeInputs(Uint8Array.from(s.myInputs)),
        });
      }
      if (snapshot.gameOver) void onMyGameOver(snapshot);
    }

    // Play two frames at a time when we fall behind, so the board stays close to live.
    if (s.oppGame) {
      const oppState = s.oppGame.state();
      if (s.botClinched) {
        if (!oppState.gameOver) s.oppGame.advanceFrame(0);
      } else {
        s.oppPlayback.tick(s.oppGame);
        if (s.botMatch && s.myDone && s.oppGame.state().score > s.result.myFinalScore()) {
          s.botClinched = true;
        }
      }
    }
  }

  function observe(reading: CaptureDuelReading): void {
    maybeGo();
    s.set.maybeEnterIntermission();
    if (
      s.mySource !== 'capture' ||
      s.phase !== 'playing' ||
      !s.recorder ||
      s.myDone ||
      s.goAt === null
    )
      return;
    // The recorder is tuned for this many reads a second. The player's own board gets all of them.
    if (reading.readable && reading.board) s.myDisplayBoard = packBoard(reading.board);
    const t = s.now() - s.goAt;
    s.replayRec?.observe(
      reading.readable && reading.board
        ? {
            readable: true,
            board: reading.board,
            next: reading.next,
            score: reading.score,
            lines: reading.lines,
            level: null,
          }
        : { readable: false, board: null, next: null, score: null, lines: null, level: null },
      t,
    );
    if (t - s.lastRecorderReadT < OCR_READ_INTERVAL_MS) return;
    s.lastRecorderReadT = t;
    s.recorder.observe(reading, t);
    const pending = s.recorder.pullPending();
    if (pending) {
      void s.matchChannel
        ?.send({
          kind: 'capture-events',
          from: s.userId,
          start: pending.start,
          events: pending.events,
        })
        .catch(() => {
          // Only watchers miss out. The full copy goes out at the end.
        });
    }
    const claim = s.recorder.claim();
    if (claim) void onMyCaptureGameOver(claim);
  }

  function flushFrames(): void {
    if (!s.matchChannel || s.sentFrames >= s.myInputs.length) return;
    const chunk = Uint8Array.from(s.myInputs.slice(s.sentFrames));
    const start = s.sentFrames;
    s.sentFrames = s.myInputs.length;
    void s.matchChannel
      .send({ kind: 'frames', from: s.userId, start, bytes: encodeInputs(chunk) })
      .catch(() => {
        // Only watchers miss out. The full copy goes out at the end.
      });
  }

  async function onMyGameOver(snapshot: NesGameSnapshot): Promise<void> {
    if (s.myDone || !s.match) return;
    await submitMyClaim({
      score: snapshot.score,
      lines: snapshot.lines,
      level: snapshot.level,
      endReason: snapshot.endReason === 'capped' ? 'capped' : 'topout',
      inputs: encodeInputs(Uint8Array.from(s.myInputs)),
      source: 'clone',
    });
  }

  async function onMyCaptureGameOver(claim: {
    score: number;
    lines: number;
    level: number;
    endReason: DuelFinishReason;
  }): Promise<void> {
    if (s.captureEndStarted || s.myDone || !s.match || !s.recorder) return;
    s.captureEndStarted = true;
    let replayGz: string | undefined;
    if (s.replayRec && s.replayRec.frameCount() > 0) {
      try {
        replayGz = await gzipInputs(
          new TextEncoder().encode(encodeReplayStream(s.replayRec.stream())),
        );
      } catch {
        replayGz = undefined;
      }
    }
    const inputs = encodeCaptureEvents(s.recorder.events(), replayGz);
    // The opponent's browser works this out the same way, so everyone ends up with the same score.
    const effective =
      (await enforcedCaptureScore({ startLevel: s.match.startLevel }, inputs)) ?? claim.score;
    s.myCaptureEffectiveScore = effective;
    s.myCaptureCapped = effective < claim.score;
    await submitMyClaim({
      ...claim,
      score: effective,
      inputs,
      source: 'capture',
    });
  }

  async function submitMyClaim(claim: FinishClaim): Promise<void> {
    if (s.myDone || !s.match) return;
    s.myDone = true;
    s.phase = 'awaiting-opponent';
    s.emit();
    // Save the result first, then tell them.
    if (s.match.persisted) {
      s.myResultRecorded = false;
      for (let attempt = 0; attempt < RESULT_INSERT_ATTEMPTS && !s.myResultRecorded; attempt++) {
        try {
          await s.db.insertDuelResult({
            matchId: s.match.matchId,
            userId: s.userId,
            inputs: claim.inputs,
            score: claim.score,
            lines: claim.lines,
            level: claim.level,
            endReason: claim.endReason,
            source: claim.source,
            ...(s.matchTransport !== null
              ? { relay: s.matchTransport === 'peer' ? ('peer' as const) : ('supabase' as const) }
              : {}),
          });
          s.myResultRecorded = true;
        } catch (e) {
          // eslint-disable-next-line no-console -- best-effort diagnostic: the write retries, and a lost result voids on the opponent side.
          console.error(`duel result write failed (attempt ${attempt + 1}):`, e);
        }
      }
    }
    s.myClaimSettled = true;
    // If this gets lost they just wait longer, so don't end our side over it.
    await s.matchChannel?.send({ kind: 'finished', from: s.userId, ...claim }).catch((e) => {
      // eslint-disable-next-line no-console -- best-effort diagnostic: the comment above names the recovery (the opponent grace timer voids honestly).
      console.error('duel finished broadcast failed:', e);
    });
    if (s.opponentAbandoned && !s.completionStarted) {
      s.completionStarted = true;
      s.result.finishOpponentAbandoned();
      return;
    }
    s.graceTimer = s.timers.setTimeout(() => {
      if (!s.opponentClaim && !s.completionStarted) {
        s.completionStarted = true;
        void s.result.finishOpponentSilent();
      }
    }, OPPONENT_FINISH_GRACE_MS);
    void s.result.tryComplete();
  }

  return {
    maybeBeginPlay,
    onMatchMessage,
    leaveLive,
    declareGameOver,
    tick,
    confirmReady,
    observe,
  };
}
