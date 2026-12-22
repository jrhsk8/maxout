// @vitest-environment jsdom
/**
 * Checks that the editor shows your saved avatar once it loads, and doesn't undo a change you've
 * already made.
 */

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type { PlayerProfile } from '@trainer/data';

import { identityCopy } from '../copy/identity.js';
import { COUNTRIES } from './countries.js';
import { IdentityEditor } from './IdentityEditor.js';

import '@testing-library/jest-dom/vitest';

afterEach(() => cleanup());

function profileWith(over: Partial<PlayerProfile>): PlayerProfile {
  return {
    userId: 'u1',
    piece: null,
    rotation: null,
    level: null,
    scale: null,
    glitchLevel: null,
    country: null,
    cardSlots: null,
    cardAccent: null,
    ...over,
  };
}

const flag = () => screen.getByLabelText(identityCopy.flagHeading) as HTMLSelectElement;
const noSave = async () => {};

describe('IdentityEditor late-profile resync', () => {
  it('resyncs the flag from the profile when it arrives after a null first render', () => {
    const code = COUNTRIES[0].code;
    const { rerender } = render(
      <IdentityEditor userId="u1" isPro={false} profile={null} onSave={noSave} />,
    );
    expect(flag().value).toBe(''); // nothing saved yet: seeded from the null profile
    rerender(
      <IdentityEditor
        userId="u1"
        isPro={false}
        profile={profileWith({ country: code })}
        onSave={noSave}
      />,
    );
    expect(flag().value).toBe(code); // picked up the saved flag once the profile loaded
  });

  it('does not clobber an in-progress pick once the player has edited', async () => {
    const first = COUNTRIES[0].code;
    const second = COUNTRIES[1].code;
    const { rerender } = render(
      <IdentityEditor userId="u1" isPro={false} profile={null} onSave={noSave} />,
    );
    await userEvent.selectOptions(flag(), second);
    expect(flag().value).toBe(second);
    rerender(
      <IdentityEditor
        userId="u1"
        isPro={false}
        profile={profileWith({ country: first })}
        onSave={noSave}
      />,
    );
    expect(flag().value).toBe(second);
  });
});
