/** Behavioural tests for the block-avatar resolver. */

import { describe, expect, it } from 'vitest';

import type { AvatarSelection } from './avatar.js';
import {
  AVATAR_LEVELS,
  AVATAR_SCALES,
  deterministicAvatar,
  resolveAvatar,
  rotationStates,
} from './avatar.js';
import { ORIENTATIONS, PIECES } from './pieces.js';

describe('deterministicAvatar', () => {
  it('is stable: the same user id always resolves to the same avatar', () => {
    const a = deterministicAvatar('user-abc');
    const b = deterministicAvatar('user-abc');
    expect(a).toEqual(b);
  });

  it('always lands on a legal piece, rotation, and free level', () => {
    for (const uid of ['a', 'user-1', 'ZZZ', '00000000-0000-4000-8000-000000000000']) {
      const av = deterministicAvatar(uid);
      expect(PIECES).toContain(av.piece);
      expect(av.rotation).toBeGreaterThanOrEqual(0);
      expect(av.rotation).toBeLessThan(rotationStates(av.piece));
      expect(av.level).toBeGreaterThanOrEqual(0);
      expect(av.level).toBeLessThan(AVATAR_LEVELS);
    }
  });

  it('spreads different ids across more than one piece', () => {
    const pieces = new Set(
      Array.from({ length: 200 }, (_, i) => deterministicAvatar(`u${i}`).piece),
    );
    expect(pieces.size).toBeGreaterThan(1);
  });
});

describe('resolveAvatar', () => {
  const chosen: AvatarSelection = { piece: 'L', rotation: 2, level: 4, glitchLevel: 155 };

  it('falls back to the deterministic default when there is no row', () => {
    expect(resolveAvatar(null, 'user-xyz', false)).toEqual(deterministicAvatar('user-xyz'));
  });

  it('falls back when a row exists but no piece was chosen', () => {
    const empty: AvatarSelection = { piece: null, rotation: null, level: null, glitchLevel: null };
    expect(resolveAvatar(empty, 'user-xyz', true)).toEqual(deterministicAvatar('user-xyz'));
  });

  it('renders the chosen free mino for a non-paid player', () => {
    expect(resolveAvatar({ ...chosen, glitchLevel: null }, 'u', false)).toEqual({
      piece: 'L',
      rotation: 2,
      level: 4,
    });
  });

  it('overrides the level with the glitch for a paid player', () => {
    expect(resolveAvatar(chosen, 'u', true)).toEqual({ piece: 'L', rotation: 2, level: 155 });
  });

  it('ignores a stored glitch for a lapsed (non-paid) player: reverts to the free mino', () => {
    expect(resolveAvatar(chosen, 'u', false)).toEqual({ piece: 'L', rotation: 2, level: 4 });
  });

  it('restores the glitch when the player is paid again, from the same stored row', () => {
    expect(resolveAvatar(chosen, 'u', true).level).toBe(155);
    expect(resolveAvatar(chosen, 'u', false).level).toBe(4);
    expect(resolveAvatar(chosen, 'u', true).level).toBe(155);
  });

  it('normalizes an out-of-range rotation into a legal state for the piece', () => {
    // O has a single rotation state; any stored index must resolve to 0.
    const o: AvatarSelection = { piece: 'O', rotation: 3, level: 0, glitchLevel: null };
    expect(resolveAvatar(o, 'u', false).rotation).toBe(0);
    expect(ORIENTATIONS.O.length).toBe(1);
  });

  it('adds a size fraction only when a size is stored', () => {
    // A stored step resolves to its fraction, so a renderer can size the piece.
    expect(resolveAvatar({ ...chosen, scale: 1 }, 'u', false).scale).toBe(AVATAR_SCALES[1]);
    expect(resolveAvatar({ ...chosen, glitchLevel: null }, 'u', false).scale).toBeUndefined();
    expect(deterministicAvatar('u').scale).toBeUndefined();
  });

  it('clamps an out-of-range size into the step range', () => {
    const last = AVATAR_SCALES[AVATAR_SCALES.length - 1];
    expect(resolveAvatar({ ...chosen, scale: 99 }, 'u', false).scale).toBe(last);
    expect(resolveAvatar({ ...chosen, scale: -5 }, 'u', false).scale).toBe(AVATAR_SCALES[0]);
  });
});
