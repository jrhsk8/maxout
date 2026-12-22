/** Text for Duels. The code says duels, and players see Ranked for the rated side. */

import type { DuelOutcome } from '@trainer/data';

import { BINDABLE_CONTROLS_HINT, DEFAULT_CAPTURE_DEVICE } from './shared.js';

export const OUTCOME_LABEL: Record<DuelOutcome, string> = {
  win: 'Win',
  loss: 'Loss',
  draw: 'Draw',
  pending: 'Pending',
  void: 'Void',
  abandoned: 'Abandoned',
};

export const duelCopy = {
  leaveMatchConfirm: 'Leave the match? Leaving during a match counts as a loss.',
  /** Shows when you point at a Void badge. */
  voidTitle: "This match doesn't have a confirmed result",
  botChip: 'Bot',
  casualChip: 'Casual',
  bo3Chip: 'Bo3',

  // --- Generic ---
  loading: 'Loading…',
  back: 'Back',

  // --- Console feed panel ---
  feedKicker: 'Console feed',
  noSignal: 'NO SIGNAL',
  disconnected: 'DISCONNECTED',
  needsCalibration: 'Not calibrated yet',
  calibrationNotePrefix:
    'The site needs to be able to read the score and lines off your console first. Set that up on the ',
  calibrationNoteSuffix: ' page: start a new game, then click the board.',
  consoleConnected: 'Console connected',
  noConsoleDetected: 'No console detected',
  videoDeviceLabel: 'Ranked video device',
  defaultCameraOption: DEFAULT_CAPTURE_DEVICE,
  deviceFallback: (id: string) => `Device ${id.slice(0, 6)}`,
  connectConsole: 'Connect console',
  videoErrorPrefix: 'video: ',
  playingInApp: 'Playing on the in-app board.',
  noCaptureNeeded: 'No capture device needed.',
  keyboardReady: 'Keyboard & controller ready',

  sectionsLabel: 'duel sections',
  tabPlay: 'Play',
  tabFriendly: 'Friendly',
  tabWatch: 'Watch',
  loadingMatch: 'Loading match…',
  liveMatchesTitle: 'Live matches',

  // --- Reveal overlay ---
  revealWin: 'YOU WIN!',
  revealLoss: 'YOU LOSE',
  revealDraw: 'DRAW',

  youTakeSet: (myWins: number, oppWins: number) => `You take the set ${myWins} - ${oppWins}`,
  opponentTakesSet: (username: string | null | undefined, oppWins: number, myWins: number) =>
    `${username ?? 'Opponent'} takes the set ${oppWins} - ${myWins}`,
  youWin: 'You win',
  opponentWins: (username: string | null | undefined) => `${username ?? 'Opponent'} wins`,
  voidOpponentUnverified: "This match doesn't count. Your opponent's result couldn't be verified.",
  voidOpponentLeft: "This match doesn't count. Your opponent left.",
  ratingLinePrefix: 'Ranked rating ',
  ratingArrow: ' → ',
  placementTooltip:
    "Your rating moves in big steps for your first few games while it figures out how good you are. It's normal for it to bounce around.",
  placementBadge: (capped: boolean) => `Placement${capped ? ' · max move' : ''}`,
  cappedTooltip: 'This is the most your rating can move in one game.',
  maxMoveBadge: 'Max move',
  unrecordedNotice: "Your result couldn't be saved, so this game isn't recorded or rated.",
  scoreCappedNote:
    "Your console didn't speed up at level 39, so only your points through level 38 counted. Ranked uses the Level 39 Super Killscreen, so turn it on in your cartridge.",
  ratingPendingNotice: 'Confirming the result before your rating moves…',
  ratingUnavailable: 'Rating unavailable',
  rematchButton: (username: string | null | undefined) => `Rematch ${username ?? 'opponent'}`,
  rematchOfferNote: (username: string | null | undefined) =>
    `${username ?? 'Your opponent'} wants a rematch.`,
  rematchWaitingTitle: 'Rematch',
  rematchWaitingBody: (username: string | null | undefined) =>
    `Waiting for ${username ?? 'your opponent'} to join. The countdown starts when you're both in.`,
  backToQueue: 'Back to queue',

  // --- Recovery notices (duel-recovery.ts) ---
  recoveredNotice: (rated: 'ranked' | 'casual', username: string) =>
    `Your last ${rated} match vs ${username} finished, but the result didn't save at the time. It's saved now, but it won't change your rating.`,
  lossRecordedNotice: (username: string) =>
    `Your last ranked match vs ${username} was cut off, so it counts as a loss.`,
  abandonedNotice: (rated: 'ranked' | 'casual', username: string) =>
    `Your last ${rated} match vs ${username} was cut off. It's marked as abandoned and your rating didn't change.`,

  // --- Session notices (duel-session.ts) ---
  handshakeDropped: "Your opponent dropped before the match started, so you're back in the queue.",
  neverArrived: "Your opponent never showed up, so you're back in the queue.",
  bankedGameGone: "The bot's game is gone, so this match can't pick up where it left off.",

  guestTitle: 'What you can do without an account',
  guestFriendlyTitle: 'Play a friend',
  guestFriendlyBody:
    "You both get the same pieces and the higher score wins. It's not rated. Send them the link, and the match starts when they open it.",
  guestFriendlyButton: 'Set up a match',
  guestWatchTitle: 'Watch a match',
  guestWatchBody: 'Watch both boards live.',
  guestWatchButton: 'See live matches',

  // --- Duel play: queue form ---
  findMatchTitle: 'Find a match',
  infoBannerPrefix: 'You both get the same pieces, with the Level 39 Super Killscreen on. The ',
  infoBannerStrong: 'higher score wins.',
  infoBannerSuffix: ' Every ranked game changes your rating.',
  startLevelLabel: 'Start level',
  levelOption: (level: number) => `Level ${level}`,
  levelLockedOption: (level: number, fromRating: number) =>
    `Level ${level} (closed at ${fromRating}+)`,
  levelLockNote:
    "After 10 ranked games you can't start low anymore once your rating is high enough. Levels 0 and 3 close at 800, and 6 and 9 close at 1200.",
  playOnLabel: 'Play on',
  inBrowserTitle: 'In browser',
  inBrowserDesc: 'Keyboard / controller',
  fromConsoleTitle: 'From console',
  fromConsoleDesc: 'Set it up on the Console page first, then come back',
  fromConsoleReadyDesc: 'Your console is connected and ready',
  gameTypeLabel: 'Game type',
  ntscGameTitle: 'Standard',
  ntscGameDesc: 'NTSC rules at 60 frames a second',
  palGameTitle: 'PAL',
  palGameDesc: 'Different gravity, different DAS, 50 frames a second',
  palChallengeOnlyHint: 'You can only play PAL against a friend. Ranked is NTSC.',
  palNoConsoleHint: "You can't play PAL from a console yet, only in the browser.",
  formatLabel: 'Format',
  singleGameTitle: 'Single game',
  singleGameDesc: 'One game decides it',
  bestOf3Title: 'Best of 3',
  bestOf3Desc: 'First to 2 wins takes the set',
  bestOf5Title: 'Best of 5',
  bestOf5Desc: 'First to 3 wins takes the set',
  bestOf7Title: 'Best of 7',
  bestOf7Desc: 'First to 4 wins takes the set',
  opponentsLabel: 'Opponents',
  humansAndBotsTitle: 'Humans and bots',
  humansAndBotsDesc: 'You get a bot if nobody else is around',
  humansOnlyTitle: 'Humans only',
  humansOnlyDesc: 'You might have to wait a while',
  findMatchButton: 'Find match',
  challengeFriendButton: 'Challenge a friend',
  // --- The Friendly tab: its own form beside Play and Watch ---
  friendlyTitle: 'Challenge a friend',
  friendlyBanner:
    "You both get the same pieces and the higher score wins. It's not rated, and your friend doesn't need an account. Send them the link, and the match starts when they open it.",
  capLabel: 'Level cap',
  capNoneTitle: 'No cap',
  capNoneDesc: 'The full game, through the Level 39 Super Killscreen',
  capNoneDescPal: 'The full game, no early ending',
  cap39Title: '39 cap',
  cap39Desc: 'The game ends when a player reaches level 39',
  cap29Title: '29 cap',
  cap29Desc: 'The game ends when a player reaches level 29',
  rankedGateHint: 'You need an account and a username to play ranked.',
  resumeBannerPrefix: "You're still in a match vs ",
  resumeBannerMid: ' (bot) at level ',
  resumeBannerSuffix: '. Your console kept playing.',
  resumeMatchButton: 'Resume match',
  abandonItButton: 'Abandon it',
  connectConsoleFirst: 'Connect the console first',
  dismissButton: 'Dismiss',

  // --- Duel play: error / queued / starting ---
  rankedErrorPrefix: 'Ranked error: ',
  challengeAFriendTitle: 'Challenge a friend',
  findingAMatchTitle: 'Finding a match',
  sendChallengeLink: 'Send this link to your opponent. The match starts when they open it:',
  copyButton: 'Copy',
  waitingForOpponentPrefix: 'Waiting for an opponent at level ',
  queueSizeSuffix: (queueSize: number) => `(${queueSize} in queue)`,
  firstAloneWithBots: "(nobody else is here yet, so you'll get a bot soon)",
  firstAloneNoBots: '(nobody else is here yet)',
  cancelChallengeButton: 'Cancel challenge',
  leaveQueueButton: 'Leave queue',
  matchedVs: (username: string | null | undefined) => `Matched vs ${username ?? 'opponent'}`,
  opponentRatingLabel: 'Opponent rating ',
  versus: 'VS',
  theyPlayFromConsole: 'They play from a console',
  goText: 'GO!',
  pressStartOnGo: 'Press START on GO',
  seedEntryPrefix: 'On your console: TetrisGym → ',
  seedEntryMid: ' mode → enter',
  seedEntryLevelPrefix: '→ level ',
  seedEntryLevelSuffix: ' → wait on the start screen.',
  seedEntryReadyButton: "I'm ready at the start screen",
  readyButton: 'Ready',
  countdownHint: "The countdown starts when you're both ready.",
  readyWaitingConsole: "You're ready. Waiting for them to enter the seed on their console…",
  readyWaitingOpponent: "You're ready. Waiting for your opponent…",
  leaveButton: 'Leave',

  // --- Duel play: intermission (best-of-N sets) ---
  setKicker: (rated: boolean, games: number) =>
    `${rated ? 'Ranked' : 'Friendly'} · best of ${games}`,
  youTakeGame: 'You take game',
  opponentTakesGame: (username: string | null | undefined) =>
    `${username ?? 'Opponent'} takes game`,
  ratingSuffixPerGame: ' (each game changes your rating)',
  firstToWinsPrefix: 'First to ',
  firstToWinsSuffix:
    " wins takes the set. The next game has new pieces, and the countdown starts when you're both ready.",
  readyForGame: (n: number) => `Ready for game ${n}`,
  nextGameHint: "The next game starts when you're both ready.",
  leaveEndsSetTitle: 'If you leave, the set ends with the score it has now.',
  leaveEndsSetButton: 'Leave (ends the set)',

  // --- Duel play: live match ---
  statuslineSeedLabel: 'Seed ',
  statuslineLevelLabel: ' · level ',
  casualSuffix: ' · casual',
  palSuffix: ' · PAL',
  casualNoRatingNote: "This match isn't rated.",
  vsLabel: 'vs ',
  vsWord: 'vs',
  botSuffix: ' · bot',
  consoleSuffix: ' · console',
  opponentFallbackLower: 'opponent',
  gameDoneOpponentPlaying: "You're done. Your opponent is still playing…",
  skipToResult: 'Skip to result',
  waitingConsoleFreshGame: 'Waiting for you to start a new game on your console…',
  myGameEndedTitle:
    'If the site missed that you topped out, this ends your game with the score you have now.',
  myGameEndedButton: 'My game ended',
  yourOpponentFallback: 'Your opponent',
  resumeWindowMid: ' disconnected. You win that game, and they have ',
  resumeWindowClose: " to come back. If they don't, the set ends with the score it has now (",
  resumeWindowEnd: ').',
  endsSetNowTitle: 'This ends the set with the score it has now.',
  backgroundNoticePrefix: 'This tab was in the background for ',
  backgroundMinutes: (n: number) => `${n} minutes`,
  backgroundSeconds: (n: number) => `${n} seconds`,
  backgroundNoticeSuffix:
    ', and the match kept going. If you leave the tab, pieces keep falling, the same as walking away from a console.',
  gotItButton: 'Got it',
  inputNoteCapture: 'Your board is read live from your capture card',
  inputNoteClone: BINDABLE_CONTROLS_HINT,

  // --- Game panel ---
  doneSuffix: ' · DONE',

  // --- Replay theater ---
  missingLog: "There's no replay for this match.",
  nameWithBot: (name: string) => `${name} (bot)`,
  unknownUsername: '(unknown)',
  youSuffix: ' (you)',
  restartButton: 'Restart',
  backToHistoryButton: 'Back to history',

  // --- Set replay theater ---
  loadingSet: 'Loading set…',
  setGameOfM: (n: number, m: number) => `Game ${n} of ${m}`,
  previousGameButton: 'Previous game',
  nextGameButton: 'Next game',
  gameFinishedNote: 'Game finished.',
  setGameMissingLog: "There's no replay for this game, but it still counts in the set.",
  emptySet: "There aren't any games to replay in this set.",

  // --- Spectate ---
  featureMatchTag: 'Feature match',
  playersHeader: 'Players (click one to follow)',
  lvHeader: 'Level',
  lookingForLiveMatches: 'Looking for live matches…',
  lookingForAMatch: 'Looking for a match to show…',
  cannotWatch: (detail: string | null) => `Something went wrong: ${detail ?? ''}`,
  watchingPrefix: 'Watching ',
  seedLabel: ' · seed ',
  levelLabel: ' · level ',
  syncingNotice: 'Catching up to the live game…',
  waitingNextGame: (username: string) => `Waiting for ${username}'s next game…`,
  returnToMenu: 'Return to menu',
  phantomQueueingNotice: 'Waiting for an opponent at level 18…',
  spectateWinLine: (username: string) => `${username} wins the game`,

  // --- Words rendered inside emphasis tags at their sites ---
  calibrationNoteViewName: 'Console',
  seedEntryMenuWord: 'SEED',
  replayPrefix: 'Replay · seed ',
} as const;
