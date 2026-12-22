/** Buttons and form fields. */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { OptionPills } from '../duel';

const meta: Meta = {
  title: 'Design system/Buttons and controls',
};
export default meta;
type Story = StoryObj;

export const Buttons: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="row">
        <button>Default</button>
        <button className="btn-primary">Primary</button>
        <button className="btn-danger">Danger</button>
        <button disabled>Disabled</button>
      </div>
      <div className="row">
        <button className="cta-primary">CTA primary</button>
        <button className="cta-ghost">CTA ghost</button>
      </div>
    </div>
  ),
};

export const SegTabs: Story = {
  name: 'Seg tabs',
  render: () => (
    <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
      <nav className="seg-tabs" aria-label="sections">
        <button type="button" className="seg-tabs-btn is-active">
          Play
        </button>
        <button type="button" className="seg-tabs-btn">
          Watch
        </button>
      </nav>
      <div className="mode-seg" role="tablist" aria-label="mode">
        <button type="button" role="tab" className="mode-seg-btn mode-puzzle is-active">
          <span className="mode-dot" aria-hidden="true" />
          <span className="mode-seg-label">Puzzles</span>
          <span className="mode-seg-count">124</span>
        </button>
        <button type="button" role="tab" className="mode-seg-btn mode-solo">
          <span className="mode-seg-label">Solo</span>
          <span className="mode-seg-count">38</span>
        </button>
        <button type="button" role="tab" className="mode-seg-btn mode-ranked">
          <span className="mode-seg-label">Ranked</span>
          <span className="mode-seg-count">17</span>
        </button>
      </div>
    </div>
  ),
};

export const ToggleSwitch: Story = {
  name: 'Toggle switch',
  render: () => (
    <div style={{ display: 'grid', gap: 16 }}>
      <label className="settings-sound">
        <span className="settings-sound-copy">
          <span className="settings-sound-name">Result sound</span>
          <span className="settings-sound-desc">Play a chime when a puzzle is graded.</span>
        </span>
        <span className="settings-sound-state">
          <span className="toggle-word toggle-word-off">Off</span>
          <input type="checkbox" className="toggle-input" checked={false} readOnly />
          <span className="toggle" aria-hidden="true">
            <span className="toggle-knob" />
          </span>
        </span>
      </label>
      <label className="settings-sound">
        <span className="settings-sound-copy">
          <span className="settings-sound-name">Tetris flash</span>
          <span className="settings-sound-desc">Flash the board white on a tetris.</span>
        </span>
        <span className="settings-sound-state">
          <span className="toggle-word toggle-word-on">On</span>
          <input type="checkbox" className="toggle-input" checked readOnly />
          <span className="toggle toggle-on" aria-hidden="true">
            <span className="toggle-knob" />
          </span>
        </span>
      </label>
    </div>
  ),
};

export const FormControls: Story = {
  name: 'Form controls',
  render: () => (
    <div style={{ display: 'grid', gap: 16, maxWidth: 240 }}>
      <div>
        <div className="field-label">Start level</div>
        <select className="duel-select" aria-label="Start level" defaultValue={18}>
          <option value={0}>0</option>
          <option value={18}>18</option>
          <option value={19}>19</option>
        </select>
      </div>
      <div>
        <div className="field-label">Username</div>
        <input type="text" defaultValue="stackwell" aria-label="Username" />
      </div>
    </div>
  ),
};

/** Interactive pill demo so the gallery shows the thumb actually gliding. */
function OptionPillsDemo() {
  const [playOn, setPlayOn] = useState('clone');
  return (
    <div style={{ maxWidth: 360 }} role="radiogroup" aria-label="Play on">
      <div className="field-label">Play on</div>
      <OptionPills
        options={[
          { id: 'clone', title: 'In browser', desc: 'Keyboard / controller' },
          { id: 'console', title: 'From console', desc: 'Capture card + TetrisGym' },
        ]}
        selectedId={playOn}
        onSelect={setPlayOn}
        hintExtra={
          playOn === 'console' ? (
            <span className="option-connected">
              <span className="status-dot" />
              Connected
            </span>
          ) : null
        }
      />
    </div>
  );
}

export const OptionCards: Story = {
  name: 'Option pills',
  render: () => <OptionPillsDemo />,
};

/** Interactive level-pill demo (the solo landing's start-level row). */
function LevelPillsDemo() {
  const [level, setLevel] = useState(18);
  const [other, setOther] = useState(false);
  return (
    <div style={{ maxWidth: 420 }}>
      <div className="field-label">Start level</div>
      <div className="level-pills" role="radiogroup" aria-label="Start level">
        {[0, 6, 9, 12, 15, 18, 19, 29].map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            className="level-pill"
            aria-checked={!other && level === l}
            onClick={() => {
              setOther(false);
              setLevel(l);
            }}
          >
            {l}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          className="level-pill"
          aria-checked={other}
          onClick={() => setOther(true)}
        >
          Other
        </button>
      </div>
      {other ? (
        <select className="duel-select solo-level-select" aria-label="Start level" defaultValue={5}>
          {Array.from({ length: 20 }, (_, i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

export const LevelPills: Story = {
  name: 'Level pills',
  render: () => <LevelPillsDemo />,
};

export const TouchButtons: Story = {
  name: 'Touch buttons',
  render: () => (
    <div className="touch-controls" role="group" aria-label="on-screen controls">
      <div className="touch-cluster touch-move">
        <button type="button" className="touch-btn" aria-label="Move left">
          <span aria-hidden="true">◀</span>
        </button>
        <button type="button" className="touch-btn is-held" aria-label="Move right" aria-pressed>
          <span aria-hidden="true">▶</span>
        </button>
      </div>
      <div className="touch-cluster touch-rotate">
        <button type="button" className="touch-btn" aria-label="Rotate counter-clockwise">
          <span aria-hidden="true">↺</span>
        </button>
        <button type="button" className="touch-btn" aria-label="Rotate clockwise">
          <span aria-hidden="true">↻</span>
        </button>
      </div>
    </div>
  ),
};
