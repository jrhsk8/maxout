/** Text for the cards that say something needs an account. */

export interface WallPitch {
  heading: string;
  body: string;
}

export const signUpWallCopy = {
  kicker: 'Sign up',
  signUpButton: 'Sign up',
  signInButton: 'Have an account? Sign in',
} as const;

export const wallPitch = {
  history: {
    heading: 'History needs an account',
    body: 'Your games and puzzles are already being saved on this device. They carry over when you sign up.',
  },
  console: {
    heading: 'Console needs an account',
    body: 'Play solo and ranked on your real NES through a capture card.',
  },
  drill: {
    heading: 'Drill needs an account',
    body: 'Drill gives you one type of puzzle at a time, so you can practice the ones you miss.',
  },
  review: {
    heading: 'Review misses needs an account',
    body: 'This is where you retry the puzzles you got wrong.',
  },
  ranked: {
    heading: 'Ranked needs an account',
    body: 'Ranked games change your rating, so you need an account to keep it.',
  },
  profile: {
    heading: 'Your profile needs an account',
    body: 'Your ratings and bests are already being saved on this device. They carry over when you sign up.',
  },
} as const satisfies Record<string, WallPitch>;
