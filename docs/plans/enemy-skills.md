# Enemy Skills: What Each Is Worth

Every skill an enemy chooses to use, measured against the plain attack it could make instead (`tools/balance/skillvalue.sim.ts`):
damage to everyone it catches, plus what its debuffs, buffs, healing and poison come to. The plain attack is 100%.

## The Rule

| | Level 1–5 | 6–12 | 13–25 | 26 and up |
|---|---|---|---|---|
| **2 AP**, with a cooldown | 120–150% | 130–170% | 150–200% | 170–250% |
| **1 AP** | 40–60% | 50–70% | 60–90% | 70–110% |
| **Free** | up to 40% | up to 40% | up to 40% | up to 40% |

- **An attack costs 2 of the 3 AP,** so a skill for 2 AP has to beat the plain attack or there's no reason to use it. One for 1 AP comes on top
  of an attack when the enemy stays where it is.
- **Stronger enemies have better skills,** not just bigger numbers: theirs are worth more next to their own attacks.
- **Area attacks count at two targets.** Against someone standing alone they're no better than a plain attack.
- **A skill that costs a lot of mana** (Regrow, Regenerate, Hedge Ward) may be worth more than the rule says each time.
- **Up to level 3** nothing takes a turn away, weakens blows or rouses a whole group (a test holds them to it).

## Mana

Every enemy has mana (`stats.mana` in `enemies.json`) and pays for its skills with it. None comes back during a battle. Nothing has a number
of uses any more (until 0.5 heals and shields worked 2 to 5 times a battle).

- **How much:** 120 + 8 a level, times what it is: 0.6 to 0.8 for brutes, beasts and a Golem, 1 for most, 1.2 to 1.4 for dragons, fiends and the
  undead, 1.6 for a witch, a Necromancer and a Lich. That's 7 to 17 turns, for most, of every skill as often as its cooldown lets it.
- **Basic attacks are free,** whatever the skill costs others (a Banshee's Chill Touch). So are shots with a hand bow and a Necromancer's Bone Bolt,
  which count as one.
- **Skills:** 10 to 25 for 1 AP (a Shield Wall 25), 20 to 35 for 2 AP up to level 15, 40 to 80 for the strongest (an Ancient Dragon's Fire Breath 80).
- **Heals and shields cost two to three times as much,** so they still run out, sooner if it spends its mana on attacks:

| Enemy (Mana) | Skill | Costs |
|---|---|---|
| Troll (300) | Regenerate (200% M.Atk) | 90 |
| Hydra (400) | Regrow (10% of its Health) | 120 |
| Outcast Witch (270) | Hedge Ward (a shield of 30% of her Health) | 70 |
| Vampire Spawn (220) | Drain Bite (half the damage) | 50 |
| Wight (290) | Life Drain (half the damage) | 70 |
| Necromancer (370) | Soul Drain (30% of the damage) | 80 |
| Vampire (480) | Drain Bite, its basic attack (half the damage) | 90 each time it heals |
| Werewolf (200) | Unnatural Vigour (5% a turn) | 25 a turn |
| Ghoul (120), Orc Warchief (240) | Feast, Bloodlust (10% on a kill) | 20, 40 a kill |

- **Spawn Brood** costs 160 of a Broodmother's 260: once, in practice.
- **In battle** (880 posted quests): enemies end with 73% of their mana left on average. Trolls and witches heal at most twice, a Vampire Spawn up to
  four times. Long fights run dragons, Minotaurs and Wyverns dry. Parties score the same as with the old limits, within 0.3 points.

## What the Review Found

- **Low-level poison was worth far too much.** It takes a share of max Health, so on a weak enemy it dwarfed the bite it came with: a Giant
  Rat's Filth Fever was worth 291% of its bite, a Giant Spider's Poison Bite 269%. It lasts 1 turn now instead of 3, and the two bite harder
  to make up for it.
- **High-level skills were barely better than a plain attack,** so they were hardly used: a Pit Fiend's Infernal Leap (95%), a Minotaur's
  charge (82%), a Stone Golem's Ground Pound (82%). These hit much harder now.
- **Support cost a whole attack.** Shield Wall, Howl, Roar, Web, Grab, Wing Buffet, Dominate and others cost 1 AP now.
- **The Basilisk could never petrify anyone alone:** its gaze gave 1 Stone stack every other turn, and a stack wears off each turn. It gives 2
  now, every turn, so the second gaze in a row petrifies.
- **Three shared skills** have a stronger version for the strongest who use them: Cleave (Orc Warchief, Minotaur), Dive (Wyvern) and Drain
  Bite (Vampire, as its plain attack).

## Worth Less Than the Rule Says

Left as they are, on purpose:

- **Shield Wall, Shell Up, Roar, Howl, Challenge:** the measure counts only the next blows they save or add. They cost 1 AP that would
  otherwise go unused.
- **War Cry** is worth as much as there are allies to hear it: little for a Wight or a Warlord with few left, a lot for a captain's company.
- **Petrifying Gaze:** its worth is in the second gaze, which a single look doesn't show.
- **Cleave, Reaping Arc, Ground Pound, Hurl Boulder, Volley, a Young Dragon's Tail Sweep:** the simulated party spreads out, so they
  mostly catch one enemy here (1.1 to 1.3). With two in reach they're worth what the rule says.
- **A Lich's Death Mark** is a mark and no blow: what it's worth comes from who strikes the marked one next.

The Outcast Witch's and the Necromancer's numbers look high because they're next to a staff's plain blow, which they never use. Their real plain
attacks are Witchfire and Bone Bolt.

## Every Skill

Before the review → now. Plain attacks are left out.

<!-- table -->
| Enemy (Level) | Skill | AP | Worth | Used When It Could Be |
|---|---|---|---|---|
| Giant Rat (1) | Filth Fever | 2 | 291% → 118% | 100% → 88% |
| Green Slime (1) | Sticky Spit | 2 → 1 | 83% → 63% | 42% → 74% |
| Thug (1) | Throw Knife | 1 | 59% → 58% | 74% → 80% |
| Zombie (1) | Grab | 2 → 1 | 85% → 56% | 4% → 43% |
| Cultist (2) | Hex | 2 | 120% → 101% | 90% → 74% |
| Goblin (2) | Hex | 2 | 193% → 136% | 89% → 88% |
| Harpy (2) | Swoop | 2 | 88% → 107% | 39% → 40% |
|  | Luring Song | 2 → 1 | 33% → 43% | 14% → 30% |
| Imp (2) | Poison Bite | 2 | 307% → no chance this time | 50% → – |
|  | Vanish | 2 | not measured | 17% → 17% |
| Bandit (3) | Throw Knife | 1 | 55% → 58% | 58% → 57% |
|  | Shove | 1 | 40% → 40% | 43% → 36% |
|  | Hamstring Shot | 2 | 186% → 189% | 89% → 95% |
|  | Hex | 2 | 94% → 149% | 54% → 78% |
|  | Hand Bow Shot | 2 | 104% → 120% | 81% → 86% |
|  | Reload | 1 | not measured | 55% → 49% |
| Ghoul (3) | Numbing Touch | 2 | 112% → 140% | 53% → 100% |
| Giant Spider (3) | Poison Bite | 2 | 269% → 132% | 98% → 95% |
|  | Web | 2 → 1 | 72% → 52% | 21% → 44% |
| Grey Wolf (3) | Hamstring | 2 | 111% → 130% | 49% → 77% |
|  | Pounce | 2 | 130% → 117% | 26% → 82% |
| Giant Crab (4) | Crushing Grip | 2 | 87% → 121% | 2% → 91% |
|  | Shell Up | 1 | 7% → 11% | 87% → 83% |
| Poacher (4) | Hamstring Shot | 2 | 156% → 109% | 96% → 52% |
| Corsair (5) | Dirty Fighting | 2 | 167% → 153% | 64% → 65% |
|  | Hand Bow Shot | 2 | 114% → 111% | 62% → 61% |
|  | Reload | 1 | not measured | 55% → 52% |
| Gnoll (5) | Bite | 1 | 50% → 50% | 26% → 41% |
| Hobgoblin (6) | Shield Wall | 2 → 1 | 14% → 19% | 16% → 47% |
|  | Volley | 2 | 72% → 119% | 17% → 48% |
| Lizardfolk (6) | Throw Knife | 1 | 52% → 55% | 63% → 50% |
|  | Shove | 1 | 40% → 36% | 42% → 37% |
| Mountain Lion (6) | Pounce | 2 | 104% → 137% | 0% → 45% |
|  | Rake | 2 | 153% → 172% | 92% → 100% |
| Outcast Witch (6) | Witchfire | 2 | 305% → 338% | 60% → 69% |
|  | Hex | 2 | 123% → 112% | 20% → 17% |
|  | Jinx | 2 | 218% → 298% | 38% → 42% |
|  | Hedge Ward | 0 → 1 | 278% → 250% | 100% → 67% |
| Bugbear (7) | Brutal Grab | 2 | 98% → 126% | 36% → 68% |
| Dire Wolf (7) | Drag Down | 2 | 124% → 133% | 61% → 70% |
|  | Pounce | 2 | 97% → 125% | 22% → 63% |
|  | Howl | 2 → 1 | 23% → 30% | 22% → 50% |
| Orc (7) | Cleave | 2 | 87% → 94% | 8% → 5% |
| Wild Boar (7) | Tusk Charge | 2 | 109% → 134% | 52% → 97% |
| Gargoyle (8) | Dive | 2 | 107% → 118% | 29% → 95% |
| Hellhound (8) | Fire Breath | 2 | 121% → 146% | 28% → 67% |
|  | Howl | 2 → 1 | 42% → 81% | 53% → 74% |
| Renegade (8) | Shield Wall | 2 → 1 | 14% → 18% | 44% → 57% |
|  | Hamstring Shot | 2 | 140% → 110% | 100% → 57% |
| Worg (8) | Drag Down | 2 | 122% → 155% | 74% → 72% |
|  | Howl | 2 → 1 | 34% → 57% | 27% → 75% |
| Bandit Chief (10) | Dirty Fighting | 2 | 143% → 121% | 90% → 76% |
|  | War Cry | 2 | 103% → 59% | 47% → 19% |
| Vampire Spawn (10) | Drain Bite | 2 | 146% → 142% | 99% → 100% |
| Werewolf (10) | Savage Bite | 2 | 252% → 164% | 97% → 82% |
|  | Howl | 2 → 1 | 32% → 48% | 39% → 68% |
| Wraith (10) | Chill Touch | 2 | 116% → 140% | 100% → 97% |
| Assassin (12) | Poisoned Blade | 2 | 242% → 150% | 100% → 94% |
| Renegade Captain (12) | Shield Wall | 2 → 1 | 19% → 38% | 11% → 57% |
|  | Sunder | 2 | 244% → 236% | 81% → 78% |
|  | War Cry | 2 | 103% → 238% | 41% → 61% |
| Brown Bear (13) | Rend | 2 | 160% → 159% | 100% → 100% |
|  | Roar | 2 → 1 | 43% → 148% | 25% → 67% |
| Griffon (14) | Dive | 2 | 117% → 137% | 100% → 100% |
|  | Wing Buffet | 2 → 1 | 46% → 63% | 10% → 55% |
| Necromancer (14) | Bone Bolt | 2 | 276% → 289% | 44% → 18% |
|  | Raise Dead | 2 | not measured | 57% → 85% |
|  | Death Mark | 2 | 542% → 811% | 67% → 79% |
|  | Soul Drain | 2 | 287% → 353% | 31% → 54% |
| Spider Broodmother (14) | Web Spray | 2 → 1 | 32% → 67% | 67% → 71% |
|  | Spawn Brood | 2 | not measured | 100% → 100% |
| Hobgoblin Captain (15) | Shield Wall | 2 → 1 | 14% → 16% | 5% → 55% |
|  | Sunder | 2 | 183% → 202% | 87% → 54% |
|  | War Cry | 2 | 116% → 206% | 42% → 65% |
| Orc Warchief (15) | Cleave | 2 | 87% → 119% | 11% → 78% |
|  | War Cry | 2 | 124% → 187% | 54% → 72% |
| Owlbear (15) | Crushing Hug | 2 | 138% → 160% | 100% → 71% |
|  | Roar | 2 → 1 | 17% → 20% | 38% → 83% |
| Wight (15) | Grim Harvest | 2 | 100% → 100% | 89% → 78% |
|  | Life Drain | 2 | 93% → 128% | 78% → 82% |
|  | War Cry | 2 | 46% → 60% | 52% → 60% |
| Basilisk (16) | Petrifying Gaze | 2 → 1 | 1% → 4% | 82% → 94% |
| Black Knight (16) | Shield Wall | 2 → 1 | 9% → 22% | 7% → 41% |
|  | Ride Down | 2 | 94% → 162% | 40% → 80% |
|  | Challenge | 1 | 13% → 41% | 12% → 20% |
| Cave Bear (16) | Rend | 2 | 160% → 160% | 100% → 80% |
|  | Roar | 2 → 1 | 30% → 32% | 50% → 100% |
| Ogre (17) | Smash | 2 | 130% → 160% | 91% → 100% |
|  | Hurl Rock | 2 | 93% → 109% | 69% → 71% |
| Banshee (19) | Chill Touch | 2 | 100% → 100% | 76% → 71% |
|  | Wail | 2 | 227% → 258% | 94% → 92% |
|  | Keening | 2 | 174% → 254% | 40% → 40% |
| Warlord (20) | Reaping Arc | 2 | 105% → 137% | 20% → 49% |
|  | Grim Harvest | 2 | 107% → 146% | 67% → 97% |
|  | War Cry | 2 | 55% → 62% | 40% → 47% |
| Manticore (22) | Tail Spikes | 2 | 133% → 144% | 33% → 100% |
|  | Tail Sting | 2 | 148% → 221% | 100% → 100% |
| Troll (22) | Rend | 2 | 160% → 160% | 88% → 84% |
|  | Regenerate | 2 | 211% → 208% | 52% → 46% |
| Minotaur (23) | Ride Down | 2 | 82% → 152% | 15% → 89% |
|  | Cleave | 2 | 99% → 125% | 15% → 12% |
| Stone Golem (26) | Ground Pound | 2 | 82% → 137% | 12% → 84% |
| Wyvern (26) | Dive | 2 | 115% → 172% | 82% → 85% |
|  | Tail Sting | 2 | 120% → 184% | 75% → 100% |
| Vampire (28) | Mist Form | 0 | not measured | 9% → 16% |
|  | Dominate | 2 → 1 | 26% → 74% | 15% → 29% |
|  | Bat Swarm | 2 | 58% → 125% | 60% → 53% |
| Fire Drake (29) | Fire Breath | 2 | 102% → 141% | 67% → 54% |
|  | Infernal Leap | 2 | 101% → 182% | 8% → 100% |
| Demon (32) | Hellfire | 2 | 106% → 172% | 57% → 70% |
|  | Infernal Leap | 2 | 95% → 188% | 9% → 82% |
| Hydra (35) | Venom Spray | 2 | 114% → 147% | 50% → 100% |
|  | Regrow | 1 → 2 | 467% → 485% | 75% → 57% |
| Death Knight (39) | Grim Harvest | 2 | 108% → 160% | 56% → 55% |
|  | Reaping Arc | 2 | 89% → 125% | 6% → 28% |
|  | Death Mark | 2 | 210% → 198% | 69% → 60% |
|  | Ride Down | 2 | 94% → 160% | 20% → 53% |
| Hill Giant (39) | Hurl Boulder | 2 | 93% → 125% | 39% → 66% |
|  | Stomp | 2 | 130% → 170% | 46% → 96% |
| Adult Dragon (40) | Fire Breath | 2 | 247% → 250% | 53% → 50% |
|  | Wing Buffet | 2 | 81% → 143% | 32% → 45% |
|  | Frightful Presence | 0 | 35% → 46% | 100% → 100% |
| Ancient Dragon (40) | Fire Breath | 2 | 522% → 362% | 42% → 45% |
|  | Tail Sweep | 2 | 227% → 221% | 83% → 71% |
|  | Frightful Presence | 0 | 29% → 33% | 100% → 100% |
| Lich (40) | Death Wave | 2 | 109% → 170% | 31% → 67% |
|  | Raise Dead | 2 → 1 | not measured | 3% → 46% |
|  | Death Mark | 2 | 79% → 101% | 14% → 28% |
| Pit Fiend (40) | Hellfire | 2 | 117% → 211% | 92% → 90% |
|  | Infernal Leap | 2 | 95% → 172% | 1% → 77% |
| Young Dragon (40) | Tail Sweep | 2 | 154% → 121% | 58% → 35% |
|  | Fire Breath | 2 | 269% → 190% | 25% → 39% |
|  | Frightful Presence | 0 | 88% → 16% | 100% → 95% |
<!-- /table -->
