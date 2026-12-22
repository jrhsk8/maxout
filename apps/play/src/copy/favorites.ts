/** Text for favorites. */

import { FREE_FAVORITES_CAP } from '@trainer/data';

export const favoritesCopy = {
  favoriteOnLabel: 'Unfavorite this game',
  favoriteOffLabel: 'Favorite this game',
  facetLegend: 'Favorites',
  facetLabel: 'Favorited',
  count: (n: number) => `${n} of ${FREE_FAVORITES_CAP}`,
  cappedMessage: `You already have ${FREE_FAVORITES_CAP} favorites. Unfavorite one to make room, or go Pro to have as many as you want.`,
} as const;
