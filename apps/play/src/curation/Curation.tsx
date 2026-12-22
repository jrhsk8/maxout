/** Lets admins flag a boring puzzle or turn it off while they play. */

import { useEffect, useState } from 'react';

import type { DataAccess } from '@trainer/data';

import { curationCopy } from '../copy/curation.js';
import { useAdmin } from './useAdmin.js';

export type CurationDb = Pick<
  DataAccess,
  'isAdmin' | 'flagPuzzle' | 'cullPuzzle' | 'setPuzzleActive'
>;

export interface CurationProps {
  db: CurationDb;
  userId: string;
  puzzleId: string;
  admin?: boolean;
}

export function Curation({ db, userId, puzzleId, admin: adminProp }: CurationProps) {
  const admin = useAdmin(db, adminProp);
  const [flagging, setFlagging] = useState(false);
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [culled, setCulled] = useState(false);

  useEffect(() => {
    setFlagging(false);
    setComment('');
    setStatus(null);
    setCulled(false);
  }, [db, userId, puzzleId]);

  if (!admin) return null;

  const submitFlag = async () => {
    const text = comment.trim();
    if (!text) return;
    try {
      await db.flagPuzzle({ puzzleId, userId, comment: text });
      setStatus(curationCopy.flaggedNotice);
      setFlagging(false);
      setComment('');
    } catch {
      setStatus(curationCopy.flagFailedNotice);
    }
  };

  const cull = async () => {
    try {
      await db.cullPuzzle({ puzzleId, userId, reason: comment.trim() || undefined });
      setCulled(true);
      setStatus(null);
    } catch {
      setStatus(curationCopy.cullFailedNotice);
    }
  };

  const undoCull = async () => {
    try {
      await db.setPuzzleActive(puzzleId, true);
      setCulled(false);
      setStatus(curationCopy.restoredNotice);
    } catch {
      setStatus(curationCopy.undoFailedNotice);
    }
  };

  return (
    <section className="curation" aria-label="admin">
      <p className="curation-label">{curationCopy.adminLabel}</p>
      {culled ? (
        <div className="curation-toast" role="status">
          <span>{curationCopy.culledNotice}</span>
          <button type="button" onClick={() => void undoCull()}>
            {curationCopy.undoButton}
          </button>
        </div>
      ) : flagging ? (
        <div className="curation-flag">
          <label>
            {curationCopy.flagPrompt}
            <input
              type="text"
              aria-label="flag comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <div className="curation-actions">
            <button type="button" onClick={() => void submitFlag()} disabled={!comment.trim()}>
              {curationCopy.saveFlagButton}
            </button>
            <button type="button" onClick={() => setFlagging(false)}>
              {curationCopy.cancelButton}
            </button>
          </div>
        </div>
      ) : (
        <div className="curation-actions">
          <button type="button" onClick={() => setFlagging(true)}>
            {curationCopy.flagButton}
          </button>
          <button type="button" className="btn-danger" onClick={() => void cull()}>
            {curationCopy.cullButton}
          </button>
        </div>
      )}
      {status ? <p className="curation-status">{status}</p> : null}
    </section>
  );
}
