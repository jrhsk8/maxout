/** The window the avatar and calling card editors open in. */

import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

import { identityCopy } from '../copy/identity.js';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface StudioOverlayProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  /** Extra class appended to `avatar-studio` for a per-studio variant. */
  studioClassName?: string;
  previewTitle: string;
  preview: ReactNode;
  previewCaption: string;
  title: string;
  closeAria: string;
  /** The editor's own controls, between the head and the footer. */
  children: ReactNode;
  footer: ReactNode;
  status: SaveStatus;
}

export function StudioOverlay({
  open,
  onClose,
  ariaLabel,
  studioClassName,
  previewTitle,
  preview,
  previewCaption,
  title,
  closeAria,
  children,
  footer,
  status,
}: StudioOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return createPortal(
    <div
      className={open ? 'avatar-studio-scrim is-open' : 'avatar-studio-scrim'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div className={studioClassName ? `avatar-studio ${studioClassName}` : 'avatar-studio'}>
        <div className="avatar-studio-side">
          <span className="avatar-studio-title">{previewTitle}</span>
          {preview}
          <span className="avatar-studio-caption">{previewCaption}</span>
        </div>
        <div className="avatar-studio-main">
          <div className="avatar-studio-head">
            <h3>{title}</h3>
            <button
              type="button"
              className="avatar-studio-close"
              aria-label={closeAria}
              onClick={onClose}
            >
              ×
            </button>
          </div>
          {children}
          <div className="avatar-studio-foot">
            {footer}
            {status === 'saving' ? (
              <span className="identity-save faint">{identityCopy.savingStatus}</span>
            ) : null}
            {status === 'saved' ? (
              <span className="identity-save note-good">{identityCopy.savedStatus}</span>
            ) : null}
            {status === 'error' ? (
              <span className="identity-save note-warn">{identityCopy.saveError}</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
