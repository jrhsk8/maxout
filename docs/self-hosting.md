# Running the whole site yourself

`/dev/game` works with no setup. Accounts, puzzles and matches need a [Supabase](https://supabase.com/) database. You can run one on your computer or make a free one online.

## On your computer

You need [Docker](https://docs.docker.com/get-started/get-docker/).

```bash
npx supabase start     # makes the database and adds 50 sample puzzles
npm run dev:local      # runs the site against it
```

The sample puzzles come from a simple set of rules, so the site has something to serve. They're not good practice. `npx supabase db reset` starts the database over.

## On the internet

1. Make a Supabase project and run all of [`packages/data/schema.sql`](../packages/data/schema.sql) in its SQL editor. To update later, run it again, then any files in [`packages/data/changes`](../packages/data/changes) that are newer than your copy.
2. Under Authentication, turn on anonymous sign-ins and manual linking. Every visitor starts as a guest, and linking is what lets them keep their games when they sign up. Add Google or Discord there too if you want them.
3. Under URL Configuration, set the site URL to your address and allow `http://localhost:5173/**`.
4. Copy `apps/play/.env.local.example` to `apps/play/.env.local` and fill in the project's URL and publishable key. Never put the service role key in that file, because everything in it ends up in the browser.
5. Run `npm run build --workspace @trainer/play` and put `apps/play/dist` on any host that sends unknown paths to `index.html`. Cloudflare Pages does it with the `_redirects` file that's already there. It has to be at the root of a domain.

To make yourself an admin, run this in the SQL editor with the email you signed up with:

```sql
insert into public.admin_emails (email, note) values ('you@example.com', 'me');
```

## Puzzles

A new database has no puzzles. Run [`supabase/seed.sql`](../supabase/seed.sql) for the 50 samples, or install the engine ([engines.md](engines.md)) and make real ones ([puzzle-generation.md](puzzle-generation.md)). Those tools read their keys from `~/.config/nes-tetris-trainer/env`. `.env.example` shows what goes in it.

## Pro

You can skip this. Without it, everyone has a free account. To sell memberships, deploy both functions in `supabase/functions` and set `SITE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_ANNUAL` for them. Then point a Stripe webhook at `/functions/v1/billing-webhook`, for `checkout.session.completed` and the `customer.subscription` events. Use test mode until you've seen it work.
