# Notes for Claude

## UI text: Title Case

Always use **Title Case** for UI text that isn't a sentence or inside parentheses. Ask the user about genuinely
ambiguous cases before converting them.

- **Style:** Chicago. Capitalize the first and last word and every major word. Lowercase articles (a, an, the),
  coordinating conjunctions (and, but, or, nor, for, so, yet) and prepositions (at, by, for, from, in, of, off, on,
  to, up, with, per, ...) unless they're first or last. Example: "Set Out from the City Gate".
- **Title Case:** buttons (including disabled buttons showing a status, e.g. "No Adventurers in the Lineup"), headings,
  tabs, section titles, short tags ("Unsaved", "Starts Tomorrow", "⚔ Slot 2"), and entire "Label: value" lines
  ("Night Quality 2 of 3: Counts as an Inn", "In Battle: -10% All Stats"). In battle: floating combat text
  ("Breaks Away") and attack preview lines ("→ Dash In, Then Strike").
- **Units:** whole words are Title Cased ("Price: 4000 Gold", "2 Days"); abbreviations stay as they are
  ("18g/day", "4 wk", "30 dmg", "Lv 5", "P.Atk").
- **Leave as is:** sentences (they end in . ? ! or read as one, e.g. toasts, dialogs, descriptions, the battle log),
  anything inside parentheses, instructions/hints (e.g. after "·": "Lineup 2/4 · drag members into the slots",
  "click a tile to dash to"), and bullet lines in tooltips and the Guide ("• +5 each night").

## Version number

Don't change `version.json` (or `package.json`'s version) unless the user asks for a new version. The build digit
counts commits since `version.json` last changed (see `vite.config.ts`), so any edit to it resets the build count.
Finishing a phase or feature is not a release: leave the version alone.

## The Guide

Guide entries live in `src/game/glossary.ts`.

- **Only what the player needs:** what something does, what it costs, what changes it. No formulas (give a few
  example values instead, e.g. "165 XP at half a skull, 640 at ten") and no reasoning behind the design.
- **One subject per entry, with a short name** (one or two words where possible, e.g. "Bounties", not "Prisoners and
  the City Gate"). Split an entry that covers two things.

## Major version updates

A major version update is one that changes the second number of the version (or the first): 0.3 → 0.4, 1.0 → 1.1,
1.9 → 2.0. That's the save line (`versionLine` in `src/game/save.ts`); saves don't carry across one.

- **No save compatibility needed:** a major version starts a new game, so ids, fields and formats can change freely,
  with no migration or fallback for old saves.
- **Check the save file's references:** every major update must come with a check that what a save stores still
  points at the game's data as it now is (skill, status, item, enemy and trait ids; skill bar layouts; anything else
  `src/game/save.ts` writes or tidies on load), and that tidying code kept only for older saves is removed.
- **Pending renames for the next one:** these skill ids were kept when their skills were renamed, to keep saves
  loading. Rename them to match the names in the game (and every reference: data, code, tests, tools):
  - `berserk` → `bloodlust` (Bloodlust)
  - `brutal_strike` → `brutalize` (Brutalize)
  - `flux` → `arcane_flux` (Arcane Flux)
- **Region place ids:** `bastion` (in `src/data/region.ts`) → `crossroad` (Crossroad), kept so saves with a party there load.
