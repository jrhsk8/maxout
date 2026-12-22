// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { About } from './About.js';
import { Help } from './Help.js';

import '@testing-library/jest-dom/vitest';

const INVITE = 'https://discord.gg/testinvite';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('the join-the-Discord doors on the info pages', () => {
  it('About renders a Community section whose join link opens the invite in a new tab', () => {
    vi.stubEnv('VITE_FEEDBACK_URL', INVITE);
    render(<About />);
    const section = screen.getByTestId('view-about').querySelector('#community');
    expect(section).not.toBeNull();
    const link = within(section as HTMLElement).getByRole('link', { name: 'Join the Discord' });
    expect(link).toHaveAttribute('href', INVITE);
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('Help carries the same join link in its beta section', () => {
    vi.stubEnv('VITE_FEEDBACK_URL', INVITE);
    render(<Help />);
    const section = screen.getByTestId('view-help').querySelector('#beta');
    expect(section).not.toBeNull();
    const link = within(section as HTMLElement).getByRole('link', { name: 'ask on Discord' });
    expect(link).toHaveAttribute('href', INVITE);
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('with no invite configured the link paragraphs vanish rather than dangle', () => {
    render(<About />);
    expect(screen.queryByRole('link', { name: 'Join the Discord' })).toBeNull();
    // The code link has its own address, so it stays.
    expect(screen.getByRole('link', { name: 'on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/jrhsk8/maxout',
    );
    cleanup();
    render(<Help />);
    expect(screen.queryByRole('link', { name: 'ask on Discord' })).toBeNull();
  });
});
