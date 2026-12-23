/** Text for the About page. */

import { MODE_WORDS, SOURCE_URL, WORDMARK } from './shared.js';

export const aboutCopy = {
  title: `About ${WORDMARK}`,
  leadPre: 'For the exact rules, see the ',
  leadLink: 'Help page',
  leadPost: '.',

  sections: [
    {
      id: 'what',
      title: 'What this is',
      paras: [
        {
          pre: '',
          term: WORDMARK,
          post: ' is a site for getting better at NES Tetris. You play a copy of the game that runs frame for frame like the original, with the same timing, DAS, randomizer and scoring. You can play alone, play against other people, or work through puzzles, then go back over your games and see where they went wrong.',
        },
      ],
    },
    {
      id: 'puzzles',
      title: MODE_WORDS.puzzles,
      paras: [
        {
          pre: "A puzzle gives you a real board, the piece you have, and the next one. You place both, and your answer is scored out of 100 against every other way you could have placed them. 97 or higher is an A+, and that counts as solved. There's no timer, because puzzles are about ",
          term: 'where the pieces go',
          post: ". How fast you can tap doesn't matter.",
        },
        'Play is the rated tab. Drill lets you practice the types you pick without changing your rating, and Review misses brings back the ones you got wrong.',
      ],
    },
    {
      id: 'solo',
      title: MODE_WORDS.solo,
      paras: [
        "Full games from any start level, with your best score saved for each one. There are practice modes too, like Transition and Drought. Every game has a seed, and if you enter it in TetrisGym you'll get the same pieces on a real console.",
      ],
    },
    {
      id: 'ranked',
      title: MODE_WORDS.ranked,
      paras: [
        {
          pre: 'You and your opponent each play a full game with the same pieces, and the ',
          term: 'higher score wins',
          post: '. Every game counts toward your rating. You need an account and a username.',
        },
        "If nobody close to your rating is around, you'll get a bot after about 15 seconds. Bots are always marked BOT, and a game against one counts the same as a game against a person. You can turn them off when you queue.",
        'The Friend tab gives you a link to send someone, and the Bot tab lets you pick any bot. Neither changes your rating or needs an account.',
      ],
    },
    {
      id: 'watch',
      title: 'Watch',
      paras: [
        "The Watch tab in Duels shows matches as they're played. If nobody's playing, it shows two bots.",
      ],
    },
    {
      id: 'analysis',
      title: 'Analysis',
      paras: [
        'You can go through any finished game piece by piece and see what the engine would have done. It shows which placements cost you the most and why, and you can play the same seed again in Solo. The engine runs on your own device. To open a game, go to History and press Analyze.',
      ],
    },
    {
      id: 'history',
      title: 'History',
      paras: [
        "Every puzzle, solo game and ranked match you've played is here, including games from your console. You can analyze a game, replay a match, send someone the replay, or retry a puzzle you missed.",
      ],
    },
    {
      id: 'profiles',
      title: 'Profiles and usernames',
      paras: [
        "Your profile shows your ratings, your bests, how you play and your recent games, and anyone can look at it. You pick a username when you sign up. You can't change it later, so pick one you like.",
      ],
    },
    {
      id: 'console',
      title: 'Playing on a real console',
      paras: [
        'If you have a capture card, you can play on your real NES. Solo follows your game as you play it. For Ranked, you enter the match seed in TetrisGym so you and your opponent get the same pieces. You set it up on the Console page, in the gear menu. It only works on a computer.',
      ],
    },
    {
      id: 'ratings',
      title: 'Ratings',
      paras: [
        'You have two ratings, one for puzzles and one for Ranked. Both move a lot at first and settle down as you play more. The Help page explains how they work.',
      ],
    },
    {
      id: 'accounts',
      title: 'Accounts',
      paras: [
        "You can play Solo and puzzles, play a friend or a bot, and watch matches without signing up. You need an account for Ranked, Drill, Review misses and History. If you sign up later, everything you've done on this device comes with you.",
      ],
    },
    {
      id: 'community',
      title: 'Community',
      paras: [
        {
          pre: `${WORDMARK} has a Discord. It's the place to report bugs, suggest things, find people to play, or talk about Tetris. `,
          link: 'Join the Discord',
          post: ' and say hi.',
        },
        {
          pre: 'The site is open source. You can look through the code or help out ',
          link: 'on GitHub',
          href: SOURCE_URL,
          post: '.',
        },
      ],
    },
    {
      id: 'beta',
      title: 'Beta',
      paras: [
        "The site is still in beta, so some things will change. You'll keep your ratings, games and username when it ends.",
      ],
    },
  ],
} as const;
