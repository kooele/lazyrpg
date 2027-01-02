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
`tools/balance/design.json`, and run `TYPES=hydra KEEP_POWER=1 PART=apply` with its id (see `tools/balance/README.md`): the other one follows.

<!-- look -->
| Enemy | Designed Armor | Health That Needed | Reasonable Health | Armor Now | Health Now |
|---|---|---|---|---|---|
| Hydra | 140 | about 12,830 | 4,500 to 11,000 | **180** | **11,000** |
| Vampire | 200 | about 2,210 | 2,500 to 5,500 | **165** | **2,500** |
| Stone Golem | 600 | about 1,310 | 1,400 to 5,000 | **555** | **1,400** |
| Bandit Chief | 170 | about 2,260 | 800 to 2,000 | **205** | **2,000** |
| Assassin | 80 | about 1,690 | 700 to 1,600 | **90** | **1,600** |
<!-- /look -->

The first pass listed four. They were settled along with their skills (`docs/plans/enemy-skills.md`): the **Assassin** hits harder (270 to 420
P.Atk) and the **Orc Warchief** (530 to 420) and **Cave Bear** (470 to 400) less hard, and the **Spider Broodmother** poisons less, which left
room for more Health of her own. All four have the Armor they were designed with.

Some attacks are set by hand as well, where a pass would push them somewhere silly:

- **Ancient Dragon** (1,400 P.Atk) and **Adult Dragon** (1,200): less than they had, for more Health. Parties wear less Armor than they used to,
  and the breaths wiped them out.
- **Stone Golem** (1,625) and **Basilisk** (495): their fights run long because parties outwalk them, and a pass would otherwise make them hit
  harder than a dragon to shorten them.

## Every Enemy

Attack is the higher of P.Atk and M.Atk.

<!-- tables -->
### Wildlife

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Giant Rat | 1 | 16 | 5 | 0 | 430 | 95 | Fur and bones |
| Feral Dog | 1 | 12 | 10 | 5 | 550 | 120 | Thin hide, half starved |
| Grey Wolf | 3 | 10 | 20 | 10 | 720 | 150 | Fur over lean muscle |
| Dire Wolf | 7 | 9 | 40 | 20 | 1340 | 280 | Thick pelt |
| Wild Boar | 7 | 6 | 80 | 25 | 1090 | 230 | Gristle shield over the shoulders |
| Mountain Lion | 5 | 3 | 20 | 20 | 1140 | 135 | Lithe and soft-bellied: strike it first |
| Brown Bear | 12 | 2 | 80 | 40 | 3200 | 265 | Fat and heavy fur, always alone or in a pair |
| Cave Bear | 15 | 2 | 110 | 50 | 3010 | 400 | Fat and heavy fur, the biggest of its kind |
| Giant Crab | 4 | 10 | 260 | 15 | 300 | 255 | A shell to crack |
| Giant Spider | 4 | 14 | 70 | 15 | 800 | 135 | Thin chitin |
| Spider Broodmother | 14 | 1 | 140 | 50 | 950 | 170 | Old, thick chitin; one to a nest |

### Monsters

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Green Slime | 1 | 12 | 0 | 60 | 420 | 135 | Nothing to cut and nothing to break |
| Harpy | 2 | 12 | 15 | 40 | 640 | 100 | Feathers and hollow bones |
| Owlbear | 14 | 2 | 90 | 40 | 2330 | 550 | Feathers over a bear's hide |
| Griffon | 14 | 3 | 70 | 60 | 3600 | 245 | Feathers and hide |
| Basilisk | 15 | 2 | 240 | 80 | 2010 | 495 | Stony scales |
| Manticore | 20 | 2 | 100 | 70 | 7220 | 455 | A lion's hide |
| Wyvern | 23 | 3 | 180 | 80 | 3750 | 605 | Scales |
| Fire Drake | 26 | 3 | 230 | 90 | 3180 | 835 | Heavy scales, no wings to keep light for |
| Young Dragon | 40 | 2 | 300 | 120 | 11900 | 940 | Dragon scales, still growing |
| Adult Dragon | 40 | 1 | 440 | 160 | 15350 | 1200 | Dragon scales, centuries thick |
| Ancient Dragon | 40 | 1 | 560 | 200 | 13690 | 1400 | The hardest scales there are |
| Hydra | 32 | 1 | 180 (designed 140) | 80 | 11000 | 530 | Scaled body, bare necks |
| Werewolf | 9 | 3 | 60 | 60 | 2050 | 200 | Fur and muscle; it heals instead |
| Worg | 8 | 8 | 40 | 25 | 1760 | 290 | Thick pelt |

### Tribes and Giants

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Kobold | 1 | 20 | 20 | 10 | 320 | 155 | Small scales and rags |
| Goblin | 2 | 14 | 25 | 10 | 680 | 150 | Rags and scraps |
| Hobgoblin | 6 | 14 | 140 | 40 | 730 | 235 | Drilled, in scale armor behind shields |
| Hobgoblin Captain | 14 | 1 | 260 | 90 | 1290 | 395 | An officer in the best armor of the legion |
| Bugbear | 7 | 6 | 60 | 25 | 1190 | 280 | Shaggy hide |
| Gnoll | 5 | 12 | 35 | 20 | 1240 | 130 | Hide scraps, all attack |
| Orc | 7 | 15 | 80 | 30 | 1470 | 275 | Tough skin and scrap iron |
| Orc Warchief | 15 | 2 | 230 | 90 | 2680 | 420 | The tribe's best plates, taken from the dead |
| Lizardfolk | 6 | 10 | 110 | 30 | 930 | 175 | Natural scales |
| Ogre | 17 | 4 | 70 | 20 | 2520 | 590 | Fat, hide and no wits |
| Troll | 20 | 4 | 90 | 50 | 5130 | 625 | Rubbery hide; it heals instead |
| Minotaur | 21 | 2 | 120 | 80 | 6050 | 460 | Thick hide, bull-headed |
| Hill Giant | 37 | 4 | 150 | 60 | 6440 | 870 | Skin like a tree |

### Undead

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Zombie | 1 | 16 | 5 | 80 | 580 | 145 | Soft, rotten flesh |
| Skeleton | 2 | 16 | 150 | 100 | 230 | 175 | Bones: blades glance off, hammers shatter them |
| Ghoul | 4 | 12 | 20 | 60 | 720 | 190 | Gaunt, rotten flesh |
| Wight | 15 | 4 | 220 | 120 | 980 | 760 | A barrow lord in old mail |
| Wraith | 9 | 4 | 0 | 150 | 2180 | 220 | No body to armor |
| Banshee | 19 | 1 | 20 | 180 | 3250 | 400 | No body to armor |
| Vampire Spawn | 9 | 6 | 60 | 90 | 2380 | 235 | Pale skin, unnaturally tough |
| Vampire | 25 | 1 | 165 (designed 200) | 170 | 2500 | 710 | An elder of the night: steel barely marks it |
| Lich | 40 | 1 | 300 | 200 | 4610 | 2000 | Bones and wards |
| Death Knight | 37 | 4 | 500 | 160 | 1840 | 830 | Cursed black plate |

### Fiends

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Imp | 2 | 12 | 15 | 50 | 560 | 170 | Leathery little thing |
| Hellhound | 8 | 6 | 60 | 60 | 1040 | 260 | Scorched hide |
| Demon | 30 | 4 | 180 | 110 | 2600 | 950 | Hide like cooled slag |
| Pit Fiend | 40 | 1 | 400 | 200 | 7110 | 2235 | A lord of hell, plated in horn |

### Constructs

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Gargoyle | 8 | 8 | 360 | 120 | 500 | 330 | Living stone |
| Stone Golem | 24 | 3 | 555 (designed 600) | 200 | 1400 | 1625 | Carved stone: nothing but a hammer does much to it |

### Humans

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Thug | 1 | 10 | 10 | 20 | 590 | 105 | Street clothes |
| Cultist | 2 | 12 | 10 | 40 | 610 | 140 | Robes, and no fear |
| Bandit | 3 | 16 | 60 | 25 | 620 | 135 | Leather and a shield |
| Poacher | 4 | 6 | 40 | 25 | 900 | 215 | Light leather |
| Corsair | 5 | 16 | 70 | 30 | 910 | 155 | Leather, easy to swim in |
| Outcast Witch | 6 | 5 | 15 | 80 | 860 | 228 | Rags; she knows curses from both ends |
| Renegade | 8 | 14 | 120 | 40 | 990 | 375 | A soldier's mail |
| Bandit Chief | 10 | 1 | 205 (designed 170) | 70 | 2000 | 260 | Good mail and a shield |
| Renegade Captain | 12 | 1 | 270 | 90 | 1540 | 255 | An officer's mail and shield |
| Assassin | 12 | 4 | 90 (designed 80) | 70 | 1600 | 420 | Light leather, not to be caught |
| Necromancer | 14 | 1 | 25 | 130 | 750 | 280 | Robes; death is their trade |
| Black Knight | 16 | 4 | 420 | 120 | 1530 | 380 | Full black plate and a shield |
| Warlord | 20 | 1 | 380 | 140 | 2810 | 685 | Masterwork plate |
<!-- /tables -->
