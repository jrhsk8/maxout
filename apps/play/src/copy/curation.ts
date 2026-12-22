/** Text for the admin buttons that flag and turn off puzzles. */

/** The admin flag/cull controls' strings. */
export const curationCopy = {
  adminLabel: 'Admin',

  // --- Flag ---
  flagButton: 'Flag',
  flagPrompt: 'Why is it boring?',
  saveFlagButton: 'Save flag',
  cancelButton: 'Cancel',
  flaggedNotice: 'Flagged.',
  flagFailedNotice: 'Flag failed.',

  // --- Cull ---
  cullButton: 'Cull',
  culledNotice: 'Culled: hidden from play.',
  cullFailedNotice: 'Cull failed.',
  undoButton: 'Undo',
  restoredNotice: 'Restored.',
  undoFailedNotice: 'Undo failed.',
} as const;
