/** An avatar made from a piece. */

import type { ResolvedAvatar } from '@trainer/core';
import { PIECE_GROUP, pieceCells } from '@trainer/core';

import { blockBackground } from '../board/index.js';

export interface BlockAvatarProps {
  avatar: ResolvedAvatar;
  size?: number;
  framed?: boolean;
  /** Accessible label; defaults to a plain description of the piece. */
  label?: string;
}

export function BlockAvatar({ avatar, size = 40, framed = false, label }: BlockAvatarProps) {
  const { piece, rotation, level } = avatar;
  const cells = pieceCells(piece, rotation, 0, 0);
  const rows = Math.max(...cells.map(([r]) => r)) + 1;
  const cols = Math.max(...cells.map(([, c]) => c)) + 1;
  const scale = avatar.scale ?? 1;
  const cell = Math.max(1, Math.floor((size / Math.max(rows, cols)) * scale));
  const background = blockBackground(PIECE_GROUP[piece], level);
  return (
    <span
      className={framed ? 'block-avatar block-avatar-framed' : 'block-avatar'}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? `${piece} block avatar`}
    >
      <span
        className="block-avatar-grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
          gridTemplateRows: `repeat(${rows}, ${cell}px)`,
        }}
      >
        {cells.map(([r, c]) => (
          <span
            key={`${r}-${c}`}
            className="block-avatar-cell"
            style={{ gridRow: r + 1, gridColumn: c + 1, backgroundImage: background }}
          />
        ))}
      </span>
    </span>
  );
}
