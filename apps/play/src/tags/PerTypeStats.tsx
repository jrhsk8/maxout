/** How often you solve each type of puzzle, worst first. */

import { useState } from 'react';

import { tagsCopy } from '../copy/tags.js';
import { m, springSoft } from '../motion/motion.js';
import type { TagStat } from './tag-stats.js';
import { tagDisplay } from './tag-vocab.js';

const DEFAULT_EMPTY = tagsCopy.accuracyEmptyDefault;

const COLLAPSE_KEY = 'maxout.puzzleAccCollapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface PerTypeStatsProps {
  stats: readonly TagStat[];
  hint?: string;
  emptyText?: string;
  compact?: boolean;
  collapsible?: boolean;
}

/** Renders the weakest-first per-type accuracy bars, or a zero state. */
export function PerTypeStats({
  stats,
  hint,
  emptyText = DEFAULT_EMPTY,
  compact = false,
  collapsible = false,
}: PerTypeStatsProps) {
  const [collapsed, setCollapsed] = useState(() => (collapsible ? readCollapsed() : false));

  const toggle = () =>
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // It still works until they leave.
      }
      return next;
    });

  return (
    <section
      className={compact ? 'acc-chart is-compact' : 'acc-chart'}
      data-testid="per-type-stats"
      aria-label={tagsCopy.accuracyAriaLabel}
    >
      <div className="acc-chart-head">
        {collapsible ? (
          <h2 className="acc-chart-title">
            <button
              type="button"
              className="acc-chart-toggle"
              data-testid="per-type-collapse"
              aria-expanded={!collapsed}
              aria-controls="acc-chart-body"
              onClick={toggle}
            >
              {tagsCopy.accuracyHeading}
              <span className="acc-chart-caret" aria-hidden="true">
                {collapsed ? '▸' : '▾'}
              </span>
            </button>
          </h2>
        ) : (
          <h2 className="acc-chart-title">{tagsCopy.accuracyHeading}</h2>
        )}
        {hint ? <span className="acc-chart-hint">{hint}</span> : null}
      </div>
      {collapsed ? null : stats.length === 0 ? (
        <p className="acc-chart-empty" data-testid="per-type-empty">
          {emptyText}
        </p>
      ) : (
        <div className="acc-chart-list" id="acc-chart-body">
          {stats.map((s) => {
            const pct = Math.round(s.solveRate * 100);
            const tone = s.solveRate >= 0.85 ? 'good' : s.solveRate >= 0.68 ? 'accent' : 'bad';
            return (
              <div className="acc-chart-row" key={s.tag} data-tag={s.tag}>
                <span className="acc-chart-label">{tagDisplay(s.tag).label}</span>
                <span className="acc-chart-track">
                  <m.span
                    className={`acc-chart-fill acc-chart-${tone}`}
                    style={{ width: `${pct}%` }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={springSoft}
                  />
                </span>
                <span className="acc-chart-pct">{pct}%</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
