/** Lets admins give a player a badge, Pro or admin. */

import { useCallback, useEffect, useState } from 'react';

import type { DataAccess, PlayerGrants, PlayerTag } from '@trainer/data';

import { tagsCopy } from '../copy/tags.js';
import { useAdmin } from '../curation/index.js';
import { PLAYER_TAG_PRIORITY, PLAYER_TAG_VOCAB } from './PlayerBadge.js';

export type AdminTagDb = Pick<
  DataAccess,
  | 'isAdmin'
  | 'getPlayerTags'
  | 'grantTag'
  | 'revokeTag'
  | 'getPlayerGrants'
  | 'setComp'
  | 'setAdmin'
>;

export interface AdminTagControlsProps {
  db: AdminTagDb;
  userId: string;
  /** Called with the target's fresh badges after a successful grant/revoke. */
  onChange?: (tags: PlayerTag[]) => void;
}

export function AdminTagControls({ db, userId, onChange }: AdminTagControlsProps) {
  const admin = useAdmin(db);
  const [tags, setTags] = useState<PlayerTag[] | null>(null);
  const [grants, setGrants] = useState<PlayerGrants | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    let active = true;
    void db
      .getPlayerTags([userId])
      .then((map) => active && setTags(map.get(userId) ?? []))
      .catch(() => active && setTags([]));
    void db
      .getPlayerGrants(userId)
      .then((g) => active && setGrants(g))
      // If we can't read them, hide the buttons instead of guessing.
      .catch(() => active && setGrants(null));
    return () => {
      active = false;
    };
  }, [db, userId]);

  useEffect(() => {
    if (!admin) return;
    return load();
  }, [admin, load]);

  if (!admin || tags === null) return null;

  const toggle = async (tag: PlayerTag) => {
    const held = tags.includes(tag);
    setBusy(tag);
    try {
      if (held) await db.revokeTag(userId, tag);
      else await db.grantTag(userId, tag);
      const map = await db.getPlayerTags([userId]);
      const fresh = map.get(userId) ?? [];
      setTags(fresh);
      onChange?.(fresh);
    } finally {
      setBusy(null);
    }
  };

  const toggleRole = async (role: 'pro' | 'admin') => {
    if (!grants) return;
    setBusy(role);
    try {
      if (role === 'pro') await db.setComp(userId, !grants.isPro);
      else await db.setAdmin(userId, !grants.admin);
    } catch {
      // If it's refused, the reload below puts the button back.
    }
    try {
      setGrants(await db.getPlayerGrants(userId));
    } finally {
      setBusy(null);
    }
  };

  const adminBlocked = grants ? (grants.admin ? grants.ownerAdmin : !grants.adminEligible) : false;
  const adminBlockedReason = grants?.admin
    ? tagsCopy.roleOwnerLocked
    : tagsCopy.roleAdminNeedsEmail;

  return (
    <div className="admin-tag-controls" data-testid="admin-tag-controls">
      <span className="admin-tag-label">{tagsCopy.adminGrantBadgesLabel}</span>
      <div className="admin-tag-buttons">
        {PLAYER_TAG_PRIORITY.map((tag) => {
          const held = tags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              className={held ? 'cta-ghost cta-ghost-sm is-on' : 'cta-ghost cta-ghost-sm'}
              aria-pressed={held}
              disabled={busy !== null}
              onClick={() => void toggle(tag)}
            >
              {held ? '✓ ' : '+ '}
              {PLAYER_TAG_VOCAB[tag].label}
            </button>
          );
        })}
      </div>
      {grants ? (
        <>
          <span className="admin-tag-label">{tagsCopy.adminGrantRolesLabel}</span>
          <div className="admin-tag-buttons" data-testid="admin-role-controls">
            <button
              type="button"
              className={grants.isPro ? 'cta-ghost cta-ghost-sm is-on' : 'cta-ghost cta-ghost-sm'}
              aria-pressed={grants.isPro}
              disabled={busy !== null}
              onClick={() => void toggleRole('pro')}
            >
              {grants.isPro ? '✓ ' : '+ '}
              {tagsCopy.rolePro}
            </button>
            <button
              type="button"
              className={grants.admin ? 'cta-ghost cta-ghost-sm is-on' : 'cta-ghost cta-ghost-sm'}
              aria-pressed={grants.admin}
              disabled={busy !== null || adminBlocked}
              title={adminBlocked ? adminBlockedReason : undefined}
              onClick={() => void toggleRole('admin')}
            >
              {grants.admin ? '✓ ' : '+ '}
              {tagsCopy.roleAdmin}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
