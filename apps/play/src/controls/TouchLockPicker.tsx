/** Picks how still the page stays while you play by touch. */

import { controlsCopy } from '../copy/controls.js';
import { OptionPills } from '../duel/OptionPills.js';
import { setTouchLock, type TouchLock, useTouchLock } from '../game/touch-lock.js';

const OPTIONS = [
  {
    id: 'off',
    title: controlsCopy.touchLockOffTitle,
    desc: controlsCopy.touchLockOffDesc,
  },
  {
    id: 'steady',
    title: controlsCopy.touchLockSteadyTitle,
    desc: controlsCopy.touchLockSteadyDesc,
  },
  {
    id: 'full',
    title: controlsCopy.touchLockFullTitle,
    desc: controlsCopy.touchLockFullDesc,
  },
] satisfies { id: TouchLock; title: string; desc: string }[];

export function TouchLockPicker() {
  const lock = useTouchLock();
  return (
    <div className="panel-hard settings-panel" data-testid="control-touch-lock">
      <div className="settings-section-head">{controlsCopy.touchPlaySectionHead}</div>
      <div className="settings-picker" role="radiogroup" aria-label={controlsCopy.touchLockLabel}>
        <span className="settings-sound-name">{controlsCopy.touchLockLabel}</span>
        <OptionPills
          options={OPTIONS}
          selectedId={lock}
          onSelect={(id) => {
            const picked = OPTIONS.find((o) => o.id === id);
            if (picked) setTouchLock(picked.id);
          }}
        />
      </div>
    </div>
  );
}
