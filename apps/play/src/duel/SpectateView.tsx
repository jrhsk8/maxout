/** The Watch tab. */

import { Fragment, useEffect, useRef, useState } from 'react';

import { frameMsForRegion } from '@trainer/game';

import { duelCopy } from '../copy/duel.js';
import { drawGame } from '../game/draw.js';
import { startFrameDriver } from '../game/frame-driver.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { CallingCard } from '../identity/CallingCard.js';
import { usePrefs } from '../prefs/PrefsContext.js';
import { BotTag } from '../tags/BotTag.js';
import type { LiveMatchEntry } from './duel-protocol.js';
import type { DuelRealtime } from './duel-realtime.js';
import { isLiveMatchEntry } from './duel-realtime.js';
import { GamePanel } from './GamePanel.js';
import {
  createPhantomSession,
  loadPhantomCohorts,
  type PhantomBankDb,
  type PhantomEntry,
  pickPhantomEntry,
  pickPhantomEntryFollowing,
} from './phantom-session.js';
import {
  createSpectateSession,
  type SpectateDb,
  type SpectateSession,
  type SpectateState,
} from './spectate-session.js';
import { useCallingCardData } from './useCallingCardData.js';

export type WatchTarget =
  | { kind: 'player'; userId: string; matchId: string; username: string }
  | { kind: 'phantom'; followKey: string; username: string };

/** How long a player can sit between games before we offer the list again. */
const RETURN_OFFER_MS = 30_000;

/** There's always a TytrisBot game to watch. */
const ALWAYS_ON_FOLLOW_KEY = 'tytris';

function phantomRow(
  entry: PhantomEntry,
  key: string,
  testId: string,
  onWatch: (target: WatchTarget) => void,
) {
  return (
    <tr key={key} data-testid={testId}>
      <td>
        <div className="watch-pairing">
          <PlayerButton
            username={entry.a.name}
            rating={null}
            isBot={true}
            onClick={() =>
              onWatch({ kind: 'phantom', followKey: entry.a.key, username: entry.a.name })
            }
          />
          <span className="watch-vs">{duelCopy.vsWord}</span>
          <PlayerButton
            username={entry.b.name}
            rating={null}
            isBot={true}
            onClick={() =>
              onWatch({ kind: 'phantom', followKey: entry.b.key, username: entry.b.name })
            }
          />
        </div>
      </td>
      <td className="cell-center cell-num">18</td>
    </tr>
  );
}

function combinedRating(entry: LiveMatchEntry): number {
  return entry.sides[0].rating + entry.sides[1].rating;
}

function isBotEntry(entry: LiveMatchEntry): boolean {
  return entry.sides.some((side) => side.isBot === true);
}

function PlayerButton({
  username,
  rating,
  isBot,
  onClick,
}: {
  username: string;
  rating: number | null;
  isBot: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="watch-player" onClick={onClick}>
      <span className="watch-player-name">{username}</span>
      {isBot ? <BotTag /> : null}
      {rating != null ? <span className="watch-rating">{rating}</span> : null}
    </button>
  );
}

export interface SpectateListProps {
  realtime: DuelRealtime;
  bankDb: PhantomBankDb;
  onWatch: (target: WatchTarget) => void;
}

export function SpectateList({ realtime, bankDb, onWatch }: SpectateListProps) {
  const [live, setLive] = useState<LiveMatchEntry[] | null>(null);
  const [phantom, setPhantom] = useState<PhantomEntry | null>(null);
  const [alwaysOn, setAlwaysOn] = useState<PhantomEntry | null>(null);

  useEffect(() => {
    const channel = realtime.joinLive();
    channel.onSync((payloads) => {
      const entries = payloads.filter(isLiveMatchEntry);
      const byMatch = new Map(entries.map((e) => [e.matchId, e]));
      setLive(
        [...byMatch.values()].sort(
          (x, y) =>
            Number(isBotEntry(x)) - Number(isBotEntry(y)) || combinedRating(y) - combinedRating(x),
        ),
      );
    });
    const empty = setTimeout(() => setLive((current) => current ?? []), 1500);
    return () => {
      clearTimeout(empty);
      void channel.leave().catch(() => {});
    };
  }, [realtime]);

  // When nobody is playing, show two bots, and TytrisBot against someone near its level.
  const listEmpty = live !== null && live.length === 0;
  useEffect(() => {
    if (!listEmpty) {
      setPhantom(null);
      setAlwaysOn(null);
      return;
    }
    let cancelled = false;
    void loadPhantomCohorts(bankDb)
      .then((data) => {
        if (cancelled) return;
        setPhantom(pickPhantomEntry(data, Math.random));
      })
      .catch(() => {});
    void loadPhantomCohorts(bankDb, { anchorKey: ALWAYS_ON_FOLLOW_KEY })
      .then((data) => {
        if (cancelled) return;
        setAlwaysOn(pickPhantomEntryFollowing(data, ALWAYS_ON_FOLLOW_KEY, Math.random));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [listEmpty, bankDb]);

  if (live === null) return <p>{duelCopy.lookingForLiveMatches}</p>;

  const rows =
    live.length > 0
      ? live.map((entry, i) => (
          <tr key={entry.matchId} className={i === 0 ? 'watch-feature' : undefined}>
            <td>
              <div className="watch-pairing">
                {i === 0 ? (
                  <span className="watch-feature-tag">{duelCopy.featureMatchTag}</span>
                ) : null}
                {entry.sides.map((side, si) => (
                  <Fragment key={side.userId}>
                    {si > 0 ? <span className="watch-vs">{duelCopy.vsWord}</span> : null}
                    <PlayerButton
                      username={side.handle}
                      rating={side.rating}
                      isBot={side.isBot === true}
                      onClick={() =>
                        onWatch({
                          kind: 'player',
                          userId: side.userId,
                          matchId: entry.matchId,
                          username: side.handle,
                        })
                      }
                    />
                  </Fragment>
                ))}
                {entry.rated ? null : <span className="chip-tag">{duelCopy.casualChip}</span>}
              </div>
            </td>
            <td className="cell-center cell-num">{entry.startLevel}</td>
          </tr>
        ))
      : phantom || alwaysOn
        ? [
            ...(phantom ? [phantomRow(phantom, 'phantom', 'spectate-phantom', onWatch)] : []),
            ...(alwaysOn
              ? [phantomRow(alwaysOn, 'phantom-tytris', 'spectate-phantom-tytris', onWatch)]
              : []),
          ]
        : null;

  if (!rows) return <p data-testid="spectate-empty">{duelCopy.lookingForAMatch}</p>;

  return (
    <div className="panel-hard">
      <table className="record-table" data-testid="spectate-list">
        <thead>
          <tr>
            <th>{duelCopy.playersHeader}</th>
            <th className="cell-center">{duelCopy.lvHeader}</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

export interface SpectateViewProps {
  db: SpectateDb;
  realtime: DuelRealtime;
  bankDb: PhantomBankDb;
  /** The watcher's own user id, announced on the match channel. */
  selfId: string;
  target: WatchTarget;
  onClose: () => void;
}

export function SpectateView({ db, realtime, bankDb, selfId, target, onClose }: SpectateViewProps) {
  const [ui, setUi] = useState<SpectateState | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(
    target.kind === 'player' ? target.matchId : null,
  );
  const [waiting, setWaiting] = useState(false);
  const [offerReturn, setOfferReturn] = useState(false);
  const aCanvas = useRef<HTMLCanvasElement | null>(null);
  const bCanvas = useRef<HTMLCanvasElement | null>(null);
  // The next game of the player you're following, so you move into it when this one ends.
  const nextMatchRef = useRef<string | null>(target.kind === 'player' ? target.matchId : null);
  const activeMatchIdRef = useRef(activeMatchId);
  activeMatchIdRef.current = activeMatchId;
  const { tetrisFlash } = usePrefs();
  const flashRef = useLatestRef(tetrisFlash);
  const aCard = useCallingCardData(db, ui?.a?.userId ?? null);
  const bCard = useCallingCardData(db, ui?.b?.userId ?? null);

  useEffect(() => {
    if (target.kind !== 'player') return;
    const channel = realtime.joinLive();
    channel.onSync((payloads) => {
      const mine = payloads
        .filter(isLiveMatchEntry)
        .find((e) => e.sides.some((s) => s.userId === target.userId));
      nextMatchRef.current = mine?.matchId ?? null;
      if (mine && mine.matchId !== activeMatchIdRef.current) {
        setActiveMatchId(mine.matchId);
        setWaiting(false);
        setOfferReturn(false);
      }
    });
    return () => {
      void channel.leave().catch(() => {});
    };
  }, [realtime, target]);

  const [liveSession, setLiveSession] = useState<SpectateSession | null>(null);
  useEffect(() => {
    const session: SpectateSession =
      target.kind === 'phantom'
        ? createPhantomSession({ db: bankDb, followKey: target.followKey })
        : // Rebuilt from its banked recording, never streamed.
          createSpectateSession({ db, realtime, matchId: activeMatchId!, selfId, bank: bankDb });
    session.subscribe(() => setUi(session.state()));
    void session.start();
    setLiveSession(session);
    return () => {
      setLiveSession(null);
      void session.leave();
    };
  }, [db, realtime, bankDb, selfId, target, activeMatchId]);

  const palMatch = ui?.match?.region === 'pal';
  useEffect(() => {
    const session = liveSession;
    if (!session) return;
    const driver = startFrameDriver({
      frameMs: frameMsForRegion(ui?.match?.region),
      step: () => session.tick(),
      present: (hidden) => {
        const state = session.state();
        if (!hidden) {
          if (state.a?.snapshot) drawGame(aCanvas.current, state.a.snapshot, flashRef.current);
          if (state.b?.snapshot) drawGame(bCanvas.current, state.b.snapshot, flashRef.current);
        }
        setUi(state);
        if (target.kind === 'player' && state.phase === 'ended') {
          const next = nextMatchRef.current;
          if (next && next !== activeMatchId) setActiveMatchId(next);
          else setWaiting(true);
        }
      },
    });
    return () => driver.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flashRef is a stable ref; the effect deliberately re-arms on the listed inputs only.
  }, [liveSession, palMatch, target, activeMatchId]);

  useEffect(() => {
    if (!waiting) {
      setOfferReturn(false);
      return;
    }
    const t = setTimeout(() => setOfferReturn(true), RETURN_OFFER_MS);
    return () => clearTimeout(t);
  }, [waiting]);

  if (!ui || ui.phase === 'loading') return <p>{duelCopy.loading}</p>;
  if (ui.phase === 'error') {
    return (
      <div role="alert">
        <p>{duelCopy.cannotWatch(ui.error)}</p>
        <button type="button" onClick={onClose}>
          {duelCopy.back}
        </button>
      </div>
    );
  }

  const decided = ui.phase === 'ended' || ui.phase === 'queueing';
  const aDiff = ui.a?.snapshot && ui.b?.snapshot ? ui.a.snapshot.score - ui.b.snapshot.score : null;
  const aWon = decided && aDiff != null && aDiff > 0;
  const bWon = decided && aDiff != null && aDiff < 0;
  const winnerUsername = aWon ? ui.a?.username : bWon ? ui.b?.username : null;

  return (
    <div data-testid="spectate-view" className="duel-page">
      <div className="duel-statusline">
        <span>
          {duelCopy.watchingPrefix}
          <b>{target.username}</b>
          {ui.seed ? (
            <>
              {duelCopy.seedLabel}
              <b>{ui.seed}</b>
              {duelCopy.levelLabel}
              <b>{ui.startLevel}</b>
            </>
          ) : null}{' '}
          {ui.match?.region === 'pal' ? (
            <span className="category-chip chip-pal" data-testid="duel-pal-tag">
              {duelCopy.palGameTitle}
            </span>
          ) : null}
        </span>
        {ui.phase === 'waiting-sync' ? <span>{duelCopy.syncingNotice}</span> : null}
        {waiting ? (
          <span data-testid="watch-waiting">{duelCopy.waitingNextGame(target.username)}</span>
        ) : null}
        {offerReturn ? (
          <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
            {duelCopy.returnToMenu}
          </button>
        ) : null}
        <button type="button" className="cta-ghost cta-ghost-sm" onClick={onClose}>
          {duelCopy.back}
        </button>
      </div>
      {/* Above the boards, so the finished game stays on screen. */}
      {winnerUsername ? (
        <p data-testid="spectate-win" className="muted">
          {duelCopy.spectateWinLine(winnerUsername)}
        </p>
      ) : null}
      {ui.phase === 'queueing' ? (
        <p data-testid="spectate-queueing" className="muted">
          {duelCopy.phantomQueueingNotice}
        </p>
      ) : null}
      {ui.phase === 'countdown' && aCard && bCard ? (
        <div className="duel-reveal" data-testid="spectate-reveal">
          <CallingCard
            className="duel-reveal-card"
            username={ui.a?.username ?? '…'}
            country={aCard.country}
            tags={aCard.tags}
            stats={aCard.stats}
            slots={aCard.slots}
            accent={aCard.accent}
            isPro={aCard.isPro}
          />
          <span className="duel-reveal-vs">{duelCopy.versus}</span>
          <CallingCard
            className="duel-reveal-card"
            username={ui.b?.username ?? '…'}
            country={bCard.country}
            tags={bCard.tags}
            stats={bCard.stats}
            slots={bCard.slots}
            accent={bCard.accent}
            isPro={bCard.isPro}
          />
        </div>
      ) : null}
      {ui.phase === 'countdown' ? (
        <p data-testid="spectate-countdown" className="duel-countdown">
          <span>{ui.countdown}</span>
        </p>
      ) : null}
      {/* Two full boards. The phone layout shrinks both. */}
      <div className="duel-boards spectate-boards">
        <GamePanel
          label={ui.a?.username ?? '…'}
          badge={ui.a?.isBot ? <BotTag /> : undefined}
          snapshot={ui.a?.snapshot ?? null}
          canvasRef={aCanvas}
          broadcast={{ rating: ui.a?.rating ?? null }}
          scoreDiff={aDiff}
          stats={ui.a?.stats ?? null}
          hearts={{ won: aWon ? 1 : 0, of: 1, pulse: aWon }}
        />
        <GamePanel
          label={ui.b?.username ?? '…'}
          badge={ui.b?.isBot ? <BotTag /> : undefined}
          snapshot={ui.b?.snapshot ?? null}
          canvasRef={bCanvas}
          broadcast={{ rating: ui.b?.rating ?? null }}
          scoreDiff={aDiff != null ? -aDiff : null}
          stats={ui.b?.stats ?? null}
          hearts={{ won: bWon ? 1 : 0, of: 1, pulse: bWon }}
        />
      </div>
    </div>
  );
}
