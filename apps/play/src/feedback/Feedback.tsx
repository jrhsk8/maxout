/** What you see after a puzzle: your grade, the answer played out, and the other good answers. */

import { type ReactNode, useEffect, useMemo, useState } from 'react';

import {
  type ColorGrid,
  type ComboResult,
  type ComboTable,
  entryToLine,
  gradeUserLine,
  type Grid,
  type Line,
  type Piece,
  type Placement,
  type PuzzleTag,
} from '@trainer/core';

import { blockBackground, Board, NextPieceBox, PIECE_GROUP } from '../board/index.js';
import { feedbackCopy } from '../copy/feedback.js';
import { formatPuzzleRatingDelta } from '../copy/shared.js';
import { m, springPop } from '../motion/motion.js';
import { usePrefs } from '../prefs/index.js';
import { PuzzleTitle } from '../session/PuzzleTitle.js';
import { TagChips } from '../tags/TagChips.js';
import { useMediaQuery } from '../useMediaQuery.js';
import { ComboList } from './ComboList.js';
import { formatScore } from './grade.js';
import type { ReplayOverlay } from './replay.js';
import { playResultSound } from './sound.js';
import { useFeedbackKeyboard } from './useFeedbackKeyboard.js';
import { useReplayTimeline } from './useReplayTimeline.js';

export interface RatingChange {
  before: { rating: number };
  after: { rating: number };
  delta: number;
}

export interface FeedbackProps {
  number?: number | null;
  /** The puzzle's type-tags, rendered as chips under the title. */
  tags?: readonly PuzzleTag[];
  /** Drill mode: show an "unrated practice" note instead of a rating change. */
  drill?: boolean;
  /** For shared links and review. */
  unrated?: boolean;
  board0: Grid;
  piece1: Piece;
  piece2: Piece;
  /** The starting board's color grid; enables the color-aware replay. */
  baseColors?: ColorGrid;
  combos: ComboTable;
  userLine: readonly Placement[];
  verdict?: ComboResult;
  /** Milliseconds per animation step (also the falling-piece transition time). */
  stepMs?: number;
  ratingChange?: RatingChange;
  /** It didn't save, so say that instead of showing a number. */
  ratingUnavailable?: boolean;
  /** The puzzle's Glicko rating, its difficulty, shown in results. */
  puzzleRating?: number;
  /** Live community solve stats: `{ total, solved }`, rendered `X% (N)`. */
  solveStats?: { total: number; solved: number } | null;
  onNext?: () => void;
  /** The 1-5 star "how fun" control, rendered in the result rail. */
  starControl?: ReactNode;
  playSound?: (win: boolean) => void;
}

function FallingPiece({ overlay, durationMs }: { overlay: ReplayOverlay; durationMs: number }) {
  const background = blockBackground(PIECE_GROUP[overlay.piece]);
  return (
    <div
      data-testid="falling-piece"
      className="falling-piece"
      style={{
        transform: overlay.transform,
        transition: `transform ${durationMs}ms cubic-bezier(0.35, 0.1, 0.3, 1)`,
      }}
    >
      {overlay.cells.map(([r, c]) => (
        <div
          key={`${r}-${c}`}
          data-testid="falling-cell"
          className="falling-cell"
          style={{
            gridRow: r + 1,
            gridColumn: c + 1,
            backgroundImage: background,
          }}
        />
      ))}
    </div>
  );
}

function LineFlash({ rows }: { rows: readonly number[] }) {
  return (
    <div data-testid="line-flash" className="line-flash">
      {rows.flatMap((r) =>
        Array.from({ length: 10 }, (_, c) => (
          <div
            key={`${r}-${c}`}
            className="line-flash-cell"
            style={{ gridRow: r + 1, gridColumn: c + 1 }}
          />
        )),
      )}
    </div>
  );
}

function playerLineOf(userLine: readonly Placement[]): Line | null {
  return userLine.length >= 2 ? [userLine[0], userLine[1]] : null;
}

function bestLineOf(combos: ComboTable): Line | null {
  const e = combos.entries[0];
  return e ? entryToLine(e) : null;
}

export function Feedback({
  number = null,
  tags = [],
  drill = false,
  unrated = false,
  board0,
  piece1,
  piece2,
  baseColors,
  combos,
  userLine,
  verdict: verdictProp,
  stepMs = 320,
  ratingChange,
  ratingUnavailable = false,
  puzzleRating,
  solveStats,
  onNext,
  starControl,
  playSound = playResultSound,
}: FeedbackProps) {
  const { bindings, muted, tetrisFlash } = usePrefs();
  const compact = useMediaQuery('(max-width: 900px)');

  const playerLine = useMemo(() => playerLineOf(userLine), [userLine]);
  // History doesn't pass in a grade, so work it out here.
  const verdict = useMemo(
    () =>
      verdictProp ??
      (playerLine
        ? gradeUserLine(combos, board0, piece1, piece2, playerLine)
        : { correct: false, score: null, rank: null, total: combos.total, ranked: false }),
    [verdictProp, combos, playerLine, board0, piece1, piece2],
  );

  // Starts on their move, or the best one if they didn't finish.
  const [selected, setSelected] = useState<Line>(
    () =>
      playerLine ??
      bestLineOf(combos) ?? [
        { rotation: 0, col: 0 },
        { rotation: 0, col: 0 },
      ],
  );

  const { frame, replay } = useReplayTimeline({
    board0,
    piece1,
    piece2,
    combos,
    selected,
    baseColors,
    stepMs,
  });

  const scoreText = verdict.score !== null ? formatScore(verdict.score) : feedbackCopy.tooLowToRank;
  const win = verdict.correct; // A+ (score at or above 97): the win line.

  useEffect(() => {
    if (!muted) playSound(win);
  }, [muted, playSound, win]);

  // Keyboard-only loop: N advances, R replays.
  useFeedbackKeyboard({ bindings, onNext, onReplay: replay });

  return (
    <div className="feedback">
      <div className="play-center feedback-board" data-testid="board-center">
        <PuzzleTitle number={number} />
        <TagChips tags={tags} />
        {drill ? (
          <p className="drill-note" data-testid="drill-note">
            {feedbackCopy.drillNote}
          </p>
        ) : null}
        <Board
          grid={frame.grid}
          colorGrid={frame.colorGrid}
          overlay={
            <>
              <m.div
                data-testid="grade-banner"
                data-correct={win}
                className={`grade-banner ${win ? 'is-win' : 'is-below'}`}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={springPop}
              >
                {scoreText}
              </m.div>
              {frame.overlay ? (
                <FallingPiece
                  key={`falling-${frame.overlayKey}`}
                  overlay={frame.overlay}
                  durationMs={stepMs}
                />
              ) : null}
              {/* Turning the flash off only removes the blink. The rows still clear. */}
              {frame.flashRows && tetrisFlash ? <LineFlash rows={frame.flashRows} /> : null}
            </>
          }
        />
        {onNext ? (
          <button type="button" className="next-puzzle-btn" onClick={onNext}>
            {feedbackCopy.nextPuzzle}
          </button>
        ) : null}
      </div>

      <aside className="flank flank-right result-panel" aria-label={feedbackCopy.resultRailLabel}>
        {/* The box empties when the second piece comes in, like on a real NES. */}
        <NextPieceBox piece={frame.lookahead ?? null} />
        {ratingChange ? (
          <p data-testid="rating-change">
            {feedbackCopy.ratingChange(
              Math.round(ratingChange.before.rating),
              Math.round(ratingChange.after.rating),
              formatPuzzleRatingDelta(ratingChange.delta),
            )}
          </p>
        ) : ratingUnavailable ? (
          <p data-testid="rating-unavailable">{feedbackCopy.ratingUnavailable}</p>
        ) : unrated ? (
          <p className="muted" data-testid="not-rated-note">
            {feedbackCopy.notRatedNote}
          </p>
        ) : null}

        {/* Shows how many people tried it, so 100% from one person doesn't look like a lot. */}
        {puzzleRating !== undefined ? (
          <p data-testid="puzzle-stats">
            {feedbackCopy.puzzleRating(Math.round(puzzleRating))}
            {solveStats && solveStats.total > 0 ? (
              <>
                {' · '}
                <span data-testid="community-correct">
                  {feedbackCopy.communityCorrect(
                    Math.round((solveStats.solved / solveStats.total) * 100),
                    solveStats.total,
                  )}
                </span>{' '}
                {feedbackCopy.correctSuffix}
              </>
            ) : null}
          </p>
        ) : null}

        <ComboList
          entries={combos.entries}
          total={combos.total}
          userLine={userLine}
          playerRank={verdict.rank}
          playerScore={verdict.score}
          selected={selected}
          onSelect={setSelected}
          compact={compact}
        />

        {/* Star "how fun" rating: community average revealed after rating. */}
        {starControl}

        <button type="button" onClick={replay}>
          {feedbackCopy.replay}
        </button>
      </aside>
    </div>
  );
}
