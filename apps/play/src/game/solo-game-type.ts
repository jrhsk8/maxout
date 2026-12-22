/** The practice modes and their settings. */

import {
  type GymGameType,
  type GymSetupsPreset,
  type NesRegion,
  paceTargetHeadline,
} from '@trainer/game';

import { soloCopy } from '../copy/solo.js';

/** The `solo_games.game_type` string a PAL game stores. */
export const PAL_STORED_GAME_TYPE = 'pal';

export function regionForKind(kind: GameTypeKind): NesRegion {
  return kind === 'pal' ? 'pal' : 'ntsc';
}

export type GameTypeKind =
  | 'standard'
  | 'pal'
  | 'floor'
  | 'drought'
  | 'tspins'
  | 'garbage'
  | 'transition'
  | 'lowstack'
  | 'crunch'
  | 'btype'
  | 'taps'
  | 'tapqty'
  | 'setups'
  | 'pace';

export interface ModifierState {
  floor: { height: number };
  drought: { modifier: number };
  garbage: { style: 0 | 1 | 2 | 3 };
  transition: { modifier: number };
  lowstack: { modifier: number };
  crunch: { left: number; right: number };
  btype: { height: number };
  taps: { side: 'none' | 'left' | 'right'; height: number };
  tapqty: { depth: number; burns: boolean };
  setups: { preset: GymSetupsPreset };
  pace: { modifier: number };
}

/** Default modifiers when a training kind is first picked. */
export const DEFAULT_MODIFIERS: ModifierState = {
  floor: { height: 4 },
  drought: { modifier: 9 },
  garbage: { style: 1 },
  transition: { modifier: 5 },
  lowstack: { modifier: 9 },
  crunch: { left: 1, right: 1 },
  btype: { height: 4 },
  taps: { side: 'left', height: 8 },
  tapqty: { depth: 4, burns: true },
  setups: { preset: 0 },
  pace: { modifier: 10 },
};

export type SetModifierFn = <K extends keyof ModifierState>(
  kind: K,
  patch: Partial<ModifierState[K]>,
) => void;

/** Undefined for Standard and PAL. */
export function buildGameType(
  kind: GameTypeKind,
  modifiers: ModifierState,
): GymGameType | undefined {
  switch (kind) {
    case 'floor':
      return { kind: 'floor', height: modifiers.floor.height };
    case 'drought':
      return { kind: 'drought', modifier: modifiers.drought.modifier };
    case 'tspins':
      return { kind: 'tspins' };
    case 'garbage':
      return { kind: 'garbage', style: modifiers.garbage.style };
    case 'transition':
      return { kind: 'transition', modifier: modifiers.transition.modifier };
    case 'lowstack':
      return { kind: 'lowstack', modifier: modifiers.lowstack.modifier };
    case 'crunch':
      // Gym puts both sides in one number (crunch.asm).
      return { kind: 'crunch', modifier: (modifiers.crunch.left << 2) | modifiers.crunch.right };
    case 'btype':
      return { kind: 'btype', height: modifiers.btype.height };
    case 'taps': {
      // 0 is no tower, 1 to 16 is a left tower, and 17 to 32 is a right one (qtap.asm).
      const { side, height } = modifiers.taps;
      if (side === 'none') return { kind: 'qtap', modifier: 0 };
      return { kind: 'qtap', modifier: side === 'left' ? height : 16 + height };
    }
    case 'tapqty':
      // Adding 16 means no burns (tapqty.asm).
      return {
        kind: 'tapqty',
        modifier: modifiers.tapqty.depth + (modifiers.tapqty.burns ? 0 : 16),
      };
    case 'setups':
      return { kind: 'setups', preset: modifiers.setups.preset };
    case 'pace':
      return { kind: 'pace', modifier: modifiers.pace.modifier };
    default:
      return undefined;
  }
}

export const GAME_TYPE_ORDER: GameTypeKind[] = [
  'standard',
  'pal',
  'floor',
  'drought',
  'tspins',
  'garbage',
  'transition',
  'lowstack',
  'crunch',
  'btype',
  'taps',
  'tapqty',
  'setups',
  'pace',
];

/** The dropdown label, per mode. */
export const GAME_TYPE_TITLE: Record<GameTypeKind, string> = {
  standard: soloCopy.gameTypeStandardTitle,
  pal: soloCopy.gameTypePalTitle,
  floor: soloCopy.gameTypeFloorTitle,
  drought: soloCopy.gameTypeDroughtTitle,
  tspins: soloCopy.gameTypeTspinsTitle,
  garbage: soloCopy.gameTypeGarbageTitle,
  transition: soloCopy.gameTypeTransitionTitle,
  lowstack: soloCopy.gameTypeLowStackTitle,
  crunch: soloCopy.gameTypeCrunchTitle,
  btype: soloCopy.gameTypeBTypeTitle,
  taps: soloCopy.gameTypeTapsTitle,
  tapqty: soloCopy.gameTypeTapQtyTitle,
  setups: soloCopy.gameTypeSetupsTitle,
  pace: soloCopy.gameTypePaceTitle,
};
export const GAME_TYPE_HINT: Record<GameTypeKind, string> = {
  standard: soloCopy.gameTypeStandardHint,
  pal: soloCopy.gameTypePalHint,
  floor: soloCopy.gameTypeFloorHint,
  drought: soloCopy.gameTypeDroughtHint,
  tspins: soloCopy.gameTypeTspinsHint,
  garbage: soloCopy.gameTypeGarbageHint,
  transition: soloCopy.gameTypeTransitionHint,
  lowstack: soloCopy.gameTypeLowStackHint,
  crunch: soloCopy.gameTypeCrunchHint,
  btype: soloCopy.gameTypeBTypeHint,
  taps: soloCopy.gameTypeTapsHint,
  tapqty: soloCopy.gameTypeTapQtyHint,
  setups: soloCopy.gameTypeSetupsHint,
  pace: soloCopy.gameTypePaceHint,
};

export const ENDLESS_GAME_TYPES: ReadonlySet<GymGameType['kind']> = new Set([
  'tspins',
  'qtap',
  'tapqty',
  'setups',
]);

// The 0-3 per-side choices Crunch's two selects offer.
const CRUNCH_SIDE_VALUES = [0, 1, 2, 3];

const SETUPS_PRESETS = Array.from({ length: 8 }, (_, i) => i);
const PACE_MODIFIERS = Array.from({ length: 16 }, (_, i) => i);

const TAPS_SIDES: Array<'none' | 'left' | 'right'> = ['none', 'left', 'right'];
const TAPS_HEIGHTS = Array.from({ length: 16 }, (_, i) => i + 1);
const TAPQTY_DEPTHS = Array.from({ length: 15 }, (_, i) => i + 1);

/** Always text, because that's what a dropdown gives you. */
export interface PickerField {
  testId: string;
  ariaLabel: string;
  value: string;
  onChange: (raw: string) => void;
  options: Array<{ value: string; label: string }>;
}

export interface GameTypePickerSpec {
  fields: (modifiers: ModifierState, setModifier: SetModifierFn) => PickerField[];
  explainer: (modifiers: ModifierState) => string;
}

export const GAME_TYPE_PICKERS: Partial<Record<GameTypeKind, GameTypePickerSpec>> = {
  floor: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-floor-height',
        ariaLabel: soloCopy.floorHeightLabel,
        value: String(modifiers.floor.height),
        onChange: (raw) => setModifier('floor', { height: Number(raw) }),
        options: Array.from({ length: 13 }, (_, height) => ({
          value: String(height),
          label: soloCopy.floorHeightOption(height),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.floorHeightExplainer(modifiers.floor.height),
  },
  drought: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-drought-modifier',
        ariaLabel: soloCopy.droughtLevelLabel,
        value: String(modifiers.drought.modifier),
        onChange: (raw) => setModifier('drought', { modifier: Number(raw) }),
        options: Array.from({ length: 19 }, (_, modifier) => ({
          value: String(modifier),
          label: String(modifier),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.droughtExplainer(modifiers.drought.modifier),
  },
  garbage: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-garbage-style',
        ariaLabel: soloCopy.garbageStyleLabel,
        value: String(modifiers.garbage.style),
        onChange: (raw) => setModifier('garbage', { style: Number(raw) as 0 | 1 | 2 | 3 }),
        options: ([0, 1, 2, 3] as const).map((style) => ({
          value: String(style),
          label: soloCopy.garbageStyleOption(style),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.garbageStyleExplainer(modifiers.garbage.style),
  },
  transition: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-transition-modifier',
        ariaLabel: soloCopy.transitionModifierLabel,
        value: String(modifiers.transition.modifier),
        onChange: (raw) => setModifier('transition', { modifier: Number(raw) }),
        options: Array.from({ length: 17 }, (_, modifier) => ({
          value: String(modifier),
          label: soloCopy.transitionModifierOption(modifier),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.transitionExplainer(modifiers.transition.modifier),
  },
  lowstack: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-lowstack-modifier',
        ariaLabel: soloCopy.lowStackHeightLabel,
        value: String(modifiers.lowstack.modifier),
        onChange: (raw) => setModifier('lowstack', { modifier: Number(raw) }),
        options: Array.from({ length: 19 }, (_, modifier) => ({
          value: String(modifier),
          label: String(modifier),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.lowStackExplainer(modifiers.lowstack.modifier),
  },
  crunch: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-crunch-left',
        ariaLabel: soloCopy.crunchLeftLabel,
        value: String(modifiers.crunch.left),
        onChange: (raw) => setModifier('crunch', { left: Number(raw) }),
        options: CRUNCH_SIDE_VALUES.map((n) => ({ value: String(n), label: String(n) })),
      },
      {
        testId: 'solo-crunch-right',
        ariaLabel: soloCopy.crunchRightLabel,
        value: String(modifiers.crunch.right),
        onChange: (raw) => setModifier('crunch', { right: Number(raw) }),
        options: CRUNCH_SIDE_VALUES.map((n) => ({ value: String(n), label: String(n) })),
      },
    ],
    explainer: (modifiers) =>
      soloCopy.crunchExplainer(modifiers.crunch.left, modifiers.crunch.right),
  },
  btype: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-btype-height',
        ariaLabel: soloCopy.btypeHeightLabel,
        value: String(modifiers.btype.height),
        onChange: (raw) => setModifier('btype', { height: Number(raw) }),
        options: Array.from({ length: 9 }, (_, height) => ({
          value: String(height),
          label: String(height),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.btypeExplainer(modifiers.btype.height),
  },
  taps: {
    fields: (modifiers, setModifier) => {
      const fields: PickerField[] = [
        {
          testId: 'solo-taps-side',
          ariaLabel: soloCopy.tapsSideLabel,
          value: modifiers.taps.side,
          onChange: (raw) => setModifier('taps', { side: raw as 'none' | 'left' | 'right' }),
          options: TAPS_SIDES.map((side) => ({
            value: side,
            label: soloCopy.tapsSideOption(side),
          })),
        },
      ];
      if (modifiers.taps.side !== 'none') {
        fields.push({
          testId: 'solo-taps-height',
          ariaLabel: soloCopy.tapsHeightLabel,
          value: String(modifiers.taps.height),
          onChange: (raw) => setModifier('taps', { height: Number(raw) }),
          options: TAPS_HEIGHTS.map((height) => ({ value: String(height), label: String(height) })),
        });
      }
      return fields;
    },
    explainer: (modifiers) => soloCopy.tapsExplainer(modifiers.taps.side, modifiers.taps.height),
  },
  tapqty: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-tapqty-depth',
        ariaLabel: soloCopy.tapQtyDepthLabel,
        value: String(modifiers.tapqty.depth),
        onChange: (raw) => setModifier('tapqty', { depth: Number(raw) }),
        options: TAPQTY_DEPTHS.map((depth) => ({ value: String(depth), label: String(depth) })),
      },
      {
        testId: 'solo-tapqty-burns',
        ariaLabel: soloCopy.tapQtyBurnsLabel,
        value: modifiers.tapqty.burns ? 'clear' : 'lock',
        onChange: (raw) => setModifier('tapqty', { burns: raw === 'clear' }),
        options: [
          { value: 'clear', label: soloCopy.tapQtyBurnsOption(true) },
          { value: 'lock', label: soloCopy.tapQtyBurnsOption(false) },
        ],
      },
    ],
    explainer: (modifiers) =>
      soloCopy.tapQtyExplainer(modifiers.tapqty.depth, modifiers.tapqty.burns),
  },
  setups: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-setups-preset',
        ariaLabel: soloCopy.setupsPresetLabel,
        value: String(modifiers.setups.preset),
        onChange: (raw) => setModifier('setups', { preset: Number(raw) as GymSetupsPreset }),
        options: SETUPS_PRESETS.map((preset) => ({
          value: String(preset),
          label: soloCopy.setupsPresetOption(preset),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.setupsExplainer(modifiers.setups.preset),
  },
  pace: {
    fields: (modifiers, setModifier) => [
      {
        testId: 'solo-pace-modifier',
        ariaLabel: soloCopy.paceTargetLabel,
        value: String(modifiers.pace.modifier),
        onChange: (raw) => setModifier('pace', { modifier: Number(raw) }),
        options: PACE_MODIFIERS.map((modifier) => ({
          value: String(modifier),
          label: soloCopy.paceTargetOption(paceTargetHeadline(modifier)),
        })),
      },
    ],
    explainer: (modifiers) => soloCopy.paceExplainer(paceTargetHeadline(modifiers.pace.modifier)),
  },
};
