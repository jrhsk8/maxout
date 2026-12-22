/** Playing more than one game in a row. */

import type { Glicko } from '@trainer/data';
import { multiGameSet, setDecidedSide, setTargetWins, setWinsAfterGame } from '@trainer/data';
import { myCurrentDuelRating } from '@trainer/rating';

import type { MatchProposal } from '../duel-protocol.js';
import { pickSeed, proposalCap, proposalRegion } from '../duel-protocol.js';
import { BOT_OPPONENT_POLICY, createInputPlayback, LIVE_OPPONENT_POLICY } from '../playback.js';
import type { DuelCore } from './core.js';
import { GO_COUNTDOWN_MS, INTERMISSION_HOLD_MS, SET_RESUME_WINDOW_MS } from './timing.js';
import type { DuelSetStanding } from './types.js';

export function createSet(s: DuelCore) {
  async function insertMatchRow(
    m: MatchProposal,
    // The database calls it 'console'. In here it's 'capture'.
    opts: { source: 'clone' | 'console'; botKey?: string; botGameId?: string; botScore?: number },
  ): Promise<void> {
    await s.db.insertDuelMatch({
      id: m.matchId,
      seed: m.seed,
      startLevel: m.startLevel,
      playerA: m.playerA,
      playerB: m.playerB,
      ratings: m.ratings,
      // Analysis has to stop the replay at the same level the match did.
      capLevel: proposalCap(m),
      rated: m.rated,
      region: proposalRegion(m),
      source: opts.source,
      ...(opts.botKey !== undefined
        ? { botKey: opts.botKey, botGameId: opts.botGameId, botScore: opts.botScore }
        : {}),
      ...(s.setId ? { setId: s.setId, gameNumber: s.gameNumber } : {}),
    });
  }

  function adoptSetFromMatch(): void {
    if (!s.match) return;
    s.setFormat = s.match.format ?? 'bo1';
    s.setId = multiGameSet(s.setFormat) ? s.match.setId : null;
    s.gameNumber = 1;
    s.setAWins = 0;
    s.setBWins = 0;
    s.setEnded = false;
    s.usedSeeds.length = 0;
    s.usedSeeds.push(s.match.seed);
  }

  function setStanding(): DuelSetStanding | null {
    if (!multiGameSet(s.setFormat) || !s.setId) return null;
    const iAmA = s.match?.playerA === s.userId;
    return {
      format: s.setFormat,
      target: setTargetWins(s.setFormat),
      gameNumber: s.gameNumber,
      myWins: iAmA ? s.setAWins : s.setBWins,
      oppWins: iAmA ? s.setBWins : s.setAWins,
      decided: s.setEnded,
      awaitingNextGame: s.phase === 'intermission' || s.resumeWaiting,
    };
  }

  /** Only counts once. */
  function recordSetGameOutcome(outcome: 'win' | 'loss' | 'draw'): void {
    if (!multiGameSet(s.setFormat) || !s.setId || s.gameOutcomeRecorded || !s.match) return;
    s.gameOutcomeRecorded = true;
    const iAmA = s.match.playerA === s.userId;
    const winner = outcome === 'draw' ? null : (outcome === 'win') === iAmA ? 'a' : 'b';
    ({ aWins: s.setAWins, bWins: s.setBWins } = setWinsAfterGame(
      { aWins: s.setAWins, bWins: s.setBWins },
      winner,
    ));
    const decided = setDecidedSide(s.setFormat, s.setAWins, s.setBWins) !== null;
    if (decided) s.setEnded = true;
    void s.db
      .updateDuelSet(s.setId, {
        aWins: s.setAWins,
        bWins: s.setBWins,
        status: decided ? 'complete' : 'live',
      })
      // eslint-disable-next-line no-console -- best-effort diagnostic: the set row is corrected by the set-end write or the next reconciliation.
      .catch((e) => console.error('duel set update failed:', e));
  }

  function endSet(status: 'voided' | 'abandoned'): void {
    if (!multiGameSet(s.setFormat) || !s.setId || s.setEnded) return;
    s.setEnded = true;
    s.resumeWaiting = false;
    s.resumeUntil = null;
    s.resumeTimer = s.clearTimer(s.resumeTimer);
    void s.db
      .updateDuelSet(s.setId, { aWins: s.setAWins, bWins: s.setBWins, status })
      // eslint-disable-next-line no-console -- best-effort diagnostic: reconciliation repairs a missed set-end write on the next visit.
      .catch((e) => console.error('duel set end failed:', e));
  }

  function maybeEnterIntermission(): void {
    if (
      s.phase !== 'complete' ||
      !multiGameSet(s.setFormat) ||
      s.intermissionEntered ||
      s.resumeWaiting
    )
      return;
    if (!s.verdict || s.verdict.outcome === 'void' || s.setEnded) return;
    if (!s.result.revealReady()) return;
    // Give them a moment to see YOU WIN or YOU LOSE.
    if (s.revealOpenedAt === null) {
      s.revealOpenedAt = s.now();
      return;
    }
    if (s.now() - s.revealOpenedAt < INTERMISSION_HOLD_MS) return;
    s.intermissionEntered = true;
    s.readySent = false;
    s.readyEchoed = false;
    s.opponentReady = s.botMatch !== null;
    s.goAt = null;
    s.goSent = false;
    s.myNextGlicko = null;
    s.oppNextGlicko = null;
    s.nextGameStarting = false;
    s.phase = 'intermission';
    s.emit();
  }

  function resetGameState(): void {
    s.myGame = null;
    s.oppGame = null;
    s.myInputs.length = 0;
    s.sentFrames = 0;
    s.oppPlayback = createInputPlayback(s.botMatch ? BOT_OPPONENT_POLICY : LIVE_OPPONENT_POLICY);
    s.myDone = false;
    s.myClaimSettled = false;
    s.myResultRecorded = true;
    s.opponentAbandoned = false;
    s.opponentClaim = null;
    s.completionStarted = false;
    s.graceTimer = s.clearTimer(s.graceTimer);
    s.ratingConfirmTimer = s.clearTimer(s.ratingConfirmTimer);
    s.myVerifyFlagWritten = false;
    s.opponentVerifiedMe = false;
    s.ratingWritten = false;
    s.verdict = null;
    s.verdictAt = null;
    s.rematchRequested = false;
    s.opponentWantsRematch = false;
    s.recorder = null;
    s.replayRec = null;
    s.captureEndStarted = false;
    s.myCaptureEffectiveScore = null;
    s.myCaptureCapped = false;
    s.botClinched = false;
    s.lastRecorderReadT = -Infinity;
    s.myDisplayBoard = null;
    s.gameOutcomeRecorded = false;
    s.intermissionEntered = false;
    s.revealSkipped = false;
    s.revealOpenedAt = null;
  }

  function confirmReadyForNextGame(): void {
    if (s.phase !== 'intermission' || s.readySent || s.setEnded) return;
    s.readySent = true;
    s.emit();
    if (s.botMatch) {
      void s.bots.startNextBotGame();
      return;
    }
    void (async () => {
      try {
        s.myNextGlicko = await myCurrentDuelRating(s.db, s.userId, () => s.result.snapshots().me);
        await s.sendBestEffort(s.matchChannel, {
          kind: 'ready',
          from: s.userId,
          glicko: s.myNextGlicko,
        });
        await maybeStartNextGame();
      } catch (e) {
        s.setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }

  function armCaptureReadyGate(): boolean {
    if (!s.matchInvolvesCapture()) return false;
    s.readyEchoed = false;
    s.opponentReady = false;
    if (s.mySource === 'capture') {
      s.readySent = false;
    } else {
      s.readySent = true;
      void s.sendBestEffort(s.matchChannel, { kind: 'ready', from: s.userId });
    }
    return true;
  }

  async function maybeStartNextGame(): Promise<void> {
    if (s.phase !== 'intermission' || s.nextGameStarting || s.setEnded || s.botMatch) return;
    if (!s.match || s.match.playerA !== s.userId) return; // initiator only
    if (!s.readySent || !s.opponentReady || !s.myNextGlicko || !s.oppNextGlicko) return;
    s.nextGameStarting = true;
    const newMatchId = s.uuid();
    const seed = pickSeed(new Set(s.usedSeeds), s.random);
    s.usedSeeds.push(seed);
    s.gameNumber += 1;
    const ratings = { a: s.myNextGlicko, b: s.oppNextGlicko };
    s.match = { ...s.match, matchId: newMatchId, seed, ratings };
    resetGameState();
    if (s.match.persisted) {
      await insertMatchRow(s.match, { source: s.matchInvolvesCapture() ? 'console' : 'clone' });
    }
    await s.sendBestEffort(s.matchChannel, {
      kind: 'next-game',
      from: s.userId,
      matchId: newMatchId,
      seed,
      gameNumber: s.gameNumber,
      ratings,
    });
    s.phase = 'starting';
    // With a console in the set, both have to press Ready again every game, because a new seed has
    // to be typed in.
    if (armCaptureReadyGate()) {
      s.emit();
      return;
    }
    s.goSent = true;
    s.goAt = s.now() + GO_COUNTDOWN_MS;
    await s.sendBestEffort(s.matchChannel, { kind: 'go', from: s.userId, at: s.goAt });
    s.emit();
  }

  function adoptNextGame(msg: {
    matchId: string;
    seed: string;
    gameNumber: number;
    ratings: { a: Glicko; b: Glicko };
  }): void {
    if (!s.match) return;
    s.gameNumber = msg.gameNumber;
    s.usedSeeds.push(msg.seed);
    s.match = { ...s.match, matchId: msg.matchId, seed: msg.seed, ratings: msg.ratings };
    resetGameState();
    s.phase = 'starting';
    if (armCaptureReadyGate()) {
      s.emit();
      return;
    }
    s.opponentReady = true;
    s.emit();
  }

  /**
   * The opponent has a couple of minutes to come back. After that the set ends at the score so far.
   */
  function startResumeWindow(): void {
    if (s.resumeWaiting || s.setEnded) return;
    s.resumeWaiting = true;
    s.resumeUntil = s.now() + SET_RESUME_WINDOW_MS;
    s.resumeTimer = s.timers.setTimeout(() => {
      s.resumeTimer = null;
      endSet('abandoned');
      s.emit();
    }, SET_RESUME_WINDOW_MS);
  }

  return {
    adoptSetFromMatch,
    insertMatchRow,
    confirmReadyForNextGame,
    maybeStartNextGame,
    adoptNextGame,
    maybeEnterIntermission,
    endSet,
    resetGameState,
    recordSetGameOutcome,
    startResumeWindow,
    setStanding,
  };
}
