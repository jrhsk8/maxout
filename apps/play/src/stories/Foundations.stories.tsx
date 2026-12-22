/** Colors and text sizes. */

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta = {
  title: 'Design system/Foundations',
};
export default meta;
type Story = StoryObj;

function Swatch({ token, note }: { token: string; note: string }) {
  return (
    <div style={{ width: 150 }}>
      <div
        style={{
          height: 56,
          background: `var(${token})`,
          border: '1px solid var(--panel-edge)',
          borderRadius: 8,
        }}
      />
      <div style={{ marginTop: 6, fontSize: 12 }}>{token}</div>
      <div className="faint" style={{ fontSize: 11 }}>
        {note}
      </div>
    </div>
  );
}

export const Colors: Story = {
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
      <Swatch token="--nes-black" note="app ground" />
      <Swatch token="--panel" note="card fill" />
      <Swatch token="--raised" note="insets, chips" />
      <Swatch token="--panel-edge" note="borders" />
      <Swatch token="--ink" note="primary text" />
      <Swatch token="--ink-dim" note="secondary text" />
      <Swatch token="--ink-faint" note="captions" />
      <Swatch token="--accent" note="clay, the one accent" />
      <Swatch token="--good" note="wins, gains" />
      <Swatch token="--bad" note="losses, errors" />
      <Swatch token="--nes-red" note="NES red, sparing" />
      <Swatch token="--nes-blue" note="NES blue, sparing" />
      <Swatch token="--nes-teal" note="active outline" />
    </div>
  ),
};

export const Typography: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 20, maxWidth: 560 }}>
      <div className="screen-heading">
        <div className="screen-kicker">Screen kicker</div>
        <div className="screen-title">Screen title</div>
      </div>
      <div
        style={{
          fontSize: 32,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        1,482
      </div>
      <p style={{ margin: 0 }}>
        Body copy in Schibsted Grotesk. The pixel font is reserved for board-attached gameplay
        chrome and never appears in general UI.
      </p>
      <p className="muted" style={{ margin: 0 }}>
        Secondary text uses the muted ink.
      </p>
      <p className="faint" style={{ margin: 0 }}>
        Captions and hints use the faint ink.
      </p>
    </div>
  ),
};
