/** Works out which piece, rotation and colors an avatar uses. */

import type { Piece } from './pieces.js';
import { ORIENTATIONS, PIECES, wrapIndex } from './pieces.js';

export const AVATAR_LEVELS = 10;

/** `glitchLevel` only shows while they have Pro. */
export interface AvatarSelection {
  piece: Piece | null;
  rotation: number | null;
  level: number | null;
  glitchLevel: number | null;
  /** Size step (index into `AVATAR_SCALES`); null means the full-frame default. */
  scale?: number | null;
}

/** A fully resolved avatar: exactly what a renderer needs, no nulls. */
export interface ResolvedAvatar {
  piece: Piece;
  rotation: number;
  level: number;
  /** 1 fills the frame. More than 1 spills past it. */
  scale?: number;
}

/** The six sizes, from XS to XXL. XXL spills past the frame. */
export const AVATAR_SCALES = [0.4, 0.55, 0.72, 0.86, 1, 1.22] as const;

export const AVATAR_SCALE_DEFAULT = 4;

/** A stable 32-bit hash of a string (FNV-1a). */
export function stableStringHash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    // FNV prime, through imul so the multiply stays a 32-bit unsigned wrap.
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The number of distinct legal rotation states `piece` has (O:1, S/Z/I:2, T/L/J:4). */
export function rotationStates(piece: Piece): number {
  return ORIENTATIONS[piece].length;
}

function normalizeRotation(piece: Piece, rotation: number): number {
  return wrapIndex(rotation, rotationStates(piece));
}

export function deterministicAvatar(userId: string): ResolvedAvatar {
  const piece = PIECES[stableStringHash(`${userId}|piece`) % PIECES.length];
  const rotation = stableStringHash(`${userId}|rotation`) % rotationStates(piece);
  const level = stableStringHash(`${userId}|level`) % AVATAR_LEVELS;
  return { piece, rotation, level };
}

export function resolveAvatar(
  selection: AvatarSelection | null,
  userId: string,
  isPro: boolean,
): ResolvedAvatar {
  if (!selection || selection.piece == null) return deterministicAvatar(userId);
  const piece = selection.piece;
  const rotation = normalizeRotation(piece, selection.rotation ?? 0);
  const freeLevel = wrapIndex(selection.level ?? 0, AVATAR_LEVELS);
  const level = isPro && selection.glitchLevel != null ? selection.glitchLevel : freeLevel;
  const resolved: ResolvedAvatar = { piece, rotation, level };
  // Avatars saved before there were sizes stay full size.
  if (selection.scale != null) {
    const i = Math.min(Math.max(Math.trunc(selection.scale), 0), AVATAR_SCALES.length - 1);
    resolved.scale = AVATAR_SCALES[i];
  }
  return resolved;
}
