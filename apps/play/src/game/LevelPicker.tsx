/** The row of start levels. */

export interface LevelPickerProps {
  label: string;
  levels: readonly number[];
  value: number;
  onChange: (level: number) => void;
  /** The levels they can't pick, and why. */
  locked?: ReadonlyMap<number, string>;
  disabled?: boolean;
  /** Adds an Other button that opens the full list. */
  other?: {
    label: string;
    levels: readonly number[];
    open: boolean;
    onOpenChange: (open: boolean) => void;
    testId?: string;
  };
}

export function LevelPicker({
  label,
  levels,
  value,
  onChange,
  locked,
  disabled = false,
  other,
}: LevelPickerProps) {
  const otherPicked = other !== undefined && (other.open || !levels.includes(value));
  return (
    <>
      <div className="field-label">{label}</div>
      <div className="level-pills" role="radiogroup" aria-label={label}>
        {levels.map((level) => (
          <button
            key={level}
            type="button"
            role="radio"
            className="level-pill"
            aria-checked={!otherPicked && value === level}
            disabled={disabled || locked?.has(level)}
            title={locked?.get(level)}
            onClick={() => {
              other?.onOpenChange(false);
              onChange(level);
            }}
          >
            {level}
          </button>
        ))}
        {other ? (
          <button
            type="button"
            role="radio"
            className="level-pill"
            aria-checked={otherPicked}
            disabled={disabled}
            onClick={() => other.onOpenChange(true)}
          >
            {other.label}
          </button>
        ) : null}
      </div>
      {other && otherPicked ? (
        <select
          data-testid={other.testId}
          className="duel-select solo-level-select"
          aria-label={label}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        >
          {other.levels.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
      ) : null}
    </>
  );
}
