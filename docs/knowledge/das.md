# DAS

Everything the game does when you hold left or right, from the [disassembly](https://github.com/CelestialAmber/TetrisNESDisasm) (`shift_tetrimino` in `main.asm`). Read this before changing how pieces or the DAS bots move. Some guides online get the details wrong.

There's one counter. On NTSC it charges to 16 and drops to 10 after each move, so holding a direction moves the piece every 6 frames. On PAL it charges to 12 and drops to 8, so it's every 4.

## What happens each frame

The game goes down this list and stops at the first one that's true:

1. Down is held. Nothing moves, and the charge stays where it is.
2. You just pressed a direction. The charge goes to 0 and the piece moves right away.
3. You're holding a direction. The charge goes up by one. When it's full, the piece moves and the charge drops to 10.
4. You aren't holding anything. The charge stays where it is.

If the piece tries to move and can't, the charge goes straight to full. Moving happens first, then rotating, then falling.

## What that means when you play

- **Wallcharge**: one tap into a wall or the stack fills the charge.
- If you keep holding into something, the piece tries again every frame. It slides in on the frame the way opens.
- **Nothing changes between pieces.** The charge stays the same, and the game doesn't notice a direction you press during the wait. With a full charge, the next piece moves on its first frame.
- That goes for a direction you didn't mean to hold, too. A piece you want straight down will move over one.
- Holding Down freezes the charge. You can switch directions under Down, let go of Down, and the piece moves on the next frame with the charge you had.
- At 29 the piece falls a row every frame and DAS moves it every 6, so the higher the stack, the fewer columns you can reach. With a stack of 14 you can barely leave the middle.

## Down

- You have to press it fresh for each piece. Holding it from the last one doesn't count.
- Adding a direction stops the soft drop, and you lose the points for it. Rotating doesn't.

## Rotating

It needs a fresh press after the piece shows up. Pressing it early does nothing. It never changes the charge.
