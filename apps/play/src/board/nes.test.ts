/** Checks the NES level-18 block sprite facts. */

import { describe, expect, it } from 'vitest';

import {
  blockBackground,
  GLITCH_LEVEL_START,
  LEVEL_PALETTES,
  LEVEL18_PALETTE,
  paletteForLevel,
  paletteKey,
  PIECE_GROUP,
} from './nes.js';

function svgOf(background: string): string {
  const match = background.match(/data:image\/svg\+xml,([^"]+)/);
  expect(match).not.toBeNull();
  return decodeURIComponent(match![1]);
}

describe('NES level-18 palette', () => {
  it('groups pieces the way the NES does: T/O/I white, Z/L, J/S', () => {
    expect(PIECE_GROUP).toMatchObject({ T: 1, O: 1, I: 1, Z: 2, L: 2, J: 3, S: 3 });
  });

  it('uses the level-18 colors (black, white, $16 red, $12 blue)', () => {
    expect(LEVEL18_PALETTE).toEqual(['#000000', '#fcfcfc', '#d82800', '#0058f8']);
  });

  it('renders blocks as crisp, non-anti-aliased pixel sprites', () => {
    const svg = svgOf(blockBackground(1));
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('viewBox="0 0 8 8"');
    expect(svg).toContain('<rect');
  });

  it('draws the white-group block with a white fill and colored frame', () => {
    const svg = svgOf(blockBackground(1));
    expect(svg).toContain('#fcfcfc');
    expect(svg).toContain('#0058f8'); // $12 frame
    expect(svg).not.toContain('#d82800'); // no $16 in the white block
  });

  it('colors Z/L blocks with $16 and J/S blocks with $12, both with a white shine', () => {
    const z = svgOf(blockBackground(PIECE_GROUP['Z']));
    expect(z).toContain('#d82800');
    expect(z).toContain('#fcfcfc');

    const j = svgOf(blockBackground(PIECE_GROUP['J']));
    expect(j).toContain('#0058f8');
    expect(j).toContain('#fcfcfc');
  });
});

describe('glitched palettes, level 138+', () => {
  it('keeps every canonical level (0-137) byte-identical to the % 10 palettes', () => {
    for (let level = 0; level <= 137; level++) {
      expect(paletteForLevel(level)).toEqual(LEVEL_PALETTES[level % 10]);
      expect(paletteKey(level)).toBe(level % 10);
    }
    expect(GLITCH_LEVEL_START).toBe(138);
  });

  it('pins the community-verified glitched sets: 138, 146 "dusk", 148 "charcoal"', () => {
    // ROM bytes [$26,$29,$25] after the 6-bit PPU mask: salmon / lime / pink.
    expect(paletteForLevel(138)).toEqual(['#000000', '#f87858', '#b8f818', '#f85898']);
    // "Dusk": [$3E,$09,$01], a black fill plus two barely-visible darks.
    expect(paletteForLevel(146)).toEqual(['#000000', '#000000', '#007800', '#0000fc']);
    // "Charcoal": [$00,$10,$0E], greys and a black.
    expect(paletteForLevel(148)).toEqual(['#000000', '#7c7c7c', '#bcbcbc', '#000000']);
  });

  it('every glitched level yields a 4-entry palette with a black background', () => {
    for (let level = 138; level <= 255; level++) {
      const p = paletteForLevel(level);
      expect(p).toHaveLength(4);
      expect(p[0]).toBe('#000000');
      for (const c of p) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(paletteKey(level)).toBe(level);
    }
  });

  it('mirrors the one-byte hardware level counter (level 256 wraps to 0)', () => {
    expect(paletteForLevel(256 + 18)).toEqual(paletteForLevel(18));
    expect(paletteForLevel(256 + 148)).toEqual(paletteForLevel(148));
  });

  it('renders distinct block sprites for a glitched level (cache does not collapse to % 10)', () => {
    // Level 138 % 10 = 8 (the red/blue set); the glitched 138 must differ.
    expect(blockBackground(2, 138)).not.toBe(blockBackground(2, 8));
    expect(svgOf(blockBackground(2, 138))).toContain('#b8f818');
  });
});
