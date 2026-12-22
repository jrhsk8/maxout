/** Loads and changes your favorite games. */

import { useEffect, useState } from 'react';

import type { DataAccess, GameFavorite, NewFavorite } from '@trainer/data';
import { FavoritesFullError } from '@trainer/data';

import { favoritesCopy } from '../copy/favorites.js';

export type FavoritesDb = Pick<DataAccess, 'addFavorite' | 'removeFavorite' | 'getUserFavorites'>;

function targetKey(target: NewFavorite): string {
  return 'soloGameId' in target ? `solo:${target.soloGameId}` : `duel:${target.duelMatchId}`;
}

function rowKey(row: GameFavorite): string {
  return row.soloGameId ? `solo:${row.soloGameId}` : `duel:${row.duelMatchId}`;
}

export interface FavoritesState {
  isFavorited: (target: NewFavorite) => boolean;
  count: number;
  /** Why the last one wasn't added. */
  capNote: string | null;
  toggle: (target: NewFavorite) => void;
}

export function useFavorites(db: FavoritesDb | undefined, userId: string): FavoritesState {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [capNote, setCapNote] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;
    let active = true;
    void db
      .getUserFavorites(userId)
      .then((rows) => {
        if (!active) return;
        setIds(new Set(rows.map(rowKey)));
      })
      .catch(() => {
        // If this fails they see no favorites, but can still add some.
      });
    return () => {
      active = false;
    };
  }, [db, userId]);

  const toggle = (target: NewFavorite) => {
    if (!db) return;
    const key = targetKey(target);
    const wasFavorited = ids.has(key);
    setCapNote(null);
    setIds((prev) => {
      const next = new Set(prev);
      if (wasFavorited) next.delete(key);
      else next.add(key);
      return next;
    });
    const write = wasFavorited ? db.removeFavorite(userId, target) : db.addFavorite(userId, target);
    void write.catch((e: unknown) => {
      // It didn't save, so change it back.
      setIds((prev) => {
        const next = new Set(prev);
        if (wasFavorited) next.add(key);
        else next.delete(key);
        return next;
      });
      if (e instanceof FavoritesFullError) setCapNote(favoritesCopy.cappedMessage);
    });
  };

  return {
    isFavorited: (target) => ids.has(targetKey(target)),
    count: ids.size,
    capNote,
    toggle,
  };
}
