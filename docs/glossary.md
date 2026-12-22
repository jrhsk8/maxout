# Glossary

Only words this site made up, or uses in its own way. Normal Tetris words mean what players mean by them.

## Puzzles

- **Combo**: the two placements you make in a puzzle, taken together. It's graded by the board you end up with, so how you got the pieces there doesn't matter.
- **Combo score**: 0 to 100, from how far behind the best combo yours is in engine points. The same gap gives the same score on every puzzle. 97 or higher is an A+ and counts as solved. 96.9 rounds up to 97.
- **Too low to rank**: your combo isn't in the stored list for that puzzle.
- **The bank**: all the stored puzzles.
- **Miss**: a puzzle you've tried and never solved. It leaves the list when you solve it.
- **Hz-invariance**: the best answer is the same whether you use DAS, tap or roll. Only left and right speed counts. Every puzzle has to pass this.
- **VITS** (vertical I tuck setup): the best move tucks an upright longbar into a covered pocket and leaves you tetris ready. The pocket has to be covered. If the bar can just drop in, it isn't a VITS.
- **Spintuck**: at level 19 on DAS, the only way in is to rotate at the last moment. The spot is under an overhang and you don't have time to slide in.
- **O doubletuck**: an O tucked so both of its columns are covered. DAS can't do it on a real console, so it can be an accepted answer but never the best one shown.
- **No accommodation**: a board with no good spot for the piece. You pick what does the least damage.
- **Well maintenance**: you're tetris ready and the best move keeps the well open, while a close alternative would block it.
- **Avoid dependency**: the best move avoids leaving a gap only one piece can fill.
- **Dig**: a line clear that also opens up or fills a hole.
- **Cavern**: three or more connected empty cells buried across two or more columns. Puzzles never have one.

## Analysis and coaching

- **Lens**: the tap speed the engine grades you at. Players see it as "Graded for".
- **Lost game**: the point where the engine tops out too with your pieces. Mistakes after it don't count against you.
- **Landed, locked short, bailed, declined**: how a five tap went. Landed is upright at the left wall. Short is one or two columns off. Bailed means you tapped at least three times and laid it down. Declined means you put it somewhere else on purpose.

## Duels and profiles

- **Level 39 Super Killscreen**: gravity doubles again at level 39 and the game keeps going.
- **Friendly**: an unrated match with someone you sent a link to. Friendlies can be best of 3, 5 or 7. Ranked is always one game.
- **Rollover**: a game of 1.6 million or more. Your profile shows maxouts until your first one.
- **Level reached**: only counts levels you advanced to. Starting on 29 doesn't count.
- **Calling card**: the card with the three stats you pick for your profile.

## Bots

- **Persona**: one bot, with its playstyle, speed, error rates and rating.
- **Ghost**: a recorded bot game that plays back as your opponent.
- **m19t**: median score at the 19 transition.
- **Full DAS, min DAS, losing DAS**: the charge the next piece starts with. Full is 16 and it moves on its first frame. Min is about 10. Below that it can't get anywhere before it lands.
- **Wallcharge**: holding into a wall or the stack so the charge fills up. A single blocked press fills it too.

## In the code

- `duels` is the Duels section, and most of what players call Ranked.
- In the database, `handle` is a username, `paid` is the Pro badge, and `is_premium` means they have Pro.
- `handle` is also what two browsers call a username when they set up a match. It can't change, because one of them may be on an older page.
