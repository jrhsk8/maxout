# Bots

StackRabbit picks where the piece goes. The bot decides how well it plays and which buttons it presses. Games are recorded ahead of time and played back in matches. The bots are in `generator/src/bot/player-model.ts`.

## Rating a bot

1. `batch-stats.ts` plays a fixed set of games. 30 shows a direction. Use 60 before keeping a change.
2. The median score sets the rating, using the Tetris Elos v7 curve.
3. `calibrate-ratings.ts` prints the ratings, and they get pasted into the roster.
4. `bank-ghosts.ts` records the games for the site.

Write down the numbers before you change anything. Say what you expect a change to do, then check if it did.

## Check the hands first

Twice we spent weeks tuning judgment when the bot was pressing the wrong buttons.

- Holding a direction from one piece into the next isn't a new tap. The old charge can delay the first shift by 16 frames. Fixing that took the median from 727k to 905k.
- A piece passing over its target column got dropped early, onto the edge of the overhang. That made about two holes a game.

If button pressing changes, every number tuned before it is out of date. Before blaming the engine, run the `oracle` bots. They play the engine's moves perfectly, so anything worse than them is ours.

## What works

- Mistakes cost score steadily, about 9k at the transition for each extra mistake per 1000 pieces. Past 5 per 1000 the bot starts dying early.
- Bots that look far ahead shrug off small changes to their mistake rate. Lower how far they look, or make their good and bad days further apart.
- `caution` is the one setting that lowers score and deaths together.
- To match real players, set `caution` for the transition score, then the base mistake rate for 29 and up, then `cautionPost` for 19 to 28.

## Don't retry these

- **Making the bot play a move the engine didn't pick.** It has lost every time: skimming in a drought cost 74k, burning in a panic 113k, leaning left 119k.
- Covering the well on purpose in a normal drought.
- Slowing its first press before 19. It doesn't change the score, it just kills games.
- Refusing the engine's burns one by one. It asks for them again from worse and worse boards.
- Adjusting ratings from bot against bot games. With the same seed they come out too close.

## DAS

- DAS can still score a tetris with the stack 11 high at 18 and 8 high at 19. Quicktapping makes it 10 at 19. At 29 it can't, except with rare fast bursts.
- Holding into the stack and sliding in as the pocket opens is far more reliable than tapping for it.
- The first piece of a game gets extra time, so measure reach on the second.
