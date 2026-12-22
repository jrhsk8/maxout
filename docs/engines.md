# The engines

Two engines make the puzzles and bots, on your own computer. StackRabbit also runs in the player's browser, in Analysis only.

## StackRabbit

It picks and scores moves. We use Greg Cannon's version `8206a98` with our own patch.

```bash
cd engines
git clone https://github.com/GregoryCannon/StackRabbit.git stackrabbit && cd stackrabbit
git checkout 8206a98
npm install
git apply --ignore-whitespace ../../generator/patches/stackrabbit-8206a98-local.patch
npm start
```

Without the patch nothing fails, but the best bots play worse. It adds:

- `tetrisGreed`: hold out for tetrises more. 100 is the best value. 250 causes burns and 500 kills games.
- `dasSafety`: keep the board low and flat for DAS. It took perfect DAS play from about 305k to 515k.
- `wellColumn`: put the well somewhere else, for the center well at 29.
- Five different moves in the top 5, and the reasons behind a score.
- A fix for a memory bug that made the same question randomly come back as "player move not found".

To test another version, build it in its own folder under `engines/` and set `STACKRABBIT_DIR` to that folder's name.

### What to watch for

- **Rank puzzles with playouts off.** With them on, it sometimes puts a move that makes a hole above a clean one. Only bots and Analysis use playouts.
- The speed you ask about decides what it thinks is reachable. At DAS speed it misses some tucks.
- It can't rate most tucks directly. Rate the board you end up with.
- A move's `x` counts from column 3.
- Check which way up the board goes before trusting any new data. An upside-down board ruins every puzzle without an error.
- It can freeze without crashing. Every request has a timeout, and the engine gets restarted.
- Only "player move not found" means it said no. A timeout doesn't. We once culled 17 good puzzles by mixing those up.

### The version in the browser

It's compiled from the same patched code into `apps/play/public/engine`. Rebuild it when the engine changes, or Analysis will disagree with everything else.

```bash
cd engines/stackrabbit
emcc -O3 -std=c++17 src/cpp_modules/src/wasm.cpp --bind -s MODULARIZE=1 -s EXPORT_ES6=1 \
  -s ENVIRONMENT=web,node -s ALLOW_MEMORY_GROWTH=1 -o wasm-out/stackrabbit.mjs
cp wasm-out/stackrabbit.{mjs,wasm} ../../apps/play/public/engine/
```

This needs Emscripten 3.1.61. We've only built it in Docker. `scripts/coaching/wasm-parity.ts` checks that the result matches.

## BetaTetris

A second opinion on puzzles. If it doesn't agree with StackRabbit's answer, the puzzle is dropped. Setup is in [engines/betatetris/README.md](../engines/betatetris/README.md).

- Use the normal net. The perfect one only cares about tetrises.
- If it can't judge a puzzle, the puzzle is dropped.
- It rarely considers a tuck or spin with the first piece. It keeps about 54% of puzzles with the tuck on the second piece, and 8% to 24% with it on the first.
