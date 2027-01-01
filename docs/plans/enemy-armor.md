# Enemy Armor and Resist

Armor and Resist say what an enemy is made of. The balance pass leaves them alone and makes an enemy stronger or weaker by its
Health, so they can be changed by hand in `tools/balance/design.json` and the next pass will fit Health around them.

## How they were chosen

- **Armor runs from 0 to 600, Resist from 0 to 200.** Each point of Armor is +1% effective Health: at 100 an enemy takes half
  damage, at 300 a quarter, at 600 a seventh.
- **High Armor is for what a hammer breaks:** shells, scales, bones, stone and plate. A Mace ignores half of it, so next to a Sword
  it pulls ahead from about 70 Armor up: 14% more damage at 150, 24% at 250 and 40% at 600. Sunder and Focus work the same way.
- **Low Armor is for soft and quick targets.** Flat penetration counts for the most there: 20 P.Pen from a pair of Fine daggers is
  20% more damage at 20 Armor, 14% at 60 and 3% at 600. So fragile enemies have a little Armor rather than none.
- **None at all** is for what has no body to protect (Green Slimes, Wraiths): no penetration helps there.
- **Those who come alone, lead others or are elite have more of both** than those who come in packs of the same make.
- **Resist is will and nature:** beasts have little, officers and old monsters more, and the undead, demons and dragons the most.

## For a Look

These needed Health that didn't suit them at the Armor they were designed with, so the pass gave them reasonable Health and moved
their Armor instead. To settle one by hand, change its `armor`, or its `health` range if the number is fine after all, in
`tools/balance/design.json`, and run `KEEP_POWER=1 PART=apply` (see `tools/balance/README.md`): the other one follows.

<!-- look -->
| Enemy | Designed Armor | Health That Needed | Reasonable Health | Armor Now | Health Now |
|---|---|---|---|---|---|
| Cave Bear | 110 | about 2,440 | 2,700 to 4,500 | **90** | **2,700** |
| Spider Broodmother | 140 | about 570 | 800 to 2,500 | **70** | **800** |
| Orc Warchief | 230 | about 1,730 | 1,900 to 3,500 | **200** | **1,900** |
| Assassin | 80 | about 1,910 | 700 to 1,600 | **115** | **1,600** |
<!-- /look -->

- **Assassin:** dies fast for its strength, so it needs more Health than a light fighter should have. More P.Atk would suit it better.
- **Spider Broodmother:** most of her strength is the two spiders she hatches, which leaves little for herself. Her Armor is now no
  better than theirs. Hatching one spider, or weaker ones, would make room for a tougher mother.
- **Orc Warchief** and **Cave Bear:** hit so hard that they came out with less Health than an Orc and a Brown Bear. Less P.Atk would give
  them room for both.

Three more were set by hand:

- **Ancient Dragon** and **Adult Dragon:** P.Atk 1,840 to 1,500 and 1,640 to 1,450 (M.Atk in step). Parties wear less Armor than they used
  to, and the breaths wiped them out: a level-25 party scored 4% against the Ancient Dragon.
- **Stone Golem:** keeps its P.Atk of 1,625. Its fights run long because parties outwalk it, and a pass would otherwise make it hit harder
  than a dragon to shorten them.

## Every Enemy

Attack is the higher of P.Atk and M.Atk.

<!-- tables -->
### Wildlife

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Giant Rat | 1 | 16 | 5 | 0 | 400 | 70 | Fur and bones |
| Feral Dog | 1 | 12 | 10 | 5 | 620 | 125 | Thin hide, half starved |
| Grey Wolf | 4 | 10 | 20 | 10 | 910 | 165 | Fur over lean muscle |
| Dire Wolf | 8 | 9 | 40 | 20 | 1960 | 285 | Thick pelt |
| Wild Boar | 8 | 6 | 80 | 25 | 1610 | 230 | Gristle shield over the shoulders |
| Mountain Lion | 6 | 3 | 20 | 20 | 1380 | 140 | Lithe and soft-bellied: strike it first |
| Brown Bear | 13 | 2 | 80 | 40 | 2760 | 280 | Fat and heavy fur, always alone or in a pair |
| Cave Bear | 16 | 2 | 90 (designed 110) | 50 | 2700 | 470 | Fat and heavy fur, the biggest of its kind |
| Giant Crab | 4 | 10 | 260 | 15 | 410 | 255 | A shell to crack |
| Giant Spider | 4 | 14 | 70 | 15 | 780 | 115 | Thin chitin |
| Spider Broodmother | 14 | 1 | 70 (designed 140) | 50 | 800 | 170 | Old, thick chitin; one to a nest |

### Monsters

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Green Slime | 1 | 12 | 0 | 60 | 420 | 135 | Nothing to cut and nothing to break |
| Harpy | 2 | 12 | 15 | 40 | 870 | 100 | Feathers and hollow bones |
| Owlbear | 15 | 2 | 90 | 40 | 2960 | 555 | Feathers over a bear's hide |
| Griffon | 14 | 3 | 70 | 60 | 4380 | 245 | Feathers and hide |
| Basilisk | 16 | 2 | 240 | 80 | 1880 | 495 | Stony scales |
| Manticore | 22 | 2 | 100 | 70 | 7230 | 485 | A lion's hide |
| Wyvern | 26 | 3 | 180 | 80 | 5240 | 605 | Scales |
| Fire Drake | 30 | 3 | 230 | 90 | 4780 | 835 | Heavy scales, no wings to keep light for |
| Young Dragon | 40 | 2 | 300 | 120 | 10530 | 940 | Dragon scales, still growing |
| Adult Dragon | 40 | 1 | 440 | 160 | 16640 | 1450 | Dragon scales, centuries thick |
| Ancient Dragon | 40 | 1 | 560 | 200 | 18310 | 1500 | The hardest scales there are |
| Hydra | 35 | 1 | 140 | 80 | 10390 | 530 | Scaled body, bare necks |
| Werewolf | 10 | 3 | 60 | 60 | 1810 | 165 | Fur and muscle; it heals instead |
| Worg | 8 | 8 | 40 | 25 | 2260 | 290 | Thick pelt |

### Tribes and Giants

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Kobold | 1 | 20 | 20 | 10 | 420 | 155 | Small scales and rags |
| Goblin | 2 | 14 | 25 | 10 | 720 | 150 | Rags and scraps |
| Hobgoblin | 7 | 14 | 140 | 40 | 990 | 235 | Drilled, in scale armor behind shields |
| Hobgoblin Captain | 14 | 1 | 260 | 90 | 1540 | 395 | An officer in the best armor of the legion |
| Bugbear | 8 | 6 | 60 | 25 | 1210 | 280 | Shaggy hide |
| Gnoll | 5 | 12 | 35 | 20 | 1220 | 130 | Hide scraps, all attack |
| Orc | 8 | 15 | 80 | 30 | 1740 | 275 | Tough skin and scrap iron |
| Orc Warchief | 16 | 2 | 200 (designed 230) | 90 | 1900 | 530 | The tribe's best plates, taken from the dead |
| Lizardfolk | 6 | 10 | 110 | 30 | 970 | 185 | Natural scales |
| Ogre | 18 | 4 | 70 | 20 | 3390 | 600 | Fat, hide and no wits |
| Troll | 22 | 4 | 90 | 50 | 5000 | 625 | Rubbery hide; it heals instead |
| Minotaur | 23 | 2 | 120 | 80 | 6660 | 460 | Thick hide, bull-headed |
| Hill Giant | 40 | 4 | 150 | 60 | 7330 | 870 | Skin like a tree |

### Undead

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Zombie | 1 | 16 | 5 | 80 | 850 | 120 | Soft, rotten flesh |
| Skeleton | 2 | 16 | 150 | 100 | 300 | 175 | Bones: blades glance off, hammers shatter them |
| Ghoul | 4 | 12 | 20 | 60 | 770 | 195 | Gaunt, rotten flesh |
| Wight | 16 | 4 | 220 | 120 | 1980 | 760 | A barrow lord in old mail |
| Wraith | 10 | 4 | 0 | 150 | 2040 | 240 | No body to armor |
| Banshee | 19 | 1 | 20 | 180 | 4420 | 400 | No body to armor |
| Vampire Spawn | 11 | 6 | 60 | 90 | 2300 | 235 | Pale skin, unnaturally tough |
| Vampire | 28 | 1 | 200 | 170 | 2820 | 1260 | An elder of the night: steel barely marks it |
| Lich | 40 | 1 | 300 | 200 | 7940 | 2000 | Bones and wards |
| Death Knight | 40 | 4 | 500 | 160 | 4570 | 830 | Cursed black plate |

### Fiends

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Imp | 2 | 12 | 15 | 50 | 630 | 170 | Leathery little thing |
| Hellhound | 9 | 6 | 60 | 60 | 1540 | 260 | Scorched hide |
| Demon | 33 | 4 | 180 | 110 | 5750 | 950 | Hide like cooled slag |
| Pit Fiend | 40 | 1 | 400 | 200 | 8820 | 2235 | A lord of hell, plated in horn |

### Constructs

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Gargoyle | 9 | 8 | 360 | 120 | 610 | 330 | Living stone |
| Stone Golem | 26 | 3 | 600 | 200 | 2020 | 1625 | Carved stone: nothing but a hammer does much to it |

### Humans

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Thug | 1 | 10 | 10 | 20 | 690 | 105 | Street clothes |
| Cultist | 2 | 12 | 10 | 40 | 640 | 140 | Robes, and no fear |
| Bandit | 3 | 16 | 60 | 25 | 720 | 135 | Leather and a shield |
| Poacher | 4 | 6 | 40 | 25 | 730 | 215 | Light leather |
| Corsair | 5 | 16 | 70 | 30 | 880 | 155 | Leather, easy to swim in |
| Outcast Witch | 6 | 5 | 15 | 80 | 600 | 228 | Rags; she knows curses from both ends |
| Renegade | 8 | 14 | 120 | 40 | 1100 | 375 | A soldier's mail |
| Bandit Chief | 10 | 1 | 170 | 70 | 1770 | 260 | Good mail and a shield |
| Renegade Captain | 12 | 1 | 270 | 90 | 1590 | 255 | An officer's mail and shield |
| Assassin | 12 | 4 | 115 (designed 80) | 70 | 1600 | 270 | Light leather, not to be caught |
| Necromancer | 14 | 1 | 25 | 130 | 970 | 360 | Robes; death is their trade |
| Black Knight | 16 | 4 | 420 | 120 | 1840 | 380 | Full black plate and a shield |
| Warlord | 20 | 1 | 380 | 140 | 2290 | 685 | Masterwork plate |
<!-- /tables -->
