/** Text for Settings. */

export const controlsCopy = {
  kicker: 'Settings',
  title: 'Controls',

  // --- Info banner (three pieces around the "Esc cancels." emphasis) ---
  infoBannerPrefix:
    'Click a key below, then press the one you want instead. Puzzles and the game use the same controls. ',
  infoBannerStrong: 'Esc cancels.',
  infoBannerSuffix:
    " Controller buttons work the same way. If yours doesn't show up, press any button on it.",

  clashMessage: (key: string, labels: readonly string[]) =>
    `"${key}" is bound to ${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}.`,
  clashUnsaved:
    'Change one of them to save. If you leave now, you keep the controls you had before.',

  // --- Binding table ---
  colAction: 'Action',
  colKeyboard: 'Keyboard',
  colController: 'Controller',
  rebindKeyLabel: (label: string) => `Rebind ${label}`,
  rebindPadLabel: (label: string) => `Rebind ${label} controller button`,
  pressEllipsis: 'Press…',

  // --- Toggle rows (the combined Sound and display box) ---
  toggleOff: 'Off',
  toggleOn: 'On',
  soundDisplaySectionHead: 'Sound and display',
  soundName: 'Result sound',
  soundDesc: 'Play a sound when you finish a puzzle.',
  tetrisFlashName: 'Tetris flash',
  tetrisFlashDesc: 'Flash the board white on a tetris. Turn off to reduce flashing.',
  hzDisplayName: 'Tap speed display',
  hzDisplayDesc:
    "Show your tap speed and the buttons you're pressing next to the board. It works the same as TetrisGym's hz and input displays.",
  regionLabel: 'controls',

  // --- Touch play (the touch lock, shown on touch screens only) ---
  touchPlaySectionHead: 'Touch play',
  touchLockLabel: 'Screen lock while playing',
  touchLockOffTitle: 'Off',
  touchLockOffDesc: 'The page scrolls and zooms like normal while you play.',
  touchLockSteadyTitle: 'Steady',
  touchLockSteadyDesc:
    "You can still scroll up and down and zoom while you play, but text won't get selected and the page won't slide sideways.",
  touchLockFullTitle: 'Full lock',
  touchLockFullDesc:
    "The page doesn't move at all while you play. It goes back to normal when the game ends.",
  /** The game-screen chip's label for each level. */
  touchLockChipOff: 'Lock: Off',
  touchLockChipSteady: 'Lock: Steady',
  touchLockChipFull: 'Lock: Full',
  /** For screen readers. The level now, then what a tap does. */
  touchLockChipAria: (current: string, next: string) =>
    `Screen lock is ${current}. Tap to switch to ${next}.`,
} as const;
