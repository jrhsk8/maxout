# Making puzzles

```bash
npm run generate:puzzles -- --family <name> --seed <number> --candidate-budget <n> --target <n>
npm run generate:puzzles -- --resume <run-id>
```

Families: `spintuck`, `vits`, `tuck`, `varied`, `tspin`, `szdig`, `forcedspin`, `noaccom`, `buried`, `hunted`.

This never adds anything to the site. It writes a preview, and a person looks at it before any puzzles go in. `npx tsx generator/src/ops/puzzle-preview.ts --from <preview.json>` draws it. It shows the engine's answer, and not the move the board was built around.

If it looks good, add it:

```bash
npx tsx generator/src/ops/add-puzzles.ts --from <preview.json> --skip 3,7            # shows what would go in
npx tsx generator/src/ops/add-puzzles.ts --from <preview.json> --skip 3,7 --apply
```

`--skip` leaves out the bad ones, by their number on the page. It checks for copies again, because another batch may have gone in since.

## What a puzzle has to pass

1. The board is clean and could really happen. No floating blocks, no caverns, nothing three rows taller than both neighbors.
2. A longbar can get into the well at DAS speed, before and after the answer.
3. Every pair of placements gets rated, and the best one isn't messier than a cleaner alternative.
4. The best answer still holds up when the engine looks further ahead. VITS skips this, because its value comes from what's next.
5. You can do the best answer with the site's own controls.
6. It isn't a copy of a puzzle we have.
7. At most 20 puzzles share the same kind of answer.
8. BetaTetris agrees.

## What we learned about tucks and spins

- **The engine only picks a tuck or spin first when it clears a line and gets rid of a hole.** Clean ones that clear nothing never win. We measured 0 out of 650. If a type looks impossible, build it as a dig.
- VITS is the exception. It only wins when the tuck is in the bottom few rows, and the engine will burn if a burn is stronger. Burns can exist on the board, as long as the best answer isn't one.
- These boards almost never come up by chance, so build them. Put the piece down, carve out its shape, then search for a roof that works. A fixed template only worked for T.
- Building the pocket inside the stack gives more variety than leaving it open at the top.
- Put the tuck on the second piece if you want a lot of puzzles.
- Boards you build come out as copies of each other by default. Change the pocket, the height and the pieces. Different scenery around the same pocket doesn't count.
- Limits that reset on every run leak when runs happen side by side. Count what's in the bank.

## Checking the bank

Run these with `npx tsx generator/src/ops/<name>.ts`. They only read.

- `audit.ts`: best answers that leave holes or towers.
- `bank-dedup-audit.ts`: copies. Run it after every batch.
- `recipe-census.ts`: how many puzzles share each kind of answer.
- `puzzle-dispute.ts --number <n>`: when a player says an answer is wrong.

If a puzzle is bad, turn it off and make a new one. Editing the board breaks its stored answer.
