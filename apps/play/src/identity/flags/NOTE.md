# Country flag set

These are the SVG flags shown beside a player's handle (issue #321, design map
#308). They are content graphics, the same kind of thing as the NES block
sprites, not a UI icon set, so they do not conflict with the no-icon-set rule
(#134).

Source: the `flag-icons` project (https://github.com/lipis/flag-icons), MIT
licensed, 4x3 aspect. Vendored here on 2026-07-14 rather than kept as a runtime
dependency so the app stays self-contained: each flag is its own asset that
Vite code-splits and loads on demand only when a player has chosen that country.

Only the two-letter files (ISO 3166-1 alpha-2) were copied, since the country
picker offers alpha-2 codes and validates against exactly this set. Country
names come from `Intl.DisplayNames` at runtime, so there is no separate
name table to keep in sync (see `../countries.ts`).

To refresh: `npm i -D flag-icons`, copy `flags/4x3/??.svg` here, then remove the
dependency again.
