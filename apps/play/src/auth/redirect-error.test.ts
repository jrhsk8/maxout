// @vitest-environment jsdom
/** Checks coming back from Google or Discord with an error in the address. */
import { afterEach, describe, expect, it } from 'vitest';

import { consumeAuthRedirect, rememberPendingLink } from './redirect-error.js';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
});

describe('auth redirect outcomes', () => {
  it('returns null and leaves the URL alone when there is no error', () => {
    window.history.replaceState(null, '', '/?puzzle=42');
    expect(consumeAuthRedirect()).toBeNull();
    expect(window.location.search).toBe('?puzzle=42');
  });

  it('turns identity_already_exists into a retry with the stashed provider, scrubbing query + hash', () => {
    rememberPendingLink('google');
    window.history.replaceState(
      null,
      '',
      '/?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user#error=server_error&error_code=identity_already_exists&sb=x',
    );
    expect(consumeAuthRedirect()).toEqual({ kind: 'retry-sign-in', provider: 'google' });
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
  });

  it('falls back to the friendly error when no provider was stashed', () => {
    window.history.replaceState(
      null,
      '',
      '/?error=server_error&error_code=identity_already_exists&error_description=x',
    );
    const outcome = consumeAuthRedirect();
    expect(outcome?.kind).toBe('error');
    expect(outcome?.kind === 'error' && outcome.message).toMatch(/already have an account here/);
  });

  it('consumes the stash exactly once, so a refresh cannot retry again', () => {
    rememberPendingLink('discord');
    window.history.replaceState(
      null,
      '',
      '/?error=server_error&error_code=identity_already_exists&error_description=x',
    );
    expect(consumeAuthRedirect()).toEqual({ kind: 'retry-sign-in', provider: 'discord' });
    window.history.replaceState(
      null,
      '',
      '/?error=server_error&error_code=identity_already_exists&error_description=x',
    );
    expect(consumeAuthRedirect()?.kind).toBe('error');
  });

  it('clears a stale stash even when the redirect carries no error', () => {
    rememberPendingLink('google');
    expect(consumeAuthRedirect()).toBeNull();
    // The abandoned attempt's stash is gone: a later unrelated error must not trigger a surprise
    // sign-in.
    window.history.replaceState(
      null,
      '',
      '/?error=server_error&error_code=identity_already_exists&error_description=x',
    );
    expect(consumeAuthRedirect()?.kind).toBe('error');
  });

  it('surfaces other failures via the provider error_description and keeps unrelated params', () => {
    window.history.replaceState(
      null,
      '',
      '/?puzzle=7&error=access_denied&error_code=oauth_declined&error_description=The+user+said+no',
    );
    expect(consumeAuthRedirect()).toEqual({ kind: 'error', message: 'The user said no' });
    expect(window.location.search).toBe('?puzzle=7');
  });

  it('reads an error carried only in the hash', () => {
    window.history.replaceState(
      null,
      '',
      '/#error=server_error&error_code=identity_already_exists&error_description=x&sb=y',
    );
    expect(consumeAuthRedirect()?.kind).toBe('error');
    expect(window.location.hash).toBe('');
  });
});
