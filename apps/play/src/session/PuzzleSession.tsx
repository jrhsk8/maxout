/** One puzzle, from the first piece to your grade. */

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  applyPlacement,
  applyPlacementColored,
  type ColorGrid,
  COLS,
  decodeBoard,
  decodeColors,
  PIECE_GROUP,
  type Placement,
  ROWS,
} from '@trainer/core';
import type { Puzzle } from '@trainer/data';

import { isTypingTarget, NextPieceBox, PlacementInput, resolveAction } from '../board/index.js';
import { playCopy } from '../copy/play.js';
import { Feedback } from '../feedback/index.js';
import { usePrefs } from '../prefs/index.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { PlayScreen } from './PlayScreen.js';
import { PuzzleTitle } from './PuzzleTitle.js';
import {
  type AttemptMode,
  type AttemptResult,
  type AttemptSettlement,
  recordAttempt,
  type RecordAttemptDb,
} from './record-attempt.js';

export type SessionDb = RecordAttemptDb;

export interface PuzzleSessionProps {
  puzzle: Puzzle;
  /** The player's id (a stub before auth). */
  userId: string;
  db: SessionDb;
  onNext?: () => void;
  onAttempt?: (puzzleId: string, solved: boolean) => void;
  flankExtras?: ReactNode;
  starControl?: ReactNode;
  /** `unrated` still saves the attempt. `drill` doesn't. */
  mode?: AttemptMode;
}

interface SessionResult extends AttemptSettlement {
  verdict: AttemptResult['verdict'];
  solved: boolean;
  score: number | null;
  userLine: readonly Placement[];
}

type Stage = { kind: 'place1' } | { kind: 'place2' } | { kind: 'done'; result: SessionResult };

export function PuzzleSession({
  puzzle,
  userId,
  db,
  onNext,
  onAttempt,
  flankExtras,
  starControl,
  mode = 'rated',
}: PuzzleSessionProps) {
  const board0 = useMemo(() => decodeBoard(puzzle.board), [puzzle.board]);
  // The puzzle's stored color grid, decoded once.
  const colors0 = useMemo<ColorGrid | undefined>(
    () =>
      puzzle.colors && puzzle.colors.length === ROWS * COLS
        ? decodeColors(puzzle.colors)
        : undefined,
    [puzzle.colors],
  );
  const [stage, setStage] = useState<Stage>({ kind: 'place1' });
  const [placement1, setPlacement1] = useState<Placement | null>(null);

  const screenRef = useRef<HTMLDivElement>(null);
  const narrow = useMediaQuery('(max-width: 900px)');
  useEffect(() => {
    if (!narrow) return;
    const el = screenRef.current;
    (el?.closest('[data-testid="view-puzzles"]') ?? el)?.scrollIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only on purpose: the session remounts per serve, exactly the moments to frame the board; a mid-solve viewport flip must not scroll.
  }, []);

  const board1 = useMemo(
    () => (placement1 ? applyPlacement(board0, puzzle.piece1, placement1) : null),
    [board0, puzzle.piece1, placement1],
  );
  // The colors after their first piece.
  const colors1 = useMemo<ColorGrid | undefined>(
    () =>
      colors0 && placement1
        ? applyPlacementColored(
            board0,
            colors0,
            puzzle.piece1,
            placement1,
            PIECE_GROUP[puzzle.piece1],
          ).colors
        : undefined,
    [colors0, board0, puzzle.piece1, placement1],
  );

  const finishAttempt = useCallback(
    (userLine: Placement[]) => {
      // Grading happens right here, so the answer shows as soon as they press Confirm.
      const attempt = recordAttempt(db, userId, puzzle, board0, userLine, mode);
      if (mode !== 'drill') onAttempt?.(puzzle.id, attempt.solved);
      const base = {
        verdict: attempt.verdict,
        solved: attempt.solved,
        score: attempt.score,
        userLine,
      };
      setStage({
        kind: 'done',
        result: { ...base, rating: null, ratingUnavailable: false, solveStats: null },
      });
      void attempt.settled.then((settlement) => {
        setStage({ kind: 'done', result: { ...base, ...settlement } });
      });
    },
    [db, userId, puzzle, board0, mode, onAttempt],
  );

  const flank = (
    <aside className="flank flank-left" aria-label={playCopy.ratingRailLabel}>
      {flankExtras}
      <div className="muted" data-testid="controls-hint">
        {playCopy.controlsHint}
      </div>
    </aside>
  );

  const onConfirm1 = useCallback((p1: Placement) => {
    // They always place both, even if the first one was bad.
    setPlacement1(p1);
    setStage({ kind: 'place2' });
  }, []);

  const onConfirm2 = useCallback(
    (p2: Placement) => {
      finishAttempt([placement1!, p2]);
    },
    [placement1, finishAttempt],
  );

  // They could see both pieces the first time, so undoing doesn't give anything away.
  const onUndo = useCallback(() => {
    setPlacement1(null);
    setStage({ kind: 'place1' });
  }, []);

  const { bindings } = usePrefs();
  useEffect(() => {
    if (stage.kind !== 'place2') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      if (resolveAction(bindings, event.key) === 'undo') {
        event.preventDefault();
        onUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage.kind, bindings, onUndo]);

  // The first and second piece look the same except for these.
  const placingPhase = (
    piece: typeof puzzle.piece1,
    board: typeof board0,
    colorGrid: ColorGrid | undefined,
    onConfirm: (p: Placement) => void,
    lookahead: typeof puzzle.piece2 | null,
    instruction: ReactNode,
    undo?: () => void,
  ): ReactNode => (
    <>
      <div className="play-center" data-testid="board-center">
        <PuzzleTitle number={puzzle.number} />
        <p className="play-instruction">{instruction}</p>
        <PlacementInput board={board} colorGrid={colorGrid} piece={piece} onConfirm={onConfirm} />
      </div>
      <aside className="flank flank-right" aria-label={playCopy.nextPieceRailLabel}>
        <NextPieceBox piece={lookahead} />
        {/* On the side, so the board never moves. */}
        {undo ? (
          <button type="button" onClick={undo}>
            {playCopy.undoFirstPiece}
          </button>
        ) : null}
      </aside>
    </>
  );

  const renderStage = (): ReactNode => {
    switch (stage.kind) {
      case 'place1':
        return placingPhase(
          puzzle.piece1,
          board0,
          colors0,
          onConfirm1,
          puzzle.piece2,
          <>
            {playCopy.placeThe} <strong>{puzzle.piece1}</strong>.
          </>,
        );
      case 'place2':
        return board1
          ? placingPhase(
              puzzle.piece2,
              board1,
              colors1,
              onConfirm2,
              null,
              <>
                {playCopy.placeThe} <strong>{puzzle.piece2}</strong>.{' '}
                <em>{playCopy.noNextPiece}</em>
              </>,
              onUndo,
            )
          : null;
      case 'done':
        return (
          <Feedback
            number={puzzle.number}
            tags={puzzle.tags}
            board0={board0}
            piece1={puzzle.piece1}
            piece2={puzzle.piece2}
            baseColors={colors0}
            combos={puzzle.combos}
            userLine={stage.result.userLine}
            verdict={stage.result.verdict}
            ratingChange={stage.result.rating ?? undefined}
            ratingUnavailable={stage.result.ratingUnavailable}
            drill={mode === 'drill'}
            unrated={mode === 'unrated'}
            puzzleRating={puzzle.glicko.rating}
            solveStats={stage.result.solveStats}
            starControl={starControl}
            onNext={onNext}
          />
        );
    }
  };

  return (
    <PlayScreen screenRef={screenRef}>
      {flank}
      {renderStage()}
    </PlayScreen>
  );
}
