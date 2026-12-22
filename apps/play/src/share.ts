/** Links to a puzzle. */

export function puzzleShareUrl(number: number, origin: string = window.location.origin): string {
  return `${origin}/puzzle/${number}`;
}
