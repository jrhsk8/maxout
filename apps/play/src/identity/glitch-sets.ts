/** The 48 glitched color sets from level 138 up, for Pro avatars. */

import { GLITCH_LEVEL_MAX, GLITCH_LEVEL_MIN } from '@trainer/data';

/** One named glitch set: the ROM level and its community name. */
export interface GlitchSet {
  level: number;
  name: string;
}

/** The 48 offered glitch sets, in level order (138-191). */
export const GLITCH_SETS: readonly GlitchSet[] = [
  { level: 138, name: 'Watermelon' },
  { level: 139, name: 'Neon Night' },
  { level: 140, name: 'Glowing Spaghetti' },
  { level: 141, name: 'Lychee' },
  { level: 144, name: 'Lychee Milk Tea' },
  { level: 145, name: 'Red Velvet Cake' },
  { level: 146, name: 'Dusk' },
  { level: 147, name: 'Bubble Gum' },
  { level: 148, name: 'Charcoal' },
  { level: 149, name: 'Week-old Bubble Gum' },
  { level: 150, name: 'Salmon' },
  { level: 151, name: 'Australian Outback' },
  { level: 152, name: 'Stardew Valley Sunset' },
  { level: 153, name: 'Pastel' },
  { level: 154, name: 'Squid' },
  { level: 155, name: 'Lime Factory' },
  { level: 156, name: 'Pomegranate' },
  { level: 157, name: 'Radium' },
  { level: 158, name: 'Nuclear Christmas' },
  { level: 159, name: 'Glass Blowing Studio' },
  { level: 160, name: 'Christmas' },
  { level: 163, name: 'Saloon' },
  { level: 164, name: 'Lava Pools' },
  { level: 165, name: 'Sewage' },
  { level: 166, name: 'Lime Factory After Hours' },
  { level: 167, name: 'Blackpink' },
  { level: 168, name: 'Non-Glowing Spaghetti' },
  { level: 169, name: 'Willy Wonka' },
  { level: 171, name: 'Greeeeeen' },
  { level: 172, name: 'Cherry Limeade' },
  { level: 173, name: 'Arctic Forest' },
  { level: 174, name: 'Peach Smoothie' },
  { level: 175, name: 'Los Angeles Smog' },
  { level: 176, name: "Internship at Marie Curie's Lab" },
  { level: 177, name: 'Burnt Spaghetti' },
  { level: 178, name: 'Burnt Key Lime Pie' },
  { level: 179, name: 'Aquamarine' },
  { level: 180, name: 'Vaporwave' },
  { level: 181, name: 'Sour Patch Watermelon' },
  { level: 182, name: 'Mexico according to Hollywood' },
  { level: 183, name: 'Christmas but Green with Envy' },
  { level: 184, name: 'Prairie' },
  { level: 185, name: 'Sea Kelp' },
  { level: 187, name: 'Mossy Cobblestone' },
  { level: 188, name: 'Blueberry Factory After Hours' },
  { level: 189, name: '50 Shades of Blue' },
  { level: 190, name: 'Quarantine Hair Dye' },
  { level: 191, name: 'RED' },
];

// Has to match the range the database allows.
if (
  GLITCH_SETS[0].level !== GLITCH_LEVEL_MIN ||
  GLITCH_SETS[GLITCH_SETS.length - 1].level !== GLITCH_LEVEL_MAX
) {
  throw new Error('GLITCH_SETS must span GLITCH_LEVEL_MIN..GLITCH_LEVEL_MAX');
}
