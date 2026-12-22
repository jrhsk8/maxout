# Reading a real console

How the site plays from a capture card, and what went wrong before. The code is in `apps/play/src/capture`. What Gym and stock Tetris draw on screen is in [knowledge/tetrisgym.md](knowledge/tetrisgym.md).

A video frame gets turned into a board, next piece, score and lines. The site saves that stream of boards as the replay. Working out where each piece went happens afterwards, on the whole saved game.

## Why it works that way

- **Placements are worked out after the game.** We tried doing it live. A piece that pauses before a tuck looks exactly like a piece that locked, so it lost track. With the whole game to look at, it gets every piece right on all six real recordings. Don't go back to live.
- These didn't help the old version either: voting across frames on each cell, falling back to the last settled board, and changing how dark a cell can be.
- **Lost pieces get marked as a gap.** Never guess.

## Lessons from real hardware

- J and S have dark middles. Check the shine dot in the corner as well as the center.
- When the capture is dim, 8 and B look alike. That once ended a real level 28 game. A letter now has to win by a lot, score can only jump when lines clear, and a reset needs a fresh board and real zeros.
- If the board region is slightly off, one edge column can't see dark pieces. An empty board can't show that, so calibration misses it. The site proves it from cleared rows, which must have been full, and then lines itself back up.
- Browsers stop drawing frames for a hidden or covered window. A worker timer keeps reading so the game doesn't get a hole in it.
- Decide whether to show console options by checking for a touch screen. Going by window width hides them from people with a narrow window next to an emulator.
- If the React effect that reads frames restarts, it can drop the first half of a game. The capture session lives in a ref for that reason.
- Made-up test frames always agree with the reader. Check against real ones: `golden-frame.fixture.ts` came from an HD60 Pro.

## Gym PAL Mode

An NTSC console with PAL Mode on plays PAL rules at NTSC speed. The player tells us they're using it. Gym's own hz number reads low there. [More](knowledge/pal.md).

## Level 39 in ranked

`killscreen-check.ts` measures how fast pieces fall at 39. Around 120 rows a second is doubled gravity and 60 is normal. If it isn't clearly doubled, only points through 38 count.

## When a capture goes wrong

Get a recording from the Console page, then run these on it with `npx tsx scripts/capture/<name>.ts <recording.json>`:

- `replay-recording.ts` shows what the current reader sees next to what it saw at the time. Start here.
- `replay-offline-pipeline.ts` runs everything after the reading.
- `dump-score-strips.ts` draws the score digits so you can see whether they were blurry.
- `extract-strip-fixture.ts` turns a bad frame into a test.
