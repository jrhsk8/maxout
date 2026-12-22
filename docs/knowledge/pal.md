# PAL

The European version. It runs at 50.007 frames a second. The rules below come from the disassembly, and our PAL game was checked against the real ROM in an emulator, but not on a real console.

| Level | PAL frames for one row | NTSC |
| --- | --- | --- |
| 0 to 7 | 36, 32, 29, 25, 22, 18, 15, 11 | 48, 43, 38, 33, 28, 23, 18, 13 |
| 8 | 7 | 8 |
| 9 | 5 | 6 |
| 10 to 12 | 4 | 5 |
| 13 to 15 | 3 | 4 |
| 16 to 18 | 2 | 3 |
| 19 and up | 1 | 2, then 1 from 29 |

**The PAL killscreen is 19.** That's why a friendly match on PAL can stop at 29, where NTSC would stop at 39.

| | PAL | NTSC |
| --- | --- | --- |
| DAS charge | 12 frames | 16 frames |
| DAS after that | every 4 frames, about 12.5 a second | every 6 frames, about 10 a second |
| Wait before the first piece falls | 76 frames | 96 frames |

Everything else counts the same number of frames: soft drop, the wait between pieces, line clears, level-ups, scoring and which piece comes next. They only take longer because each frame does.

The PAL cartridge has two leftovers from testing that we left out. Holding Select adds 10,000 points a frame in A-Type, and wins the game right away in B-Type.

## PAL Mode in TetrisGym

On an NTSC console, PAL Mode uses PAL's rules at NTSC's speed. The cartridge can change how many frames a piece takes to fall, but it can't change how fast the console runs.

- The speeds, DAS and starting wait are right, so you can check our game against it.
- How fast it feels isn't right. Everything happens about 20% faster than on a real PAL console.
- Gym's hz display assumes 50 frames a second in PAL Mode, so it reads low on an NTSC console.
- A capture card still sees 60 frames a second. The player has to tell the site that PAL Mode is on.
