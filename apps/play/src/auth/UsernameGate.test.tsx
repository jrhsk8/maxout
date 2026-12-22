// @vitest-environment jsdom
/**
 * Checks that you can't get past picking a username, and that the one from sign-up is used if it's
 * free.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UsernameAlreadySetError, UsernameTakenError } from '@trainer/data';

import { accountCopy } from '../copy/account.js';
import { rememberPendingUsername } from './pending-username.js';
import { UsernameGate } from './UsernameGate.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('UsernameGate', () => {
  it('claims a stashed name silently on mount and reports it, consuming the stash exactly once', async () => {
    rememberPendingUsername('stack-cannon');
    const claimUsername = vi.fn(async (_userId: string, username: string) => ({ username }));
    const onClaimed = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={onClaimed} />);

    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('stack-cannon'));
    expect(claimUsername).toHaveBeenCalledWith('u1', 'stack-cannon');
    // The stash is consumed: a second mount finds nothing left to claim.
    cleanup();
    const claimUsername2 = vi.fn();
    render(
      <UsernameGate db={{ claimUsername: claimUsername2 }} userId="u1" onClaimed={() => {}} />,
    );
    await screen.findByLabelText('Username');
    expect(claimUsername2).not.toHaveBeenCalled();
  });

  it('falls through to the form with the taken error when the stashed name is already claimed', async () => {
    rememberPendingUsername('stack-cannon');
    const claimUsername = vi.fn(async () => {
      throw new UsernameTakenError('stack-cannon');
    });
    const onClaimed = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={onClaimed} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/stack-cannon is taken/);
    expect(onClaimed).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Username')).toHaveValue('stack-cannon');
  });

  it('shows the form straight away when there is no stash', async () => {
    const claimUsername = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={() => {}} />);
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    expect(claimUsername).not.toHaveBeenCalled();
  });

  it('a manual claim reports the chosen name', async () => {
    const user = userEvent.setup();
    const claimUsername = vi.fn(async (_userId: string, username: string) => ({ username }));
    const onClaimed = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={onClaimed} />);

    await user.type(await screen.findByLabelText('Username'), 'stack-cannon');
    await user.click(screen.getByRole('button', { name: 'Claim' }));

    expect(claimUsername).toHaveBeenCalledWith('u1', 'stack-cannon');
    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('stack-cannon'));
  });

  it('carries no dismiss or skip control: the step only ever leaves via a successful claim', async () => {
    render(<UsernameGate db={{ claimUsername: vi.fn() }} userId="u1" onClaimed={() => {}} />);
    await screen.findByLabelText('Username');
    expect(screen.queryByRole('button', { name: /later/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /skip/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /dismiss/i })).not.toBeInTheDocument();
  });

  it('lets the player in when the stash collides with their own just-claimed name (two tabs)', async () => {
    rememberPendingUsername('Vance');
    const claimUsername = vi.fn(async () => {
      throw new UsernameAlreadySetError('Vance');
    });
    const onClaimed = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={onClaimed} />);

    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('Vance'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a retry after a claim that already landed lets the player in too', async () => {
    const user = userEvent.setup();
    const claimUsername = vi.fn(async () => {
      throw new UsernameAlreadySetError('Vance');
    });
    const onClaimed = vi.fn();
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={onClaimed} />);

    await user.type(await screen.findByLabelText('Username'), 'Vance');
    await user.click(screen.getByRole('button', { name: 'Claim' }));
    await waitFor(() => expect(onClaimed).toHaveBeenCalledWith('Vance'));
    expect(screen.queryByText(/taken/)).not.toBeInTheDocument();
  });

  it.each([
    ['a dropped connection', new TypeError('Failed to fetch'), accountCopy.usernameNetworkError],
    [
      'a session the database will not let claim yet',
      Object.assign(new Error('claimUsername failed: new row violates row-level security policy'), {
        name: 'PermissionDeniedError',
      }),
      accountCopy.usernameSessionError,
    ],
    [
      'too many tries',
      Object.assign(new Error('claimUsername failed: insert rate exceeded'), {
        name: 'RateLimitedError',
      }),
      accountCopy.usernameRateLimitedError,
    ],
    [
      'a name the server refuses',
      new Error('claimUsername failed: username not allowed'),
      accountCopy.usernameBannedError,
    ],
    [
      'anything else',
      new Error('claimUsername failed: some internal database detail'),
      accountCopy.usernameUnknownError,
    ],
  ])('names %s plainly, never the raw error', async (_label, error, message) => {
    const user = userEvent.setup();
    const claimUsername = vi.fn(async () => {
      throw error;
    });
    render(<UsernameGate db={{ claimUsername }} userId="u1" onClaimed={() => {}} />);

    await user.type(await screen.findByLabelText('Username'), 'stack-cannon');
    await user.click(screen.getByRole('button', { name: 'Claim' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/claimUsername failed/)).not.toBeInTheDocument();
  });
});
