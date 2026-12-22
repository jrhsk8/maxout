/** Where you choose what's on your calling card. */

import { useState } from 'react';

import type { PlayerTag } from '@trainer/data';

import { identityCopy } from '../copy/identity.js';
import { callingCardCopy } from '../copy/profile.js';
import {
  accentToken,
  CARD_ACCENT_KEYS,
  CARD_STAT_GROUPS,
  type CardAccentKey,
  type CardStatKey,
  type CardStats,
  cardTrio,
} from './calling-card.js';
import { CallingCard } from './CallingCard.js';
import type { SaveStatus } from './StudioOverlay.js';
import { StudioOverlay } from './StudioOverlay.js';

export interface CallingCardStudioProps {
  isPro: boolean;
  username: string;
  country: string | null;
  tags: PlayerTag[];
  stats: CardStats;
  slots: readonly (CardStatKey | null)[] | null;
  accent: CardAccentKey | null;
  onSave: (patch: {
    cardSlots?: CardStatKey[];
    cardAccent?: CardAccentKey | null;
  }) => Promise<void>;
}

export function CallingCardStudio({
  isPro,
  username,
  country,
  tags,
  stats,
  slots,
  accent,
  onSave,
}: CallingCardStudioProps) {
  // Start from the default three if they never picked any.
  const [trio, setTrio] = useState<[CardStatKey, CardStatKey, CardStatKey]>(() =>
    cardTrio(slots, stats),
  );
  // Free players can try a color but it won't save.
  const [accentSel, setAccentSel] = useState<CardAccentKey>(accent ?? 'clay');
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [open, setOpen] = useState(false);

  const setSlot = (index: number, key: CardStatKey) => {
    setTrio((prev) => {
      const next = [...prev] as [CardStatKey, CardStatKey, CardStatKey];
      next[index] = key;
      return next;
    });
  };

  const move = (index: number, dir: -1 | 1) => {
    const to = index + dir;
    if (to < 0 || to > 2) return;
    setTrio((prev) => {
      const next = [...prev] as [CardStatKey, CardStatKey, CardStatKey];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  const save = async () => {
    setStatus('saving');
    try {
      // Don't save it for them, or it would show up by itself if they got Pro later.
      await onSave({ cardSlots: trio, cardAccent: isPro ? accentSel : null });
      setStatus('saved');
      setOpen(false);
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <button
        type="button"
        className="calling-card-edit"
        aria-label={callingCardCopy.editAria}
        title={callingCardCopy.editAria}
        onClick={() => setOpen(true)}
      >
        ✎
      </button>
      <StudioOverlay
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={callingCardCopy.editAria}
        studioClassName="calling-card-studio"
        previewTitle={callingCardCopy.previewTitle}
        preview={
          <CallingCard
            className="calling-card-preview"
            username={username}
            country={country}
            tags={tags}
            stats={stats}
            slots={trio}
            accent={accentSel}
            isPro={isPro}
          />
        }
        previewCaption={callingCardCopy.previewCaption}
        title={callingCardCopy.studioTitle}
        closeAria={callingCardCopy.closeAria}
        footer={
          <button type="button" className="btn-primary" onClick={save}>
            {callingCardCopy.saveButton}
          </button>
        }
        status={status}
      >
        <div className="studio-section">
          <span className="field-label">{callingCardCopy.statsLabel}</span>
          <div className="slot-group">
            {trio.map((key, i) => (
              <div className="slot-row" key={i}>
                <span className={i === 0 ? 'slot-num lead' : 'slot-num'} aria-hidden="true">
                  {i + 1}
                  {i === 0 ? ` ${callingCardCopy.leadMark}` : ''}
                </span>
                <select
                  className="sig-select"
                  aria-label={callingCardCopy.slotAria(i + 1)}
                  value={key}
                  onChange={(e) => setSlot(i, e.target.value as CardStatKey)}
                >
                  {CARD_STAT_GROUPS.map((group) => (
                    <optgroup key={group.mode} label={callingCardCopy.groupLabel[group.mode]}>
                      {group.keys.map((k) => (
                        <option key={k} value={k}>
                          {callingCardCopy.statOption[k]}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <span className="slot-reorder">
                  <button
                    type="button"
                    aria-label={callingCardCopy.moveUpAria(i + 1)}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    aria-label={callingCardCopy.moveDownAria(i + 1)}
                    disabled={i === 2}
                    onClick={() => move(i, 1)}
                  >
                    ▼
                  </button>
                </span>
              </div>
            ))}
          </div>
          <p className="profile-card-hint">{callingCardCopy.slotsHint}</p>
        </div>

        <AccentPicker isPro={isPro} value={accentSel} onChange={setAccentSel} />
      </StudioOverlay>
    </>
  );
}

function AccentPicker({
  isPro,
  value,
  onChange,
}: {
  isPro: boolean;
  value: CardAccentKey;
  onChange: (accent: CardAccentKey) => void;
}) {
  const swatches = CARD_ACCENT_KEYS.map((key) => (
    <button
      type="button"
      key={key}
      className={key === value ? 'accent-swatch is-picked' : 'accent-swatch'}
      style={{ background: accentToken(key) }}
      aria-label={callingCardCopy.accentSwatchAria(callingCardCopy.accentName[key])}
      aria-pressed={key === value}
      disabled={!isPro}
      onClick={() => onChange(key)}
    />
  ));

  if (isPro) {
    return (
      <div className="studio-section">
        <span className="field-label">{callingCardCopy.accentLabel}</span>
        <div className="accent-swatches">{swatches}</div>
      </div>
    );
  }

  return (
    <div className="locked-section">
      <span className="avatar-lock-badge">{identityCopy.proMarker}</span>
      <p className="locked-copy">{callingCardCopy.accentLockCaption}</p>
      <div className="locked-fields">
        <div className="studio-section">
          <span className="field-label">{callingCardCopy.accentLabel}</span>
          <div className="accent-swatches">{swatches}</div>
        </div>
      </div>
    </div>
  );
}
