/** The Home page. Visitors see a live board, and players see their own games. */

import { type ReactNode, useEffect, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';
import type { DataAccess, PlayerRecentSoloGame } from '@trainer/data';

import { accountCopy } from '../copy/account.js';
import { coachingCopy, DRILL_ROUTE, topRecommendationLine } from '../copy/coaching.js';
import { homeCopy } from '../copy/home.js';
import { MODE_WORDS } from '../copy/shared.js';
import { gameTypeChipLabel } from '../history/timeline.js';
import { fadeRise, listItem, m, springSnap, springSoft, staggerParent } from '../motion/motion.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { type CoachNote, loadCoachNotes } from './coach-notes.js';
import { HomeBoard } from './HomeBoard.js';
import { LIVE_COUNT_FLOOR } from './live-count.js';

export type HomeDestination = 'solo' | 'duels' | 'puzzles';

/** Enough to find one the coach has looked at. */
const RECENT_READ = 8;
/** Games the signed-in page lists; a phone's stylesheet keeps the first three. */
const RECENT_SHOWN = 5;

export interface HomeHubProps {
  db: Pick<DataAccess, 'getPlayerRecentSoloGames'>;
  userId: string;
  /** An anonymous session, which always gets the visitor's page. */
  guest: boolean;
  /** Hides the Duels card when the duel bundle is not configured. */
  showDuels: boolean;
  duelRating: number | null;
  personalBest: number | null;
  solvedCount: number;
  liveCount: number;
  admin: boolean;
  onOpen: (view: HomeDestination) => void;
  /** Opens one of the player's games in Analysis, on `piece` when given. */
  onOpenGame: (gameId: string, piece?: number) => void;
  /** Opens Drill pre-filtered to a coaching habit's tag family. */
  onFocusTags: (tags: PuzzleTag[]) => void;
}

/** Null while they load. Empty for guests and new players, who see the visitor page. */
function useRecentGames(
  db: HomeHubProps['db'],
  userId: string,
  guest: boolean,
): PlayerRecentSoloGame[] | null {
  const [games, setGames] = useState<PlayerRecentSoloGame[] | null>(guest ? [] : null);
  useEffect(() => {
    if (guest) {
      setGames([]);
      return;
    }
    let alive = true;
    setGames(null);
    db.getPlayerRecentSoloGames(userId, RECENT_READ).then(
      (rows) => alive && setGames(rows),
      () => alive && setGames([]),
    );
    return () => {
      alive = false;
    };
  }, [db, userId, guest]);
  return games;
}

export function HomeHub(props: HomeHubProps) {
  const { db, userId, guest, liveCount, admin } = props;
  const games = useRecentGames(db, userId, guest);
  // The floor is a player-visible rule only.
  const showLive = admin ? liveCount > 0 : liveCount >= LIVE_COUNT_FLOOR;
  const live = showLive ? (
    <p className="home-live" data-testid="home-live">
      <span className="home-live-dot" aria-hidden="true" />
      {homeCopy.liveNow(liveCount)}
    </p>
  ) : null;
  return (
    <div data-testid="view-home" className="home">
      {games !== null && games.length === 0 ? (
        <Visitor {...props} live={live} />
      ) : (
        <Returning {...props} games={games} live={live} />
      )}
      <ModeCards {...props} />
    </div>
  );
}

function Visitor({ onOpen, live }: HomeHubProps & { live: ReactNode }) {
  return (
    <section className="home-pitch" data-testid="home-visitor">
      <m.div
        className="home-hero"
        variants={fadeRise}
        initial="hidden"
        animate="visible"
        transition={springSoft}
      >
        <h1>{homeCopy.heroTitle}</h1>
        <p>{homeCopy.heroSubtitle}</p>
        <div className="row">
          <button type="button" className="cta-primary" onClick={() => onOpen('solo')}>
            {homeCopy.playNowButton}
          </button>
          <button type="button" className="cta-ghost" onClick={() => onOpen('puzzles')}>
            {homeCopy.tryPuzzleButton}
          </button>
        </div>
        {live}
      </m.div>
      <HomeBoard />
    </section>
  );
}

/** The player's own page. */
function Returning({
  userId,
  games,
  showDuels,
  duelRating,
  personalBest,
  solvedCount,
  onOpen,
  onOpenGame,
  onFocusTags,
  live,
}: HomeHubProps & { games: PlayerRecentSoloGame[] | null; live: ReactNode }) {
  // On a phone their own games matter more, so leave the board out.
  const phone = useMediaQuery('(max-width: 720px)');
  return (
    <section className="home-own" data-testid="home-returning">
      <div className="home-own-main">
        <h1 className="home-own-title">{homeCopy.welcomeBack}</h1>
        {live}
        <dl className="home-stats">
          <Stat mode="solo" label={homeCopy.statPbLabel} value={personalBest} />
          {showDuels ? (
            <Stat mode="ranked" label={homeCopy.statRatingLabel} value={duelRating} />
          ) : null}
          <Stat mode="puzzle" label={homeCopy.statSolvedLabel} value={solvedCount} />
        </dl>
        <CoachCard
          userId={userId}
          games={games}
          onOpenGame={onOpenGame}
          onFocusTags={onFocusTags}
        />
        <ul className="home-games" aria-label={homeCopy.recentGamesLabel}>
          {(games ?? Array<null>(RECENT_SHOWN).fill(null)).slice(0, RECENT_SHOWN).map((g, i) =>
            g ? (
              <li key={g.id} data-testid="home-game">
                <b>{g.score.toLocaleString()}</b>
                <span>
                  {homeCopy.gameLine(g.startLevel, gameTypeChipLabel(g.gameType), g.playedAt)}
                </span>
                <button
                  type="button"
                  className="cta-ghost cta-ghost-sm"
                  aria-label={homeCopy.analyzeGameAria(g.score)}
                  onClick={() => onOpenGame(g.id)}
                >
                  {homeCopy.analyzeButton}
                </button>
              </li>
            ) : (
              <li key={i} aria-hidden="true" />
            ),
          )}
        </ul>
      </div>
      <div className="home-own-play">
        {phone ? null : <HomeBoard />}
        <button type="button" className="cta-primary" onClick={() => onOpen('solo')}>
          {homeCopy.playSoloButton}
        </button>
      </div>
    </section>
  );
}

function Stat({
  mode,
  label,
  value,
}: {
  mode: 'solo' | 'ranked' | 'puzzle';
  label: string;
  value: number | null;
}) {
  return (
    <div className={`mode-${mode}`}>
      <dt>{label}</dt>
      <dd>{value?.toLocaleString() ?? '-'}</dd>
    </div>
  );
}

function CoachCard({
  userId,
  games,
  onOpenGame,
  onFocusTags,
}: {
  userId: string;
  games: PlayerRecentSoloGame[] | null;
  onOpenGame: HomeHubProps['onOpenGame'];
  onFocusTags: HomeHubProps['onFocusTags'];
}) {
  const [notes] = useState<Map<string, CoachNote>>(() => loadCoachNotes(localStorage, userId));
  if (!games) return <div className="analysis-lead home-coach" aria-hidden="true" />;
  const read = games.find((g) => notes.has(g.id));
  const game = read ?? games[0];
  const note = read ? notes.get(read.id)! : null;
  const tags =
    note && (note.rec.kind === 'habit' || note.rec.kind === 'biggest-miss')
      ? DRILL_ROUTE[note.rec.category]
      : null;
  return (
    <div className="analysis-lead home-coach" data-testid="home-coach">
      <p className="analysis-lead-eyebrow">{homeCopy.coachEyebrow(game.score)}</p>
      <p className="analysis-lead-line">
        {note ? topRecommendationLine(note.rec) : homeCopy.coachUnread}
      </p>
      <div className="row">
        <button
          type="button"
          className="cta-ghost cta-ghost-sm"
          onClick={() => onOpenGame(game.id, note?.piece ?? undefined)}
        >
          {note?.piece != null ? coachingCopy.showExampleButton : homeCopy.analyzeItButton}
        </button>
        {tags ? (
          <button
            type="button"
            className="cta-ghost cta-ghost-sm"
            onClick={() => onFocusTags(tags)}
          >
            {coachingCopy.trainThisButton}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ModeCards({ showDuels, onOpen }: HomeHubProps) {
  return (
    <m.div className="home-cards" variants={staggerParent} initial="hidden" animate="visible">
      <HomeCard
        mode="solo"
        title={MODE_WORDS.solo}
        blurb={homeCopy.soloBlurb}
        cta={homeCopy.soloCta}
        onOpen={() => onOpen('solo')}
      />
      {showDuels ? (
        <HomeCard
          mode="ranked"
          title={accountCopy.sectionDuels}
          blurb={homeCopy.duelsBlurb}
          cta={homeCopy.duelsCta}
          onOpen={() => onOpen('duels')}
        />
      ) : null}
      <HomeCard
        mode="puzzle"
        title={MODE_WORDS.puzzles}
        blurb={homeCopy.puzzlesBlurb}
        cta={homeCopy.puzzlesCta}
        onOpen={() => onOpen('puzzles')}
      />
    </m.div>
  );
}

function HomeCard({
  mode,
  title,
  blurb,
  cta,
  onOpen,
}: {
  /** Which mode's color the card wears. */
  mode: 'solo' | 'ranked' | 'puzzle';
  title: string;
  blurb: string;
  cta: string;
  onOpen: () => void;
}) {
  return (
    <m.button
      type="button"
      className={`home-card mode-${mode}`}
      onClick={onOpen}
      variants={listItem}
      whileHover={{ y: -4 }}
      whileTap={{ y: -1 }}
      transition={springSnap}
    >
      {/* H2 under the page's h1: an h3 here skipped a heading level. */}
      <h2>{title}</h2>
      <p>{blurb}</p>
      <span className="home-card-cta">{cta}</span>
    </m.button>
  );
}
