/** Text for the Terms page. */

export const termsCopy = {
  kicker: 'Terms',
  title: 'The rules of the site',
  leadPre:
    "The short version: it's free, so play fair and don't be a jerk. What happens with your data is on the ",
  leadLink: 'Privacy',
  leadPost: ' page.',
  sections: [
    {
      id: 'accounts',
      title: 'Accounts',
      paras: [
        "Your username is public and you can't change it later. Offensive names get blocked or removed. When the beta ends, you keep your username, your ratings and your games.",
      ],
    },
    {
      id: 'fair-play',
      title: 'Fair play',
      paras: [
        "Play your own rated games. Don't use a bot or a script, and don't use a bug to gain rating. If you do, your rating can be reset or your account removed. If you find a bug, please report it.",
      ],
    },
    {
      id: 'pro',
      title: 'MAXOUT Pro',
      paras: [
        "Pro is a subscription, and Stripe handles the payments. You can cancel any time from the Pro page. If you cancel, you won't be charged again, and you keep Pro until the time you paid for runs out.",
      ],
    },
    {
      id: 'the-fine-print',
      title: 'The fine print',
      paras: [
        "This is a fan project. It isn't affiliated with Nintendo or The Tetris Company. The site is provided as is, with no warranty. These terms can change, and if anything important does, it'll be announced on the site. If you have a question about any of this, email contact@maxout.art.",
      ],
    },
  ],
} as const;
