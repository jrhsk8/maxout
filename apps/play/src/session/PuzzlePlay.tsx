/** Picks a puzzle, plays it, then picks another. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { type PuzzleTag } from '@trainer/core';
import { type Puzzle } from '@trainer/data';

import { feedbackCopy } from '../copy/feedback.js';
import { playCopy } from '../copy/play.js';
import { Curation, type CurationDb, useAdmin } from '../curation/index.js';
import type { StarDb } from '../feedback/index.js';
import { StarRating } from '../feedback/index.js';
import { useLatestRef } from '../hooks/useLatestRef.js';
import { PlayScreen } from './PlayScreen.js';
import {
  initialSelectionState,
  type SelectionState,
  selectNextPuzzle,
  type SelectorDb,
  type Serve,
  type ServeMode,
  updateAttemptSets,
} from './puzzle-selector.js';
import { PuzzleSession, type SessionDb } from './PuzzleSession.js';
import type { AttemptMode } from './record-attempt.js';

export type PlayDb = SelectorDb & SessionDb & CurationDb & StarDb;

export interface PuzzlePlayProps {
  db: PlayDb;
  userId: string;
  initialPuzzleNumber?: number | null;
  onAdvance?: () => void;
  /** Puzzles they've missed, oldest first. */
  reviewMode?: boolean;
  drillTags?: readonly PuzzleTag[];
  /** Injectable RNG in `[0, 1)` for the miss auto-injection; tests override. */
  random?: () => number;
  isAnonymous?: boolean;
  /** True until they press Start. */
  onPregameChange?: (pregame: boolean) => void;
}

export function PuzzlePlay({
  db,
  userId,
  initialPuzzleNumber = null,
  onAdvance,
  reviewMode = false,
  drillTags,
  random = Math.random,
  isAnonymous = false,
  onPregameChange,
}: PuzzlePlayProps) {
  const drill = (drillTags?.length ?? 0) > 0;
  const [started, setStarted] = useState(false);
  // useLayoutEffect, or the card shows around the board for a moment.
  const pregame = !drill && !started;
  useLayoutEffect(() => {
    onPregameChange?.(pregame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPregameChange is read fresh from the closure on purpose, the DuelPlay idiom.
  }, [pregame]);
  // Undefined = loading, null = empty bank, Puzzle = ready.
  const [puzzle, setPuzzle] = useState<Puzzle | null | undefined>(undefined);
  // Only puzzles from the Play tab are rated.
  const [serveMode, setServeMode] = useState<ServeMode>('play');
  const [error, setError] = useState<string | null>(null);
  const admin = useAdmin(db);

  // These change every render, so keep them in refs.
  const onAdvanceRef = useLatestRef(onAdvance);
  const drillTagsRef = useLatestRef(drillTags);
  const randomRef = useLatestRef(random);

  // In a ref, so picking a puzzle doesn't set off another pick.
  const selectionRef = useRef<SelectionState>(initialSelectionState(initialPuzzleNumber));

  const drillKey = drill ? [...(drillTags ?? [])].slice().sort().join(',') : '';

  // Picked while they're still on this one, so Next is instant. Picking takes about 3 seconds.
  const prefetchRef = useRef<{
    key: string;
    promise: Promise<Serve | null>;
    ready: Serve | null;
    ignoredPuzzleIds: Set<string>;
  } | null>(null);
  const modeKey = `${reviewMode ? 'review' : 'play'}|${drillKey}`;

  const select = useCallback(
    () =>
      selectNextPuzzle(
        db,
        { userId, reviewMode, drillTags: drillTagsRef.current, random: randomRef.current },
        selectionRef.current,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable; drillKey stands in for drillTags so identity tracks the real tag set.
    [db, userId, reviewMode, drillKey],
  );

  const prefetchNext = useCallback(() => {
    const entry: {
      key: string;
      promise: Promise<Serve | null>;
      ready: Serve | null;
      ignoredPuzzleIds: Set<string>;
    } = {
      key: modeKey,
      promise: Promise.resolve(null),
      ready: null,
      ignoredPuzzleIds: new Set(),
    };
    entry.promise = select()
      .then((serve) =>
        serve.puzzle && entry.ignoredPuzzleIds.has(serve.puzzle.id)
          ? { puzzle: null, mode: serve.mode }
          : serve,
      )
      .catch(() => null);
    void entry.promise.then((serve) => (entry.ready = serve));
    prefetchRef.current = entry;
  }, [select, modeKey]);

  const onAttempt = useCallback((puzzleId: string, solved: boolean) => {
    updateAttemptSets(selectionRef.current, puzzleId, solved);
    if (!solved) return;
    const prefetched = prefetchRef.current;
    prefetched?.ignoredPuzzleIds.add(puzzleId);
    if (prefetched?.ready?.puzzle?.id === puzzleId) {
      prefetched.ready = { puzzle: null, mode: prefetched.ready.mode };
    }
  }, []);

  const present = useCallback(
    (serve: Serve) => {
      setServeMode(serve.mode);
      setPuzzle(serve.puzzle);
      if (serve.puzzle) prefetchNext();
    },
    [prefetchNext],
  );

  const load = useCallback(async () => {
    // They changed what they're practicing, so the one we picked is no good.
    prefetchRef.current = null;
    setPuzzle(undefined);
    setError(null);
    onAdvanceRef.current?.();
    try {
      present(await select());
    } catch (e) {
      setError(e instanceof Error ? e.message : playCopy.loadFailedFallback);
    }
    // `drill` is a dep (not read in the body): it re-creates `load` so the mount effect re-selects
    // when drill mode toggles.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback is deliberately keyed to the listed inputs so piece piloting never re-binds mid-placement.
  }, [select, present, drill]);

  // Use the one we picked early if it still fits.
  const advance = useCallback(async () => {
    const prefetched = prefetchRef.current;
    prefetchRef.current = null;
    if (!prefetched || prefetched.key !== modeKey) return load();
    if (prefetched.ready) {
      onAdvanceRef.current?.();
      setError(null);
      present(prefetched.ready);
      return;
    }
    setPuzzle(undefined);
    setError(null);
    onAdvanceRef.current?.();
    const serve = await prefetched.promise;
    if (!serve) return load();
    present(serve);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable; the callback is keyed to the same inputs as `load`.
  }, [load, present, modeKey]);

  useEffect(() => {
    void load();
  }, [load]);

  if (pregame) {
    if (reviewMode && puzzle === undefined && !error) {
      return <p className="muted">{playCopy.loadingPuzzle}</p>;
    }
    if (reviewMode && puzzle === null && !error) {
      return (
        <div className="puzzle-ready panel-hard is-rounded" data-testid="review-empty">
          <p className="screen-kicker">{playCopy.reviewKicker}</p>
          <p className="screen-title">{playCopy.reviewEmptyTitle}</p>
          <p className="muted">{playCopy.reviewEmptyBody}</p>
        </div>
      );
    }
    return (
      <div className="puzzle-ready panel-hard is-rounded" data-testid="puzzle-ready">
        <p className="screen-kicker">{reviewMode ? playCopy.reviewKicker : playCopy.readyKicker}</p>
        <p className="screen-title">{playCopy.readyTitle}</p>
        <p className="muted">{reviewMode ? playCopy.reviewReadyHint : playCopy.readyHint}</p>
        <button type="button" className="cta-primary" autoFocus onClick={() => setStarted(true)}>
          {playCopy.readyStart}
        </button>
      </div>
    );
  }

  if (puzzle === undefined || puzzle === null || error) {
    return (
      <PlayScreen>
        <div className="play-center" data-testid="board-center">
          {error ? (
            <p role="alert">{playCopy.loadFailed(error)}</p>
          ) : puzzle === undefined ? (
            <p>{playCopy.loadingPuzzle}</p>
          ) : reviewMode ? (
            <p>{playCopy.noMissesToReview}</p>
          ) : drill ? (
            <p>{playCopy.noDrillMatches}</p>
          ) : (
            <p>{playCopy.emptyBank}</p>
          )}
        </div>
      </PlayScreen>
    );
  }

  // Only Play is rated. Drill doesn't save anything.
  const attemptMode: AttemptMode =
    serveMode === 'play' ? 'rated' : serveMode === 'drill' ? 'drill' : 'unrated';

  return (
    <PuzzleSession
      key={puzzle.id}
      puzzle={puzzle}
      userId={userId}
      db={db}
      onNext={() => void advance()}
      onAttempt={onAttempt}
      flankExtras={<Curation db={db} userId={userId} puzzleId={puzzle.id} admin={admin} />}
      starControl={
        isAnonymous ? (
          <p className="notice" data-testid="star-rating-signup-nudge">
            {feedbackCopy.starSignUpNudge}
          </p>
        ) : (
          <StarRating db={db} userId={userId} puzzleId={puzzle.id} />
        )
      }
      mode={attemptMode}
    />
  );
}
