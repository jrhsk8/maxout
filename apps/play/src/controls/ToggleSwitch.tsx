/** An on/off switch. */

import type { ChangeEvent } from 'react';

export interface ToggleSwitchProps {
  /** The toggle's on/off state; true renders the "on" word and knob position. */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  onCopy: string;
  offCopy: string;
  ariaLabel?: string;
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  onCopy,
  offCopy,
  ariaLabel,
}: ToggleSwitchProps) {
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => onCheckedChange(e.target.checked);
  return (
    <>
      <span className={checked ? 'toggle-word toggle-word-on' : 'toggle-word toggle-word-off'}>
        {checked ? onCopy : offCopy}
      </span>
      <input
        type="checkbox"
        className="toggle-input"
        aria-label={ariaLabel}
        checked={checked}
        onChange={handleChange}
      />
      <span className={checked ? 'toggle toggle-on' : 'toggle'} aria-hidden="true">
        <span className="toggle-knob" />
      </span>
    </>
  );
}

export interface ToggleRowProps {
  /** Data-testid on the row's label, matched by controls.test.tsx. */
  testId: string;
  /** The toggle's name, shown in settings-sound-name. */
  name: string;
  /** The toggle's one-line description, shown in settings-sound-desc. */
  desc: string;
  /** The toggle's on/off state. */
  checked: boolean;
  onChange: (checked: boolean) => void;
  onCopy: string;
  offCopy: string;
}

export function ToggleRow({
  testId,
  name,
  desc,
  checked,
  onChange,
  onCopy,
  offCopy,
}: ToggleRowProps) {
  return (
    <label className="settings-sound" data-testid={testId}>
      <span className="settings-sound-copy">
        <span className="settings-sound-name">{name}</span>
        <span className="settings-sound-desc">{desc}</span>
      </span>
      <span className="settings-sound-state">
        <ToggleSwitch
          checked={checked}
          onCheckedChange={onChange}
          onCopy={onCopy}
          offCopy={offCopy}
        />
      </span>
    </label>
  );
}
