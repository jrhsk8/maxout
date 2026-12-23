/** Runs a match from the queue to the rating change. */

import { multiGameSet } from '@trainer/data';

import { createBots } from './session/bots.js';
import { DuelCore } from './session/core.js';
import { createPlay } from './session/play.js';
import { createQueue } from './session/queue.js';
import { createResult } from './session/result.js';
import { createSet } from './session/set.js';
import type { DuelSession, DuelSessionDeps, DuelSessionState } from './session/types.js';

export { bankedEndReason } from './session/bots.js';
export { type AbandonFacts, insertAbandonResult } from './session/result.js';
export {
  BOT_FALLBACK_MS,
  GO_COUNTDOWN_MS,
  INTERMISSION_HOLD_MS,
  REVEAL_FAILSAFE_MS,
  SET_RESUME_WINDOW_MS,
} from './session/timing.js';
export type {
  DuelDb,
  DuelSession,
  DuelSessionState,
  DuelVerdict,
  SavedBotMatch,
} from './session/types.js';
export { DUEL_CAP_LEVEL } from '@trainer/data';

export function createDuelSession(deps: DuelSessionDeps): DuelSession {
  const s = new DuelCore(deps);
  s.queue = createQueue(s);
  s.bots = createBots(s);
  s.play = createPlay(s);
  s.set = createSet(s);
  s.result = createResult(s);

  function state(): DuelSessionState {
    // The match is waiting for this player to press Ready.
    const awaitingReady =
      s.phase === 'starting' && !s.readySent && (s.matchChannel !== null || s.botMatch !== null);
    return {
      phase: s.phase,
      startLevel: s.startLevel,
      queueSize: s.queueSize,
      match: s.match,
      opponent: s.opponent,
      me: s.myGame?.state() ?? null,
      opp: s.oppGame?.state() ?? null,
      verdict: s.verdict,
      revealReady: s.result.revealReady(),
      error: s.error,
      notice: s.notice,
      mySource: s.mySource,
      oppSource: s.oppSource(),
      goAt: s.goAt,
      awaitingReady,
      myCapture:
        s.mySource === 'capture'
          ? {
              started: s.recorder?.started() ?? false,
              // Show the newest board. The recorder only looks a few times a second.
              latest: (() => {
                const live = s.recorder?.live() ?? null;
                return live && s.myDisplayBoard && !s.recorder?.claim()
                  ? { ...live, board: s.myDisplayBoard }
                  : live;
              })(),
              awaitingReady,
              endReason: s.recorder?.claim()?.endReason ?? null,
            }
          : null,
      oppCapture: s.oppCapturePacer.current(s.now()),
      oppIsBot: s.botMatch !== null,
      botKey: s.botMatch?.personaKey ?? null,
      savedBotMatch: s.savedBot,
      set: s.set.setStanding(),
      resumeUntil: s.resumeWaiting ? s.resumeUntil : null,
      rematchRequested: s.rematchRequested,
      opponentWantsRematch: s.opponentWantsRematch,
    };
  }

  function requestRematch(): void {
    if (s.phase !== 'complete' || s.rematchRequested) return;
    s.rematchRequested = true;
    void s.sendBestEffort(s.matchChannel, { kind: 'rematch', from: s.userId });
    s.emit();
  }

  async function leave(): Promise<void> {
    s.left = true;
    s.handshakeTimer = s.clearTimer(s.handshakeTimer);
    s.graceTimer = s.clearTimer(s.graceTimer);
    s.recheckTimer = s.clearTimer(s.recheckTimer);
    s.ratingConfirmTimer = s.clearTimer(s.ratingConfirmTimer);
    s.startingTimer = s.clearTimer(s.startingTimer);
    // Leaving between games ends the set at the score so far.
    if (
      multiGameSet(s.setFormat) &&
      s.setId &&
      !s.setEnded &&
      (s.resumeWaiting || s.phase === 'intermission')
    ) {
      s.set.endSet('abandoned');
    }
    s.resumeTimer = s.clearTimer(s.resumeTimer);
    // Start this while the phase still says we were playing, then reset right away. A late update
    // would bring back the screen they just left.
    const abandoning = s.result.abandonIfLive();
    s.play.leaveLive();
    const channels = [s.queueChannel, s.matchChannel];
    s.queueChannel = null;
    s.matchChannel = null;
    s.phase = 'idle';
    s.emit();
    await abandoning;
    for (const channel of channels) {
      if (channel) await channel.leave().catch(() => {});
    }
  }

  return {
    join: s.queue.join,
    joinChallenge: s.queue.joinChallenge,
    playBot: s.bots.playBot,
    resumeBotMatch: s.bots.resumeBotMatch,
    declareGameOver: s.play.declareGameOver,
    requestRematch,
    tick: s.play.tick,
    confirmReady: s.play.confirmReady,
    skipReveal: s.result.skipReveal,
    observe: s.play.observe,
    state,
    subscribe(cb) {
      s.listeners.add(cb);
      return () => s.listeners.delete(cb);
    },
    leave,
  };
}
