/** One player's board in a match. */

import type { CSSProperties, ReactNode } from 'react';

import type { NesGameSnapshot } from '@trainer/game';

import { duelCopy } from '../copy/duel.js';
import type { BroadcastStatsView } from '../game/broadcast-stats.js';
import { BroadcastGameScreen, type BroadcastHearts } from '../game/BroadcastGameScreen.js';
import { NesGameScreen, NesStatBox } from '../game/NesGameScreen.js';

export interface GamePanelProps {
  label: string;
  sub?: string;
  /** An optional identity badge shown beside the name (the player's top tag). */
  badge?: ReactNode;
  flag?: ReactNode;
  snapshot: NesGameSnapshot | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  variant?: 'primary' | 'mini';
  /** This score minus the opponent's; null hides the diff. */
  scoreDiff?: number | null;
  /** The board's tetris rate / drought; null hides the TRT box. */
  stats?: BroadcastStatsView | null;
  /** Set points as hearts; null hides them. */
  hearts?: BroadcastHearts | null;
  accent?: string | null;
  /** Set when you're only watching. */
  broadcast?: { rating: number | null };
}

/** Renders one player's board: classic when played, broadcast when watched. */
export function GamePanel({
  label,
  sub,
  badge,
  snapshot,
  canvasRef,
  flag,
  variant = 'primary',
  scoreDiff = null,
  stats = null,
  hearts = null,
  accent = null,
  broadcast,
}: GamePanelProps) {
  const className = variant === 'mini' ? 'nes-screen-mini' : undefined;
  if (broadcast) {
    return (
      <BroadcastGameScreen
        snapshot={snapshot}
        canvasRef={canvasRef}
        username={label}
        rating={broadcast.rating}
        badge={badge}
        flag={flag}
        accent={accent}
        scoreDiff={scoreDiff}
        stats={stats}
        hearts={hearts}
        className={className}
      />
    );
  }
  const text = `${sub ?? ''}${snapshot?.gameOver ? duelCopy.doneSuffix : ''}`.trim() || ' ';
  const nameplateStyle = accent ? ({ '--card-accent': accent } as CSSProperties) : undefined;
  return (
    <NesGameScreen
      snapshot={snapshot}
      canvasRef={canvasRef}
      className={className}
      scoreDiff={scoreDiff}
      stats={stats}
      hearts={hearts}
      topBox={
        <NesStatBox
          label={label}
          value={
            badge || flag ? (
              <span
                className={accent ? 'nes-nameplate accent-fill' : 'nes-nameplate'}
                style={nameplateStyle}
              >
                {flag}
                <span className="nes-nameplate-text">{text}</span>
                {badge}
              </span>
            ) : (
              text
            )
          }
        />
      }
    />
  );
}
