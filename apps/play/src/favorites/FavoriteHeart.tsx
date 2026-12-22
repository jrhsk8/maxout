/** The heart that marks a game as a favorite. */

import { favoritesCopy } from '../copy/favorites.js';

export interface FavoriteHeartProps {
  favorited: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export function FavoriteHeart({ favorited, onToggle, disabled }: FavoriteHeartProps) {
  return (
    <button
      type="button"
      className={`favorite-heart${favorited ? ' is-favorited' : ''}`}
      aria-pressed={favorited}
      aria-label={favorited ? favoritesCopy.favoriteOnLabel : favoritesCopy.favoriteOffLabel}
      data-testid="favorite-heart"
      disabled={disabled}
      onClick={onToggle}
    >
      {favorited ? '♥' : '♡'}
    </button>
  );
}
