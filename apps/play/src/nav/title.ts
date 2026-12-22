/** Works out what the browser tab says. */

import type { View } from '../auth/index.js';
import { accountCopy } from '../copy/account.js';
import { notFoundCopy } from '../copy/nav.js';
import { playCopy } from '../copy/play.js';
import { MODE_WORDS } from '../copy/shared.js';
import { titleCopy } from '../copy/titles.js';
import type { Route } from './route.js';

const VIEW_NAMES: Record<Exclude<View, 'home'>, string> = {
  solo: MODE_WORDS.solo,
  duels: accountCopy.sectionDuels,
  puzzles: MODE_WORDS.puzzles,
  history: accountCopy.sectionHistory,
  leaderboard: accountCopy.sectionLeaderboard,
  controls: accountCopy.settings,
  profile: titleCopy.profile,
  about: accountCopy.about,
  help: accountCopy.help,
  console: accountCopy.sectionConsole,
  pro: accountCopy.pro,
  reset: accountCopy.resetPageKicker,
  privacy: accountCopy.privacy,
  terms: accountCopy.terms,
  signup: accountCopy.signUpPageKicker,
};

export function routeTitle(route: Route): string {
  switch (route.kind) {
    case 'place':
      if (route.view === 'home') return titleCopy.base;
      if (route.view === 'signup' && route.authMode === 'signin')
        return titleCopy.page(accountCopy.signIn);
      return titleCopy.page(VIEW_NAMES[route.view]);
    case 'notFound':
      return titleCopy.page(notFoundCopy.kicker);
    case 'puzzle':
      return titleCopy.page(playCopy.puzzleNumber(route.number));
    case 'match':
      return titleCopy.page(titleCopy.match);
    case 'set':
      return titleCopy.page(titleCopy.set);
    case 'game':
      return titleCopy.page(titleCopy.game);
    case 'challenge':
      return titleCopy.page(titleCopy.challenge);
    case 'player':
    case 'playerHistory':
      return titleCopy.page(route.username);
    case 'bot':
    case 'botRanked':
      return titleCopy.page(route.key);
    case 'devGame':
      return titleCopy.base;
  }
}
