/** The shell around every page: the top bar, and which page is showing. */

import {
  lazy,
  type MouseEvent,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useState,
} from 'react';

import type { PuzzleTag } from '@trainer/core';
import type { DataAccess, PlayerProfile } from '@trainer/data';
import type { NesRegion } from '@trainer/game';

import { About } from '../about/About.js';
import { Help } from '../about/Help.js';
import { Privacy } from '../about/Privacy.js';
import { Terms } from '../about/Terms.js';
import { Controls } from '../controls/index.js';
import { accountCopy } from '../copy/account.js';
import { appCopy } from '../copy/app.js';
import { duelCopy } from '../copy/duel.js';
import { consoleGuardCopy, notFoundCopy } from '../copy/nav.js';
import { SOURCE_URL } from '../copy/shared.js';
import { type WallPitch, wallPitch } from '../copy/wall.js';
import { useAdmin } from '../curation/useAdmin.js';
import type { BotSetup, DuelRealtime, DuelShareParams, DuelViewDb } from '../duel/index.js';
import { SoloGame } from '../game/SoloGame.js';
import type { HistoryMode } from '../history/index.js';
import { History, PlayerHistory, SharedGameView } from '../history/index.js';
import { HomeHub } from '../home/HomeHub.js';
import { useLiveCount } from '../home/live-count.js';
import { Leaderboard, type LeaderboardTab } from '../leaderboard/index.js';
import { Logo } from '../Logo.js';
import { AnimatePresence, m, viewTransition } from '../motion/motion.js';
import { GearMenu } from '../nav/GearMenu.js';
import { GuardPage } from '../nav/GuardPage.js';
import { PadNavProvider } from '../nav/PadNav.js';
import type { ConsoleHandoffMode, Route } from '../nav/route.js';
import { SignUpWall } from '../nav/SignUpWall.js';
import { routeTitle } from '../nav/title.js';
import { placeRoute, useRoute } from '../nav/useRoute.js';
import { PrefsProvider } from '../prefs/index.js';
import { ProPage, useEntitlement } from '../pro/index.js';
import {
  BotGamesPage,
  BotProfile,
  Profile,
  useForeignProfile,
  useProfileSummary,
} from '../profile/index.js';
import { type PlayDb, PuzzlePlay } from '../session/index.js';
import { DrillMode } from '../tags/DrillMode.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { PUZZLE_TAB_DEFS, type PuzzleTab, SECTION_DEFS, type View } from './account-nav.js';
import { AccountTopBar } from './AccountTopBar.js';
import type { AuthApi, AuthUser } from './auth.js';
import { mergePlayerProfile } from './merge-player-profile.js';
import { ResetPassword } from './ResetPassword.js';
import { SignUpPage } from './SignUpPage.js';
import { type AccountSummaryDb, useAccountSummary } from './useAccountSummary.js';
import { usePlayerProfile } from './usePlayerProfile.js';
import { UsernameGate } from './UsernameGate.js';
import { type UserPrefsDb, useUserPrefs } from './useUserPrefs.js';

// These are big, and most people never open them, so they load when they're needed.
const CaptureView = lazy(() =>
  import('../capture/CaptureView.js').then((m) => ({ default: m.CaptureView })),
);
const DuelView = lazy(() => import('../duel/DuelView.js').then((m) => ({ default: m.DuelView })));

export type AccountDb = PlayDb &
  UserPrefsDb &
  AccountSummaryDb &
  Pick<
    DataAccess,
    | 'getUserAttemptHistory'
    | 'getPuzzle'
    | 'insertSoloGame'
    | 'getUserSoloGames'
    | 'getSoloGame'
    | 'getSoloGameLog'
    | 'getPersonalBest'
    | 'getPalSummary'
    | 'getPalLevelBests'
    | 'getPlayerLevelPbs'
    | 'upsertLevelPbClaim'
    | 'getPuzzleRankPercentile'
    | 'getPlayerProfile'
    | 'upsertPlayerProfile'
    // The foreign profile's public recent-activity feed.
    | 'getPlayerRecentAttempts'
    | 'getPlayerRecentSoloGames'
    | 'getPlayerPuzzleHistory'
    | 'getPlayerProfileStats'
    | 'getSoloLinesBest'
    | 'getSoloLeaderboard'
    | 'getSoloRank'
    | 'getPuzzleLeaderboard'
    | 'getPuzzleLeaderboardSelf'
    | 'getUsernames'
    | 'getPlayerTags'
    | 'getPlayerProfiles'
    | 'getBotPersona'
    | 'listBotPersonas'
    | 'listBotGamesForPersona'
    | 'listBotGameMeta'
    | 'getBotDuelMatches'
    | 'addFavorite'
    | 'removeFavorite'
    | 'getUserFavorites'
    | 'isPro'
    | 'getSubscription'
    | 'createBillingSessionUrl'
  >;

export interface AccountDuel {
  db: DuelViewDb & { getUserIdByUsername(username: string): Promise<string | null> };
  realtime: (userId: string) => DuelRealtime;
}

export interface AccountProps {
  db: AccountDb;
  user: AuthUser;
  auth: AuthApi;
  duel?: AccountDuel;
}

function routePlacement(route: Route): { section: View; key: string } {
  switch (route.kind) {
    case 'place':
      return { section: route.view, key: route.view };
    case 'puzzle':
      return { section: 'puzzles', key: 'puzzles' };
    case 'match':
    case 'challenge':
    case 'set':
      return { section: 'duels', key: 'duels' };
    case 'game':
      return { section: 'solo', key: `game-${route.id}` };
    case 'player':
      return { section: 'profile', key: 'profile' };
    case 'playerHistory':
      return { section: 'profile', key: `player-history-${route.username}-${route.mode}` };
    case 'bot':
      return { section: 'profile', key: `bot-${route.key}` };
    case 'botRanked':
      return { section: 'profile', key: `bot-ranked-${route.key}` };
    case 'notFound':
      return { section: 'home', key: 'not-found' };
    // Never really happens. App.tsx shows these pages itself.
    case 'devGame':
      return { section: 'home', key: 'home' };
  }
}

export function Account({ db, user, auth, duel }: AccountProps) {
  const { solvedCount, rating, refresh } = useAccountSummary(db, user.id);
  const {
    bindings,
    gameBindings,
    muted,
    tetrisFlash,
    hzDisplay,
    analysisLens,
    changeBindings,
    changePadBindings,
    changeMuted,
    changeTetrisFlash,
    changeHzDisplay,
    changeAnalysisLens,
  } = useUserPrefs(db, user.id);
  // A phone can't use a capture card. Checked by touch screen and not by width.
  const phone = useMediaQuery('(any-hover: none) and (any-pointer: coarse)');
  const { route, navigate, setLeaveGuard } = useRoute();
  useEffect(() => {
    document.title = routeTitle(route);
  }, [route]);
  const placement = routePlacement(route);
  const place = route.kind === 'place' ? route : placeRoute(placement.section);
  const sharedPuzzleNumber = route.kind === 'puzzle' ? route.number : null;
  const duelParams: DuelShareParams | null =
    route.kind === 'challenge'
      ? {
          challenge: {
            token: route.token,
            level: route.level,
            pal: route.pal,
            cap: route.cap,
            format: route.format,
          },
          matchId: null,
          setId: null,
        }
      : route.kind === 'match'
        ? { challenge: null, matchId: route.id, setId: null }
        : route.kind === 'set'
          ? { challenge: null, matchId: null, setId: route.id }
          : null;
  const [botSetup, setBotSetup] = useState<BotSetup | null>(null);
  // A match opened from another page, so closing it goes back there.
  const [openedGame, setOpenedGame] = useState<string | null>(null);
  const openGame = (matchId: string) => {
    setOpenedGame(matchId);
    navigate({ kind: 'match', id: matchId });
  };
  // Null once we've looked and nobody has that name.
  const [playerLookup, setPlayerLookup] = useState<{
    username: string;
    userId: string | null;
  } | null>(null);
  // While a match is on, the address points at it and leaving asks first.
  const onLiveMatch = (live: { matchId: string; rated: boolean; leave: () => void } | null) => {
    if (live) {
      // Go there first, or the warning asks about this move too.
      navigate({ kind: 'match', id: live.matchId });
      setLeaveGuard({
        message: live.rated ? duelCopy.leaveMatchConfirm : duelCopy.leaveUnratedConfirm,
        onLeave: live.leave,
      });
    } else {
      setLeaveGuard(null);
    }
  };
  const routeUsername =
    route.kind === 'player' || route.kind === 'playerHistory' ? route.username : null;
  useEffect(() => {
    if (!routeUsername || !duel) return;
    let alive = true;
    void duel.db.getUserIdByUsername(routeUsername).then((userId) => {
      if (alive) setPlayerLookup({ username: routeUsername, userId });
    });
    return () => {
      alive = false;
    };
  }, [routeUsername, duel]);
  const go = (view: View, tab?: PuzzleTab) => {
    // Keep both tabs. Leaving one out put the leaderboard back on Solo every time.
    navigate(
      placeRoute(
        view,
        tab ?? (view === place.view ? place.tab : 'play'),
        place.historyTab,
        null,
        place.leaderboardTab,
      ),
    );
  };
  const feedbackUrl = import.meta.env.VITE_FEEDBACK_URL as string | undefined;
  const openInfoPage = (
    e: MouseEvent<HTMLAnchorElement>,
    view: 'about' | 'help' | 'privacy' | 'terms',
  ) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    go(view);
  };
  // The Console page doesn't run a game. It checks the video and sends you to Solo or Ranked.
  const openConsole = (mode: ConsoleHandoffMode) =>
    navigate(placeRoute('console', 'play', place.historyTab, mode));
  const [consoleHandoff, setConsoleHandoff] = useState<ConsoleHandoffMode | null>(null);
  const changeHistoryMode = (next: HistoryMode) => navigate(placeRoute('history', place.tab, next));
  // Leaderboard boards are addresses too (/leaderboard/solo|ranked|puzzles), same idea as History's
  // tabs.
  const changeLeaderboardTab = (next: LeaderboardTab) =>
    navigate(placeRoute('leaderboard', place.tab, place.historyTab, null, next));
  // Null means your own profile.
  const [profileTarget, setProfileTarget] = useState<{
    userId: string;
    username: string | null;
  } | null>(null);
  const openProfile = (targetId: string, targetUsername: string | null) => {
    if (targetId !== user.id && targetUsername) {
      navigate({ kind: 'player', username: targetUsername });
      return;
    }
    setProfileTarget(targetId === user.id ? null : { userId: targetId, username: targetUsername });
    go('profile');
  };
  const goSignUp = () => navigate(placeRoute('signup'));
  const goSignIn = () => navigate(placeRoute('signup', 'play', 'puzzle', null, 'solo', 'signin'));
  const walled = (pitch: WallPitch, content: ReactNode): ReactNode =>
    user.isAnonymous ? (
      <SignUpWall pitch={pitch} onSignUp={goSignUp} onSignIn={goSignIn} />
    ) : (
      content
    );
  // From "Focus next" on the profile. Used once.
  const [drillSeed, setDrillSeed] = useState<PuzzleTag[] | null>(null);
  // The card goes away when a board shows up.
  const [puzzlePregame, setPuzzlePregame] = useState(true);
  // Used once.
  const [practiceRun, setPracticeRun] = useState<{
    seed: string;
    startLevel: number;
    region?: NesRegion;
  } | null>(null);

  // Keep the same one, or it reconnects on every render.
  const duelRealtime = useMemo(() => duel?.realtime(user.id), [duel, user.id]);

  // Counted here and not on Home, so people on any page count.
  const liveCount = useLiveCount(duelRealtime, user.id);
  const admin = useAdmin(db);

  // Has to stay the same object, or the game restarts.
  const soloLog = useMemo(() => ({ db, userId: user.id }), [db, user.id]);

  const [claimedUsername, setClaimedUsername] = useState<string | null>(null);
  const profile = useProfileSummary(db, duel?.db, user.id, place.view);
  const username = claimedUsername ?? profile.username;
  // The sign-up page's live claim.
  const usernameClaim = duel
    ? { db: duel.db, userId: user.id, onClaimed: (claimed: string) => setClaimedUsername(claimed) }
    : undefined;
  const viewingOtherId =
    route.kind === 'player'
      ? playerLookup?.username === route.username
        ? playerLookup.userId
        : null
      : profileTarget && profileTarget.userId !== user.id
        ? profileTarget.userId
        : null;
  const foreignProfile = useForeignProfile(duel?.db, viewingOtherId);

  // The /pro page keeps checking this after someone pays.
  const entitlement = useEntitlement(db, user.id);

  const { profile: ownIdentity, setProfile: setOwnIdentity } = usePlayerProfile(db, user.id);

  const { profile: foreignIdentity } = usePlayerProfile(db, viewingOtherId);

  const saveIdentity = async (patch: Partial<Omit<PlayerProfile, 'userId'>>) => {
    await db.upsertPlayerProfile(user.id, patch);
    setOwnIdentity((prev) => mergePlayerProfile(prev, patch, user.id));
  };

  const PUZZLE_TABS: Record<PuzzleTab, ReactNode> = {
    play: (
      <div data-testid="view-play">
        <PuzzlePlay
          db={db}
          userId={user.id}
          initialPuzzleNumber={sharedPuzzleNumber}
          onAdvance={() => void refresh()}
          isAnonymous={user.isAnonymous}
          onPregameChange={setPuzzlePregame}
        />
      </div>
    ),
    drill: (
      <div data-testid="view-drill">
        {walled(
          wallPitch.drill,
          <DrillMode
            db={db}
            userId={user.id}
            initialTags={drillSeed ?? undefined}
            onSeedConsumed={() => setDrillSeed(null)}
            onPregameChange={setPuzzlePregame}
          />,
        )}
      </div>
    ),
    review: (
      <div data-testid="view-review">
        {walled(
          wallPitch.review,
          <PuzzlePlay
            db={db}
            userId={user.id}
            reviewMode
            onAdvance={() => void refresh()}
            onPregameChange={setPuzzlePregame}
          />,
        )}
      </div>
    ),
  };

  const VIEWS: Record<View, ReactNode> = {
    home: (
      <HomeHub
        db={db}
        userId={user.id}
        guest={user.isAnonymous}
        showDuels={Boolean(duel)}
        duelRating={profile.duelRating ?? null}
        personalBest={profile.personalBest ?? null}
        solvedCount={solvedCount}
        liveCount={liveCount}
        admin={admin}
        onOpen={(view) => go(view)}
        onOpenGame={(id, piece) =>
          navigate({ kind: 'game', id, ...(piece !== undefined ? { piece } : {}) })
        }
        onFocusTags={(tags) => {
          setDrillSeed(tags);
          go('puzzles', 'drill');
        }}
      />
    ),
    puzzles: (
      // The tab stays in the same place on the page, or React would restart the puzzle.
      <div data-testid="view-puzzles" className="duel-page">
        <div className={puzzlePregame ? 'panel-hard is-rounded duel-card' : undefined}>
          <nav
            className="seg-tabs"
            data-testid="puzzles-tabs"
            aria-label={accountCopy.puzzleModesAriaLabel}
          >
            {PUZZLE_TAB_DEFS.map(({ tab, label }) => (
              <button
                key={tab}
                type="button"
                className={`seg-tabs-btn${place.tab === tab ? ' is-active' : ''}`}
                aria-current={place.tab === tab ? 'page' : undefined}
                onClick={() => {
                  // Set this now so the card doesn't disappear for a moment.
                  setPuzzlePregame(true);
                  go('puzzles', tab);
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          {PUZZLE_TABS[place.tab]}
        </div>
      </div>
    ),
    solo: (
      <div data-testid="view-solo">
        <SoloGame
          log={soloLog}
          initialRun={practiceRun ?? undefined}
          onRunConsumed={() => setPracticeRun(null)}
          onOpenConsole={() => openConsole('solo')}
          consoleHandoff={consoleHandoff === 'solo'}
          onConsoleHandoffConsumed={() => setConsoleHandoff(null)}
          isAnonymous={user.isAnonymous}
        />
      </div>
    ),
    duels:
      duel && duelRealtime ? (
        <div data-testid="view-duels">
          <DuelView
            db={duel.db}
            realtime={duelRealtime}
            user={user}
            onSignUp={goSignUp}
            onSignIn={goSignIn}
            initial={duelParams}
            botSetup={botSetup}
            onBotSetupUsed={() => setBotSetup(null)}
            onOpenBot={(key, setup) => {
              setBotSetup(setup);
              navigate({ kind: 'bot', key });
            }}
            onReplayClose={
              route.kind === 'match' && route.id === openedGame
                ? () => window.history.back()
                : undefined
            }
            onLiveMatch={onLiveMatch}
            onOpenConsole={() => openConsole('duels')}
            consoleHandoff={consoleHandoff === 'duels'}
            onConsoleHandoffConsumed={() => setConsoleHandoff(null)}
          />
        </div>
      ) : null,
    console: (
      <div data-testid="view-console">
        <CaptureView
          mode={place.consoleMode}
          onReadyGo={(dest) => {
            const target = dest === 'duels' && !duel ? 'solo' : dest;
            setConsoleHandoff(target);
            go(target);
          }}
        />
      </div>
    ),
    history: walled(
      wallPitch.history,
      <History
        key={place.historyTab}
        db={db}
        userId={user.id}
        soloDb={db}
        duelDb={duel?.db}
        favoritesDb={db}
        onOpenProfile={openProfile}
        onOpenBot={(key) => navigate({ kind: 'bot', key })}
        initialMode={place.historyTab}
        onModeChange={changeHistoryMode}
        onPracticeSeed={(seed, startLevel, region) => {
          setPracticeRun({ seed, startLevel, region });
          go('solo');
        }}
        onFocusTags={(tags) => {
          setDrillSeed(tags);
          go('puzzles', 'drill');
        }}
        isPro={entitlement.isPro}
        onSeePro={() => go('pro')}
      />,
    ),
    leaderboard: (
      <Leaderboard
        key={place.leaderboardTab}
        db={db}
        userId={user.id}
        duelDb={duel?.db}
        onOpenProfile={openProfile}
        onOpenBot={(key) => navigate({ kind: 'bot', key })}
        initialTab={place.leaderboardTab}
        onTabChange={changeLeaderboardTab}
      />
    ),
    profile: viewingOtherId ? (
      foreignProfile.loaded ? (
        <Profile
          db={db}
          duelDb={duel?.db}
          foreign={foreignProfile.stats ?? undefined}
          avatarProfile={foreignIdentity}
          isPro={foreignProfile.tags.includes('paid')}
          userId={viewingOtherId}
          username={route.kind === 'player' ? route.username : (profileTarget?.username ?? null)}
          tags={foreignProfile.tags}
          adminDb={duel?.db}
          puzzleRating={rating}
          duelRating={foreignProfile.duelRating}
          personalBest={foreignProfile.stats?.solo.best ?? null}
          onSeeAllActivity={
            /* Someone with no username doesn't have a page to link to. */
            route.kind === 'player'
              ? () => navigate({ kind: 'playerHistory', username: route.username, mode: 'solo' })
              : undefined
          }
          refreshKey={viewingOtherId}
        />
      ) : (
        <p>{accountCopy.loadingProfile}</p>
      )
    ) : (
      walled(
        wallPitch.profile,
        <Profile
          db={db}
          duelDb={duel?.db}
          avatarProfile={ownIdentity}
          isPro={profile.tags.includes('paid')}
          onSaveIdentity={saveIdentity}
          isAnonymous={false}
          userId={user.id}
          username={username}
          tags={profile.tags}
          adminDb={duel?.db}
          puzzleRating={rating}
          duelRating={profile.duelRating}
          personalBest={profile.personalBest}
          joinedAt={user.createdAt}
          onFocusTags={(tags) => {
            setDrillSeed(tags);
            go('puzzles', 'drill');
          }}
          onSeeAllActivity={() => go('history')}
          refreshKey={place.view}
        />,
      )
    ),
    controls: (
      <Controls
        onChange={changeBindings}
        onPadChange={changePadBindings}
        onMutedChange={changeMuted}
        onTetrisFlashChange={changeTetrisFlash}
        onHzDisplayChange={changeHzDisplay}
      />
    ),
    about: <About />,
    help: <Help />,
    signup: (
      <SignUpPage
        auth={auth}
        user={user}
        authMode={place.authMode}
        usernameClaim={usernameClaim}
        onResetSent={() => navigate(placeRoute('reset'))}
      />
    ),
    pro: <ProPage db={db} user={user} entitlement={entitlement} onSignUp={goSignUp} />,
    reset: <ResetPassword auth={auth} user={user} />,
    privacy: <Privacy />,
    terms: <Terms />,
  };

  const renderRoute = (route: Route): ReactNode => {
    if (
      route.kind === 'notFound' ||
      ((route.kind === 'player' || route.kind === 'playerHistory') &&
        (!duel || (playerLookup?.username === route.username && playerLookup.userId === null)))
    ) {
      return <GuardPage copy={notFoundCopy} onHome={() => go('home')} testId="view-not-found" />;
    }
    if (
      (route.kind === 'player' || route.kind === 'playerHistory') &&
      playerLookup?.username !== route.username
    ) {
      return <p>{accountCopy.loadingProfile}</p>;
    }
    if (route.kind === 'playerHistory' && playerLookup?.userId) {
      // Someone else's history.
      return (
        <PlayerHistory
          db={db}
          duelDb={duel?.db}
          userId={playerLookup.userId}
          username={route.username}
          mode={route.mode}
          onModeChange={(mode) =>
            navigate({ kind: 'playerHistory', username: route.username, mode })
          }
          onBack={() => navigate({ kind: 'player', username: route.username })}
          onOpenProfile={openProfile}
          onOpenBot={(key) => navigate({ kind: 'bot', key })}
          onPracticeSeed={(seed, startLevel, region) => {
            setPracticeRun({ seed, startLevel, region });
            go('solo');
          }}
          isPro={entitlement.isPro}
          onSeePro={() => go('pro')}
        />
      );
    }
    if (route.kind === 'game') {
      return (
        <SharedGameView
          db={db}
          gameId={route.id}
          piece={route.piece}
          viewerId={user.id}
          onHome={() => go('home')}
          onPracticeSeed={(seed, startLevel, region) => {
            setPracticeRun({ seed, startLevel, region });
            go('solo');
          }}
          onFocusTags={(tags) => {
            setDrillSeed(tags);
            go('puzzles', 'drill');
          }}
          isPro={entitlement.isPro}
          onSeePro={() => go('pro')}
        />
      );
    }
    if (route.kind === 'bot') {
      return (
        <BotProfile
          db={db}
          botKey={route.key}
          onOpenGame={openGame}
          onSeeAll={() => navigate({ kind: 'botRanked', key: route.key })}
          onHome={() => go('home')}
        />
      );
    }
    if (route.kind === 'botRanked') {
      return (
        <BotGamesPage
          db={db}
          botKey={route.key}
          onOpenGame={openGame}
          onOpenPlayer={(username) => navigate({ kind: 'player', username })}
          onBack={() => navigate({ kind: 'bot', key: route.key })}
          onHome={() => go('home')}
        />
      );
    }
    if (place.view === 'console' && user.isAnonymous) {
      // Guests see the sign-up page before anything about video.
      return walled(wallPitch.console, null);
    }
    if (place.view === 'console' && phone) {
      // Tell them to open the same link on a computer.
      return (
        <GuardPage copy={consoleGuardCopy} onHome={() => go('home')} testId="view-console-guard" />
      );
    }
    return VIEWS[place.view];
  };

  return (
    <PrefsProvider
      bindings={bindings}
      gameBindings={gameBindings}
      muted={muted}
      tetrisFlash={tetrisFlash}
      hzDisplay={hzDisplay}
      analysisLens={analysisLens}
      changeAnalysisLens={changeAnalysisLens}
    >
      <PadNavProvider>
        <div className="account" data-mode={place.view}>
          <header className="top-bar">
            <Logo onHome={() => go('home')} />
            <nav className="app-nav" aria-label={accountCopy.sectionsAriaLabel}>
              {SECTION_DEFS.filter(({ section }) => section !== 'duels' || duel).map(
                ({ section, label }) => (
                  <button
                    key={section}
                    type="button"
                    data-section={section}
                    className={place.view === section ? 'nav-active' : undefined}
                    aria-current={place.view === section ? 'page' : undefined}
                    onClick={() => go(section)}
                  >
                    {label}
                  </button>
                ),
              )}
            </nav>
            {/* Everyone gets the gear. Guests don't have a menu to put it in. */}
            <GearMenu
              showConsole={!user.isAnonymous && !phone}
              onSettings={() => go('controls')}
              onConsole={() => go('console')}
              onPro={() => go('pro')}
              onAbout={() => go('about')}
              onHelp={() => go('help')}
              onSignIn={user.isAnonymous ? goSignIn : undefined}
              onSignOut={user.isAnonymous ? undefined : () => void auth.signOut()}
            />
            {user.isAnonymous ? (
              <div className="bar-guest-actions" data-testid="bar-guest-actions">
                <button
                  type="button"
                  className="accent-button"
                  data-testid="bar-signup-button"
                  onClick={goSignUp}
                >
                  {accountCopy.signUpBarButton}
                </button>
              </div>
            ) : (
              <AccountTopBar
                ownIdentity={ownIdentity}
                userId={user.id}
                tags={profile.tags}
                username={username}
                showRanked={Boolean(duel)}
                duelRating={profile.duelRating}
                puzzleRating={rating}
                personalBest={profile.personalBest}
                onViewProfile={() => {
                  setProfileTarget(null);
                  go('profile');
                }}
              />
            )}
          </header>

          {/* They can't do anything else until they pick a username. */}
          {duel && !user.isAnonymous && profile.loaded && !username ? (
            <UsernameGate
              db={duel.db}
              userId={user.id}
              onClaimed={(claimed) => setClaimedUsername(claimed)}
            />
          ) : (
            /* Only fades between sections, not when something changes inside one. */
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={placement.key}
                className="view-motion"
                variants={viewTransition}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <Suspense fallback={<p className="muted">{appCopy.loading}</p>}>
                  {renderRoute(route)}
                </Suspense>
              </m.div>
            </AnimatePresence>
          )}

          <footer className="app-footer" data-testid="app-footer">
            <a href="/about" onClick={(e) => openInfoPage(e, 'about')}>
              {accountCopy.about}
            </a>
            <a href="/help" onClick={(e) => openInfoPage(e, 'help')}>
              {accountCopy.help}
            </a>
            {/* Hidden if there's no invite. */}
            {feedbackUrl !== undefined && (
              <a href={feedbackUrl} target="_blank" rel="noreferrer">
                {accountCopy.discord}
              </a>
            )}
            <a href={SOURCE_URL} target="_blank" rel="noreferrer">
              {accountCopy.github}
            </a>
            <a href="/privacy" onClick={(e) => openInfoPage(e, 'privacy')}>
              {accountCopy.privacy}
            </a>
            <a href="/terms" onClick={(e) => openInfoPage(e, 'terms')}>
              {accountCopy.terms}
            </a>
          </footer>
        </div>
      </PadNavProvider>
    </PrefsProvider>
  );
}
