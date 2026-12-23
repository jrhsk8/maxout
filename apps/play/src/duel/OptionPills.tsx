/** A row of options with a slider that moves to the one you pick. */

import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

export interface PillOption {
  id: string;
  title: string;
  /** Leave it out when the title says it all. */
  desc?: string;
  disabled?: boolean;
}

export interface OptionPillsProps {
  options: PillOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Appended after the active hint (the console card's Connected badge). */
  hintExtra?: ReactNode;
}

export function OptionPills({ options, selectedId, onSelect, hintExtra }: OptionPillsProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  // The highlight has to be measured from the button it sits behind.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const place = () => {
      const on = track.querySelector<HTMLButtonElement>('button[aria-checked="true"]');
      if (on) setThumb({ left: on.offsetLeft, width: on.offsetWidth });
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(track);
    return () => ro.disconnect();
  }, [selectedId, options]);

  const active = options.find((o) => o.id === selectedId);
  return (
    <div>
      <div className="option-pills" ref={trackRef}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={o.id === selectedId}
            disabled={o.disabled}
            title={o.disabled ? o.desc : undefined}
            onClick={() => onSelect(o.id)}
          >
            {o.title}
          </button>
        ))}
        {thumb ? (
          <span
            className="option-pills-thumb"
            style={{ left: `${thumb.left}px`, width: `${thumb.width}px` }}
          />
        ) : null}
      </div>
      {/* If any of them has one, keep the space so nothing moves. */}
      {hintExtra || options.some((o) => o.desc) ? (
        <div className="option-pills-hint">
          {active?.desc}
          {hintExtra}
        </div>
      ) : null}
    </div>
  );
}
