/**
 * Checks the restyled bot marker: it renders the shared player-badge chip family plus its own teal
 * modifier, and the retired square .bot-tag class never comes back.
 */

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BotTag } from './BotTag.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

describe('BotTag', () => {
  it('renders the BOT label inside the shared player-badge chip family', () => {
    render(<BotTag />);
    const tag = screen.getByText('BOT');
    expect(tag).toHaveClass('player-badge', 'player-badge-bot');
    expect(tag.className).not.toMatch(/(^|\s)bot-tag(\s|$)/);
  });

  it('carries an accessible label naming a bot player', () => {
    render(<BotTag />);
    expect(screen.getByLabelText('bot player')).toBeInTheDocument();
  });
});
