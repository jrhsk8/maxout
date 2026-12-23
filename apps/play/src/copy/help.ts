/** Text for the Help page. */

import { MODE_WORDS } from './shared.js';

export const helpCopy = {
  kicker: 'Help',
  title: 'Help',
  leadPre: 'How everything works, in detail. If you want to know what the site is, start with the ',
  leadLink: 'About page',
  leadPost: '.',

  sections: [
    {
      id: 'controls',
      title: 'Controls',
      paras: [
        'In puzzles, the arrow keys move the piece and Z and X rotate it. If you move into an overhang, the piece tucks under it. If a rotation only fits lower down, the piece drops to where it fits. Down is soft drop, and holding it takes the piece all the way down. Enter locks it in.',
        {
          pre: 'Solo and Ranked play like the real console. On a phone you get buttons on the screen. You can change any key or controller button in ',
          term: 'Settings',
          post: ', in the gear menu.',
        },
      ],
    },
    {
      id: 'grading',
      title: 'How puzzles are graded',
      paras: [
        "You place the first piece knowing what's next, then place the second one without seeing what comes after it. The answers hold up at every tap speed from 10hz up, so you never lose points for being slow.",
        {
          pre: 'The answers on the list are scored from 1 to 100. ',
          term: '97 or higher is an A+ and counts as solved',
          post: ", so you won't be marked wrong for a board that's just about as good. \"Too low to rank\" means your answer didn't make the list.",
        },
        "The puzzles come from an engine called StackRabbit. A second engine, BetaTetris, checks each one, and we throw out the puzzles they don't agree on.",
        "An A+ raises your rating and anything lower drops it. A new puzzle counts for less, because we don't know how hard it is yet. An old puzzle can count for you again if you haven't seen it in a while, but one person answering it over and over barely changes how hard we think it is.",
      ],
    },
    {
      id: 'ratings',
      title: 'How the ratings work',
      paras: [
        {
          pre: 'Ranked uses Glicko-2. ',
          term: 'Everyone starts at 1500',
          post: ', and your first games move you a lot while it works out how good you are. The goal is for your rating here to line up with your V7 Elo, so we may adjust the system to keep the two close.',
        },
      ],
    },
    {
      id: 'ranked',
      title: 'Ranked rules',
      paras: [
        {
          pre: 'You need an account. You can play in the browser or on your console, one game at a time, against people or bots. ',
          term: 'The bots miss taps and misdrop like people do. ',
          post: "We're still working on them, so tell us if one feels off.",
        },
        'Ranked uses the level 39 super killscreen. If you play on console, your cartridge needs it too. If yours stays at normal speed at 39, only your points through level 38 count.',
        {
          pre: 'If you leave after the game starts, ',
          term: 'it counts as a loss',
          post: " and your opponent gets the win. That includes closing the tab and losing your connection. Leaving before it starts doesn't count. If you both leave, nobody's rating changes.",
        },
        'If you allow bots, you\'ll get the first person available, or a bot after about 15 seconds. Pick "Humans only" if you\'d rather wait. Challenge links are never rated, never give you a bot, and work for people without an account. The Bot tab lets you pick any bot for an unrated match.',
      ],
    },
    {
      id: 'pal',
      title: 'PAL',
      paras: [
        'PAL is the version of NES Tetris sold in Europe and other places where TVs ran at 50 frames a second instead of 60. Pieces fall at different speeds, and DAS charges and repeats faster.',
        "It reaches full speed at level 19, where the piece falls a row every frame. High-level PAL play is about surviving 19, which is why PAL and NTSC scores can't be compared.",
        "To play it, pick PAL as the game type in Solo. Your PAL best is kept separate from your NTSC one. The engine only knows NTSC, so you can replay a PAL game but it won't be graded.",
      ],
    },
    {
      id: 'types',
      title: 'Puzzle types',
      paras: [
        {
          pre: "Every puzzle is tagged with what it's about, like a tuck or a burn. ",
          term: 'Hover over a tag to see what it means.',
          post: ` The Drill tab in ${MODE_WORDS.puzzles} lists them all, and you can practice any mix without changing your rating.`,
        },
      ],
    },
    {
      id: 'console',
      title: 'Console setup',
      paras: [
        {
          pre: 'You need a capture card and a computer. Open the ',
          term: 'Console page',
          post: ' from the gear menu, connect your capture card, start a new game, and click an empty part of the board. The page tells you when everything is reading correctly, and then you can play Solo or Ranked from your console. Ranked also needs TetrisGym, because you have to enter the match seed.',
        },
      ],
    },
    {
      id: 'privacy',
      title: 'Accounts and privacy',
      paras: [
        'If you play without an account, your games, puzzles, ratings and settings are saved under a random id. Signing up keeps all of it and lets you use it on other devices. We only have your email if you give it to us. Your username, ratings and match history are public.',
        "There are no ads, and we don't sell your data. We count visits with Cloudflare, which doesn't use cookies or follow you to other sites. The Privacy page has the full list.",
      ],
    },
    {
      id: 'beta',
      title: 'Beta',
      paras: [
        "The site is still in beta. You'll keep your ratings, games and username when it ends. If something's broken, tell us on Discord or email contact@maxout.art.",
        {
          pre: "If your question isn't answered here, ",
          link: 'ask on Discord',
          post: '.',
        },
      ],
    },
  ],
} as const;
