/** Tells whether a key press is someone typing in a text box, so typing never moves a piece. */

/** They're typing in a box, so leave the keys alone. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}
