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
- **Bring ids in line with the names in the game:** every major update renames each id that no longer matches what the
  game shows: first the pending ones below, then any others found by comparing every id with its name (enemies, groups,
  skills, statuses, gear, traits, places). Shorter forms (`slums`, `sword_shield`), numbered variants
  (`fire_breath_3`) and ids that tell apart things with the same name (two enemy skills called Vanish: `kill_vanish` is the
  Assassin's, `vanish` the Imp's) are fine. Empty the list below once they're done.
- **Pending renames for the next one:** ids kept when their things were renamed within a version line, to keep saves
  loading, are listed here and renamed in the next major update (with every reference: data, code, tests, tools).
  - Region place ids (`src/data/region.ts`): `bastion` → `crossroad` (Crossroad), `kestrelFord` → `willowFord`
    (Willow Ford).
  - Loot kinds (`LOOT_KINDS` in `src/data/types.ts`): `junk` → `valuable` (shown as Valuables), `crystal` → `essence`
    (shown as Essences).
  - Enemy ids (`src/data/enemies.json` and what refers to them): `hedge_witch` → `outcast_witch` (Outcast Witch; not the
    trait of the same id), `mercenary` → `renegade` (Renegade), `mercenary_captain` → `renegade_captain` (Renegade
    Captain), `knight` → `black_knight` (Black Knight), `champion` → `warlord` (Warlord).
  - Enemy group ids (same file): `free_company` → `renegade_company` (Renegade Company), `renegade_knights` →
    `black_knights` (Black Knights), `champion` → `warlord` (Warlord and Retinue), `stragglers` → `marauders`
    (Marauders).
  - Skills (`src/data/skills.json`, and their icons in `src/art/skillIcons.ts`): `mana_burn` → `amplify` (Amplify),
    `swap_crossbow` → `swap_hand_bow` (Swap to Hand Bow).
  - Status (`src/data/skills.json`): `hand_crossbow` → `hand_bow` (Hand Bow).
  - Schedule activity (`Activity` in `src/data/guild.ts`, `schedule` in `src/data/types.ts`): `oddJobs` → `minorQuests`
    (Minor Quests), with `schedule.oddJobsGold` in `src/data/guild.json` and the trait effect `oddJobs`.

## Performance

Phaser redraws everything every frame, and the game has to run on laptop graphics chips. Known issues, what was
fixed and how to measure: `docs/performance.md`. When adding or changing screens:

- **Static `Graphics` → `bakeGraphics`** (`src/ui/widgets.ts`); a static group rebuilt on change (shapes, texts,
  icons) → `bakeChildren`; shapes that change only now and then go in a `DynamicTexture` redrawn on change. A live
  `Graphics` is rebuilt and re-uploaded every frame.
- **No filters (masks, glows, `enableFilters`)** on screen objects: each renders a canvas-sized offscreen pass every
  frame. Glows use `addGlow` / `glowImage`; clipped lists use `ScrollList`.
- **Circles via `circle()`**, not `scene.add.circle` (Phaser's default is 100 segments).
- **Redraw in place with `clearScene(this)`**, never `this.children.removeAll(true)` (it destroys nothing).
- **Long lists build rows on demand** (`ScrollItem` with `make`); anything that grows with play is capped.
- **Click areas are `Zone`s**, not invisible shapes (alpha 0 is still drawn).
- **Runtime textures are freed or come from a bounded cache** (see `bakeGraphics`, `pruneLooks`).
- **Measure before and after** with the default desktop settings (Soft glow, Cut Off list edges), and update
  `docs/performance.md` when a new issue is found or fixed.
