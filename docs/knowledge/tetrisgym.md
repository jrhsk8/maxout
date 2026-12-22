# TetrisGym

How [TetrisGym](https://github.com/kirjavascript/TetrisGYM) works, for the parts this site copies or reads off a screen. From its source at commit `ab8628c`, June 2026.

## Practice modes

The number is the setting next to the mode in Gym's menu. We have all of these except where it says so.

| Mode | Setting | What it does |
| --- | --- | --- |
| T-Spins | none | Every piece is a T, with a spot for it in one of 32 places. A good spin counts as a double, and there are 32 extra frames before the next one. |
| Pace | 0 to 15 | Shows how far ahead or behind you are of a target score, in steps of 100,000. The target is for 230 lines. Gym's own table says 130, which is a typo. |
| Setups | 0 to 7 | Eight boards to practice tucks and spins on. |
| B-Type | 0 to 8 | Clear 25 lines with garbage at the bottom. The original stops at 5. |
| Floor | 0 to 12 | That many solid rows at the bottom. 0 means no burns. |
| Crunch | 0 to 15 | Walls on the sides. Divide by 4 for the columns on the left, and what's left over is the right. |
| Tap | 0 to 32 | A tower to tap over. 1 to 16 puts it on the left, and 17 to 32 on the right. |
| Tap Quantity | 0 to 31 | Fill the open well while the next one is marked. The setting is how deep it is, and adding 16 means no line clears. The level never goes up. |
| Transition | 0 to 16 | Starts ten lines before the level goes up, with 100,000 points for each step. 16 is the SXTOKL Game Genie code. |
| Garbage | 0 to 4 | Always tetris ready, normal, smart, hard, and infinite dig. We don't have infinite dig. |
| Drought | 0 to 18 | Takes away longbars. 18 is almost none. |
| Low Stack | 0 to 18 | You lose if a block goes above the line. |

Not on this site: Stacking, Checkerboard, Marathon, DAS Delay, Double Killscreen, Invisible and Hard Drop.

## Seeds

A seed is 6 hex digits, and it decides every piece. The code is in `packages/game/src/gym-rng.ts`.

Gym 4 and Gym 5 pick pieces differently when the fifth digit is 0. Every seed the site makes avoids that, so it plays the same on both.

## What the score shows past 999,999

| Setting | Past 999,999 | Goes back to zero at |
| --- | --- | --- |
| Classic, the default | The first digit turns into A to F. A00000 is 1,000,000. | 1,600,000 |
| Letters | The first digit goes all the way to Z. | 3,600,000 |
| 7 Digit | One more digit. | 10,000,000 |
| M | Shows the millions separately. | |
| Capped | Stays at 999,999, like the stock game. | |
| Hidden | Nothing until the game ends. | |

Lines do the same thing past 999, on Gym and on the stock game. A00 is 1,000.

Gym shows every level correctly. The stock game shows junk from level 30 on, like 0A for 31, so work the level out from the lines.

## The hz display

It's on the left side, where the piece counts usually are.

- **HZ** is how fast you tapped, as `60.098 × (taps - 1) / (frames - 1)`. It stays up until your next two taps in a row. Its color changes with the speed.
- **TAP** is how many taps in a row. A new piece, a new direction, 16 frames without a tap or a 16th tap starts it over.
- **DLY** is how many frames you waited before the first tap, up to 15. It shows 10 to 15 as A to F. A minus means you pressed before the piece could move. Gym 5 added this, and Gym 6 added the minus.
- **DIR** is which way you were going.

It only counts frames where you control the piece, so taps on both sides of a lock are two separate runs.

## The input display

It shows the buttons you're holding, where the word STATISTICS usually is. A one-frame tap only lights up for one frame, so a 30 fps recording can miss it.

Where each part sits on the screen is in `apps/play/src/capture/gym-display.ts`.
