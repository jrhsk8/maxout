/** Where you change your avatar and flag. */

import { useEffect, useState } from 'react';

import type { ResolvedAvatar } from '@trainer/core';
import { AVATAR_SCALE_DEFAULT, resolveAvatar } from '@trainer/core';
import type { PlayerProfile } from '@trainer/data';

import { identityCopy } from '../copy/identity.js';
import type { AvatarSelectionValue } from './AvatarPicker.js';
import { AvatarPicker } from './AvatarPicker.js';
import { BlockAvatar } from './BlockAvatar.js';
import { CountryPicker } from './CountryPicker.js';
import type { SaveStatus } from './StudioOverlay.js';
import { StudioOverlay } from './StudioOverlay.js';

export interface IdentityEditorProps {
  userId: string;
  isPro: boolean;
  profile: PlayerProfile | null;
  onSave: (patch: Partial<Omit<PlayerProfile, 'userId'>>) => Promise<void>;
}

function EditableAvatar({ avatar, onEdit }: { avatar: ResolvedAvatar; onEdit: () => void }) {
  return (
    <button
      type="button"
      className="avatar-edit"
      aria-label={identityCopy.avatarEditAria}
      title={identityCopy.avatarEditAria}
      onClick={onEdit}
    >
      <BlockAvatar avatar={avatar} size={62} framed label={identityCopy.avatarHeading} />
      <span className="avatar-edit-ring" aria-hidden="true" />
      <span className="avatar-edit-pencil" aria-hidden="true">
        ✎
      </span>
    </button>
  );
}

export function IdentityEditor({ userId, isPro, profile, onSave }: IdentityEditorProps) {
  const base = resolveAvatar(profile, userId, false);
  const [avatar, setAvatar] = useState<AvatarSelectionValue>({
    piece: base.piece,
    rotation: base.rotation,
    level: base.level,
    scale: profile?.scale ?? AVATAR_SCALE_DEFAULT,
    glitchLevel: profile?.glitchLevel ?? null,
  });
  const [country, setCountry] = useState<string | null>(profile?.country ?? null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [open, setOpen] = useState(false);
  // Once they've changed something, don't replace it when their profile loads.
  const [touched, setTouched] = useState(false);

  // Their profile loads after this does, so copy it in when it gets here.
  useEffect(() => {
    if (touched) return;
    const seed = resolveAvatar(profile, userId, false);
    setAvatar({
      piece: seed.piece,
      rotation: seed.rotation,
      level: seed.level,
      scale: profile?.scale ?? AVATAR_SCALE_DEFAULT,
      glitchLevel: profile?.glitchLevel ?? null,
    });
    setCountry(profile?.country ?? null);
  }, [profile, userId, touched]);

  const save = async (patch: Partial<Omit<PlayerProfile, 'userId'>>) => {
    setStatus('saving');
    try {
      await onSave(patch);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  };

  const onAvatarChange = (next: AvatarSelectionValue) => {
    setTouched(true);
    setAvatar(next);
    void save({
      piece: next.piece,
      rotation: next.rotation,
      level: next.level,
      scale: next.scale,
      glitchLevel: next.glitchLevel,
    });
  };

  const onCountryChange = (code: string | null) => {
    setTouched(true);
    setCountry(code);
    void save({ country: code });
  };

  // The preview shows the glitch colors even without Pro, with a lock on it.
  const headerAvatar = resolveAvatar(avatar, userId, isPro);
  const previewAvatar = resolveAvatar(avatar, userId, true);
  const showLock = !isPro && avatar.glitchLevel != null;

  return (
    <>
      <EditableAvatar avatar={headerAvatar} onEdit={() => setOpen(true)} />
      <StudioOverlay
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={identityCopy.avatarEditAria}
        previewTitle={identityCopy.previewTitle}
        preview={
          <span className="avatar-studio-preview">
            <BlockAvatar
              avatar={previewAvatar}
              size={96}
              framed
              label={identityCopy.previewAriaLabel}
            />
            {showLock && <span className="avatar-lock-badge">{identityCopy.proMarker}</span>}
          </span>
        }
        previewCaption={identityCopy.previewCaption}
        title={identityCopy.studioTitle}
        closeAria={identityCopy.closeAria}
        footer={
          <button type="button" className="btn-primary" onClick={() => setOpen(false)}>
            {identityCopy.doneButton}
          </button>
        }
        status={status}
      >
        <AvatarPicker value={avatar} isPro={isPro} onChange={onAvatarChange} />
        <CountryPicker country={country} onChange={onCountryChange} />
      </StudioOverlay>
    </>
  );
}
