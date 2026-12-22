# Helping out

Bug reports and small fixes are the best place to start. For anything bigger, open an issue first so we can agree on it before you put the time in.

Before you open a pull request, run these and make sure they pass:

```bash
npm test
npm run typecheck
npm run lint
npm run format:check
```

- If you change how the game plays, say how you know the real one does it that way. A recording, the disassembly or the TetrisGym source all work.
- Test it the way a player would use it: play the game or click through the page, then check what shows up.
- Anything on the site should sound like a player wrote it. See [docs/writing.md](docs/writing.md).
- `packages/core` and `packages/game` don't touch the network or the page.
- The engine only runs in Analysis, in the player's own browser.

Anything you send in is released under the MIT license, like the rest of the code. If you add something from another project, make sure its license allows that and list it in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
