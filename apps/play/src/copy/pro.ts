/** Text for MAXOUT Pro. */

function proDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const proCopy = {
  // --- The /pro page ---
  pageKicker: 'Membership',
  pageTitle: 'MAXOUT Pro',
  lead: 'Pro keeps every game you play and gives you the full coaching report on them.',
  pitchIntro:
    'For free, you can step through any game, see the top 5 moves for each piece, and find out the biggest thing to work on. Pro shows you the rest.',
  perkReportTitle: 'The full coaching report',
  perkReportBody:
    'All of your mistakes in a game, sorted by habit, with your board next to the better one. It also tells you which ones were bad decisions and which were misdrops.',
  perkTrendsTitle: 'Trends across your games',
  perkTrendsBody:
    "Pick a bunch of games and see what you've fixed, what you keep doing, and whether your tapping is getting faster.",
  perkLibraryTitle: 'All of your replays',
  perkLibraryBody:
    'Free accounts keep replays for 30 days. Pro keeps all of them, so you can go back and analyze any game.',
  perkFlairTitle: 'The Pro badge',
  perkFlairBody:
    'You get a Pro badge next to your name, and you can use the glitch level colors on your avatar.',
  freeReassurance:
    'Solo, Ranked, Puzzles and all the practice modes are free, and so is analyzing your games. You never have to pay to play.',
  monthlyButton: 'Go Pro: $5 a month',
  annualButton: 'Go Pro: $50 a year',
  annualNote: 'The yearly price saves you two months.',
  openingCheckout: 'Opening checkout…',
  checkoutError: "Checkout didn't open. Try again.",

  // --- Membership status (a Pro member's /pro page) ---
  statusHave: 'You have Pro.',
  statusComped: 'It was given to you by the site.',
  statusRenews: (iso: string) => `Renews ${proDate(iso)}.`,
  statusCancels: (iso: string) => `Ends ${proDate(iso)}.`,
  statusPastDue: "Your last payment didn't go through. You can update your card below.",
  manageButton: 'Manage membership',
  openingPortal: 'Opening…',
  portalError: "The billing page didn't open. Try again.",

  // --- Checkout return banners ---
  checkoutSuccess: 'Your payment went through. Pro turns on in a few seconds.',
  checkoutCanceled: "You closed the checkout. You weren't charged.",

  // --- The account requirement (an anonymous session on /pro) ---
  linkFirstHeading: 'Pro needs an account',
  linkFirstBody:
    "Pro goes on your account, so you don't lose it if you switch browsers. Sign up first, then come back.",
  signUpButton: 'Sign up',

  coachGateButton: 'Full report: Pro',
  coachGateHeading: 'The full report is Pro',
  coachGateBody:
    'The biggest thing to fix is free on every game. Pro shows you all of your mistakes, sorted by habit, with your board next to the better one.',

  trendsGateHeading: 'Trends are Pro',
  trendsGateBody:
    "Trends look at the games you picked together, so you can see what you've fixed and what you keep doing.",
  seeProButton: 'See MAXOUT Pro',

  // --- The History retention note (free players only) ---
  retentionNote:
    'Free accounts keep replays for 30 days, plus your PBs and favorites. Pro keeps all of them.',
} as const;
