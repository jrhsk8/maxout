/** The best answers to a puzzle, with yours marked. */

import { useState } from 'react';

import {
  type ComboEntry,
  entryToLine,
  gradedScore,
  type Line,
  matchesLine,
  type Placement,
  sameLine,
} from '@trainer/core';

import { feedbackCopy } from '../copy/feedback.js';
import { fadeItem, m, staggerParent } from '../motion/motion.js';
import { formatScore } from './grade.js';

export interface ComboListProps {
  /** The stored top-K combos, best-first (rank 1 = index 0). */
  entries: readonly ComboEntry[];
  total: number;
  userLine: readonly Placement[];
  /** The player's 1-based rank within the stored top-K, or null if unranked. */
  playerRank: number | null;
  /** The player's combo score, or null if unranked. */
  playerScore: number | null;
  selected: Line;
  onSelect: (line: Line) => void;
  /** On a phone only the first few show, so the page doesn't have to scroll. */
  compact?: boolean;
}

const TOP_N = 5;

/** How many to show before the "More" expand in compact mode. */
const COMPACT_N = 3;

/** "1st", "2nd", "3rd", and so on. */
function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function ComboList({
  entries,
  total,
  userLine,
  playerRank,
  playerScore,
  selected,
  onSelect,
  compact = false,
}: ComboListProps) {
  const [expanded, setExpanded] = useState(false);
  const top = entries.slice(0, TOP_N);
  const playerInTop = playerRank !== null && playerRank <= TOP_N;
  const playerLine: Line | null = userLine.length >= 2 ? [userLine[0], userLine[1]] : null;

  const collapsed = compact && !expanded;
  const visibleCount =
    collapsed && playerInTop ? Math.max(COMPACT_N, playerRank as number) : COMPACT_N;
  const shown = collapsed ? top.slice(0, visibleCount) : top;
  const hiddenCount = top.length - shown.length;

  return (
    <m.div
      className="combo-list"
      data-testid="combo-list"
      variants={staggerParent}
      initial="hidden"
      animate="visible"
    >
      <p className="combo-list-label">{feedbackCopy.topCombos(total)}</p>

      {shown.map((entry, i) => {
        const rank = i + 1;
        const line = entryToLine(entry);
        const isSelected = matchesLine(entry, selected);
        const isPlayer = playerRank === rank;
        return (
          <m.button
            key={rank}
            type="button"
            data-testid="combo-row"
            data-rank={rank}
            aria-pressed={isSelected}
            className={`combo-row${isSelected ? ' is-selected' : ''}${isPlayer ? ' is-player' : ''}`}
            onClick={() => onSelect(line)}
            variants={fadeItem}
          >
            <span className="combo-rank">{ordinal(rank)}</span>
            {/* Has to be the rounded score, or it won't match the grade they got. */}
            <span className="combo-score">{formatScore(gradedScore(entry.score))}</span>
            {isPlayer ? <span className="combo-you">{feedbackCopy.you}</span> : null}
          </m.button>
        );
      })}

      {/* "More" expand for the deeper ranks, only in the compact mobile rail. */}
      {collapsed && hiddenCount > 0 ? (
        <button
          type="button"
          data-testid="combo-more"
          className="combo-more"
          onClick={() => setExpanded(true)}
        >
          {feedbackCopy.more(hiddenCount)}
        </button>
      ) : null}

      {/* The player's combo, when it is not already highlighted in the top-5. */}
      {!playerInTop && playerLine ? (
        <button
          type="button"
          data-testid="combo-your-move"
          aria-pressed={sameLine(playerLine, selected)}
          className={`combo-row combo-yours${sameLine(playerLine, selected) ? ' is-selected' : ''}`}
          onClick={() => onSelect(playerLine)}
        >
          <span className="combo-rank">{feedbackCopy.yourMove}</span>
          <span className="combo-score">
            {playerRank !== null && playerScore !== null
              ? feedbackCopy.yourMoveScore(ordinal(playerRank), formatScore(playerScore))
              : feedbackCopy.yourMoveUnranked}
          </span>
        </button>
      ) : null}
    </m.div>
  );
}
