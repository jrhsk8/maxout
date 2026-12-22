/** Pick puzzle types and practice them without changing your rating. */

import { useEffect, useLayoutEffect, useState } from 'react';

import type { PuzzleTag } from '@trainer/core';

import { tagsCopy } from '../copy/tags.js';
import { type PlayDb, PuzzlePlay } from '../session/index.js';
import { TAG_VOCAB } from './tag-vocab.js';

/** Every tag, in the shared vocabulary's declared order (the picker order). */
const ALL_TAGS = Object.keys(TAG_VOCAB) as PuzzleTag[];

export interface DrillModeProps {
  db: PlayDb;
  userId: string;
  /** From "Focus next" on the profile. Starts right away. */
  initialTags?: readonly PuzzleTag[];
  onSeedConsumed?: () => void;
  onPregameChange?: (pregame: boolean) => void;
}

export function DrillMode({
  db,
  userId,
  initialTags,
  onSeedConsumed,
  onPregameChange,
}: DrillModeProps) {
  const seeded = initialTags && initialTags.length > 0 ? [...initialTags] : null;
  const [selected, setSelected] = useState<Set<PuzzleTag>>(() => new Set(seeded ?? []));
  // The tag set currently being drilled (null = still on the picker).
  const [active, setActive] = useState<PuzzleTag[] | null>(seeded);

  // useLayoutEffect, or the card shows around the board for a moment.
  const pregame = active === null;
  useLayoutEffect(() => {
    onPregameChange?.(pregame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPregameChange is read fresh from the closure on purpose, the DuelPlay idiom.
  }, [pregame]);

  useEffect(() => {
    if (seeded) onSeedConsumed?.();
    // Mount-only: the seed is read once into initial state above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (tag: PuzzleTag) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });

  if (active) {
    return (
      <div data-testid="drill-play">
        <div className="drill-bar">
          <span className="drill-tag-note">{tagsCopy.drillingNote}</span>
          <button type="button" onClick={() => setActive(null)}>
            {tagsCopy.changeTypesButton}
          </button>
        </div>
        <PuzzlePlay db={db} userId={userId} drillTags={active} />
      </div>
    );
  }

  return (
    <div data-testid="drill-picker" className="drill-picker">
      <p>
        {tagsCopy.drillPickerIntro}
        <strong>{tagsCopy.drillPickerEmphasis}</strong>
        {tagsCopy.drillPickerOutro}
      </p>
      <ul className="tag-chips drill-chips" aria-label={tagsCopy.drillTypesAriaLabel}>
        {ALL_TAGS.map((tag) => {
          const on = selected.has(tag);
          const { label, kind, blurb } = TAG_VOCAB[tag];
          return (
            <li key={tag}>
              <button
                type="button"
                className={`category-chip tag-${kind}${on ? ' is-selected' : ''}`}
                aria-pressed={on}
                data-tag={tag}
                title={blurb}
                onClick={() => toggle(tag)}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="cta-primary"
        disabled={selected.size === 0}
        onClick={() => setActive([...selected])}
      >
        {tagsCopy.startDrillingButton}
      </button>
    </div>
  );
}
