# Maxout

A training site for NES Tetris, live at [maxout.art](https://maxout.art/).

You can play a copy of the game that runs frame for frame like the original, play ranked matches against people and bots, solve placement puzzles, and go back over your games to see which pieces cost you. You can also connect a real NES through a capture card.

## Run it

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/jrhsk8/maxout.git
cd maxout
npm install
npm run dev
```

Open `/dev/game` to play the game by itself. Accounts, puzzles and matches need a database. [docs/self-hosting.md](docs/self-hosting.md) shows how to run one on your computer or put up your own copy of the site.

These are the checks:

```bash
npm test
npm run typecheck
npm run lint
npm run format:check
```

`npm run storybook --workspace @trainer/play` shows every button, panel and color on one page.

## What's where

- `apps/play`: the site. React and Vite.
- `packages/game`: the game itself.
- `packages/core`: boards, pieces, and grading puzzles.
- `packages/rating`: the rating math.
- `packages/data`: everything that talks to the database, and the database schema.
- `generator`: makes puzzles and bots. It runs on a computer at home, not on the site.
- `supabase/functions`: payments.
- [`docs`](docs/README.md): how the real game works, what's been decided, and what we learned the hard way.

## Helping out

See [CONTRIBUTING.md](CONTRIBUTING.md). If you found a security problem, see [SECURITY.md](SECURITY.md) first.

The code is [MIT](LICENSE). A few parts came from other people and keep their own terms, including the StackRabbit engine, which is here with Greg Cannon's permission. They're listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This is a fan project. It isn't affiliated with Nintendo or The Tetris Company.
