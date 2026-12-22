/** Checking the other side, deciding who won, and changing the rating. */

import type { DataAccess, Glicko, NewDuelResult } from '@trainer/data';
import { multiGameSet } from '@trainer/data';
import { regionOption } from '@trainer/game';
import { cappedLevel } from '@trainer/game';
import { duelOutcome, recordDuelRating } from '@trainer/rating';

import { encodeCaptureEvents, verifyCaptureStream } from '../capture-duel.js';
import { duelWinner, proposalCap, proposalRegion } from '../duel-protocol.js';
import { encodeInputs, verifyDuelLog } from '../verify.js';
import type { DuelCore } from './core.js';
import { RATING_CONFIRM_GRACE_MS, REVEAL_FAILSAFE_MS } from './timing.js';

export interface AbandonFacts {
  matchId: string;
  userId: string;
  /** The match's rated flag. */
  rated: boolean;
  /** True once pieces were falling. */
  started: boolean;
  /** This side's rating snapshot vs the opponent's. */
  ratings?: { me: Glicko; opponent: Glicko };
  resultFields: NewDuelResult;
}

export async function insertAbandonResult(
  db: Pick<DataAccess, 'insertDuelResult' | 'applyDuelRating'>,
  facts: AbandonFacts,
): Promise<boolean> {
  await db.insertDuelResult(facts.resultFields);
  const ratesLoss = facts.rated && facts.started && Boolean(facts.ratings);
  if (ratesLoss) {
    await recordDuelRating(db, {
      matchId: facts.matchId,
      userId: facts.userId,
      me: facts.ratings!.me,
      opponent: facts.ratings!.opponent,
      outcome: 0,
    });
  }
  return ratesLoss;
}

export function createResult(s: DuelCore) {
  /** For a console, the score that counts, which can be lower than the real one. */
  function myFinalScore(): number {
    if (s.mySource === 'capture')
      return s.myCaptureEffectiveScore ?? s.recorder?.claim()?.score ?? 0;
    return s.myGame?.state().score ?? 0;
  }

  function snapshots(): { me: Glicko; opponent: Glicko } {
    const iAmA = s.match!.playerA === s.userId;
    return {
      me: iAmA ? s.match!.ratings.a : s.match!.ratings.b,
      opponent: iAmA ? s.match!.ratings.b : s.match!.ratings.a,
    };
  }

  /** The opponent left, so it's a win. */
  function finishOpponentAbandoned(): void {
    if (!s.match || !s.match.rated || !s.match.persisted || !s.myResultRecorded) {
      finishVoid('opponent-left');
      return;
    }
    s.verdict = {
      outcome: 'win',
      voidReason: null,
      myScore: myFinalScore(),
      opponentScore: s.opponentClaim?.score ?? null,
      myScoreCapped: s.myCaptureCapped,
      rating: null,
      ratingPending: true,
      recorded: true,
    };
    s.verdictAt = s.now();
    s.phase = 'complete';
    s.graceTimer = s.clearTimer(s.graceTimer);
    s.play.leaveLive();
    s.set.recordSetGameOutcome('win');
    if (multiGameSet(s.setFormat) && s.setId && !s.setEnded) s.set.startResumeWindow();
    s.emit();
    const snap = snapshots();
    void recordDuelRating(s.db, {
      matchId: s.match.matchId,
      userId: s.userId,
      me: snap.me,
      opponent: snap.opponent,
      outcome: 1,
    }).then((rating) => {
      if (!s.verdict) return;
      s.verdict = { ...s.verdict, rating, ratingPending: false };
      s.emit();
    });
  }

  /**
   * They've gone quiet for two minutes and never said they were leaving. Their tab closed or the
   * power went out.
   */
  async function finishOpponentSilent(): Promise<void> {
    if (!s.match || !s.match.rated || !s.match.persisted || !s.myResultRecorded) {
      finishVoid('opponent-left');
      return;
    }
    try {
      const record = await s.db.getDuelMatch(s.match.matchId);
      const theirs = record?.results.find((r) => r.userId !== s.userId) ?? null;
      if (theirs && theirs.endReason !== 'abandoned') {
        finishVoid('opponent-left');
        return;
      }
    } catch (e) {
      // eslint-disable-next-line no-console -- best-effort diagnostic: the session already falls back to a void.
      console.error('duel silent-drop row check failed:', e);
      finishVoid('opponent-left');
      return;
    }
    finishOpponentAbandoned();
  }

  function finishVoid(reason: 'opponent-unverified' | 'opponent-left'): void {
    s.verdict = {
      outcome: 'void',
      voidReason: reason,
      myScore: myFinalScore(),
      opponentScore: s.opponentClaim?.score ?? null,
      myScoreCapped: s.myCaptureCapped,
      rating: null,
      ratingPending: false,
      recorded: s.myResultRecorded,
    };
    s.verdictAt = s.now();
    s.phase = 'complete';
    s.graceTimer = s.clearTimer(s.graceTimer);
    s.play.leaveLive();
    // If the other side doesn't check out, the whole set stops. Games already finished keep their
    // ratings.
    s.set.endSet('voided');
    s.emit();
  }

  async function tryComplete(): Promise<void> {
    if (s.completionStarted || !s.myDone || !s.myClaimSettled || !s.opponentClaim || !s.match)
      return;
    s.completionStarted = true;
    s.graceTimer = s.clearTimer(s.graceTimer);

    const claim = s.opponentClaim;
    const myScore = myFinalScore();

    // Play back the opponent's inputs and see if we get their score. For a console, check the
    // pieces against the seed.
    const matchOptions = {
      seed: s.match.seed,
      startLevel: s.match.startLevel,
      capLevel: proposalCap(s.match),
      ...regionOption(proposalRegion(s.match) === 'pal'),
    };
    const verified = s.botMatch
      ? true
      : claim.source === 'capture'
        ? await verifyCaptureStream(matchOptions, claim.inputs, claim)
        : verifyDuelLog(matchOptions, claim.inputs, claim);
    if (!verified) {
      finishVoid('opponent-unverified');
      return;
    }

    // Save that we checked them, then tell them.
    if (s.match.persisted && s.myResultRecorded) {
      try {
        await s.db.updateDuelResult(s.match.matchId, s.userId, { verifiedOpponent: true });
        s.myVerifyFlagWritten = true;
        await s.sendBestEffort(s.matchChannel, { kind: 'verified', from: s.userId });
      } catch (e) {
        // eslint-disable-next-line no-console -- best-effort diagnostic: the flag is repaired by pending-marker reconciliation.
        console.error('duel verification flag write failed:', e);
      }
    }

    const winner = duelWinner(
      { userId: s.userId, score: myScore },
      { userId: s.opponent?.userId ?? 'opponent', score: claim.score },
    );
    s.verdict = {
      outcome: winner === null ? 'draw' : winner === s.userId ? 'win' : 'loss',
      voidReason: null,
      myScore,
      opponentScore: claim.score,
      myScoreCapped: s.myCaptureCapped,
      rating: null,
      ratingPending: ratingEligible(),
      recorded: s.myResultRecorded,
    };
    s.verdictAt = s.now();
    s.phase = 'complete';
    s.play.leaveLive();
    s.set.recordSetGameOutcome(
      s.verdict.outcome === 'draw' ? 'draw' : winner === s.userId ? 'win' : 'loss',
    );
    s.emit();
    await maybeRate();
    // Their message can get lost, so after a while look in the database.
    if (s.verdict.ratingPending && !s.ratingWritten) {
      s.ratingConfirmTimer = s.timers.setTimeout(
        () => void confirmRatingFromRow(),
        RATING_CONFIRM_GRACE_MS,
      );
    }
  }

  function ratingEligible(): boolean {
    return Boolean(s.match && s.match.rated && s.match.persisted && s.myResultRecorded);
  }

  async function maybeRate(): Promise<void> {
    if (s.ratingWritten || !s.verdict || s.verdict.outcome === 'void' || !s.match) return;
    if (!ratingEligible() || !s.myVerifyFlagWritten) return;
    if (!s.botMatch && !s.opponentVerifiedMe) return;
    if (!s.opponentClaim) return;
    s.ratingWritten = true;
    s.ratingConfirmTimer = s.clearTimer(s.ratingConfirmTimer);

    // Both browsers use the ratings from before the game, so they get the same answer.
    const iAmA = s.match.playerA === s.userId;
    const mySnap = iAmA ? s.match.ratings.a : s.match.ratings.b;
    const oppSnap = iAmA ? s.match.ratings.b : s.match.ratings.a;
    const outcome = duelOutcome(s.verdict.myScore, s.opponentClaim.score);
    // Null means only the rating didn't save. The result stands, and the player sees "rating
    // unavailable".
    const rating = await recordDuelRating(s.db, {
      matchId: s.match.matchId,
      userId: s.userId,
      me: mySnap,
      opponent: oppSnap,
      outcome,
    });
    s.verdict = { ...s.verdict, rating, ratingPending: false };
    s.emit();
  }

  async function confirmRatingFromRow(): Promise<void> {
    if (s.ratingWritten || !s.verdict || !s.match) return;
    try {
      const record = await s.db.getDuelMatch(s.match.matchId);
      const theirs = record?.results.find((r) => r.userId !== s.userId) ?? null;
      if (theirs?.verifiedOpponent) {
        s.opponentVerifiedMe = true;
        await maybeRate();
        return;
      }
    } catch (e) {
      // eslint-disable-next-line no-console -- best-effort diagnostic: the verdict falls through to rating-pending, never a wrong number.
      console.error('duel rating confirmation read failed:', e);
    }
    s.verdict = { ...s.verdict, ratingPending: false };
    s.emit();
  }

  function revealReady(): boolean {
    if (!s.verdict) return false;
    if (s.revealSkipped) return true;
    if (s.verdict.outcome === 'void') return true;
    if (s.verdictAt !== null && s.now() - s.verdictAt >= REVEAL_FAILSAFE_MS) return true;
    if (s.oppGame === null) return true;
    return s.oppGame.state().gameOver;
  }

  function skipReveal(): void {
    if (!s.verdict || s.revealSkipped) return;
    s.revealSkipped = true;
    s.emit();
  }

  /** Leaving in the middle still saves something. */
  async function abandonIfLive(): Promise<void> {
    if (!s.match || s.myDone || s.completionStarted) return;
    if (s.phase !== 'starting' && s.phase !== 'playing') return;
    const playBegan = s.phase === 'playing';
    // The console is still playing, so they can come back to this one.
    if (s.savedBot) return;
    s.myDone = true;
    await s.sendBestEffort(s.matchChannel, { kind: 'abandoned', from: s.userId });
    if (!s.match.persisted) return;
    const me = s.myGame?.state() ?? null;
    const latest = s.recorder?.latest() ?? null;
    const lines = me?.lines ?? latest?.lines ?? 0;
    try {
      // The loss is only rated once the result is saved.
      await insertAbandonResult(s.db, {
        matchId: s.match.matchId,
        userId: s.userId,
        rated: s.match.rated,
        started: playBegan,
        ratings: snapshots(),
        resultFields: {
          matchId: s.match.matchId,
          userId: s.userId,
          inputs:
            s.mySource === 'capture'
              ? encodeCaptureEvents(s.recorder?.events() ?? [])
              : encodeInputs(Uint8Array.from(s.myInputs)),
          score: me?.score ?? latest?.score ?? 0,
          lines,
          level: me?.level ?? cappedLevel(s.match.startLevel, lines, proposalCap(s.match)),
          endReason: 'abandoned',
          source: s.mySource,
        },
      });
    } catch (e) {
      // eslint-disable-next-line no-console -- best-effort diagnostic: a missed abandon write voids through the opponent grace timer.
      console.error('duel abandon write failed:', e);
    }
  }

  return {
    tryComplete,
    maybeRate,
    finishOpponentAbandoned,
    myFinalScore,
    finishOpponentSilent,
    revealReady,
    snapshots,
    abandonIfLive,
    skipReveal,
  };
}
