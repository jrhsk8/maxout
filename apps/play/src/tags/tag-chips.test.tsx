/**
 * Checks the tag chip rendering: labels from the shared vocabulary, color coding by tag kind,
 * nothing rendered for an untagged puzzle, and a graceful fallback for a tag the deployed app
 * doesn't yet recognize.
 */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { TAG_VOCAB } from './tag-vocab.js';
import { TagChips } from './TagChips.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

describe('TagChips', () => {
  it('renders a readable chip per tag, using the shared vocabulary labels', () => {
    render(<TagChips tags={['tetris-ready', 'tuck', 'avoid-s-dependency']} />);
    const chips = screen.getByTestId('tag-chips');
    expect(chips).toBeInTheDocument();
    expect(chips).toHaveTextContent(TAG_VOCAB['tetris-ready'].label);
    expect(chips).toHaveTextContent(TAG_VOCAB['tuck'].label);
    expect(chips).toHaveTextContent(TAG_VOCAB['avoid-s-dependency'].label);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('color-codes a chip by its tag kind', () => {
    render(<TagChips tags={['tuck']} />);
    const chip = screen.getByText(TAG_VOCAB['tuck'].label);
    expect(chip).toHaveClass('category-chip', `tag-${TAG_VOCAB['tuck'].kind}`);
  });

  it('carries the one-line definition as a hover tooltip', () => {
    render(<TagChips tags={['spintuck', 'well-maintenance']} />);
    expect(screen.getByText(TAG_VOCAB['spintuck'].label)).toHaveAttribute(
      'title',
      TAG_VOCAB['spintuck'].blurb,
    );
    expect(screen.getByText(TAG_VOCAB['well-maintenance'].label)).toHaveAttribute(
      'title',
      TAG_VOCAB['well-maintenance'].blurb,
    );
    for (const display of Object.values(TAG_VOCAB)) {
      expect(display.blurb.length).toBeGreaterThan(10);
    }
  });

  it('renders nothing for an untagged puzzle', () => {
    render(<TagChips tags={[]} />);
    expect(screen.queryByTestId('tag-chips')).not.toBeInTheDocument();
  });

  it('degrades gracefully on an UNKNOWN tag instead of crashing', () => {
    const unknown = 'spintuck-future' as unknown as Parameters<typeof TagChips>[0]['tags'][number];
    expect(() => render(<TagChips tags={['tuck', unknown]} />)).not.toThrow();
    const chips = screen.getByTestId('tag-chips');
    expect(chips).toHaveTextContent(TAG_VOCAB['tuck'].label);
    expect(chips).toHaveTextContent('spintuck-future');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
