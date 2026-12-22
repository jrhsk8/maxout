/**
 * Checks the player identity badge: the priority pick for tight spots, the full set on a profile,
 * the neutral "Player" baseline when a player holds no tag, and the color class per badge kind.
 */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { PlayerTag } from '@trainer/data';

import { allBadges, PLAYER_TAG_VOCAB, PlayerBadge, topBadge } from './PlayerBadge.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

describe('topBadge / allBadges precedence', () => {
  it('picks the highest-priority tag: ctwc > ctm > developer > paid', () => {
    expect(topBadge(['paid', 'developer', 'ctwc-winner'])).toBe('ctwc-winner');
    expect(topBadge(['paid', 'ctm-winner'])).toBe('ctm-winner');
    expect(topBadge(['paid', 'developer'])).toBe('developer');
    expect(topBadge(['paid'])).toBe('paid');
  });

  it('gives an untagged player no badge at all', () => {
    expect(topBadge([])).toBeNull();
    expect(allBadges([])).toEqual([]);
  });

  it('lists every held tag in priority order for the full set', () => {
    expect(allBadges(['paid', 'ctwc-winner', 'developer'])).toEqual([
      'ctwc-winner',
      'developer',
      'paid',
    ]);
  });
});

describe('PlayerBadge', () => {
  it('mode="top" renders only the single highest-priority badge', () => {
    render(<PlayerBadge tags={['paid', 'ctm-winner']} mode="top" />);
    expect(screen.getByText(PLAYER_TAG_VOCAB['ctm-winner'].label)).toBeInTheDocument();
    expect(screen.queryByText(PLAYER_TAG_VOCAB['paid'].label)).not.toBeInTheDocument();
  });

  it('mode="all" renders every held badge, highest first', () => {
    render(<PlayerBadge tags={['paid', 'developer']} mode="all" />);
    const set = screen.getByTestId('player-badges');
    // Developer outranks paid, so it comes first in the set.
    expect(set).toHaveTextContent(
      new RegExp(`${PLAYER_TAG_VOCAB['developer'].label}.*${PLAYER_TAG_VOCAB['paid'].label}`),
    );
  });

  it('renders nothing for an untagged player, in either mode', () => {
    const all = render(<PlayerBadge tags={[]} mode="all" />);
    expect(all.container).toBeEmptyDOMElement();
    const top = render(<PlayerBadge tags={[]} mode="top" />);
    expect(top.container).toBeEmptyDOMElement();
  });

  it('color-codes each badge with its own player-badge modifier class', () => {
    const cases: [PlayerTag, string][] = [
      ['ctwc-winner', 'player-badge-ctwc'],
      ['ctm-winner', 'player-badge-ctm'],
      ['developer', 'player-badge-dev'],
      ['paid', 'player-badge-pro'],
    ];
    for (const [tag, cls] of cases) {
      cleanup();
      render(<PlayerBadge tags={[tag]} mode="top" />);
      expect(screen.getByText(PLAYER_TAG_VOCAB[tag].label)).toHaveClass('player-badge', cls);
    }
  });
});
