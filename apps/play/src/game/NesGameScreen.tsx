/** A board laid out like the real console. */

import type { ReactNode, RefObject } from 'react';

import type { NesGameSnapshot } from '@trainer/game';

import { NextPieceBox } from '../board/index.js';
import { soloCopy } from '../copy/solo.js';
import type { BroadcastStatsView } from './broadcast-stats.js';
import type { BroadcastHearts } from './BroadcastGameScreen.js';
import { CELL } from './draw.js';
import { heartsGlyphs, isInDrought, padLines, padScore, shellClassName } from './screen-format.js';

export interface NesStatBoxProps {
  label: string;
  value: ReactNode;
  testId?: string;
}

export function NesStatBox({ label, value, testId }: NesStatBoxProps) {
  return (
    <div className="nes-stat-panel">
      <p className="nes-stat-label">{label}</p>
      <div className="nes-stat-value" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}

export interface NesGameScreenProps {
  /** Null shows an empty board with zeros. */
  snapshot: NesGameSnapshot | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  topBox?: ReactNode;
  overlay?: ReactNode;
  className?: string;
  aside?: ReactNode;
  scoreDiff?: number | null;
  stats?: BroadcastStatsView | null;
  hearts?: BroadcastHearts | null;
}

export function NesGameScreen({
  snapshot,
  canvasRef,
  topBox,
  overlay,
  className,
  aside,
  scoreDiff,
  stats,
  hearts,
}: NesGameScreenProps) {
  const lines = padLines(snapshot?.lines ?? 0);
  const score = padScore(snapshot?.score ?? 0);
  const inDrought = isInDrought(stats);
  const shell = aside !== undefined;
  const cls = shellClassName('nes-screen', aside, className);
  return (
    <div className={cls}>
      {shell ? <div className="nes-screen-aside">{aside}</div> : null}
      <div className="nes-screen-main">
        <div className="nes-stat-panel nes-lines-panel">
          {soloCopy.linesPrefix}
          {lines}
        </div>
        <div className="nes-stat-panel nes-board-panel">
          <canvas ref={canvasRef} width={CELL * 10} height={CELL * 20} />
          {overlay}
        </div>
      </div>
      <div className="nes-rail">
        {topBox}
        <NesStatBox
          label={soloCopy.nesScoreLabel}
          value={
            scoreDiff != null ? (
              <>
                {score}
                <span
                  data-testid="nes-score-diff"
                  className={`nes-score-diff ${scoreDiff >= 0 ? 'is-leading' : 'is-behind'}`}
                >
                  {`${scoreDiff >= 0 ? '+' : '-'}${Math.abs(scoreDiff).toLocaleString()}`}
                </span>
              </>
            ) : (
              score
            )
          }
          testId="nes-score"
        />
        <NextPieceBox piece={snapshot?.nextPiece ?? null} level={snapshot?.level ?? 18} />
        <NesStatBox
          label={soloCopy.nesLevelLabel}
          value={snapshot?.level ?? 0}
          testId="nes-level"
        />
        {stats ? (
          <div className="nes-stat-panel">
            <p className={`nes-stat-label${inDrought ? ' is-drought' : ''}`}>
              {inDrought ? soloCopy.droughtLabel : soloCopy.tetrisRateLabel}
            </p>
            <div className="nes-stat-value" data-testid="nes-trt">
              {inDrought
                ? stats.drought
                : stats.trt != null
                  ? `${Math.round(stats.trt * 100)}%`
                  : '-'}
            </div>
          </div>
        ) : null}
        {hearts ? (
          <div className="nes-stat-panel nes-hearts" data-testid="nes-hearts">
            {heartsGlyphs(hearts)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
