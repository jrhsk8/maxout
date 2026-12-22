/** A player's name that opens their profile. You can still select and copy it. */

import type { KeyboardEvent, MouseEvent } from 'react';

export interface NameLinkProps {
  label: string;
  /** With this it's a real link they can open in a new tab. */
  href?: string;
  onOpen: () => void;
}

export function NameLink({ label, href, onOpen }: NameLinkProps) {
  if (href) {
    return (
      <a
        className="name-link"
        href={href}
        onClick={(e: MouseEvent) => {
          e.stopPropagation();
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onOpen();
        }}
      >
        {label}
      </a>
    );
  }
  const open = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation();
    onOpen();
  };
  return (
    <span
      className="name-link"
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          open(e);
        }
      }}
    >
      {label}
    </span>
  );
}
