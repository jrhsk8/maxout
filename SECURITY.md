# Security

Found a way to read or change another player's data, become an admin, or get Pro without paying? Email contact@maxout.art with what you did, and please give us time to fix it before you share it. Don't open a public issue for those.

## What isn't a bug

- The key in the site's JavaScript is meant to be public. The rules in [`packages/data/schema.sql`](packages/data/schema.sql) decide what each player can read and write. A way around one of those rules is a real bug.
- Your browser grades puzzles and saves solo games, so someone who edits their own copy can post a fake score. We know. It's a training site and we don't try to stop that.
- The coaching report and trends are built in your browser from your own games. Free accounts just don't get shown all of it, so unlocking them in your own browser isn't a security problem.
