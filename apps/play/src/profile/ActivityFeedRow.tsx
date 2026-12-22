/** One line of recent activity. */

import type { ReactNode } from 'react';

import { fadeItem, m } from '../motion/motion.js';

export interface ActivityFeedRowProps {
  /** The mode dot's hue: puzzle, solo, or duel. */
  kind: 'puzzle' | 'solo' | 'duel';
  title: ReactNode;
  meta: ReactNode;
  right?: ReactNode;
  animated?: boolean;
  testId?: string;
}

export function ActivityFeedRow({
  kind,
  title,
  meta,
  right,
  animated = false,
  testId,
}: ActivityFeedRowProps) {
  const inner = (
    <>
      <span className={`profile-dot profile-dot-${kind}`} aria-hidden="true" />
      <div className="profile-activity-text">
        <div className="profile-activity-title">{title}</div>
        <div className="profile-activity-meta">{meta}</div>
      </div>
      {right}
    </>
  );
  return animated ? (
    <m.li className="profile-activity-row" data-testid={testId} variants={fadeItem}>
      {inner}
    </m.li>
  ) : (
    <li className="profile-activity-row" data-testid={testId}>
      {inner}
    </li>
  );
}
