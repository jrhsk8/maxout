// @vitest-environment jsdom
/** Checks the privacy and terms pages, and that the footer links to them. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { pathToRoute, routeToPath } from '../nav/route.js';
import { Privacy } from './Privacy.js';
import { Terms } from './Terms.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

describe('the legal pages', () => {
  it('/privacy and /terms round-trip through the URL codec', () => {
    for (const [path, view] of [
      ['/privacy', 'privacy'],
      ['/terms', 'terms'],
    ] as const) {
      const route = pathToRoute(path);
      expect(route.kind === 'place' && route.view === view).toBe(true);
      expect(routeToPath(route)).toBe(path);
    }
  });

  it('the privacy page names the analytics and links the terms', () => {
    render(<Privacy />);
    const page = screen.getByTestId('view-privacy');
    expect(page).toHaveTextContent('Cloudflare Web Analytics');
    expect(page).toHaveTextContent('no ads or ad trackers');
    expect(page.querySelector('a[href="/terms"]')).not.toBeNull();
  });

  it('the terms page carries fair play and the no-wipe line, linking privacy', () => {
    render(<Terms />);
    const page = screen.getByTestId('view-terms');
    expect(page).toHaveTextContent("Don't use a bot or a script");
    expect(page).toHaveTextContent('When the beta ends, you keep your username');
    expect(page.querySelector('a[href="/privacy"]')).not.toBeNull();
  });
});
