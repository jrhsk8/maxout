/** A puzzle's types, as colored labels. */

import type { PuzzleTag } from '@trainer/core';

import { tagsCopy } from '../copy/tags.js';
import { CategoryChip } from './CategoryChip.js';
import { tagDisplay } from './tag-vocab.js';

export interface TagChipsProps {
  tags: readonly PuzzleTag[];
}

export function TagChips({ tags }: TagChipsProps) {
  if (tags.length === 0) return null;
  return (
    <ul className="tag-chips" data-testid="tag-chips" aria-label={tagsCopy.puzzleTypesAriaLabel}>
      {tags.map((tag) => {
        const { label, kind, blurb } = tagDisplay(tag);
        return (
          <CategoryChip
            key={tag}
            as="li"
            hue={`tag-${kind}`}
            dataTag={tag}
            title={blurb || undefined}
          >
            {label}
          </CategoryChip>
        );
      })}
    </ul>
  );
}
