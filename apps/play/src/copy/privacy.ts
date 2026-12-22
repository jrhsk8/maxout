/** Text for the Privacy page. */

export const privacyCopy = {
  kicker: 'Privacy',
  title: 'What we do with your data',
  leadPre: 'This is what the site saves and why. The rules for using the site are on the ',
  leadLink: 'Terms',
  leadPost: ' page.',
  sections: [
    {
      id: 'stored',
      title: 'What the site stores',
      paras: [
        'Your account: your username, and your email address or whatever Google or Discord shares when you sign in with them. Before you sign up, your games are saved under a guest account with a random id. They carry over when you make a real one.',
        "What you play: your games, puzzle attempts, ratings, replays and settings. Your username and replays are public. That's what other people see on leaderboards, profiles and when they watch a match.",
        "Crash reports: when the site breaks, it saves the error so the bug can be fixed. That doesn't get sold or shared either.",
      ],
    },
    {
      id: 'not-stored',
      title: "What the site doesn't do",
      paras: [
        "There are no ads or ad trackers, and your data doesn't get sold. Visits are counted with Cloudflare Web Analytics. It doesn't use cookies, and it doesn't know who you are or follow you to other sites.",
        "The only emails you get are to confirm your account or reset your password. There's no mailing list.",
      ],
    },
    {
      id: 'services',
      title: 'Who else is involved',
      paras: [
        'Accounts and games are stored with Supabase. Cloudflare hosts the site and counts visits. Resend sends the sign-up and password emails. Stripe takes the payments for MAXOUT Pro, and your card details go straight to them. This site never sees your card.',
      ],
    },
    {
      id: 'deletion',
      title: 'Deleting your data',
      paras: [
        'If you want your account and everything in it deleted, email contact@maxout.art or ask in the Discord, which is linked at the bottom of the page.',
      ],
    },
  ],
} as const;
