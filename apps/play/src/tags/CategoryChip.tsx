/** A small colored label. */

import type { ReactNode } from 'react';

export interface CategoryChipProps {
  hue: string;
  /** The chip's label. */
  children: ReactNode;
  as?: 'span' | 'li';
  /** Hover tooltip, e.g. a tag's one-line definition. */
  title?: string;
  testId?: string;
  dataTag?: string;
}

export function CategoryChip({
  hue,
  children,
  as = 'span',
  title,
  testId,
  dataTag,
}: CategoryChipProps) {
  const Tag = as;
  return (
    <Tag className={`category-chip ${hue}`} title={title} data-testid={testId} data-tag={dataTag}>
      {children}
    </Tag>
  );
}
