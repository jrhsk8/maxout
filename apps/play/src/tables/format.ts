/** Number formatting for tables. */

/** Formats a count with thousands separators, e.g. "12,345". */
export function fmt(n: number): string {
  return n.toLocaleString('en-US');
}
