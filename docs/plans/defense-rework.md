# Defense Rework: Armor, Monster Defense and Simpler Stats (Plan)

Status: proposed. Nothing here is built yet. Open choices are under [Decisions](#decisions).

## Goals

- An adventurer grows in four stats: Health, Mana, P.Atk and M.Atk. Defense comes from what they wear.
- Mail and Plate are the same step up from Leather at every quality.
- A monster's Defense says what it is made of, on the same scale as armor: 0 for a rat, 500 for an ancient dragon.
  Balance passes leave it alone.

## 1. Adventurer Stats

| Stat | Level 1 | Per Level Now | Per Level New |
|---|---|---|---|
| Health | 500 | 50 | 75 |
| Mana | 200 | 10 | 12 |
| P.Atk, M.Atk | 100 | 10 | 12 |
| Defense | 25 → **0** | 5 | none |
| Resist | 25 → **50** | 5 | none |

- **Talents go:** grades, rolls, the tags on every hiring screen, sorting by talent, and talent in wages and slave
  prices (traits still count there).
- **The Body tab goes.** All 26 skill points go into skills and passives: up to 23 for tree skills, and the Warrior trees
  alone hold 31 ranks, the Mage trees 39.
- **Why growth goes up:** the party loses innate Defense, Body points and the better-than-C talents a trained party has.
  The table shows which level of today's party the new one fights like, by the strength model (Health, attacks and
  Defense only: the points freed from Body, 3 to 10 a member at level 20, buy skills on top of this).

| Level | Growth As Now | Growth as Proposed |
|---|---|---|
| 5 | 4.3 | 4.7 |
| 10 | 7.6 | 9.0 |
| 15 | 12.3 | 13.9 |
| 20 | 14.7 | 16.8 |
| 25 | 17.4 | 20.3 |

- **Resist** has no gear behind it, so without growth it is one number for everyone. 50 shrugs off 33% of debuffs, about
  what a level-5 adventurer does now (20% at level 1, 55-58% at level 20).
- **Custom recruits** cost renown for talent steps now. Instead: a flat 100 renown (an all-C design costs 91 today) plus
  the traits picked, as now.
- **Shield Slam** hits for 60% P.Atk + 120% Defense, so it gets about 30% weaker at level 20 and stays the same at level 1.
  Left as it is unless it feels bad in play.

## 2. Armor

**Why Plate starts weak today.** Damage taken is 100 / (100 + Defense). Plate multiplies the Defense part (×1.8) but not
the 100, and at low quality the 100 is most of the sum. A greatsword wielder in Plate has 1.28 times the effective Health
of one in Leather at level 1 in Crude, and 1.61 times at level 20 in Masterwork. Taking innate Defense away doesn't fix it
on its own (1.18 at Crude, 1.54 at Masterwork).

**The fix:** multiply the 100 too. For Plate to be 1.5 times Leather, its Defense must be 1.5 × Leather's + 50. So heavier
armor gets a flat amount that quality doesn't scale, and the ×1.4 and ×1.8 modifiers go:

> Defense = flat + per quality × quality (Crude 1, Common 2, Fine 4, Masterwork 7)

| Armor | Flat | Per Quality | Crude | Common | Fine | Masterwork | Effective Health vs. Leather |
|---|---|---|---|---|---|---|---|
| Leather | 0 | 40 | 40 | 80 | 160 | 280 | ×1 |
| Mail | 25 | 50 | 75 | 125 | 225 | 375 | **×1.25 at every quality** |
| Plate | 50 | 60 | 110 | 170 | 290 | 470 | **×1.5 at every quality** |

- **Shields** stay +10 × quality, now simply added. With one, Plate is ×1.47 at Crude and ×1.42 at Masterwork.
- **No Armor** is 0 Defense; its ×0.6 modifier goes.
- **Mana costs stay** (×0.9, ×0.7, ×0.5), so the trade between protection and spellcasting is now the same all game too.
- **Penetration still favors light armor:** against 50% P.Pen, Plate is worth ×1.29 at Crude and ×1.40 at Masterwork.
- **On the gear cards** a piece shows its total: "Base: +170 Def".

## 3. Monster Defense

- **By hand, from what it is made of:** 0-10 bare skin, small animals, spirits; 10-80 fur and hide; 80-250 shell and
  scales; 250-400 stone; 300, 400 and 500 for the three dragons.
- **Humans and humanoids wear the armor players do**, so a Renegade in Common Mail has 125, like a member in Common Mail.
- **Health makes up the difference.** Starting Health below keeps each type as hard to kill as today: Health now × (100 +
  Defense now) / (100 + new Defense). The balance pass then moves it from there, since the party changes too.

### What Changes in the Balance Pass

Today's pass already leaves most Defense alone (only human casters get theirs rewritten), but it scales Health and
attacks together. New rules:

- **Strength corrections go to Health only.** Strength is √(Health × damage), so making a type 10% stronger takes 21%
  more Health.
- **Attacks move only for fight length,** when a type's fights run outside the allowed range. Without that, nothing could
  bring a fight back to length.
- **Defense is never written.** The pass ends with a list of values that look wrong, for a person to decide on. A type is
  listed when:
  - its Health ends up under 0.4 or over 2.5 times what is usual for its level,
  - its fights are still outside the length range after its attacks moved as far as allowed, or
  - the reference builds disagree on its strength by more than 1.6 times.

At the starting values one type is already on that list: the **Stone Golem**. At 400 Defense it has 1,940 Health, 0.36 times
the usual for its level and less than a Brown Bear's. Today it is right at the edge (0.40, at 320 Defense and 2,310 Health).

## Build Order

1. **Armor and stats:** `stats.json`, `equipment.json` (a new `flat` field on armor), `gear.ts`, `character.ts`; talent and
   Body removed from data, screens, NPC builds, prices, recruits and the Guide.
2. **Saves:** still the 0.4 line, so old saves must load. The loader drops `talents` and `body`, and the Body points are free
   to spend again.
3. **Reference builds:** longer skill lists, since each now has 23 points for tree skills by level 25 and lists 9 to 16.
4. **Monsters:** the table below into `enemies.json`.
5. **Balance tools:** Health-only corrections and the Defense list in `factors.sim.ts` and `groupfit.sim.ts`.
6. **A full balance pass** (all six steps in `tools/balance/README.md`), since skill factors, enemy power and quest skulls
   all depend on the party.

New tests: Mail and Plate keep their ratio to Leather at every quality; every enemy's Defense is 0 to 500; a human's Defense
is what their gear gives.

## Decisions

1. **Resist:** 50 for everyone at every level (proposed), or keep today's 25, which lets late enemies' debuffs land 80% of
   the time at level 20 (42-45% now, 67% at 50 Resist).
2. **Growth:** 75 / 12 / 12 / 12 (proposed), or stay at 50 / 10 / 10 / 10 and let the pass weaken enemies more.
3. **Plate's edge:** ×1.25 and ×1.5 (proposed, about the middle of today's range), or wider.

## Enemy Defense Table

### Wildlife

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Giant Rat | 1 | 10 | **0** | Small, bare fur | 440 | 480 |
| Feral Dog | 1 | 15 | **0** | Small, bare fur | 580 | 670 |
| Grey Wolf | 2 | 20 | **10** | Fur | 940 | 1030 |
| Mountain Lion | 5 | 20 | **10** | Fur | 1570 | 1710 |
| Giant Spider | 1 | 30 | **20** | Thin shell | 920 | 1000 |
| Dire Wolf | 6 | 30 | **30** | Thick fur | 1820 | 1820 |
| Wild Boar | 6 | 50 | **50** | Gristle plate | 1590 | 1590 |
| Brown Bear | 12 | 60 | **60** | Hide and fat | 3380 | 3380 |
| Spider Broodmother | 12 | 70 | **80** | Thick shell | 1120 | 1060 |
| Cave Bear | 15 | 70 | **80** | Hide and fat | 3010 | 2840 |
| Giant Crab | 3 | 160 | **150** | Shell | 600 | 620 |

### Monsters

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Green Slime | 1 | 0 | **0** | Ooze | 420 | 420 |
| Harpy | 1 | 20 | **10** | Feathers | 820 | 890 |
| Worg | 7 | 35 | **30** | Thick fur | 2150 | 2230 |
| Werewolf | 12 | 60 | **50** | Hide | 2800 | 2990 |
| Griffon | 13 | 50 | **50** | Feathers and hide | 4730 | 4730 |
| Owlbear | 15 | 60 | **70** | Hide and fat | 3170 | 2980 |
| Manticore | 20 | 80 | **80** | Hide | 5800 | 5800 |
| Basilisk | 15 | 140 | **150** | Scales | 2240 | 2150 |
| Hydra | 28 | 110 | **160** | Scales | 6770 | 5470 |
| Wyvern | 28 | 110 | **180** | Scales | 7530 | 5650 |
| Fire Drake | 26 | 160 | **240** | Heavy scales | 4940 | 3780 |
| Young Dragon | 40 | 230 | **300** | Dragon scales | 7140 | 5890 |
| Adult Dragon | 40 | 330 | **400** | Dragon scales | 13560 | 11660 |
| Ancient Dragon | 40 | 420 | **500** | Dragon scales | 15160 | 13140 |

### Tribes and Giants

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Kobold | 1 | 30 | **20** | Thin scales | 420 | 460 |
| Goblin | 1 | 35 | **20** | Goblin-Made Leather | 670 | 750 |
| Gnoll | 3 | 45 | **30** | Hide and scraps | 1320 | 1470 |
| Bugbear | 6 | 50 | **30** | Hide | 1200 | 1380 |
| Orc | 6 | 80 | **60** | Tough hide, scraps | 1300 | 1460 |
| Ogre | 14 | 50 | **60** | Thick hide | 3360 | 3150 |
| Lizardfolk | 3 | 90 | **80** | Scales | 990 | 1050 |
| Minotaur | 20 | 80 | **80** | Thick hide | 6800 | 6800 |
| Troll | 23 | 60 | **80** | Thick hide | 6480 | 5760 |
| Hobgoblin | 5 | 130 | **85** | Crude Mail, shield | 950 | 1180 |
| Hill Giant | 27 | 90 | **120** | Giant's hide | 8840 | 7630 |
| Orc Warchief | 15 | 170 | **125** | Common Mail | 2440 | 2930 |
| Hobgoblin Captain | 12 | 190 | **145** | Common Mail, shield | 1800 | 2130 |

### Undead

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Zombie | 1 | 10 | **0** | Dead flesh | 700 | 770 |
| Wraith | 10 | 20 | **0** | Spirit (half Physical damage) | 2290 | 2750 |
| Banshee | 15 | 40 | **0** | Spirit (half Physical damage) | 3800 | 5320 |
| Ghoul | 2 | 30 | **10** | Dead flesh | 770 | 910 |
| Vampire Spawn | 9 | 70 | **40** | Undead toughness | 1960 | 2380 |
| Skeleton | 1 | 60 | **50** | Rusted Mail | 410 | 440 |
| Vampire | 28 | 150 | **120** | Undead toughness | 4570 | 5190 |
| Wight | 13 | 150 | **125** | Common Mail | 2070 | 2300 |
| Lich | 40 | 160 | **150** | Wards | 8560 | 8900 |
| Death Knight | 32 | 420 | **470** | Masterwork Plate | 2900 | 2650 |

### Fiends

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Imp | 1 | 25 | **10** | Small, thin hide | 610 | 690 |
| Hellhound | 7 | 60 | **50** | Hide | 1570 | 1670 |
| Demon | 26 | 130 | **160** | Demon hide | 4800 | 4250 |
| Pit Fiend | 40 | 280 | **300** | Demon scales | 9010 | 8560 |

### Constructs

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Gargoyle | 8 | 220 | **250** | Living stone | 790 | 720 |
| Stone Golem | 27 | 320 | **400** | Solid stone | 2310 | 1940 |

### Humans

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Thug | 1 | 15 | **0** | No Armor | 670 | 770 |
| Cultist | 2 | 18 | **0** | No Armor | 840 | 990 |
| Outcast Witch | 6 | 30 | **0** | No Armor | 750 | as an adventurer |
| Necromancer | 14 | 54 | **0** | No Armor | 1150 | as an adventurer |
| Poacher | 4 | 70 | **40** | Crude Leather | 1090 | 1320 |
| Bandit | 3 | 75 | **50** | Crude Leather, shield | 790 | 920 |
| Corsair | 5 | 105 | **80** | Common Leather | 1000 | 1140 |
| Renegade | 8 | 168 | **125** | Common Mail | 1300 | 1550 |
| Bandit Chief | 10 | 210 | **145** | Common Mail, shield | 1450 | 1830 |
| Assassin | 12 | 200 | **160** | Fine Leather | 1430 | 1650 |
| Renegade Captain | 12 | 336 | **265** | Fine Mail, shield | 1370 | 1640 |
| Warlord | 20 | 432 | **290** | Fine Plate | 1910 | 2610 |
| Black Knight | 16 | 486 | **330** | Fine Plate, shield | 1570 | 2140 |
