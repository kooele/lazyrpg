# Defense Rework: Armor, Monster Defense and Simpler Stats (Plan)

Status: proposed. Nothing here is built yet. The armor numbers are settled; open choices are under
[Decisions](#decisions).

## Goals

- An adventurer grows in four stats: Health, Mana, P.Atk and M.Atk. Defense comes from their gear.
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
| 5 | 4.4 | 4.8 |
| 10 | 7.6 | 9.1 |
| 15 | 12.4 | 14.0 |
| 20 | 14.9 | 17.0 |
| 25 | 17.7 | 20.7 |

- **Resist** has no gear behind it, so without growth it is one number for everyone. 50 shrugs off 33% of debuffs, about
  what a level-5 adventurer does now (20% at level 1, 55-58% at level 20).
- **Custom recruits** cost renown for talent steps now. Instead: a flat 100 renown (an all-C design costs 91 today) plus
  the traits picked, as now.
- **Shield Slam** hits for 60% P.Atk + 120% Defense. A Plate wearer has much less Defense than before (228 instead of 612 at
  level 20), so it would lose 37-47% of its damage. Raising it to 240% Defense keeps it within 6% of today at level 1 and
  about 20% under at level 20.

## 2. Armor

**Quality gives Defense, and armor type multiplies Health:**

| Armor | Defense (Crude / Common / Fine / Masterwork) | Health | Mana |
|---|---|---|---|
| Leather | 40 / 80 / 160 / 280 | ×1 | ×0.9 |
| Mail | 40 / 80 / 160 / 280 | **×1.2** | ×0.7 |
| Plate | 40 / 80 / 160 / 280 | **×1.5** | ×0.5 |
| No Armor | 0 | ×1 | ×1 |

**Why:** today Mail and Plate multiply Defense (×1.4 and ×1.8). Damage taken is 100 / (100 + Defense), and the 100 isn't
multiplied, so heavy armor is worth less the lower the Defense: Plate is 1.28 times as tough as Leather in Crude at level 1
and 1.61 times in Masterwork at level 20 (Mail 1.14 and 1.31). Multiplying Health gives the same ratio everywhere: at every
quality and level, with a shield, and against penetration.

How tough each makes a member, as a multiple of their Health with no armor:

| Armor | Crude | Common | Fine | Masterwork |
|---|---|---|---|---|
| Leather | 1.4 | 1.8 | 2.6 | 3.8 |
| Mail | 1.68 | 2.16 | 3.12 | 4.56 |
| Plate | 2.1 | 2.7 | 3.9 | 5.7 |

- **No new rules needed:** every armor gets `"base": { "defense": 40 }`, the Defense modifiers go, and Mail and Plate get
  `"health": 1.2` and `"health": 1.5`. No Armor loses its ×0.6 Defense modifier.
- **Shields** stay +10 × quality.
- **Heavier armor no longer shows more Defense.** Penetration and Corrode work equally well against all three.
- **Heals cover less of a Plate wearer's bar:** Heal restores a set amount, and their Health is half again as much.

## 3. Monster Defense

- **By hand, from what it is made of:** 0-10 bare skin, small animals, spirits; 10-80 fur and hide; 80-250 shell and
  scales; 250-400 stone; 300, 400 and 500 for the three dragons.
- **Humans and humanoids wear the armor players do**, so a Renegade in Common Mail has 80, like a member in
  Common Mail. Their heavier armor shows as more Health.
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

At the starting values three types are already on that list, all for low Health: the **Stone Golem** (0.36 times the usual
for its level, at 400 Defense and 1,940 Health), the **Spider Broodmother** (0.39, though her brood fights for her) and
the **Gargoyle** (just under 0.40).

## Build Order

1. **Armor and stats:** `stats.json`, `equipment.json`, `gear.ts`, `character.ts`, Shield Slam in `skills.json`; talent and
   Body removed from data, screens, NPC builds, prices, recruits and the Guide.
2. **Saves:** still the 0.4 line, so old saves must load. The loader drops `talents` and `body`, and the Body points are free
   to spend again.
3. **Reference builds:** longer skill lists, since each now has 23 points for tree skills by level 25 and lists 9 to 16.
4. **Monsters:** the table below into `enemies.json`.
5. **Balance tools:** Health-only corrections and the Defense list in `factors.sim.ts` and `groupfit.sim.ts`.
6. **A full balance pass** (all six steps in `tools/balance/README.md`), since skill factors, enemy power and quest skulls
   all depend on the party.

New tests: Mail and Plate are 1.2 and 1.5 times as tough as Leather at every quality; every enemy's Defense is 0 to 500; a
human's Defense is what their gear gives.

## Decisions

1. **Resist:** 50 for everyone at every level (proposed), or keep today's 25, which lets late enemies' debuffs land 80% of
   the time at level 20 (42-45% now, 67% at 50 Resist).
2. **Growth:** 75 / 12 / 12 / 12 (proposed), or stay at 50 / 10 / 10 / 10 and let the pass weaken enemies more.
3. **Shield Slam:** 240% Defense (proposed), or leave it at 120% and let it get weaker.

Settled: quality gives Defense and armor type multiplies Health, ×1.2 for Mail and ×1.5 for Plate.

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
| Hobgoblin | 5 | 130 | **50** | Crude Mail, shield | 950 | 1460 |
| Orc | 6 | 80 | **60** | Tough hide, scraps | 1300 | 1460 |
| Ogre | 14 | 50 | **60** | Thick hide | 3360 | 3150 |
| Lizardfolk | 3 | 90 | **80** | Scales | 990 | 1050 |
| Orc Warchief | 15 | 170 | **80** | Common Mail | 2440 | 3660 |
| Minotaur | 20 | 80 | **80** | Thick hide | 6800 | 6800 |
| Troll | 23 | 60 | **80** | Thick hide | 6480 | 5760 |
| Hobgoblin Captain | 12 | 190 | **100** | Common Mail, shield | 1800 | 2610 |
| Hill Giant | 27 | 90 | **120** | Giant's hide | 8840 | 7630 |

### Undead

| Enemy | Level | Defense Now | New | Why | Health Now | Starting Health |
|---|---|---|---|---|---|---|
| Zombie | 1 | 10 | **0** | Dead flesh | 700 | 770 |
| Wraith | 10 | 20 | **0** | Spirit (half Physical damage) | 2290 | 2750 |
| Banshee | 15 | 40 | **0** | Spirit (half Physical damage) | 3800 | 5320 |
| Ghoul | 2 | 30 | **10** | Dead flesh | 770 | 910 |
| Skeleton | 1 | 60 | **20** | Rusted Mail | 410 | 550 |
| Vampire Spawn | 9 | 70 | **40** | Undead toughness | 1960 | 2380 |
| Wight | 13 | 150 | **80** | Common Mail | 2070 | 2880 |
| Vampire | 28 | 150 | **120** | Undead toughness | 4570 | 5190 |
| Lich | 40 | 160 | **150** | Wards | 8560 | 8900 |
| Death Knight | 32 | 420 | **280** | Masterwork Plate | 2900 | 3970 |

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
| Renegade | 8 | 168 | **80** | Common Mail | 1300 | 1940 |
| Bandit Chief | 10 | 210 | **100** | Common Mail, shield | 1450 | 2250 |
| Assassin | 12 | 200 | **160** | Fine Leather | 1430 | 1650 |
| Warlord | 20 | 432 | **160** | Fine Plate | 1910 | 3910 |
| Renegade Captain | 12 | 336 | **200** | Fine Mail, shield | 1370 | 1990 |
| Black Knight | 16 | 486 | **200** | Fine Plate, shield | 1570 | 3070 |
