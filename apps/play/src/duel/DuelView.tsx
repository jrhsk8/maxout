/** The Duels page and its Play, Friendly and Watch tabs. */

import { useEffect, useState } from 'react';

import type { DataAccess, DuelMatchRecord, DuelSetRecord, PlayerTag } from '@trainer/data';
import { duelOutcomeFor, duelViewerRef } from '@trainer/data';

import type { AuthUser } from '../auth/index.js';
import { accountCopy } from '../copy/account.js';
import { duelCopy } from '../copy/duel.js';
import { wallPitch } from '../copy/wall.js';
import { SignUpWall } from '../nav/SignUpWall.js';
import { guestBlockedFromRanked } from './duel-protocol.js';
import type { DuelRealtime } from './duel-realtime.js';
import { DuelPlay } from './DuelPlay.js';
import { DuelReplay } from './DuelReplay.js';
import { DuelSetReplay } from './DuelSetReplay.js';
import type { DuelShareParams } from './params.js';
import { SpectateList, SpectateView, type WatchTarget } from './SpectateView.js';

export type DuelViewDb = Pick<
  DataAccess,
  | 'getDuelConfig'
  | 'getUsername'
  | 'claimUsername'
  | 'getUsernames'
  | 'getPlayerTags'
  | 'getPlayerProfiles'
  | 'grantTag'
  | 'revokeTag'
  | 'isAdmin'
  | 'getPlayerGrants'
  | 'setComp'
  | 'setAdmin'
  | 'getPlayerProfileStats'
  | 'getDuelRating'
  | 'applyDuelRating'
  | 'insertDuelMatch'
  | 'getDuelMatch'
  | 'insertDuelResult'
  | 'updateDuelResult'
  | 'getUserDuelMatches'
  | 'getUserDuelSets'
  | 'getPlayerDuelRecord'
  | 'getRecentDuelSeeds'
  // This page doesn't use these two. The leaderboard gets the same object and does.
  | 'getDuelLeaderboard'
  | 'getDuelSelfRank'
  | 'listBotPersonas'
  | 'listBotGameMeta'
  | 'getBotGame'
  | 'insertDuelSet'
  | 'updateDuelSet'
  | 'getDuelSet'
> &
  Partial<Pick<DataAccess, 'getUserRating'>>;

export interface DuelViewProps {
  db: DuelViewDb;
  realtime: DuelRealtime;
  user: AuthUser;
  onSignUp: () => void;
  /** Opens /signin; the wall's returning-player door. */
  onSignIn: () => void;
  initial?: DuelShareParams | null;
  onLiveMatch?: (live: { matchId: string; leave: () => void } | null) => void;
  onOpenConsole?: () => void;
  consoleHandoff?: boolean;
  onConsoleHandoffConsumed?: () => void;
}

type Tab = 'play' | 'friendly' | 'watch';

export function DuelView({
  db,
  realtime,
  user,
  onSignUp,
  onSignIn,
  initial = null,
  onLiveMatch,
  onOpenConsole,
  consoleHandoff,
  onConsoleHandoffConsumed,
}: DuelViewProps) {
  const [username, setUsername] = useState<string | null>(null);
  const [myTags, setMyTags] = useState<PlayerTag[]>([]);
  const [usernameLoaded, setUsernameLoaded] = useState(false);
  const [allowGuestRanked, setAllowGuestRanked] = useState(false);
  // Challenge links open on the Friendly tab.
  const [tab, setTab] = useState<Tab>(initial?.challenge ? 'friendly' : 'play');
  const [pregame, setPregame] = useState(true);
  const [replay, setReplay] = useState<DuelMatchRecord | null>(null);
  const [replayId, setReplayId] = useState<string | null>(initial?.matchId ?? null);
  const [theaterSet, setTheaterSet] = useState<DuelSetRecord | null>(null);
  const [replaySetId, setReplaySetId] = useState<string | null>(initial?.setId ?? null);
  const [watching, setWatching] = useState<WatchTarget | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Guests can only play ranked while the testing switch is on.
      const allow = user.isAnonymous
        ? await db.getDuelConfig().then(
            (c) => c.allowGuestRanked,
            () => false,
          )
        : false;
      if (cancelled) return;
      setAllowGuestRanked(allow);
      if (guestBlockedFromRanked(user, { allowGuestRanked: allow })) {
        setUsernameLoaded(true);
        return;
      }
      const [row, tagsMap] = await Promise.all([
        db.getUsername(user.id).catch(() => null),
        db.getPlayerTags([user.id]).catch(() => null),
      ]);
      if (cancelled) return;
      setUsername(row?.username ?? null);
      setMyTags(tagsMap?.get(user.id) ?? []);
      setUsernameLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately mount-once: the gate reads the user at arrival and updates through its own claim/queue events, not identity re-renders.
  }, [db, user.id, user.isAnonymous]);

  useEffect(() => {
    if (!replayId) return;
    let cancelled = false;
    void db.getDuelMatch(replayId).then(
      (record) => {
        if (cancelled) return;
        // Don't open a match that hasn't finished.
        const ref = record ? duelViewerRef(record.match, user.id) : null;
        const standing = record && ref ? duelOutcomeFor(record, ref).outcome : null;
        if (record && standing !== 'pending') setReplay(record);
        setReplayId(null);
      },
      () => setReplayId(null),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately mount-once for the same reason as the gate effect above.
  }, [db, replayId]);

  useEffect(() => {
    if (!replaySetId) return;
    let cancelled = false;
    void db.getDuelSet(replaySetId).then(
      (record) => {
        if (cancelled) return;
        if (record && record.set.status !== 'live') setTheaterSet(record);
        setReplaySetId(null);
      },
      () => setReplaySetId(null),
    );
    return () => {
      cancelled = true;
    };
  }, [db, replaySetId]);

  if (!usernameLoaded) return <p>{duelCopy.loading}</p>;

  const guest = guestBlockedFromRanked(user, { allowGuestRanked });
  const ranked = !guest && username !== null;
  // A name for guests who are playing a friend.
  const playUsername = username ?? `guest-${user.id.slice(0, 4)}`;

  if (replay) {
    return <DuelReplay record={replay} meId={user.id} db={db} onClose={() => setReplay(null)} />;
  }
  if (replayId) return <p>{duelCopy.loadingMatch}</p>;
  if (theaterSet) {
    return (
      <DuelSetReplay
        setRecord={theaterSet}
        meId={user.id}
        db={db}
        onClose={() => setTheaterSet(null)}
      />
    );
  }
  if (replaySetId) return <p>{duelCopy.loadingSet}</p>;
  if (watching) {
    return (
      <SpectateView
        db={db}
        realtime={realtime}
        bankDb={db}
        selfId={user.id}
        target={watching}
        onClose={() => setWatching(null)}
      />
    );
  }

  const TABS: { tab: Tab; label: string }[] = [
    { tab: 'play', label: duelCopy.tabPlay },
    { tab: 'friendly', label: duelCopy.tabFriendly },
    { tab: 'watch', label: duelCopy.tabWatch },
  ];

  const openTab = (t: Tab) => {
    // Set this now so the card doesn't disappear for a moment.
    if (t !== 'watch') setPregame(true);
    setTab(t);
  };

  const body = (
    <>
      <nav aria-label={duelCopy.sectionsLabel} className="seg-tabs">
        {TABS.map(({ tab: t, label }) => (
          <button
            key={t}
            type="button"
            className={`seg-tabs-btn${tab === t ? ' is-active' : ''}`}
            aria-current={tab === t ? 'page' : undefined}
            onClick={() => openTab(t)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'play' ? (
        <>
          {guest ? (
            <GuestDuels
              onFriendly={() => openTab('friendly')}
              onWatch={() => openTab('watch')}
              onSignUp={onSignUp}
              onSignIn={onSignIn}
            />
          ) : (
            <DuelPlay
              db={db}
              realtime={realtime}
              userId={user.id}
              username={playUsername}
              tags={myTags}
              isAnonymous={guest}
              ranked={ranked}
              onLiveMatch={onLiveMatch}
              onOpenConsole={onOpenConsole}
              consoleHandoff={consoleHandoff}
              onConsoleHandoffConsumed={onConsoleHandoffConsumed}
              onPregameChange={setPregame}
            />
          )}
        </>
      ) : tab === 'friendly' ? (
        <DuelPlay
          db={db}
          realtime={realtime}
          userId={user.id}
          username={playUsername}
          tags={myTags}
          isAnonymous={guest}
          ranked={ranked}
          friendly
          initialChallenge={initial?.challenge ?? null}
          onLiveMatch={onLiveMatch}
          onOpenConsole={onOpenConsole}
          consoleHandoff={consoleHandoff}
          onConsoleHandoffConsumed={onConsoleHandoffConsumed}
          onPregameChange={setPregame}
        />
      ) : (
        <>
          <div className="screen-heading">
            <div className="screen-kicker">{accountCopy.sectionDuels}</div>
            <h1 className="screen-title">{duelCopy.liveMatchesTitle}</h1>
          </div>
          <SpectateList realtime={realtime} bankDb={db} onWatch={setWatching} />
        </>
      )}
    </>
  );

  return (
    <div data-testid="duel-view" className="duel-page">
      <div className={tab === 'watch' || pregame ? 'panel-hard is-rounded duel-card' : undefined}>
        {body}
      </div>
    </div>
  );
}

function GuestDuels({
  onFriendly,
  onWatch,
  onSignUp,
  onSignIn,
}: {
  onFriendly: () => void;
  onWatch: () => void;
  onSignUp: () => void;
  onSignIn: () => void;
}) {
  return (
    <>
      <div className="screen-heading">
        <div className="screen-kicker">{accountCopy.sectionDuels}</div>
        <h1 className="screen-title">{duelCopy.guestTitle}</h1>
      </div>
      <div className="guest-duels" data-testid="guest-duels">
        <section className="panel">
          <h2>{duelCopy.guestFriendlyTitle}</h2>
          <p className="muted">{duelCopy.guestFriendlyBody}</p>
          <button type="button" className="cta-primary" onClick={onFriendly}>
            {duelCopy.guestFriendlyButton}
          </button>
        </section>
        <section className="panel">
          <h2>{duelCopy.guestWatchTitle}</h2>
          <p className="muted">{duelCopy.guestWatchBody}</p>
          <button type="button" className="cta-ghost" onClick={onWatch}>
            {duelCopy.guestWatchButton}
          </button>
        </section>
      </div>
      <SignUpWall pitch={wallPitch.ranked} onSignUp={onSignUp} onSignIn={onSignIn} />
    </>
  );
}
