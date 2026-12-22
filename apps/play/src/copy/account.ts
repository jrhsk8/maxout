/** Text for the top bar, menus, sign-in and sign-up. */

import { SIGN_IN_FAILED_RETRY } from './shared.js';

export const accountCopy = {
  // --- Section nav ---
  sectionsAriaLabel: 'sections',
  sectionDuels: 'Duels',
  sectionHistory: 'History',
  sectionLeaderboard: 'Leaderboard',
  sectionConsole: 'Console',

  // --- Puzzles tab row ---
  puzzleModesAriaLabel: 'puzzle modes',
  tabPlay: 'Play',
  tabDrill: 'Drill',
  tabReviewMisses: 'Review misses',

  // --- Identity chip ---
  rankedRatingTooltip:
    'Your ranked rating. Everyone starts at 1500, and it moves a lot in your first few games.',
  puzzleRatingTooltip:
    'Your puzzles rating. It goes up when you solve one with an A+ and down when you miss.',
  personalBestTooltip: 'Your best score, in solo or in a match.',
  pbLabel: 'PB',

  // --- The gear dropdown ---
  signedInFallback: 'Signed in',
  viewProfile: 'View profile',
  settings: 'Settings',
  pro: 'MAXOUT Pro',
  about: 'About',
  help: 'Help',
  // The footer's legal doors.
  privacy: 'Privacy',
  terms: 'Terms',
  discord: 'Discord',
  github: 'GitHub',
  signIn: 'Sign in',
  signOut: 'Sign out',

  signUpBarButton: 'Sign up',

  // --- Profile view loading state ---
  loadingProfile: 'Loading profile…',

  // --- Sign-in screen ---
  signInSectionLabel: 'sign in',
  headingSave: 'Save your progress',
  headingCreateAccount: 'Create an account',
  submitSave: 'Sign up',
  submitSignUp: 'Sign up',
  linkIntro: 'Sign in to keep your rating on every device. What you have now carries over.',
  linkNotice: "Check your email to confirm. You won't lose anything.",
  signUpNotice:
    'Your account is made. If you get an email asking you to confirm, do that first, then sign in.',
  authFailedFallback: "That didn't work",
  signInFailedFallback: 'Sign-in failed',
  emailLabel: 'Email',
  passwordLabel: 'Password',
  toggleToSignUp: 'Need an account? Sign up',
  toggleToSignIn: 'Have an account? Sign in',
  toggleToExistingAccount: 'Already have an account? Sign in',
  toggleToSaveProgress: 'New here? Save your progress',
  continueWithGoogle: 'Continue with Google',
  continueWithDiscord: 'Continue with Discord',
  continueAsGuest: 'Continue as guest',
  guestFailedFallback: "Couldn't start a guest account",
  anonymousSignInFailedFallback: "Couldn't start a guest account",

  // --- OAuth redirect-error banner ---
  identityAlreadyExists:
    'You already have an account here. Pick "Already have an account? Sign in" to use it.',
  redirectErrorFallback: SIGN_IN_FAILED_RETRY,

  // --- Sign-up page (/signup, /signin) ---
  signUpPageKicker: 'Sign up',
  signUpPageTitle: 'Create your account',
  signUpPageIntro: 'Everything you did on this device carries over.',
  alreadySignedIn: "You're already signed in.",

  usernameLabel: 'Username',
  usernameHint:
    "3 to 16 characters: letters, numbers, - or _. Everyone can see it, and you can't change it later.",
  usernamePlaceholder: 'e.g. stack-cannon',
  usernameFormatError: 'Use 3 to 16 characters: letters, numbers, - or _ only.',
  usernameBannedError: "You can't use that name.",
  usernameTakenError: (name: string) => `${name} is taken. Pick another.`,
  /** They're offline. */
  usernameNetworkError: "Couldn't reach the server. Check your connection and try again.",
  /** Usually means they haven't clicked the link in their email. */
  usernameSessionError:
    "You can't pick a username yet. Confirm your email or sign in again, then try once more.",
  usernameRateLimitedError: 'Too many tries. Wait a minute, then try again.',
  /** Never show the server's own words. */
  usernameUnknownError: "Couldn't save your username. Try again in a moment.",
  usernameClaimButton: 'Claim',

  // --- The blocking username step (UsernameGate) ---
  usernameGateHeading: 'Choose your username',
  usernameGateBlurb:
    "Pick a username before you play. You can't change it later, so make it one you like.",
  claimingUsername: 'Finishing sign-up…',

  // --- Password reset: the sign-in door and the /reset page ---
  forgotPassword: 'Forgot your password?',
  resetEmailFirst: 'Enter your email above, then try again.',
  resetSent: 'Check your email for a reset code.',
  resetSendFailed: "Couldn't send the email. Try again in a moment.",
  resetPageKicker: 'Password reset',
  resetPageTitle: 'Choose a new password',
  resetCodeIntro: 'Enter the reset code from your email.',
  resetCodeLabel: 'Reset code',
  resetSignedInIntro: "You're signed in, so you don't need a code. Set your new password below.",
  resetVerifySubmit: 'Continue',
  resetResend: 'Send a new code',
  resetResent: 'We sent you a new code.',
  newPasswordLabel: 'New password',
  resetSubmit: 'Set new password',
  resetDone: "Your password is changed and you're signed in.",
} as const;
