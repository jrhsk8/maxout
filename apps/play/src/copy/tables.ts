/** Text for table buttons. */

export const tablesCopy = {
  sortByLabel: (col: string) => `Sort by ${col}`,
  sortResetButton: 'Reset sort',
  sortResetTitle: 'Go back to newest first.',
  pageOf: (page: number, pageCount: number) => `Page ${page} of ${pageCount}`,
  pagerPrevious: 'Previous',
  pagerNext: 'Next',
} as const;
