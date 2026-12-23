/** The Play tab: find a match, then play it. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { BotPersonaRecord, DuelFormat, DuelRating, PlayerTag } from '@trainer/data';
import type { NesGameSnapshot } from '@trainer/game';
import { cappedLevel, frameMsForRegion } from '@trainer/game';

import {
  createAlignmentGuard,
  digitizeFrame,
  flattenReading,
  useConsoleDefault,
  useVideoSource,
} from '../capture/index.js';
import { createBroadcastStats } from '../game/broadcast-stats.js';
import { drawGame } from '../game/draw.js';
import { startBackgroundAwareLoop, startFrameDriver } from '../game/frame-driver.js';
import { recordTopScore } from '../game/solo-pbs.js';
import { useGameInput } from '../game/useGameInput.js';
import { useOnscreenControls } from '../game/useOnscreenControls.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { usePadNavSuspend } from '../nav/PadNav.js';
import { usePrefs } from '../prefs/PrefsContext.js';
import {
  type BotPick,
  botsAtLevel,
  type BotSetup,
  DEFAULT_BOT_RATING,
  pickedBot,
} from './bot-pick.js';
import { BotPicker } from './BotPicker.js';
import { captureSnapshot } from './capture-duel.js';
import { ConsoleFeedPanel } from './ConsoleFeedPanel.js';
import type { DuelKind } from './duel-kind.js';
import { proposalCap } from './duel-protocol.js';
import type { DuelRealtime } from './duel-realtime.js';
import { useDuelRecovery } from './duel-recovery.js';
import {
  createDuelSession,
  type DuelDb,
  type DuelSession,
  type DuelSessionState,
  type SavedBotMatch,
} from './duel-session.js';
import { challengeShareUrl } from './params.js';
import { DuelErrorScreen } from './play-screens/DuelErrorScreen.js';
import { DuelIntermissionScreen } from './play-screens/DuelIntermissionScreen.js';
import { DuelMatchScreen } from './play-screens/DuelMatchScreen.js';
import { DuelQueuedScreen } from './play-screens/DuelQueuedScreen.js';
import { DuelQueueForm } from './play-screens/DuelQueueForm.js';
import { DuelStartingScreen } from './play-screens/DuelStartingScreen.js';
import { lockedRankedLevels, RANKED_START_LEVELS } from './ranked-levels.js';
import { useCallingCardData } from './useCallingCardData.js';
import { nameplateAccentToken, usePlayerNameplate } from './usePlayerCountry.js';

/** Don't mention it if the tab was hidden for less than this. */
const BACKGROUND_NOTICE_MIN_MS = 1500;

export interface DuelPlayProps {
  kind?: DuelKind;
  db: DuelDb;
  realtime: DuelRealtime;
  userId: string;
  username: string;
  tags?: PlayerTag[];
  isAnonymous?: boolean;
  /** False for guests. It only hides the ranked queue. */
  ranked?: boolean;
  initialChallenge?: {
    token: string;
    level: number;
    pal: boolean;
    cap: number | null;
    format: DuelFormat;
  } | null;
  onLiveMatch?: (live: { matchId: string; rated: boolean; leave: () => void } | null) => void;
  onOpenConsole?: () => void;
  /** They just set up their console, so start with it picked. */
  consoleHandoff?: boolean;
  onConsoleHandoffConsumed?: () => void;
  onPregameChange?: (pregame: boolean) => void;
  /** The bot match they were setting up when they left to look at its page. */
  initialBotSetup?: BotSetup | null;
  onOpenBot?: (key: string, setup: BotSetup) => void;
}

function snapshotFor(ui: DuelSessionState, side: 'me' | 'opp'): NesGameSnapshot | null {
  const engine = side === 'me' ? ui.me : ui.opp;
  if (engine) return engine;
  if (!ui.match) return null;
  // Stop at the same level the match does.
  const options = { startLevel: ui.match.startLevel, capLevel: proposalCap(ui.match) };
  if (side === 'me' && ui.mySource === 'capture') {
    return captureSnapshot(ui.myCapture?.latest ?? null, {
      ...options,
      gameOver: ui.phase === 'awaiting-opponent' || ui.verdict !== null,
      endReason: ui.myCapture?.endReason ?? null,
    });
  }
  if (side === 'opp' && ui.oppSource === 'capture') {
    return captureSnapshot(ui.oppCapture, { ...options, gameOver: ui.verdict !== null });
  }
  return null;
}

export function DuelPlay({
  kind = 'ranked',
  db,
  realtime,
  userId,
  username,
  tags = [],
  isAnonymous = false,
  ranked = true,
  initialChallenge = null,
  onLiveMatch,
  onOpenConsole,
  consoleHandoff,
  onConsoleHandoffConsumed,
  onPregameChange,
  initialBotSetup = null,
  onOpenBot,
}: DuelPlayProps) {
  const { gameBindings, tetrisFlash } = usePrefs();
  const input = useGameInput(gameBindings);
  // In a ref, so changing it doesn't restart the game loop.
  const flashRef = useLatestRef(tetrisFlash);
  const onscreen = useOnscreenControls();
  const [startLevel, setStartLevel] = useState(initialBotSetup?.startLevel ?? 18);
  // Guests don't have a rating, so nothing is locked for them.
  const [myDuelRating, setMyDuelRating] = useState<DuelRating | null>(null);
  useEffect(() => {
    if (isAnonymous) return;
    let live = true;
    void db.getDuelRating(userId).then(
      (rating) => live && setMyDuelRating(rating),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [db, userId, isAnonymous]);
  const lockedLevels = useMemo(() => lockedRankedLevels(myDuelRating), [myDuelRating]);
  // Go back to 18 if the level they picked isn't open to them.
  useEffect(() => {
    if (kind !== 'ranked') return;
    if (!RANKED_START_LEVELS.includes(startLevel) || lockedLevels.has(startLevel)) {
      setStartLevel(18);
    }
  }, [kind, startLevel, lockedLevels]);
  const [allowBots, setAllowBots] = useState(true);
  const [format, setFormat] = useState<DuelFormat>(initialBotSetup?.format ?? 'bo1');
  const [palChallenge, setPalChallenge] = useState(false);
  // 'dks' stops the game at 39, or 29 on PAL.
  const [capChallenge, setCapChallenge] = useState<'none' | 'dks'>('none');
  const [bots, setBots] = useState<BotPersonaRecord[]>([]);
  useEffect(() => {
    if (kind !== 'bot') return;
    let live = true;
    void db.listBotPersonas().then(
      (all) => live && setBots(all),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [db, kind]);
  const [botPick, setBotPick] = useState<BotPick | null>(initialBotSetup?.pick ?? null);
  const levelBots = useMemo(() => botsAtLevel(bots, startLevel), [bots, startLevel]);
  // Start with someone near their own rating.
  const bot = pickedBot(
    levelBots,
    botPick ?? { key: null, rating: myDuelRating?.rating ?? DEFAULT_BOT_RATING },
  );
  const [ui, setUi] = useState<DuelSessionState | null>(null);
  const oppId = ui?.opponent && !ui.oppIsBot ? ui.opponent.userId : null;
  const myCard = useCallingCardData(db, userId);
  const oppCard = useCallingCardData(db, oppId);
  const myPlate = usePlayerNameplate(db, myCard === null ? userId : null);
  const oppPlate = usePlayerNameplate(db, oppCard === null ? oppId : null);
  const myCountry = myCard ? myCard.country : myPlate.country;
  const oppCountry = oppCard ? oppCard.country : oppPlate.country;
  // Card colors are Pro only, so they go away when Pro runs out.
  const myAccent = nameplateAccentToken(
    myCard ? myCard.accent : myPlate.accent,
    tags.includes('paid'),
  );
  const oppAccent = nameplateAccentToken(
    oppCard ? oppCard.accent : oppPlate.accent,
    (ui?.opponent?.tags ?? []).includes('paid'),
  );
  // How long the tab was hidden while the match kept going.
  const [backgroundSecs, setBackgroundSecs] = useState<number | null>(null);
  usePadNavSuspend(Boolean(ui && ui.phase === 'playing' && ui.mySource === 'clone'));
  const [sessionVersion, setSessionVersion] = useState(0);
  const [challengeLink, setChallengeLink] = useState<string | null>(null);
  const [rematchUsername, setRematchUsername] = useState<string | null>(null);
  const sessionRef = useRef<DuelSession | null>(null);
  const sessionIsCaptureRef = useRef(false);
  const myCanvas = useRef<HTMLCanvasElement | null>(null);
  const oppCanvas = useRef<HTMLCanvasElement | null>(null);
  const topRecordedRef = useRef(false);
  const myStatsRef = useRef(createBroadcastStats());
  const oppStatsRef = useRef(createBroadcastStats());

  // The score decides who wins, so a console only counts once we can read its digits.
  const video = useVideoSource();
  const { captureCal, captureCalReady, consoleMode, setConsoleMode } = useConsoleDefault(video);

  useEffect(() => {
    if (!consoleHandoff) return;
    setConsoleMode(true);
    onConsoleHandoffConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consoleHandoff]);

  const [skipReveal, setSkipReveal] = useState(false);
  const [revealDone, setRevealDone] = useState(false);
  // The button remembers it was pressed until the next game starts.
  const [nextGameReadied, setNextGameReadied] = useState(false);
  useEffect(() => {
    if (ui?.phase !== 'intermission') setNextGameReadied(false);
  }, [ui?.phase]);

  const begin = (
    mode:
      | { kind: 'ranked' }
      | { kind: 'bot'; botKey: string; level: number; format: DuelFormat }
      | {
          kind: 'challenge';
          token: string;
          level: number;
          pal: boolean;
          cap: number | null;
          format: DuelFormat;
          /** True only for a ranked rematch: private channel, rated game. */
          rated?: boolean;
        },
    options: { rematchBotKey?: string } = {},
  ) => {
    topRecordedRef.current = false;
    setSkipReveal(false);
    setRevealDone(false);
    setBackgroundSecs(null);
    setRematchUsername(null);
    // We can't read PAL games off a console yet.
    const pal = mode.kind === 'challenge' && mode.pal;
    const source = !pal && consoleMode && captureCalReady ? 'capture' : 'clone';
    sessionIsCaptureRef.current = source === 'capture';
    const session = createDuelSession({
      db,
      realtime,
      userId,
      username,
      tags,
      isAnonymous,
      source,
    });
    sessionRef.current = session;
    session.subscribe(() => setUi(session.state()));
    if (mode.kind === 'ranked') {
      void session.join(startLevel, { allowBots, rematchBotKey: options.rematchBotKey });
    } else if (mode.kind === 'bot') {
      void session.playBot(mode.level, { botKey: mode.botKey, format: mode.format });
    } else {
      void session.joinChallenge(mode.token, mode.level, {
        pal,
        ...(mode.cap !== null ? { cap: mode.cap } : {}),
        format: mode.format,
        rated: mode.rated ?? false,
      });
    }
    setUi(session.state());
    setSessionVersion((n) => n + 1);
  };

  const recovery = useDuelRecovery({
    ui,
    db,
    userId,
    mySnapshot: (state) => snapshotFor(state, 'me'),
  });
  const { resumable, abandonNotice } = recovery;

  const resume = (saved: SavedBotMatch) => {
    topRecordedRef.current = false;
    sessionIsCaptureRef.current = true;
    const session = createDuelSession({
      db,
      realtime,
      userId,
      username,
      tags,
      isAnonymous,
      source: 'capture',
    });
    sessionRef.current = session;
    session.subscribe(() => setUi(session.state()));
    void session.resumeBotMatch(saved);
    setUi(session.state());
    setSessionVersion((n) => n + 1);
  };

  const startChallenge = () => {
    const token = crypto.randomUUID().slice(0, 13);
    const cap = capChallenge === 'dks' ? (palChallenge ? 29 : 39) : null;
    setChallengeLink(challengeShareUrl(token, startLevel, palChallenge, cap, format));
    begin({
      kind: 'challenge',
      token,
      level: startLevel,
      pal: palChallenge,
      cap,
      format,
    });
  };

  // They came from a friend's link, so join it.
  useEffect(() => {
    if (initialChallenge && !sessionRef.current) {
      begin({ kind: 'challenge', ...initialChallenge });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    void sessionRef.current?.leave();
    sessionRef.current = null;
    setChallengeLink(null);
    setRematchUsername(null);
    setUi(null);
    setSkipReveal(false);
    setRevealDone(false);
    setBackgroundSecs(null);
    recovery.clearAll();
    // Stop the frame loop, or it would put the old match back on the screen.
    setSessionVersion((n) => n + 1);
  };

  const palLive = ui?.match?.region === 'pal';
  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    myStatsRef.current = createBroadcastStats();
    oppStatsRef.current = createBroadcastStats();
    const driver = startFrameDriver({
      frameMs: frameMsForRegion(ui?.match?.region),
      step: () => session.tick(input.read()),
      present: (hidden) => {
        const state = session.state();
        const meSnap = snapshotFor(state, 'me');
        const oppSnap = snapshotFor(state, 'opp');
        myStatsRef.current.observe(meSnap);
        oppStatsRef.current.observe(oppSnap);
        if (!hidden) {
          if (meSnap) drawGame(myCanvas.current, meSnap, flashRef.current);
          if (oppSnap) drawGame(oppCanvas.current, oppSnap, flashRef.current);
        }
        setUi(state);
      },
      onBackgroundReturn: (hiddenMs) => {
        if (hiddenMs < BACKGROUND_NOTICE_MIN_MS) return;
        const state = session.state();
        const live =
          state.phase === 'playing' ||
          state.phase === 'awaiting-opponent' ||
          state.phase === 'complete';
        if (state.match && live) setBackgroundSecs(Math.round(hiddenMs / 1000));
      },
    });
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flashRef is a stable ref; the effect deliberately re-arms on the listed inputs only.
  }, [sessionVersion, input, palLive]);

  const readFrame = video.readFrame;
  useEffect(() => {
    const session = sessionRef.current;
    if (!session || !sessionIsCaptureRef.current || !captureCal || !video.active) return;
    // Fixes the board region if it turns out to be slightly off.
    const guard = createAlignmentGuard(captureCal.board);
    // The console keeps playing while the tab is hidden, so keep reading.
    const driver = startBackgroundAwareLoop(() => {
      const frame = readFrame();
      if (!frame) return;
      // A topout fills the board with one flat color. Skip the check that would call that a bad
      // picture, because it means the game ended.
      const st = sessionRef.current?.state();
      const level = st?.match
        ? cappedLevel(st.match.startLevel, st.myCapture?.latest?.lines ?? 0, proposalCap(st.match))
        : 18;
      const read = digitizeFrame(
        frame,
        { ...captureCal, board: guard.board() },
        { throughReasons: ['no-contrast'], level },
      );
      guard.observe(frame, {
        board: read.board,
        lines: read.digits?.lines ?? null,
        level,
        t: performance.now(),
      });
      if (!read.board) {
        session.observe({ readable: false, board: null, next: null, score: null, lines: null });
        return;
      }
      session.observe(flattenReading(read));
    });
    return () => driver.stop();
  }, [sessionVersion, captureCal, readFrame, video.active]);

  useEffect(() => () => void sessionRef.current?.leave(), []);

  const liveLeaveRef = useRef<() => void>(() => {});
  liveLeaveRef.current = reset;
  const liveMatchId = ui?.match?.matchId ?? null;
  const liveNow = Boolean(
    liveMatchId &&
    ui &&
    ui.verdict === null &&
    (ui.phase === 'starting' ||
      ui.phase === 'playing' ||
      ui.phase === 'awaiting-opponent' ||
      ui.phase === 'intermission'),
  );
  useEffect(() => {
    if (!onLiveMatch) return;
    onLiveMatch(
      liveNow && liveMatchId
        ? {
            matchId: liveMatchId,
            rated: ui?.match?.rated !== false,
            leave: () => liveLeaveRef.current(),
          }
        : null,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveNow, liveMatchId]);
  // The shell must never keep a guard for an unmounted match screen.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- onLiveMatch is read fresh from the closure on purpose: listing it would re-subscribe the realtime channel on parent re-renders.
  useEffect(() => () => onLiveMatch?.(null), []);

  // Everything before the boards goes in DuelView's card.
  const pregame = !ui || ['idle', 'queued', 'starting', 'error'].includes(ui.phase);
  useLayoutEffect(() => {
    onPregameChange?.(pregame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pregame]);

  useEffect(() => {
    if (ui?.me?.gameOver && !topRecordedRef.current) {
      topRecordedRef.current = true;
      recordTopScore(localStorage, ui.me.score);
    }
  }, [ui]);

  const verdictOutcome = ui?.verdict?.outcome ?? null;
  const revealNow = Boolean(ui?.verdict) && (Boolean(ui?.revealReady) || skipReveal);
  useEffect(() => {
    if (!revealNow || revealDone) return;
    if (verdictOutcome === 'void') {
      setRevealDone(true);
      return;
    }
    const id = setTimeout(() => setRevealDone(true), 2600);
    return () => clearTimeout(id);
  }, [revealNow, revealDone, verdictOutcome]);

  // Stays on the page between games so the video doesn't restart.
  const feedPanel = consoleMode ? (
    <ConsoleFeedPanel video={video} captureCalReady={captureCalReady} />
  ) : null;

  if (!ui) {
    return (
      <DuelQueueForm
        kind={kind}
        abandonNotice={abandonNotice}
        onDismissAbandonNotice={recovery.dismissAbandonNotice}
        resumable={resumable}
        captureCalReady={captureCalReady}
        videoActive={video.active}
        onResume={resume}
        onAbandonResumable={(saved) => {
          recovery.abandonResumable(saved);
          reset();
        }}
        startLevel={startLevel}
        onStartLevelChange={setStartLevel}
        lockedLevels={lockedLevels}
        consoleMode={consoleMode}
        onConsoleModeChange={setConsoleMode}
        isAnonymous={isAnonymous}
        onOpenConsole={onOpenConsole}
        format={format}
        onFormatChange={setFormat}
        allowBots={allowBots}
        onAllowBotsChange={setAllowBots}
        pal={palChallenge}
        onPalChange={setPalChallenge}
        cap={capChallenge}
        onCapChange={setCapChallenge}
        ranked={ranked}
        botPicker={
          <BotPicker
            db={db}
            bots={levelBots}
            bot={bot}
            startLevel={startLevel}
            onPick={(picked) => setBotPick({ key: picked.key, rating: picked.rating })}
            onOpenBot={({ key, rating }) =>
              onOpenBot?.(key, { pick: { key, rating }, startLevel, format })
            }
          />
        }
        botReady={bot !== null}
        onStart={() => {
          if (kind === 'friend') startChallenge();
          else if (kind === 'ranked') begin({ kind: 'ranked' });
          else if (bot) begin({ kind: 'bot', botKey: bot.key, level: startLevel, format });
        }}
        feedPanel={feedPanel}
      />
    );
  }

  if (ui.phase === 'error') {
    return <DuelErrorScreen error={ui.error} onReset={reset} />;
  }

  if (ui.phase === 'idle' || ui.phase === 'queued') {
    return (
      <DuelQueuedScreen
        kind={kind}
        ui={ui}
        challengeLink={challengeLink}
        rematchUsername={rematchUsername}
        startLevel={startLevel}
        allowBots={allowBots}
        onReset={reset}
        feedPanel={feedPanel}
      />
    );
  }

  if (ui.phase === 'starting') {
    const secondsLeft =
      ui.goAt !== null ? Math.max(0, Math.ceil((ui.goAt - Date.now()) / 1000)) : null;
    return (
      <DuelStartingScreen
        ui={ui}
        secondsLeft={secondsLeft}
        onConfirmReady={() => sessionRef.current?.confirmReady()}
        onReset={reset}
        feedPanel={feedPanel}
        myUsername={username}
        myCard={myCard}
        oppCard={oppCard}
      />
    );
  }

  if (ui.phase === 'intermission') {
    return (
      <DuelIntermissionScreen
        ui={ui}
        nextGameReadied={nextGameReadied}
        onReadyForNextGame={() => {
          setNextGameReadied(true);
          sessionRef.current?.confirmReady();
        }}
        onReset={reset}
      />
    );
  }

  // Wait for the opponent's board to finish before showing who won.
  const showResult = Boolean(ui.verdict) && (ui.revealReady || skipReveal);

  const rematch = (botKey: string) => {
    void sessionRef.current?.leave();
    sessionRef.current = null;
    const last = ui.match;
    if (last && !last.rated) {
      begin({ kind: 'bot', botKey, level: last.startLevel, format: last.format ?? 'bo1' });
    } else {
      begin({ kind: 'ranked' }, { rematchBotKey: botKey });
    }
  };

  // They pick again on a private channel, with the same rules and a new seed.
  const rematchHuman = () => {
    const m = ui?.match;
    if (!m) return;
    const opponentUsername = ui?.opponent?.username ?? null;
    sessionRef.current?.requestRematch();
    void sessionRef.current?.leave();
    sessionRef.current = null;
    recovery.clearAll();
    begin({
      kind: 'challenge',
      token: `rm-${m.matchId}`,
      level: m.startLevel,
      pal: m.region === 'pal',
      cap: m.cap ?? null,
      format: m.format ?? 'bo1',
      rated: m.rated,
    });
    setRematchUsername(opponentUsername);
  };

  const meSnap = snapshotFor(ui, 'me');
  const oppSnap = snapshotFor(ui, 'opp');
  const myDiff = meSnap && oppSnap ? meSnap.score - oppSnap.score : null;
  const outcome = showResult ? (ui.verdict?.outcome ?? null) : null;
  const conceal = ui.verdict && !showResult ? ui.verdict.outcome : null;
  const myHearts = ui.set
    ? {
        won: Math.max(0, ui.set.myWins - (conceal === 'win' ? 1 : 0)),
        of: ui.set.target,
        pulse: outcome === 'win',
      }
    : { won: outcome === 'win' ? 1 : 0, of: 1 };
  const oppHearts = ui.set
    ? {
        won: Math.max(0, ui.set.oppWins - (conceal === 'loss' ? 1 : 0)),
        of: ui.set.target,
        pulse: outcome === 'loss',
      }
    : { won: outcome === 'loss' ? 1 : 0, of: 1 };
  const resumeSecsLeft =
    ui.resumeUntil !== null ? Math.max(0, Math.ceil((ui.resumeUntil - Date.now()) / 1000)) : null;
  // Only for someone playing in the browser, while their game is still going.
  const myClone = ui.mySource === 'clone';
  const myGameLive = myClone && ui.phase === 'playing' && Boolean(meSnap) && !meSnap?.gameOver;

  return (
    <DuelMatchScreen
      ui={ui}
      username={username}
      tags={tags}
      myCountry={myCountry}
      oppCountry={oppCountry}
      myAccent={myAccent}
      oppAccent={oppAccent}
      showResult={showResult}
      revealDone={revealDone}
      onRevealDone={() => setRevealDone(true)}
      onRematch={rematch}
      onHumanRematch={rematchHuman}
      onReset={reset}
      onSkipReveal={() => {
        setSkipReveal(true);
        sessionRef.current?.skipReveal();
      }}
      onDeclareGameOver={() => sessionRef.current?.declareGameOver()}
      resumeSecsLeft={resumeSecsLeft}
      backgroundSecs={backgroundSecs}
      onDismissBackgroundNotice={() => setBackgroundSecs(null)}
      onscreenAvailable={onscreen.available}
      onscreenVisible={onscreen.visible}
      onOnscreenToggle={onscreen.toggle}
      myClone={myClone}
      myGameLive={myGameLive}
      input={input}
      meSnap={meSnap}
      oppSnap={oppSnap}
      myCanvas={myCanvas}
      oppCanvas={oppCanvas}
      myDiff={myDiff}
      myStats={myStatsRef.current.read()}
      oppStats={oppStatsRef.current.read()}
      myHearts={myHearts}
      oppHearts={oppHearts}
      feedPanel={feedPanel}
    />
  );
}
