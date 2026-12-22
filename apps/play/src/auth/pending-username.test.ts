// @vitest-environment jsdom
/** Checks that the username from sign-up is remembered once and then forgotten. */
import { afterEach, describe, expect, it } from 'vitest';

import { consumePendingUsername, rememberPendingUsername } from './pending-username.js';

afterEach(() => localStorage.clear());

describe('pending username stash', () => {
  it('round-trips a stashed name through localStorage', () => {
    rememberPendingUsername('stack-cannon');
    expect(localStorage.getItem('maxout.pendingUsername')).toBe('stack-cannon');
    expect(consumePendingUsername()).toBe('stack-cannon');
  });

  it('clears the stash on read, so a later call finds nothing', () => {
    rememberPendingUsername('stack-cannon');
    consumePendingUsername();
    expect(consumePendingUsername()).toBeNull();
    expect(localStorage.getItem('maxout.pendingUsername')).toBeNull();
  });

  it('returns null when nothing was ever stashed', () => {
    expect(consumePendingUsername()).toBeNull();
  });
});
