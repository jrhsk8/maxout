/** Links to a solo game. */

/** The absolute link to a solo game's shared replay. */
export function gameShareUrl(id: string, origin: string = window.location.origin): string {
  return `${origin}/game/${id}`;
}
