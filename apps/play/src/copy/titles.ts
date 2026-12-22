/** What the browser tab says. */

export const titleCopy = {
  /** Has to match the title in index.html. */
  base: 'Maxout: NES Stacking Trainer',
  page: (name: string) => `${name} · Maxout`,
  profile: 'Profile',
  match: 'Match',
  set: 'Set',
  challenge: 'Challenge',
  /** A shared solo game's replay. */
  game: 'Game',
} as const;
