/** Avatars, names, badges and tags. */

import type { Meta, StoryObj } from '@storybook/react-vite';

import { PIECES, rotationStates } from '@trainer/core';

import { BlockAvatar } from '../identity/BlockAvatar';
import { NameLink } from '../identity/NameLink';
import { BotTag } from '../tags/BotTag';
import { CategoryChip } from '../tags/CategoryChip';
import { PlayerBadge } from '../tags/PlayerBadge';
import { TagChips } from '../tags/TagChips';

const meta: Meta = {
  title: 'Design system/Identity and chips',
};
export default meta;
type Story = StoryObj;

export const BlockAvatars: Story = {
  name: 'Block avatars',
  render: () => (
    <div style={{ display: 'grid', gap: 24 }}>
      <div>
        <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>
          Every piece, every legal rotation (level 8)
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {PIECES.map((piece) => (
            <div key={piece} className="row" style={{ gap: 10, alignItems: 'center' }}>
              <span className="faint" style={{ width: 16 }}>
                {piece}
              </span>
              {Array.from({ length: rotationStates(piece) }, (_, rotation) => (
                <BlockAvatar key={rotation} avatar={{ piece, rotation, level: 8 }} size={40} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>
          Sizes 18 / 40 / 56 (framed portrait)
        </div>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          {[18, 40, 56].map((size) => (
            <BlockAvatar
              key={size}
              avatar={{ piece: 'T', rotation: 2, level: 8 }}
              size={size}
              framed
            />
          ))}
        </div>
      </div>
      <div>
        <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>
          Free levels 0 / 3 / 6 / 9 and a glitch (155 Radium, Pro)
        </div>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          {[0, 3, 6, 9, 155].map((level) => (
            <BlockAvatar key={level} avatar={{ piece: 'S', rotation: 0, level }} size={40} />
          ))}
        </div>
      </div>
    </div>
  ),
};

export const NameLinkStory: Story = {
  name: 'Name link',
  render: () => (
    <div className="panel" style={{ maxWidth: 320, display: 'grid', gap: 10 }}>
      <div className="opp-cell">
        <NameLink label="m19t_master" onOpen={() => {}} />
        <PlayerBadge tags={['ctwc-winner']} mode="top" />
      </div>
      <div className="opp-cell">
        <NameLink label="Overclock" onOpen={() => {}} />
        <BotTag />
      </div>
      <div className="opp-cell">
        <span className="opp-name">tuckdrought</span>
      </div>
    </div>
  ),
};

export const PlayerBadges: Story = {
  name: 'Player badges',
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <div>
        <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>
          Single badge (top bar, nameplates, leaderboard)
        </div>
        <div className="row" style={{ gap: 12 }}>
          <PlayerBadge tags={['ctwc-winner']} mode="top" />
          <PlayerBadge tags={['ctm-winner']} mode="top" />
          <PlayerBadge tags={['developer']} mode="top" />
          <PlayerBadge tags={['paid']} mode="top" />
        </div>
      </div>
      <div>
        <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>
          Full set (profile header)
        </div>
        <PlayerBadge tags={['ctwc-winner', 'ctm-winner', 'developer', 'paid']} mode="all" />
      </div>
    </div>
  ),
};

export const PuzzleTagChips: Story = {
  name: 'Tag chips',
  render: () => (
    <TagChips tags={['tetris', 'tetris-ready', 'burn', 'dig', 'tuck', 'spin', 'spintuck']} />
  ),
};

export const ChipTags: Story = {
  name: 'Chip tags',
  render: () => (
    <div className="row" style={{ gap: 8 }}>
      <span className="chip-tag">Bot</span>
      <span className="chip-tag chip-tag-gap">Bo3</span>
      <span className="chip-tag">Unrated</span>
      <span className="chip-tag">You</span>
    </div>
  ),
};

export const CategoryChips: Story = {
  name: 'Category chips',
  render: () => (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="row" style={{ gap: 8 }}>
        <CategoryChip hue="chip-source-console">Console</CategoryChip>
        <CategoryChip hue="chip-source-video">Video</CategoryChip>
        <CategoryChip hue="chip-test">test</CategoryChip>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <CategoryChip hue="chip-type">Drought 5</CategoryChip>
        <CategoryChip hue="recording-stub">Score only</CategoryChip>
        <CategoryChip hue="recording-none">None</CategoryChip>
      </div>
    </div>
  ),
};
