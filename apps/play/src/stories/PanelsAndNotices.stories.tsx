/** Cards and messages. */

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta = {
  title: 'Design system/Panels and notices',
};
export default meta;
type Story = StoryObj;

export const Panels: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div className="panel" style={{ width: 280 }}>
        <div className="panel-title">Panel title</div>
        <p style={{ margin: 0 }}>The generic card: 1px edge, 10px radius, soft layered shadow.</p>
      </div>
      <div className="info-banner" style={{ width: 320 }}>
        An info banner explains a screen in one paragraph, in the dim ink, on the raised fill.
      </div>
    </div>
  ),
};

export const PregameCard: Story = {
  name: 'Pregame card',
  render: () => (
    <div className="panel-hard is-rounded" style={{ maxWidth: 520, padding: 20 }}>
      <nav className="seg-tabs" aria-label="sections">
        <button type="button" className="seg-tabs-btn is-active">
          Play
        </button>
        <button type="button" className="seg-tabs-btn">
          Watch
        </button>
      </nav>
      <div className="screen-heading">
        <div className="screen-kicker">Ranked</div>
        <div className="screen-title">Find a match</div>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        The shared rounded pregame card: the Solo landing, the Puzzles ready screen, and
        Ranked&apos;s tab row all wear this one shell.
      </p>
    </div>
  ),
};

export const ProGateCard: Story = {
  name: 'Pro gate card',
  render: () => (
    <div style={{ maxWidth: 360 }}>
      <div className="pro-gate">
        <p className="pro-gate-heading">The full report is Pro</p>
        <p className="muted" style={{ margin: 0 }}>
          The in-place wall a MAXOUT Pro feature renders for a free player: dashed like the
          locked-section shelf, one accent door to /pro.
        </p>
        <button type="button" className="accent-button">
          See MAXOUT Pro
        </button>
      </div>
    </div>
  ),
};

export const HomeCards: Story = {
  name: 'Home cards',
  render: () => (
    <div className="home-cards">
      {[
        ['Solo', 'Full games from any start level.', 'Play solo →'],
        ['Duels', 'Same pieces, higher score wins.', 'Find a match →'],
        ['Puzzles', 'Two pieces, one best line.', 'Solve one →'],
      ].map(([title, blurb, cta]) => (
        <button key={title} type="button" className="home-card">
          <h2>{title}</h2>
          <p>{blurb}</p>
          <span className="home-card-cta">{cta}</span>
        </button>
      ))}
    </div>
  ),
};

export const NoticesAndAlerts: Story = {
  name: 'Notices and alerts',
  render: () => (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div className="notice">
        <p>
          <b>How it works.</b> A puzzle is a board, your piece, and the next one: place both, and
          the answer is graded against the best possible line.
        </p>
      </div>
      <div className="notice notice-info">
        <p>Your opponent has 90 seconds to rejoin. The set resumes where it left off.</p>
      </div>
      <div className="notice notice-warn">
        <p>Your last match ended early. Leaving mid-game counts as a rated loss.</p>
      </div>
      <div className="notice notice-bad">
        <p>Could not load the leaderboard: the connection dropped.</p>
      </div>
      <div className="notice notice-good">
        <p>Personal best beaten by 12,400.</p>
      </div>
      <p role="alert">Could not save the result. It retries automatically.</p>
      <p role="status">Reconnecting to the match…</p>
      <p className="note-good">Personal best beaten by 12,400.</p>
      <p className="note-warn">Capture signal is degraded. Check the cable.</p>
    </div>
  ),
};

export const AppFooter: Story = {
  name: 'App footer',
  render: () => (
    <footer className="app-footer" style={{ maxWidth: 420 }}>
      <a href="/about" onClick={(e) => e.preventDefault()}>
        About
      </a>
      <a href="/help" onClick={(e) => e.preventDefault()}>
        Help
      </a>
    </footer>
  ),
};
