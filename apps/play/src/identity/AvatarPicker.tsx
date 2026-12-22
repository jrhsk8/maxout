/** Pick the piece, rotation and colors for your avatar. */

import type { ReactNode } from 'react';

import type { Piece } from '@trainer/core';
import { AVATAR_SCALES, PIECES, rotationStates } from '@trainer/core';

import { identityCopy } from '../copy/identity.js';
import { BlockAvatar } from './BlockAvatar.js';
import { GLITCH_SETS } from './glitch-sets.js';

export interface AvatarSelectionValue {
  piece: Piece;
  rotation: number;
  level: number;
  scale: number;
  glitchLevel: number | null;
}

export interface AvatarPickerProps {
  value: AvatarSelectionValue;
  isPro: boolean;
  onChange: (next: AvatarSelectionValue) => void;
}

function Swatch({
  selected,
  ariaLabel,
  onClick,
  children,
}: {
  selected: boolean;
  ariaLabel: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={selected ? 'identity-swatch is-selected' : 'identity-swatch'}
      aria-pressed={selected}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function AvatarPicker({ value, isPro, onChange }: AvatarPickerProps) {
  const { piece, rotation, level, glitchLevel } = value;
  const drawLevel = glitchLevel != null ? glitchLevel : level;
  const scaleIdx = Math.min(Math.max(value.scale, 0), AVATAR_SCALES.length - 1);
  const drawScale = AVATAR_SCALES[scaleIdx];

  const pickPiece = (next: Piece) => {
    // The new piece might not turn as many ways.
    const clamped = Math.min(rotation, rotationStates(next) - 1);
    onChange({ ...value, piece: next, rotation: clamped });
  };

  const setScale = (i: number) => {
    onChange({ ...value, scale: Math.min(Math.max(i, 0), AVATAR_SCALES.length - 1) });
  };

  return (
    <>
      <div className="identity-field">
        <div className="field-label">{identityCopy.pieceLabel}</div>
        <div className="identity-row" role="group" aria-label={identityCopy.pieceRowAriaLabel}>
          {PIECES.map((p) => (
            <Swatch
              key={p}
              selected={p === piece}
              ariaLabel={identityCopy.pieceOptionAriaLabel(p)}
              onClick={() => pickPiece(p)}
            >
              <BlockAvatar avatar={{ piece: p, rotation: 0, level: drawLevel }} size={34} />
            </Swatch>
          ))}
        </div>
      </div>

      <div className="rot-scale">
        <div className="identity-field">
          <div className="field-label">{identityCopy.rotationLabel}</div>
          <div className="identity-row" role="group" aria-label={identityCopy.rotationRowAriaLabel}>
            {Array.from({ length: rotationStates(piece) }, (_, r) => (
              <Swatch
                key={r}
                selected={r === rotation}
                ariaLabel={identityCopy.rotationOptionAriaLabel(r)}
                onClick={() => onChange({ ...value, rotation: r })}
              >
                <BlockAvatar
                  avatar={{ piece, rotation: r, level: drawLevel, scale: drawScale }}
                  size={34}
                />
              </Swatch>
            ))}
          </div>
        </div>

        <div className="identity-field size-field">
          <div className="field-label">{identityCopy.scaleLabel}</div>
          <div className="size-stepper" role="group" aria-label={identityCopy.scaleRowAriaLabel}>
            <button
              type="button"
              className="btn-size"
              aria-label={identityCopy.sizeDownAria}
              disabled={scaleIdx === 0}
              onClick={() => setScale(scaleIdx - 1)}
            >
              −
            </button>
            <span className="size-bars" aria-hidden="true">
              {AVATAR_SCALES.map((_, k) => (
                <i key={k} className={k <= scaleIdx ? 'on' : ''} />
              ))}
            </span>
            <button
              type="button"
              className="btn-size"
              aria-label={identityCopy.sizeUpAria}
              disabled={scaleIdx === AVATAR_SCALES.length - 1}
              onClick={() => setScale(scaleIdx + 1)}
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div className="identity-field">
        <div className="field-label">{identityCopy.levelLabel}</div>
        <div className="identity-row" role="group" aria-label={identityCopy.levelRowAriaLabel}>
          {Array.from({ length: 10 }, (_, l) => (
            <Swatch
              key={l}
              selected={l === level && glitchLevel === null}
              ariaLabel={identityCopy.levelOptionAriaLabel(l)}
              onClick={() => onChange({ ...value, level: l, glitchLevel: null })}
            >
              <BlockAvatar avatar={{ piece, rotation, level: l }} size={26} />
            </Swatch>
          ))}
        </div>
      </div>

      <div className="identity-field">
        <div className="glitch-head">
          <span className="field-label">{identityCopy.glitchHeading}</span>
          <span className="identity-pro-marker">{identityCopy.proMarker}</span>
        </div>
        <p className="identity-hint">{identityCopy.glitchHint}</p>
        <div className="glitch-select-row">
          <span className="glitch-select-swatch">
            <BlockAvatar
              avatar={{ piece, rotation, level: glitchLevel ?? GLITCH_SETS[0].level }}
              size={30}
            />
          </span>
          <select
            className="duel-select"
            aria-label={identityCopy.glitchHeading}
            value={glitchLevel == null ? '' : String(glitchLevel)}
            onChange={(e) =>
              onChange({
                ...value,
                glitchLevel: e.target.value === '' ? null : Number(e.target.value),
              })
            }
          >
            <option value="">{identityCopy.glitchClearOption}</option>
            {GLITCH_SETS.map((set) => (
              <option key={set.level} value={set.level}>
                {identityCopy.glitchSelectOptionLabel(set.name, set.level)}
              </option>
            ))}
          </select>
        </div>
        {!isPro && glitchLevel != null && (
          <p className="identity-hint identity-hint-locked">{identityCopy.glitchLockedNote}</p>
        )}
      </div>
    </>
  );
}
