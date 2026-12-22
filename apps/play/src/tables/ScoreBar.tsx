/** A bar showing how two scores compare. */

export interface ScoreBarProps {
  /** The player's own score, null while the game is still unreported. */
  mine: number | null;
  /** The opponent's score, null while the game is still unreported. */
  theirs: number | null;
  won: boolean;
}

/** Flat when a score is still missing. */
export function ScoreBar({ mine, theirs, won }: ScoreBarProps) {
  if (mine == null || theirs == null) {
    return (
      <div className="margin-bar">
        <div className="margin-pending" />
      </div>
    );
  }
  const total = mine + theirs;
  const pct = total > 0 ? (mine / total) * 100 : 50;
  return (
    <div className="margin-bar">
      <div className={won ? 'margin-fill is-win' : 'margin-fill'} style={{ width: `${pct}%` }} />
      <div className="margin-rest" />
    </div>
  );
}
