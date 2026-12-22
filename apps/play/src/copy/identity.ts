/** Text for the avatar and flag pickers. */

export const identityCopy = {
  // --- Section headings and hints ---
  avatarHeading: 'Avatar',
  flagHeading: 'Country flag',
  flagHint: 'Show a flag next to your username.',

  // --- Avatar picker rows ---
  pieceLabel: 'Piece',
  rotationLabel: 'Rotation',
  levelLabel: 'Level',
  scaleLabel: 'Scale',
  sizeUpAria: 'Size up',
  sizeDownAria: 'Size down',
  scaleRowAriaLabel: 'avatar size',
  pieceRowAriaLabel: 'choose a piece',
  rotationRowAriaLabel: 'choose a rotation',
  levelRowAriaLabel: 'choose a level',
  pieceOptionAriaLabel: (piece: string) => `${piece} piece`,
  rotationOptionAriaLabel: (n: number) => `rotation ${n}`,
  levelOptionAriaLabel: (level: number) => `level ${level}`,
  previewAriaLabel: 'your avatar',

  // --- Glitch levels (Pro) ---
  glitchHeading: 'Glitch levels',
  proMarker: 'Pro',
  glitchHint: 'The glitched colors from level 138 and up, with the names the community gave them.',
  glitchLockedNote: 'You can look, but you need Pro to use these on your avatar.',
  glitchClearOption: 'No glitch',
  glitchSelectOptionLabel: (name: string, level: number) => `${name} · level ${level}`,

  // --- Avatar studio (the focused overlay editor) ---
  avatarEditAria: 'Customize your avatar',
  studioTitle: 'Customize your avatar',
  previewTitle: 'Preview',
  previewCaption: 'This is what other players see.',
  closeAria: 'Close',
  doneButton: 'Done',

  // --- Country flag picker ---
  noFlagOption: 'No flag',

  // --- Save status ---
  savingStatus: 'Saving',
  savedStatus: 'Saved',
  saveError: "Couldn't save. Try again.",
} as const;
