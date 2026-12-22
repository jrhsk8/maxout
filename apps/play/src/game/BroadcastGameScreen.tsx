/** The board and its stats, as Solo and Watch show them. */

import { type CSSProperties, type ReactNode, type RefObject, useEffect, useState } from 'react';

import type { NesGameSnapshot } from '@trainer/game';

import { NextPieceBox } from '../board/index.js';
import { soloCopy } from '../copy/solo.js';
import { useReducedMotion } from '../motion/motion.js';
import { type BroadcastStatsView, tetrisEquivalent } from './broadcast-stats.js';
import { CELL } from './draw.js';
import { heartsGlyphs, isInDrought, padLines, padScore, shellClassName } from './screen-format.js';

export interface BroadcastHearts {
  won: number;
  of: number;
  /** True right after a win, so the hearts pulse once. */
  pulse?: boolean;
}

export interface BroadcastGameScreenProps {
  /** Null shows an empty board with zeros. */
  snapshot: NesGameSnapshot | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** Only shown when there's an opponent. */
  username?: string;
  /** The player's rating beside the username; null when unknown. */
  rating?: number | null;
  /** An optional identity badge beside the name (the player's top tag). */
  badge?: ReactNode;
  /** An optional country flag before the name. */
  flag?: ReactNode;
  accent?: string | null;
  /** This score minus the opponent's; null (the default) hides the diff line. */
  scoreDiff?: number | null;
  stats?: BroadcastStatsView | null;
  /** Set points as hearts; null hides the hearts row. */
  hearts?: BroadcastHearts | null;
  railTop?: ReactNode;
  overlay?: ReactNode;
  aside?: ReactNode;
  railPanel?: ReactNode;
  className?: string;
  /** Puts the next box beside the board, where a real NES has it. That's where players look. */
  railNext?: boolean;
}

/** Formats the signed raw score diff, e.g. +12,400. */
function diffText(diff: number): string {
  return `${diff >= 0 ? '+' : '-'}${Math.abs(diff).toLocaleString()}`;
}

/** How long it shows points before it switches to tetrises. */
const RAW_HOLD_MS = 7000;
const TETRIS_HOLD_MS = 3000;

/** Doesn't switch back and forth for people who've turned motion off. */
function ScoreDiff({ diff, level }: { diff: number; level: number }) {
  const reduce = useReducedMotion();
  const [asTetris, setAsTetris] = useState(false);
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => setAsTetris((v) => !v), asTetris ? TETRIS_HOLD_MS : RAW_HOLD_MS);
    return () => clearTimeout(id);
  }, [asTetris, reduce]);
  const showTetris = asTetris && !reduce;
  return (
    <span
      // Key forces a remount on each swap so the fade-in plays.
      key={showTetris ? 't' : 'r'}
      data-testid="bcast-score-diff"
      className={`bcast-score-diff ${diff >= 0 ? 'is-leading' : 'is-behind'}`}
    >
      {showTetris ? tetrisEquivalent(diff, level) : diffText(diff)}
    </span>
  );
}

export function BroadcastGameScreen({
  snapshot,
  canvasRef,
  username,
  rating,
  badge,
  flag,
  accent = null,
  scoreDiff = null,
  stats = null,
  hearts = null,
  railTop,
  overlay,
  aside,
  railPanel,
  className,
  railNext = false,
}: BroadcastGameScreenProps) {
  const score = padScore(snapshot?.score ?? 0);
  const lines = padLines(snapshot?.lines ?? 0);
  const inDrought = isInDrought(stats);
  const trt = stats?.trt != null ? `${Math.round(stats.trt * 100)}%` : '-';
  const shell = aside !== undefined;
  const cls = shellClassName('bcast-screen', aside, className);
  return (
    <div className={cls}>
      {shell ? <div className="bcast-aside">{aside}</div> : null}
      <div className="bcast-main">
        <div className="bcast-box bcast-header">
          <div className="bcast-score">
            <span className="bcast-score-value" data-testid="bcast-score">
              {score}
            </span>
            {scoreDiff != null ? (
              <ScoreDiff diff={scoreDiff} level={snapshot?.level ?? 18} />
            ) : null}
          </div>
          <div className="bcast-divider" />
          <div className={`bcast-lines-next next-plain${railNext ? ' is-lines-only' : ''}`}>
            <span className="bcast-lines">
              {soloCopy.linesPrefix}
              {lines}
            </span>
            {railNext ? null : (
              <NextPieceBox piece={snapshot?.nextPiece ?? null} level={snapshot?.level ?? 18} />
            )}
          </div>
        </div>
        <div className="bcast-box bcast-board">
          <div className="bcast-board-well">
            <canvas ref={canvasRef} width={CELL * 10} height={CELL * 20} />
            {overlay}
          </div>
          {username ? (
            <>
              <div className="bcast-divider" />
              <div
                className={accent ? 'bcast-nameplate accent-fill' : 'bcast-nameplate'}
                style={accent ? ({ '--card-accent': accent } as CSSProperties) : undefined}
              >
                {flag}
                <strong>{username}</strong>
                {rating != null ? <span className="bcast-rating">{rating}</span> : null}
                {snapshot?.gameOver ? (
                  <span className="bcast-rating">{soloCopy.doneSuffix}</span>
                ) : null}
                {badge}
              </div>
            </>
          ) : null}
        </div>
      </div>
      <div
        className={`bcast-rail${railNext ? ' bcast-rail-next' : ''}${railPanel ? ' bcast-rail-wide' : ''}`}
      >
        {railTop ? <div className="bcast-box bcast-railbox">{railTop}</div> : null}
        {railNext ? (
          <div className="bcast-box bcast-next">
            <NextPieceBox piece={snapshot?.nextPiece ?? null} level={snapshot?.level ?? 18} />
          </div>
        ) : null}
        <div className="bcast-box bcast-railbox">
          {stats ? (
            <>
              <div className="bcast-stat">
                <div className={`bcast-label${inDrought ? ' is-drought' : ''}`}>
                  {inDrought ? soloCopy.droughtLabel : soloCopy.tetrisRateLabel}
                </div>
                <span className="bcast-value" data-testid="bcast-trt">
                  {inDrought ? stats.drought : trt}
                </span>
              </div>
              <div className="bcast-divider" />
            </>
          ) : null}
          <div className="bcast-stat">
            <div className="bcast-label">{soloCopy.bcastLevelLabel}</div>
            <span className="bcast-value" data-testid="bcast-level">
              {snapshot?.level ?? 0}
            </span>
          </div>
          {hearts ? (
            <>
              <div className="bcast-divider" />
              <div
                className={hearts.pulse ? 'bcast-hearts bcast-hearts-pulse' : 'bcast-hearts'}
                data-testid="bcast-hearts"
              >
                {heartsGlyphs(hearts)}
              </div>
            </>
          ) : null}
        </div>
        {railPanel}
      </div>
    </div>
  );
}
