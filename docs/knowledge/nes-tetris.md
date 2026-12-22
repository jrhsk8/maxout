# How NES Tetris works

The rules the site copies, from the [disassembly](https://github.com/CelestialAmber/TetrisNESDisasm). This is the NTSC version, which runs at 60.0988 frames a second. The code is in `packages/game`.

## Speed

| Level | Frames for one row |
| --- | --- |
| 0 | 48 |
| 1 to 7 | 43, 38, 33, 28, 23, 18, 13 |
| 8 | 8 |
| 9 | 6 |
| 10 to 12 | 5 |
| 13 to 15 | 4 |
| 16 to 18 | 3 |
| 19 to 28 | 2 |
| 29 and up | 1 |

19 through 28 are all the same speed. At 29 the piece falls faster than DAS can move it, which is why it's called the killscreen. TetrisGym doubles the speed again at 39.

The first piece waits 96 frames before it starts to fall, unless you press Down.

## Moving and rotating

[das.md](das.md) covers moving sideways. Rotating is simpler: one press turns the piece once, and only if it fits right where it is. There are no wall kicks. A piece locks the next time it tries to fall and can't, so that's all the time you get to slide it in.

Soft drop is one row every 2 frames. From 19 on, that isn't any faster than the piece already falls.

After a piece locks, the next one takes 10 to 18 frames to show up. The higher it landed, the longer the wait.

## Levels

After the first level-up, the level goes up every 10 lines. When the first one happens depends on where you start:

| Start | First level-up |
| --- | --- |
| 0 to 8 | 10 lines for each level, plus 10 |
| 9 to 15 | 100 lines |
| 16 to 25 | 110 lines for 16, and 10 more for each level after it |
| 26 to 31 | 200 lines |

So an 18 start goes to 19 at 130 lines, and a 19 start goes to 20 at 140. Both get to 29 at 230.

It works this way because of a bug. The game keeps the line count as decimal digits but reads them as hex when it checks the level, so 130 lines looks like 19.

## Scoring

A single is 40 points, a double 100, a triple 300 and a tetris 1200, all times the level plus one. At 18 a tetris is worth 22,800, and four singles are worth 3,040. That's why burning hurts.

Each row you soft drop is worth about a point. The game adds those points with a bug, and we copied it.

The stock game stops counting at 999,999. The real score is gone after that, so the site works it out from the lines you clear. What Gym shows is in [tetrisgym.md](tetrisgym.md).

## Which piece comes next

The game rolls a number from 0 to 7. If it's 7, or the piece you just had, it rolls once more and takes whatever comes up. So repeats are less likely but they happen, and nothing makes a longbar show up. 13 pieces without one is called a drought.

## Glitch levels

The colors repeat every 10 levels until 138. After that the game reads its colors from the wrong part of memory, and you get sets like Charcoal, which is almost black. There are 48 of them, up to level 191. Players named them while watching Greg Cannon's StackRabbit get that far. The names are in `apps/play/src/identity/glitch-sets.ts`.
