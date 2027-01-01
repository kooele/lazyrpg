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
None.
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
| Giant Rat | 1 | 16 | 5 | 0 | 450 | 95 | Fur and bones |
| Feral Dog | 1 | 12 | 10 | 5 | 630 | 120 | Thin hide, half starved |
| Grey Wolf | 3 | 10 | 20 | 10 | 940 | 150 | Fur over lean muscle |
| Dire Wolf | 7 | 9 | 40 | 20 | 1650 | 280 | Thick pelt |
| Wild Boar | 7 | 6 | 80 | 25 | 1350 | 230 | Gristle shield over the shoulders |
| Mountain Lion | 6 | 3 | 20 | 20 | 1200 | 135 | Lithe and soft-bellied: strike it first |
| Brown Bear | 13 | 2 | 80 | 40 | 2750 | 265 | Fat and heavy fur, always alone or in a pair |
| Cave Bear | 16 | 2 | 110 | 50 | 2860 | 400 | Fat and heavy fur, the biggest of its kind |
| Giant Crab | 4 | 10 | 260 | 15 | 350 | 255 | A shell to crack |
| Giant Spider | 3 | 14 | 70 | 15 | 790 | 135 | Thin chitin |
| Spider Broodmother | 14 | 1 | 140 | 50 | 860 | 170 | Old, thick chitin; one to a nest |

### Monsters

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Green Slime | 1 | 12 | 0 | 60 | 450 | 135 | Nothing to cut and nothing to break |
| Harpy | 2 | 12 | 15 | 40 | 790 | 100 | Feathers and hollow bones |
| Owlbear | 15 | 2 | 90 | 40 | 2430 | 550 | Feathers over a bear's hide |
| Griffon | 14 | 3 | 70 | 60 | 3910 | 245 | Feathers and hide |
| Basilisk | 16 | 2 | 240 | 80 | 3040 | 495 | Stony scales |
| Manticore | 22 | 2 | 100 | 70 | 5880 | 455 | A lion's hide |
| Wyvern | 26 | 3 | 180 | 80 | 4140 | 605 | Scales |
| Fire Drake | 29 | 3 | 230 | 90 | 3810 | 835 | Heavy scales, no wings to keep light for |
| Young Dragon | 40 | 2 | 300 | 120 | 10810 | 940 | Dragon scales, still growing |
| Adult Dragon | 40 | 1 | 440 | 160 | 13370 | 1200 | Dragon scales, centuries thick |
| Ancient Dragon | 40 | 1 | 560 | 200 | 14520 | 1400 | The hardest scales there are |
| Hydra | 35 | 1 | 140 | 80 | 10860 | 530 | Scaled body, bare necks |
| Werewolf | 10 | 3 | 60 | 60 | 1960 | 200 | Fur and muscle; it heals instead |
| Worg | 8 | 8 | 40 | 25 | 1980 | 290 | Thick pelt |

### Tribes and Giants

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Kobold | 1 | 20 | 20 | 10 | 380 | 155 | Small scales and rags |
| Goblin | 2 | 14 | 25 | 10 | 660 | 150 | Rags and scraps |
| Hobgoblin | 6 | 14 | 140 | 40 | 820 | 235 | Drilled, in scale armor behind shields |
| Hobgoblin Captain | 15 | 1 | 260 | 90 | 1500 | 395 | An officer in the best armor of the legion |
| Bugbear | 7 | 6 | 60 | 25 | 1240 | 280 | Shaggy hide |
| Gnoll | 5 | 12 | 35 | 20 | 1290 | 130 | Hide scraps, all attack |
| Orc | 7 | 15 | 80 | 30 | 1620 | 275 | Tough skin and scrap iron |
| Orc Warchief | 15 | 2 | 230 | 90 | 2100 | 420 | The tribe's best plates, taken from the dead |
| Lizardfolk | 6 | 10 | 110 | 30 | 970 | 175 | Natural scales |
| Ogre | 17 | 4 | 70 | 20 | 2700 | 590 | Fat, hide and no wits |
| Troll | 22 | 4 | 90 | 50 | 4660 | 625 | Rubbery hide; it heals instead |
| Minotaur | 23 | 2 | 120 | 80 | 6230 | 460 | Thick hide, bull-headed |
| Hill Giant | 39 | 4 | 150 | 60 | 6220 | 870 | Skin like a tree |

### Undead

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Zombie | 1 | 16 | 5 | 80 | 670 | 145 | Soft, rotten flesh |
| Skeleton | 1 | 16 | 150 | 100 | 260 | 175 | Bones: blades glance off, hammers shatter them |
| Ghoul | 3 | 12 | 20 | 60 | 760 | 190 | Gaunt, rotten flesh |
| Wight | 15 | 4 | 220 | 120 | 1060 | 760 | A barrow lord in old mail |
| Wraith | 10 | 4 | 0 | 150 | 2240 | 220 | No body to armor |
| Banshee | 19 | 1 | 20 | 180 | 3710 | 400 | No body to armor |
| Vampire Spawn | 10 | 6 | 60 | 90 | 2370 | 235 | Pale skin, unnaturally tough |
| Vampire | 28 | 1 | 200 | 170 | 2610 | 710 | An elder of the night: steel barely marks it |
| Lich | 40 | 1 | 300 | 200 | 6550 | 2000 | Bones and wards |
| Death Knight | 39 | 4 | 500 | 160 | 2220 | 830 | Cursed black plate |

### Fiends

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Imp | 2 | 12 | 15 | 50 | 610 | 170 | Leathery little thing |
| Hellhound | 8 | 6 | 60 | 60 | 1230 | 260 | Scorched hide |
| Demon | 32 | 4 | 180 | 110 | 3890 | 950 | Hide like cooled slag |
| Pit Fiend | 40 | 1 | 400 | 200 | 7240 | 2235 | A lord of hell, plated in horn |

### Constructs

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Gargoyle | 8 | 8 | 360 | 120 | 510 | 330 | Living stone |
| Stone Golem | 26 | 3 | 600 | 200 | 1620 | 1625 | Carved stone: nothing but a hammer does much to it |

### Humans

| Enemy | Level | Most in a Group | Armor | Resist | Health | Attack | Why |
|---|---|---|---|---|---|---|---|
| Thug | 1 | 10 | 10 | 20 | 660 | 105 | Street clothes |
| Cultist | 2 | 12 | 10 | 40 | 790 | 140 | Robes, and no fear |
| Bandit | 3 | 16 | 60 | 25 | 740 | 135 | Leather and a shield |
| Poacher | 4 | 6 | 40 | 25 | 930 | 215 | Light leather |
| Corsair | 5 | 16 | 70 | 30 | 1010 | 155 | Leather, easy to swim in |
| Outcast Witch | 6 | 5 | 15 | 80 | 820 | 228 | Rags; she knows curses from both ends |
| Renegade | 8 | 14 | 120 | 40 | 1130 | 375 | A soldier's mail |
| Bandit Chief | 10 | 1 | 170 | 70 | 1920 | 260 | Good mail and a shield |
| Renegade Captain | 12 | 1 | 270 | 90 | 1550 | 255 | An officer's mail and shield |
| Assassin | 12 | 4 | 80 | 70 | 1560 | 420 | Light leather, not to be caught |
| Necromancer | 14 | 1 | 25 | 130 | 700 | 280 | Robes; death is their trade |
| Black Knight | 16 | 4 | 420 | 120 | 1350 | 380 | Full black plate and a shield |
| Warlord | 20 | 1 | 380 | 140 | 1910 | 685 | Masterwork plate |
<!-- /tables -->
