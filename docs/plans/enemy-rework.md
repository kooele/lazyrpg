# Enemy Rework: Fixed-Strength Enemies and Encounter Groups (Plan)

Status: proposal, step 1 of the rework (enemy types and encounter groups). Nothing in the game has changed yet. The
draft roster is [`enemy-rework.json`](enemy-rework.json); `tools/balance/bestiary.sim.ts` measures it and writes
the sections marked *generated* below, so they stay true when the roster changes:

```bash
npx vitest run --config tools/balance/vitest.config.ts tools/balance/bestiary.sim.ts
```

## Goals

- **An enemy is what it is.** A wolf is always a wolf: no levels and no growth, its strength set by what such a
  creature would realistically be. There are no wolves ten times stronger than a man.
- **Danger comes from what is sent, not from inflated stats.** A harder quest sends more enemies or a stronger kind,
  in groups that make sense: a wolf pack, a goblin warband with its worg riders, a lich with its dead, a dragon and
  the kobolds that serve it.
- **Every danger has groups.** Each half skull from 0.5 to the top of the current scale (14, S rank) can be posted
  with at least three different groups.

## The Yardstick

The anchors: an average person is a level 1–10 adventurer. Level 1 is someone with the bare minimum of combat
experience, level 8 a trained soldier, level 16 a knight who has given his life to warfare. Adventurers past that are
heroes no ordinary human matches.

- **Humans are adventurers of a set level.** Each human type is written as an adventurer of its level (talent C, the
  average, with the gear listed in the roster) and takes that adventurer's stats: Thug level 1, Bandit 3, Mercenary
  (the trained soldier) 8, Knight 16, Champion 20.
- **Every other creature is judged against them.** The roleplaying question is the duel: which adventurer is an even
  match for it one on one? A green recruit usually sees off a wolf; a bear is too much for a trained soldier and an
  even match for a seasoned veteran (level 12); a troll is a little more than a knight can handle; no single human
  stands against a hill giant, a wyvern or a dragon. That judgement is written down as the creature's **worth**: how
  many trained soldiers (Mercenaries) it is worth in a fight. Its **shape** comes from what it is (bulk against bite,
  hide, speed, armor-piercing), and worth scales its Health and attacks together until it is worth that many.
- **Each type is checked three ways** in the bestiary: *Duel*, the level of one adventurer who is its even match;
  *Soldiers*, its worth; and *Alone*, the skulls of a quest against just one of it.

Worth in trained soldiers (*generated*):

<!-- bestiary:ladder -->
| Worth in Soldiers | Enemies |
|---|---|
| under 0.1 | Giant Rat (0.10) |
| 0.1–0.3 | Kobold (0.15), Feral Dog (0.17), Green Slime (0.21), Goblin (0.21), Imp (0.24), Giant Spider (0.25), Harpy (0.26) |
| 0.3–0.6 | Grey Wolf (0.31), Thug (0.31), Zombie (0.33), Cultist (0.34), Skeleton (0.35), Mountain Lion (0.40), Ghoul (0.44), Bandit (0.47), Gnoll (0.49), Worg (0.49), Poacher (0.51) |
| 0.6–1.5 | Hedge Witch (0.61), Lizardfolk (0.64), Corsair (0.65), Giant Crab (0.65), Dire Wolf (0.70), Wild Boar (0.71), Hobgoblin (0.80), Bugbear (0.81), Orc (0.90), Hellhound (0.90), Mercenary (1.0), Gargoyle (1.2), Bandit Chief (1.3), Wraith (1.5) |
| 1.5–5 | Vampire Spawn (1.5), Necromancer (1.5), Assassin (1.7), Brown Bear (2.0), Spider Broodmother (2.0), Werewolf (2.0), Hobgoblin Captain (2.0), Mercenary Captain (2.0), Wight (2.2), Griffon (2.2), Ogre (2.4), Orc Warchief (2.6), Cave Bear (2.6), Owlbear (2.6), Basilisk (2.6), Banshee (2.6), Knight (2.9), Minotaur (3.0), Manticore (3.3), Troll (3.3), Champion (4.0), Demon (5.0) |
| 5–20 | Fire Drake (5.0), Wyvern (6.0), Stone Golem (7.0), Hill Giant (8.0), Hydra (9.0), Vampire (9.0), Death Knight (11), Young Dragon (12), Lich (16) |
| 20+ | Pit Fiend (28), Adult Dragon (30), Ancient Dragon (42) |
<!-- /bestiary:ladder -->

Heroes are worth less against soldiers than one might think: a level-16 Knight is worth about three soldiers and a
level-20 Champion four. Numbers count for a lot (a group's strength grows with its size to the power 1.75), and an
adventurer's growth (+50 Health and +10 attack a level, and gear) makes a level-20 hero a match for four trained
soldiers, not forty. The creatures are set against that, so a troll duels a level-18 adventurer, not a level-40 one.

### Shaping the Stats

Worth sets the overall strength; the shape decides how a creature gets there, so two creatures of the same worth
fight differently:

- **Health against attack.** Big animals carry a lot of Health for their bite (bears, boars, trolls). Predators
  built to kill hit hard for their size (mountain lions, manticores). The mindless dead soak blows and hit softly.
- **Defense is hide or armor.** Fur and flesh is 10–70; scales and shells 90–160 (crabs, basilisks, dragons); living
  stone 220–320 (gargoyles, golems). Humans get theirs from their armor, as adventurers do.
- **Penetration comes with size or magic,** not with level: crushing size and tearing claws go through armor (boar
  and werewolf 10%, bears, ogres and trolls 20–25%, wyverns, giants and golems 30–35%, dragons 40–60%), as do old,
  strong magics (lich and pit fiend 45%). Small things don't pierce plate, so a knight is close to safe from rats.
- **Resist is will.** Beasts are low (5–35), the mindless dead and constructs high (100–200), spirits and fiends
  higher still.
- **Movement is speed.** 12 for the slow (zombies, slimes, crabs, golems), 16 for a person, 20 for the quick,
  24 for wolves and fliers, 28 for griffons.

## Changes to the Strength Model

The rework measures everything with `power.ts`'s model, changed in three ways. With every enemy growing in step with
the party, as today, these changes hardly matter; with fixed enemies of every shape, they do.

1. **Defense counts once.** A fighter's value is √(effective Health × damage per turn), where effective Health is
   Health stretched by the fighter's own Defense and damage per turn is cut by the other side's Defense. So Defense
   counts twice in a matchup: once in the defender's Health, once in the attacker's damage. The rework uses
   √(Health × damage per turn after the other side's Defense). Checked in AI battles (`tools/balance/sim.ts`): foes of
   equal Health-through-Defense, from 3,000 Health and no Defense to 750 Health and 300 Defense, scored the same
   against the reference party at every level tried (3 to 20; at level 10, 0.91, 0.87 and 0.85 for 0, 120 and 300
   Defense), while today's model predicted 0.96, 0.78 and 0.46. Today's model also rates the party's own armor twice:
   at level 5 it gave the party 0.79 against a group it scored 0.25 on in battle. This matters most for the rework's
   armored enemies (knights, golems, death knights, dragons, crabs).
2. **A group's power is the sum of its members' worth** (power = (Σ value^(2/k))^k, k = 1.75). For a group of one
   kind this is today's formula. Today's, N^k × (average value)², makes a mixed group *weaker* when weak members join
   a strong one, as they drag the average down faster than their numbers add: in the first pass of this roster a
   dragon with 16 kobolds came out at 7.0 skulls and the dragon alone at 7.6. With fixed enemies, mixed groups with a
   leader are the norm.
3. **Skulls are half the level a group is a typical quest for.** That level is where the reference party's expected
   score against the group is the usual score for a quest of its level (99% at level 1, 70% at 5, 60% at 10, 50% at
   20, as `skulls.sim.ts` sets them). Today's skulls come from the group's own power through fixed points, and those
   points were placed so that a typical quest for level 5, 10, 15 and 20 shows 2.5, 5, 7.5 and 10 skulls: the same
   scale. But a group's own power says little about what it takes to beat it when Defense differs: a heavily armored
   knight showed 2.3 skulls by its own power yet needed a level-7 party. Measured by the party it takes, skulls hold
   for every shape. 5 skulls is a typical quest for a level-10 party; 14, the top, for a level-28 one, past S rank's
   level 25.

The win curve keeps today's slope; its intercept is re-centered for the new value, to
<!-- bestiary:calibration -->1.77 (today 0.121); today's enemies' usual groups then keep their skulls within 0.4 on average<!-- /bestiary:calibration -->.
The battles above point the same way (the party scored about 0.85 where the old intercept predicted 0.6). Before
the rework ships, the balance tools should refit the curve, `numbersExponent` and each type's `power` against battles
with the new model.

## The Threat Model for Groups

- **A group is a template:** a name, where it is found, and its members, each with a count range (a Wolf Pack is
  3–10 Grey Wolves and up to 1 Dire Wolf). Any mix within the ranges can be posted, at most 24 enemies
  (`encounter.maxEnemies`).
- **Each mix's threat comes from the model:** the level it is a typical quest for, and half that as its skulls.
- **Posting a quest:** roll its skulls in its rank's range as today, then pick among the mixes, of the groups allowed
  where the quest is, that fall within a quarter skull of it. The quest's gold, renown and the rivals' chances
  follow from that mix's strength as they do now.
- **Size moves skulls about evenly across the scale:** doubling a group of one kind adds roughly 1.5 skulls, a
  typical quest for a party three levels higher. A Wolf Pack runs from half a skull (3 wolves) to 3 (10 wolves and a
  dire wolf); Trolls from 2.6 (one) to 6 (four).
- **Leaders and followers.** Groups with a leader (a Bandit Chief, an Orc Warchief, a Lich) always include it; the
  followers' counts set the size.

Typical quests for some party levels (*generated*):

<!-- bestiary:examples -->
| Party Lv | Skulls | Typical Quests |
|---|---|---|
| 1 | 0.5 | 4 Feral Dog; 7 Giant Rat; 1 Wild Boar; 3 Imp; 5 Kobold; 3 Giant Spider |
| 3 | 1.5 | 3 Lizardfolk; 9 Goblin; 4 Grey Wolf + 1 Dire Wolf; 9 Goblin; 3 Poacher + 2 Feral Dog; 4 Bandit |
| 5 | 2.5 | 9 Goblin + 1 Worg + 1 Bugbear; 4 Bugbear; 1 Werewolf + 4 Grey Wolf; 1 Necromancer + 3 Cultist + 2 Skeleton; 4 Hobgoblin; 4 Corsair + 1 Hedge Witch |
| 8 | 4.0 | 4 Assassin; 1 Wight + 13 Skeleton; 2 Ogre + 9 Goblin; 1 Stone Golem; 1 Necromancer + 5 Cultist + 10 Skeleton; 1 Knight + 4 Mercenary |
| 10 | 5.0 | 8 Gargoyle; 1 Champion + 2 Knight; 1 Demon + 3 Imp + 4 Hellhound; 1 Orc Warchief + 6 Orc + 3 Worg; 3 Knight + 1 Mercenary; 1 Hobgoblin Captain + 9 Hobgoblin + 1 Goblin |
| 12 | 6.0 | 2 Demon + 7 Imp + 2 Hellhound; 1 Young Dragon + 10 Kobold; 1 Hobgoblin Captain + 14 Hobgoblin + 3 Goblin; 1 Vampire + 2 Vampire Spawn + 4 Ghoul; 1 Orc Warchief + 12 Orc + 1 Worg; 1 Mercenary Captain + 12 Mercenary |
| 15 | 7.5 | 3 Demon + 6 Imp + 4 Hellhound; 1 Lich + 12 Skeleton; 1 Death Knight + 2 Wight + 14 Skeleton; 1 Orc Warchief + 17 Orc + 1 Ogre; 1 Vampire + 6 Vampire Spawn + 5 Ghoul; 3 Stone Golem |
| 18 | 9.0 | 2 Death Knight + 12 Skeleton; 2 Orc Warchief + 13 Orc + 4 Ogre; 4 Demon + 10 Imp + 4 Hellhound; 2 Hill Giant + 4 Ogre; 3 Stone Golem + 4 Gargoyle |
| 20 | 10.0 | 2 Death Knight + 2 Wight + 13 Skeleton; 1 Lich + 1 Death Knight + 7 Skeleton; 1 Adult Dragon; 2 Orc Warchief + 18 Orc + 4 Ogre; 1 Pit Fiend + 2 Hellhound; 3 Hill Giant + 3 Ogre |
| 25 | 12.5 | 3 Death Knight + 2 Wight + 12 Skeleton; 1 Pit Fiend + 2 Demon + 3 Hellhound; 1 Lich + 2 Death Knight + 4 Skeleton; 4 Hill Giant + 3 Ogre |
<!-- /bestiary:examples -->

## Bestiary (Generated)

Stats are fixed. *Pen* is P.Pen% and M.Pen%. *Duel* is the level of one adventurer who is an even match (the
geometric mean over the Guardian, Caster, Archer and Cleric reference builds); 25+ is beyond any adventurer.
*Soldiers* is worth in Mercenaries (level-8 trained soldiers). *Alone* is the skulls of a quest against one of it.
Abilities name an existing skill (`id`), a new skill on existing mechanics, or a new mechanic the engine needs.
Monsters' value factors (`power`) for what their stats don't show are guesses until the balance tools fit them.

<!-- bestiary:types -->
### Wildlife

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Giant Rat | 150 | 55 | – | 10 | 5 | 20 | – | below 1 | 0.10 | under 0.5 |
| Feral Dog | 260 | 80 | – | 15 | 10 | 24 | – | below 1 | 0.17 | under 0.5 |
| Grey Wolf | 430 | 130 | – | 20 | 15 | 24 | – | below 1 | 0.31 | under 0.5 |
| Dire Wolf | 940 | 235 | – | 30 | 20 | 24 | – | 4 | 0.70 | 0.5 |
| Wild Boar | 890 | 205 | – | 50 | 25 | 20 | 10% P | 4 | 0.71 | 0.5 |
| Mountain Lion | 500 | 180 | – | 20 | 20 | 24 | – | below 1 | 0.40 | under 0.5 |
| Brown Bear | 2290 | 425 | – | 60 | 30 | 20 | 20% P | 12 | 2.0 | 1.6 |
| Cave Bear | 2920 | 480 | – | 70 | 35 | 18 | 25% P | 15 | 2.6 | 2.1 |
| Giant Crab | 650 | 150 | – | 160 | 20 | 12 | – | 3 | 0.65 | under 0.5 |
| Giant Spider | 350 | 105 | – | 30 | 20 | 20 | – | below 1 | 0.25 | under 0.5 |
| Spider Broodmother | 2360 | 370 | – | 70 | 40 | 18 | – | 12 | 2.0 | 1.6 |

- **Giant Rat** (dog-sized, 10 kg, beast). *Gnaw*: basic bite (`gnaw`); *Filth Fever*: a bite that Poisons (1 stack, 3 turns) (new skill).
- **Feral Dog** (25 kg, beast). *Bite*: basic bite (`bite`); *Drag Down*: a bite that Staggers (loses 1 AP next turn) (new skill); *Pack Tactics*: +20% damage against a target another of its pack stands next to (new mechanic: damage bonus for a flanking ally).
- **Grey Wolf** (40 kg, beast). *Bite*: basic bite (`bite`); *Hamstring*: a bite at the legs that Slows (2 turns) (new skill); *Pounce*: leap up to 3 tiles and bite (`pounce`); *Howl*: the pack nearby gets Frenzy (+20 P.Atk, 2 turns) (`howl`).
- **Dire Wolf** (pony-sized, 90 kg, beast). *Bite*: basic bite (`bite`); *Drag Down*: a bite that Staggers (new skill); *Pounce*: leap up to 3 tiles and bite (`pounce`); *Howl*: the pack nearby gets Frenzy (`howl`).
- **Wild Boar** (130 kg, beast). *Gore*: basic tusk strike (new skill); *Tusk Charge*: run up to 4 tiles at an enemy, strike and knock it back 1 tile (new skill); *Ferocity*: passive: +1% Defense per 1% Health missing (it fights harder when hurt) (new skill).
- **Mountain Lion** (60 kg, beast). *Ambush*: starts the battle Stealthed (new mechanic: stealth at the start of battle); *Pounce*: leap up to 3 tiles and bite (`pounce`); *Rake*: raking claws that Poison (bleeding, 1 stack) (new skill).
- **Brown Bear** (350 kg, beast). *Maul*: basic swipe (`maul`); *Rend*: both claws, 160% P.Atk (`rend`); *Roar*: enemies within 2 tiles are Blinded (2 turns) (`roar`).
- **Cave Bear** (500 kg, beast). *Maul*: basic swipe (`maul`); *Rend*: both claws, 160% P.Atk (`rend`); *Roar*: enemies within 2 tiles are Blinded (`roar`).
- **Giant Crab** (cart-sized, 150 kg, beast). *Pincer*: basic claw (new skill); *Crushing Grip*: a claw that Staggers (new skill); *Shell Up*: Braced (+30% Defense) until its next turn (new skill).
- **Giant Spider** (dog-sized, 30 kg, beast). *Poison Bite*: a bite that Poisons (1 stack, 3 turns) (`poison_bite`); *Web*: spits a web 3 tiles that Slows (`web`); *Lurk*: starts the battle Stealthed (new mechanic: stealth at the start of battle).
- **Spider Broodmother** (horse-sized, 400 kg, beast). *Poison Bite*: a bite that Poisons (2 stacks) (new skill); *Web Spray*: webs every enemy within 1.5 tiles of a tile 4 away: Slow (new skill); *Spawn Brood*: two Giant Spiders hatch next to her (once a battle) (new mechanic: summon).

### Monsters

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Green Slime | 380 | 90 | 90 | 0 | 60 | 12 | – | below 1 | 0.21 | under 0.5 |
| Harpy | 380 | 110 | 110 | 20 | 30 | 24 | – | below 1 | 0.26 | under 0.5 |
| Owlbear | 2960 | 525 | – | 60 | 30 | 18 | 20% P | 15 | 2.6 | 2.1 |
| Griffon | 2570 | 500 | – | 50 | 35 | 28 | 15% P | 13 | 2.2 | 1.7 |
| Basilisk | 2730 | 395 | 365 | 140 | 60 | 12 | 15% P, 15% M | 15 | 2.6 | 2.1 |
| Manticore | 3690 | 570 | – | 80 | 50 | 20 | 20% P | 18 | 3.3 | 2.6 |
| Wyvern | 6010 | 790 | – | 110 | 50 | 24 | 30% P | 25+ | 6.0 | 3.8 |
| Fire Drake | 4700 | 595 | 595 | 160 | 60 | 22 | 30% P, 30% M | 25+ | 5.0 | 3.5 |
| Young Dragon | 9490 | 815 | 760 | 230 | 100 | 22 | 40% P, 40% M | 25+ | 12 | 5.7 |
| Adult Dragon | 21600 | 1145 | 1080 | 330 | 150 | 24 | 50% P, 50% M | 25+ | 30 | 10.0 |
| Ancient Dragon | 24110 | 1280 | 1205 | 420 | 200 | 24 | 60% P, 60% M | 25+ | 42 | 13.7 |
| Hydra | 12380 | 670 | – | 110 | 60 | 14 | 25% P | 25+ | 9.0 | 4.9 |
| Werewolf | 2300 | 460 | – | 60 | 50 | 22 | 10% P | 12 | 2.0 | 1.6 |
| Worg | 720 | 160 | – | 35 | 30 | 24 | – | 2 | 0.49 | under 0.5 |

- **Green Slime** (a barrel of ooze, beast). *Slam*: basic engulfing slam (`slam`); *Acid Spit*: spit 3 tiles: Slow and Corrode (-25% Defense) (`sticky_spit`); *Split*: on death, splits into two small slimes with a quarter of its Health (new mechanic: spawn on death).
- **Harpy** (human-sized, light, tribal). *Talons*: basic claw (new skill); *Swoop*: dive up to 4 tiles onto an enemy and strike (`dive`); *Luring Song*: an enemy within 5 tiles is pulled 2 tiles toward the harpy and Shocked (new mechanic: pull).
- **Owlbear** (600 kg, beast). *Maul*: basic swipe (`maul`); *Crushing Hug*: grabs and squeezes: 130% P.Atk and Staggered (new skill); *Screech*: enemies within 2 tiles are Blinded (`roar`).
- **Griffon** (horse-sized, 500 kg, beast). *Talons*: basic claw (new skill); *Dive*: swoop up to 4 tiles onto an enemy, 110% P.Atk (`dive`); *Wing Buffet*: knocks every adjacent enemy back 1 tile (new skill); *Flight*: passive: ignores terrain costs and blocking (new mechanic: flying).
- **Basilisk** (a 6 m lizard, 1 t, beast). *Venom Bite*: a bite that Poisons (2 stacks) (new skill); *Petrifying Gaze*: an enemy in sight within 4 tiles gains a Stone stack (-25% Movement); the 3rd turns it to stone for a turn (new mechanic: Stone status (a copy of Chilled and Frozen)); *Stony Hide*: passive: takes 20% less damage from projectiles (new mechanic: projectile resistance).
- **Manticore** (lion-bodied, 700 kg, beast). *Claw*: basic claw (new skill); *Tail Spikes*: a volley of spikes at up to 2 enemies within 5 tiles, 60% P.Atk each (new skill); *Venom Sting*: Poisons (2 stacks) (`tail_sting`).
- **Wyvern** (2 t, 12 m wingspan, beast). *Bite*: basic bite (`wyvern_bite`); *Dive*: swoop up to 4 tiles onto an enemy (`dive`); *Tail Sting*: Poisons (2 stacks) (`tail_sting`); *Flight*: passive: ignores terrain (new mechanic: flying).
- **Fire Drake** (1.5 t, wingless, beast). *Bite*: basic bite (`wyvern_bite`); *Fire Breath*: a 3-tile cone of fire, 80% M.Atk and Burn (new mechanic: cone attack for monsters); *Lunge*: leap up to 4 tiles and bite (`infernal_leap`).
- **Young Dragon** (5 t, a few decades old, beast). *Bite*: basic bite (`wyvern_bite`); *Tail Sweep*: hits every adjacent enemy and knocks it back 1 tile (new skill); *Fire Breath*: a 4-tile cone of fire, 100% M.Atk and Burn (new mechanic: cone attack for monsters); *Frightful Presence*: enemies within 3 tiles are Blinded (fear, 2 turns) (new skill).
- **Adult Dragon** (20 t, centuries old, beast). *Bite and Claws*: basic attack: a bite, then a claw at a second adjacent enemy (new skill); *Fire Breath*: a 5-tile cone of fire, 120% M.Atk and Burn (2 stacks) (new mechanic: cone attack for monsters); *Wing Buffet*: knocks every enemy within 2 tiles back 2 tiles (new skill); *Frightful Presence*: enemies within 4 tiles are Blinded (new skill).
- **Ancient Dragon** (60 t, a thousand years old, beast). *Bite and Claws*: basic attack: a bite, then a claw at a second adjacent enemy (new skill); *Fire Breath*: a 6-tile cone of fire, 130% M.Atk and Burn (2 stacks) (new mechanic: cone attack for monsters); *Tail Sweep*: every enemy within 2 tiles: 80% P.Atk and knocked back 2 tiles (new skill); *Frightful Presence*: enemies within 5 tiles are Blinded (new skill).
- **Hydra** (five heads, 4 t, beast). *Many Heads*: basic attack bites up to 3 adjacent enemies (new skill); *Venom Spray*: Poisons every enemy in a 3-tile cone (2 stacks) (new mechanic: cone attack for monsters); *Regrow*: heals 10% of its Health every 3 turns; Burn stops it (new mechanic: fire stops healing).
- **Werewolf** (a cursed man, 150 kg, beast, Evil). *Claw*: basic claw (new skill); *Savage Bite*: 130% P.Atk and Poisons (the curse, 1 stack) (new skill); *Unnatural Vigour*: passive: heals 5% of its Health each turn unless Holy damage hit it since its last turn (new mechanic: regeneration stopped by Holy); *Howl*: wolves nearby get Frenzy (`howl`).
- **Worg** (evil-minded wolf, 150 kg, beast). *Bite*: basic bite (`bite`); *Drag Down*: a bite that Staggers (new skill); *Howl*: allies nearby get Frenzy (`howl`).

### Tribes and Giants

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Kobold | 200 | 75 | – | 30 | 15 | 16 | – | below 1 | 0.15 | under 0.5 |
| Goblin | 280 | 95 | 85 | 35 | 15 | 18 | – | below 1 | 0.21 | under 0.5 |
| Hobgoblin | 810 | 195 | – | 130 | 35 | 16 | – | 5 | 0.80 | 0.6 |
| Hobgoblin Captain | 1730 | 360 | – | 190 | 50 | 16 | – | 12 | 2.0 | 1.6 |
| Bugbear | 1000 | 245 | – | 50 | 25 | 16 | – | 5 | 0.81 | 0.6 |
| Gnoll | 670 | 160 | – | 45 | 25 | 20 | – | 2 | 0.49 | under 0.5 |
| Orc | 1000 | 245 | – | 80 | 30 | 16 | – | 5 | 0.90 | 0.6 |
| Orc Warchief | 2250 | 435 | – | 170 | 60 | 16 | 10% P | 15 | 2.6 | 2.1 |
| Lizardfolk | 750 | 170 | – | 90 | 30 | 16 | – | 3 | 0.64 | under 0.5 |
| Ogre | 2850 | 510 | – | 50 | 15 | 16 | 20% P | 14 | 2.4 | 1.9 |
| Troll | 3470 | 565 | 250 | 60 | 30 | 18 | 20% P | 18 | 3.3 | 2.6 |
| Minotaur | 3070 | 580 | – | 80 | 50 | 18 | 20% P | 17 | 3.0 | 2.3 |
| Hill Giant | 8200 | 925 | – | 90 | 40 | 18 | 35% P | 25+ | 8.0 | 4.5 |

- **Kobold** (small, 20 kg, tribal, loadouts Spear, Sling (shortbow stand-in)). *Weapon Attack*: spear or sling (`basic_attack`); *Spike Trap*: sets a hidden trap on a tile within 3: 60% P.Atk and Slow to whoever steps on it (new mechanic: trap zones); *Pack Tactics*: +20% damage against a target another kobold stands next to (new mechanic: damage bonus for a flanking ally).
- **Goblin** (small, 35 kg, tribal, loadouts Spearman, Archer, Shaman (staff)). *Weapon Attack*: spear, shortbow or staff (`basic_attack`); *Nimble Escape*: after attacking, a free move away (Hit and Run) (new skill); *Jinx*: shaman only: magic at 5 tiles that Shocks (`jinx`).
- **Hobgoblin** (man-sized, drilled, tribal, loadouts Shield, Spear, Longbow). *Weapon Attack*: sword, spear or bow (`basic_attack`); *Shield Wall*: it and allies around it are Braced (+30% Defense) (`shield_wall`); *Volley*: archers only: arcing shot that hits everyone within 1 tile of a tile 8 away, 50% P.Atk (new skill).
- **Hobgoblin Captain** (a veteran officer, tribal). *Weapon Attack*: sword and shield (`basic_attack`); *Shield Wall*: allies around it are Braced (`shield_wall`); *Sunder*: a blow that Corrodes armor (`sunder`); *Battle Orders*: allies within 3 tiles get Frenzy (`war_cry`).
- **Bugbear** (hairy, 2 m, 130 kg, tribal). *Morningstar*: basic heavy blow (`club`); *Ambush*: starts the battle Stealthed; its first blow from Stealth deals +50% (new mechanic: stealth at the start of battle); *Brutal Grab*: seizes an adjacent enemy: Staggered (new skill).
- **Gnoll** (hyena-headed, 2 m, tribal, loadouts Flail, Longbow). *Weapon Attack*: flail or bow (`basic_attack`); *Bite*: a snapping bite at an adjacent enemy, 80% P.Atk, no AP if it attacked already (new skill); *Rampage*: passive: after a kill, a free basic attack (`serial`).
- **Orc** (man-sized, stronger, tribal, loadouts Axe and Shield, Greataxe, Spear). *Weapon Attack*: axe, greataxe or spear (`basic_attack`); *Cleave*: hits every adjacent enemy, 80% P.Atk (`cleave`); *Aggressive*: a free move of up to 3 tiles toward an enemy, once every 3 turns (new skill).
- **Orc Warchief** (the biggest orc of the tribe, tribal). *Greataxe*: basic attack (`basic_attack`); *Cleave*: hits every adjacent enemy (`cleave`); *War Cry*: allies within 3 tiles get Frenzy (`war_cry`); *Bloodlust*: passive: after a kill, heals 10% of its Health (`bloodlust`).
- **Lizardfolk** (scaled, 100 kg, tribal, loadouts Spear, Javelins). *Weapon Attack*: spear (`basic_attack`); *Javelin*: a thrown spear at 4 tiles (`throw_knife`); *Tail Swipe*: knocks an adjacent enemy back 2 tiles (`shove`); *Swamp Strider*: passive: rivers cost it no more than grass (new mechanic: per-type terrain costs).
- **Ogre** (3 m, 400 kg, tribal). *Club*: basic blow (`club`); *Smash*: 130% P.Atk and knocks back 1 tile (`smash`); *Hurl Rock*: throws a rock at 4 tiles, 80% P.Atk (new skill).
- **Troll** (3 m, 500 kg, tribal). *Claw*: basic claw (`club`); *Rend*: both claws, 160% P.Atk (`rend`); *Regenerate*: heals itself (200% M.Atk) every 4 turns; Burn stops it (new mechanic: fire stops healing).
- **Minotaur** (bull-headed, 2.5 m, tribal). *Greataxe*: basic attack (new skill); *Gore*: charge up to 4 tiles, 110% P.Atk and knock back 2 tiles (`ride_down`); *Cleave*: hits every adjacent enemy (`cleave`).
- **Hill Giant** (5 m, 5 t, tribal). *Great Club*: basic blow, reach 2 tiles (new skill); *Hurl Boulder*: a boulder at up to 6 tiles: everyone within 1 tile of where it lands takes 70% P.Atk (new skill); *Stomp*: every enemy within 1.5 tiles takes 60% P.Atk and is Staggered (new skill).

### Undead

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Zombie | 650 | 110 | – | 10 | 100 | 12 | – | below 1 | 0.33 | under 0.5 |
| Skeleton | 380 | 140 | – | 60 | 100 | 16 | – | below 1 | 0.35 | under 0.5 |
| Ghoul | 600 | 160 | – | 30 | 60 | 20 | – | 1 | 0.44 | under 0.5 |
| Wight | 2020 | 420 | 370 | 150 | 100 | 16 | – | 13 | 2.2 | 1.8 |
| Wraith | 1440 | – | 375 | 20 | 120 | 20 | 10% M | 10 | 1.5 | 1.1 |
| Banshee | 2000 | – | 620 | 40 | 150 | 20 | 20% M | 15 | 2.6 | 2.1 |
| Vampire Spawn | 1680 | 385 | – | 70 | 80 | 20 | – | 9 | 1.5 | 1.1 |
| Vampire | 7050 | 990 | 940 | 150 | 150 | 22 | 25% P, 25% M | 25+ | 9.0 | 4.9 |
| Lich | 8210 | 195 | 1740 | 160 | 200 | 16 | 45% M | 25+ | 16 | 6.4 |
| Death Knight | 5420 | 890 | 510 | 420 | 150 | 16 | 35% P | 25+ | 11 | 5.5 |

- **Zombie** (a risen corpse, evil, Evil). *Slam*: basic blow (`slam`); *Grab*: grabs an adjacent enemy: Slow and Staggered (new skill); *Undead Fortitude*: passive: the first blow that would drop it leaves it at 1 Health (not Holy damage) (new mechanic: survive a killing blow).
- **Skeleton** (bones in rusted gear, evil, loadouts Shield, Spear, Longbow (rusted), Evil). *Weapon Attack*: sword, spear or bow (`basic_attack`); *Shield Wall*: shield bearers: allies around it Braced (`shield_wall`); *Bone Pile*: passive: takes 30% less damage from projectiles (new mechanic: projectile resistance).
- **Ghoul** (a corpse-eater, evil, Evil). *Claw*: basic claw (new skill); *Paralysing Touch*: a claw that Staggers and Slows (new skill); *Feast*: passive: after a kill, heals 10% of its Health (`bloodlust`).
- **Wight** (a barrow lord in old mail, evil, Evil). *Grave Blade*: harder the more the target has bled (`grim_harvest`); *Life Drain*: magic at 4 tiles, 100% M.Atk, heals it for half the damage (new mechanic: life steal); *Command Dead*: undead within 3 tiles get Frenzy (`war_cry`).
- **Wraith** (a spirit, evil, Evil). *Spectral Touch*: basic magic touch (`spectral_touch`); *Chill Touch*: Chills (`chill_touch`); *Incorporeal*: passive: half damage from physical attacks; moves through units and rock (new mechanic: incorporeal).
- **Banshee** (a wailing spirit, evil, Evil). *Chill Touch*: basic attack: Chills (`chill_touch`); *Wail*: everyone within 2 tiles: 60% M.Atk and Blinded (`wail`); *Keening*: a scream down a 5-tile line, 90% M.Atk to each (new mechanic: line attack for monsters); *Incorporeal*: passive: half damage from physical attacks (new mechanic: incorporeal).
- **Vampire Spawn** (a turned servant, evil, Evil). *Claw*: basic claw (new skill); *Drain Bite*: 120% P.Atk, heals it for half the damage (new mechanic: life steal); *Spider Climb*: passive: ignores terrain costs (new mechanic: per-type terrain costs).
- **Vampire** (an old noble of the night, evil, Evil). *Drain Bite*: 120% P.Atk, heals it for half the damage (new mechanic: life steal); *Mist Form*: turns to mist: Stealthed and moves up to 6 tiles (new skill); *Dominate*: an enemy within 4 tiles is Shocked (2 stacks) (new skill); *Bat Swarm*: everyone within 1.5 tiles of a tile 5 away: 50% M.Atk and Blinded (new skill).
- **Lich** (an undying archmage, evil, Evil). *Necrotic Bolt*: basic attack: magic at 6 tiles (new skill); *Death Wave*: everyone within 2 tiles of a tile 6 away: 80% M.Atk and Chilled (new skill); *Raise Dead*: raises up to three Skeletons from fallen units (once every 4 turns) (new mechanic: summon); *Death Mark*: an enemy's armor fails it (Exposed, 2 turns) (`death_mark`).
- **Death Knight** (a fallen knight, risen, evil, loadouts Mace and Shield, Greatsword, Lance (as today), Evil). *Grim Harvest*: harder the more the target has bled (`grim_harvest`); *Reaping Arc*: every adjacent enemy, 80% P.Atk and Chilled (`reaping_arc`); *Death Mark*: Exposed, 2 turns (`death_mark`); *Ride Down*: charge 4 tiles and knock back (`ride_down`).

### Fiends

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Imp | 260 | 70 | 140 | 25 | 50 | 20 | – | below 1 | 0.24 | under 0.5 |
| Hellhound | 1110 | 245 | 235 | 60 | 60 | 24 | 10% M | 5 | 0.90 | 0.6 |
| Demon | 4610 | 710 | 605 | 130 | 100 | 20 | 25% P, 25% M | 25+ | 5.0 | 3.5 |
| Pit Fiend | 17010 | 1530 | 1530 | 280 | 200 | 20 | 45% P, 45% M | 25+ | 28 | 9.5 |

- **Imp** (cat-sized, evil, Evil). *Firebolt*: basic attack: magic at 4 tiles that Burns (1 stack) (new skill); *Sting*: Poisons (1 stack) (`poison_bite`); *Vanish*: Stealthed for a turn (new skill).
- **Hellhound** (100 kg, smouldering, evil, Evil). *Burning Bite*: a bite that Burns (1 stack) (new skill); *Fire Breath*: a 3-tile cone, 70% M.Atk and Burn (new mechanic: cone attack for monsters); *Howl*: allies nearby get Frenzy (`howl`).
- **Demon** (a lesser demon, 3 m, evil, Evil). *Claw*: burning claws, 110% P.Atk (`demon_claw`); *Hellfire*: fire at 4 tiles that Burns (2 stacks) (`hellfire`); *Infernal Leap*: leap 4 tiles and strike (`infernal_leap`).
- **Pit Fiend** (a greater demon, 4 m, evil, Evil). *Claw*: burning claws (`demon_claw`); *Hellfire*: fire at 4 tiles that Burns (`hellfire`); *Infernal Leap*: leap 4 tiles and strike (`infernal_leap`); *Aura of Dread*: enemies within 3 tiles are Blinded (fear) at the start of its turn (new mechanic: aura).

### Constructs

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Gargoyle | 1000 | 230 | – | 220 | 80 | 20 | – | 8 | 1.2 | 0.8 |
| Stone Golem | 5450 | 570 | – | 320 | 200 | 12 | 30% P | 25+ | 7.0 | 4.0 |

- **Gargoyle** (living stone, 300 kg, evil). *Claw*: basic claw (`demon_claw`); *Dive*: swoop 4 tiles onto an enemy (`dive`); *Statue*: waits as a statue (Stealthed, doesn't move) until an enemy comes within 3 tiles (new mechanic: stealth at the start of battle).
- **Stone Golem** (3 m of carved stone, 4 t, evil). *Slam*: basic blow (`slam`); *Ground Pound*: every enemy within 1.5 tiles: 70% P.Atk and Staggered (new skill); *Unstoppable*: passive: immune to debuffs (new mechanic: permanent Unyielding).

### Humans

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Thug (Lv 1) | 500 | 115 | 88 | 15 | 25 | 16 | – | below 1 | 0.31 | under 0.5 |
| Cultist (Lv 2) | 550 | 125 | 96 | 18 | 30 | 16 | – | below 1 | 0.34 | under 0.5 |
| Bandit (Lv 3) | 600 | 135 | 104 | 75 | 35 | 16 | – | 1 | 0.47 | under 0.5 |
| Poacher (Lv 4) | 650 | 150 | 112 | 70 | 40 | 13 | – | 2 | 0.51 | under 0.5 |
| Corsair (Lv 5) | 700 | 170 | 128 | 105 | 45 | 16 | – | 3 | 0.65 | under 0.5 |
| Hedge Witch (Lv 6) | 750 | 136 | 228 | 30 | 50 | 16 | – | 3 | 0.61 | under 0.5 |
| Mercenary (Lv 8) | 950 | 210 | 152 | 168 | 60 | 16 | – | 6 | 1.0 | 0.7 |
| Bandit Chief (Lv 10) | 1250 | 220 | 168 | 210 | 70 | 16 | – | 8 | 1.3 | 0.9 |
| Mercenary Captain (Lv 12) | 1450 | 290 | 200 | 336 | 80 | 16 | – | 12 | 2.0 | 1.6 |
| Assassin (Lv 12) | 1250 | 350 | 200 | 200 | 80 | 16 | – | 10 | 1.7 | 1.4 |
| Necromancer (Lv 14) | 1150 | 216 | 444 | 54 | 90 | 16 | – | 10 | 1.5 | 1.2 |
| Knight (Lv 16) | 1850 | 310 | 232 | 486 | 100 | 16 | – | 16 | 2.9 | 2.3 |
| Champion (Lv 20) | 1850 | 612 | 264 | 432 | 120 | 16 | – | 21 | 4.0 | 3.1 |

- **Thug** (a street tough, human). *Knife*: basic attack (`basic_attack`); *Dirty Fighting*: a low blow that Blinds (`dirty_fighting`); *Throw Knife*: a knife at 4 tiles (`throw_knife`).
- **Cultist** (a fanatic in robes, human). *Sacrificial Knife*: basic attack (`basic_attack`); *Hex*: a curse at 5 tiles that Corrodes (`hex`); *Fanatic*: passive: never flees or surrenders (new mechanic: per-type morale).
- **Bandit** (a highway robber, human, loadouts Thug, Lancer, Archer, Hexer, Cutthroat (as today)). *Weapon Attack*: by loadout (`basic_attack`); *Shove / Hamstring Shot / Hex*: one per loadout, as today (`shove`); *Throw Knife*: a knife at 4 tiles (`throw_knife`).
- **Poacher** (a woodsman with a bow, human). *Bow*: basic attack (`bow_attack`); *Hamstring Shot*: Slows (`hamstring_shot`); *Snare*: sets a hidden snare on a tile within 3: Slow and Staggered (new mechanic: trap zones).
- **Corsair** (a sea raider, human). *Cutlass*: basic attack (`basic_attack`); *Hand Crossbow*: a shot at 4 tiles (`swap_crossbow`); *Dirty Fighting*: Blinds (`dirty_fighting`).
- **Hedge Witch** (a village wise-woman gone bad, human). *Staff*: basic attack (`basic_attack`); *Hex*: Corrodes (`hex`); *Jinx*: Shocks (`jinx`); *Witchfire*: fire at 5 tiles that Burns (1 stack) (new skill).
- **Mercenary** (a trained soldier for hire, human, loadouts Spearman, Shieldman, Crossbowman). *Weapon Attack*: by loadout (`basic_attack`); *Shield Wall*: shieldmen: allies around it Braced (`shield_wall`); *Hamstring Shot*: crossbowmen: Slows (`hamstring_shot`); *Set Spear*: spearmen: Overwatch that knocks back (new skill).
- **Bandit Chief** (a veteran outlaw, human). *Sword*: basic attack (`basic_attack`); *Dirty Fighting*: Blinds (`dirty_fighting`); *Rally*: allies within 3 tiles get Frenzy (`war_cry`).
- **Mercenary Captain** (a seasoned officer, human). *Sword*: basic attack (`basic_attack`); *Shield Wall*: allies around it Braced (`shield_wall`); *Sunder*: Corrodes (`sunder`); *Rally*: allies within 3 tiles get Frenzy (`war_cry`).
- **Assassin** (a killer for hire, human). *Twin Daggers*: basic attack (`basic_attack`); *Poisoned Blade*: Poisons (2 stacks) (new skill); *Vanish*: passive: Stealthed for a turn after a kill (`assassin`).
- **Necromancer** (a dabbler in death, human). *Bone Bolt*: basic attack: magic at 5 tiles (new skill); *Raise Dead*: raises up to two Skeletons from fallen units (once every 4 turns) (new mechanic: summon); *Death Mark*: Exposed (`death_mark`); *Life Drain*: heals for half the damage (new mechanic: life steal).
- **Knight** (a lifelong warrior in plate, human). *Sword*: basic attack (`basic_attack`); *Shield Wall*: allies around it Braced (`shield_wall`); *Ride Down*: charge 4 tiles and knock back (`ride_down`); *Challenge*: an enemy within 4 tiles must attack it next turn if it can (new mechanic: taunt).
- **Champion** (one of the realm's finest blades, human). *Greatsword*: basic attack (`basic_attack`); *Reaping Arc*: every adjacent enemy (`reaping_arc`); *Grim Harvest*: harder the more the target has bled (`grim_harvest`); *Rally*: allies within 3 tiles get Frenzy (`war_cry`).
<!-- /bestiary:types -->

## Encounter Groups (Generated)

Smallest is every member at its lowest count, largest every member at its highest; any mix between can be posted.
*Typical for Lv* is the party level the group is a typical quest for (twice its skulls). Ranks are those whose skull
ranges the group reaches.

<!-- bestiary:groups -->
| Group | Where | Smallest | Largest | Skulls | Typical for Lv | Ranks |
|---|---|---|---|---|---|---|
| Rat Nest | Sewers, cellars | 3 Giant Rat | 16 Giant Rat | under 0.5–1.2 | below 1–2 | D |
| Mountain Lion | Hills | 1 Mountain Lion | 3 Mountain Lion | under 0.5–0.9 | below 1–2 | D |
| Slime Pit | Sewers, caves | 2 Green Slime | 12 Green Slime | under 0.5–2.0 | below 1–4 | D |
| Feral Dogs | Slums, farmland | 3 Feral Dog | 12 Feral Dog | under 0.5–1.6 | below 1–3 | D |
| Kobold Warren | Mines, caves | 4 Kobold | 20 Kobold | under 0.5–2.4 | below 1–5 | D–C |
| Street Thugs | Slums | 2 Thug | 10 Thug | under 0.5–2.4 | below 1–5 | D–C |
| Goblin Raiders | Forest, farmland | 3 Goblin | 12 Goblin | under 0.5–2.0 | below 1–4 | D |
| Wild Boars | Farmland, forest | 1 Wild Boar | 6 Wild Boar | 0.5–3.2 | 1–6 | D–C |
| Imp Swarm | Cult sites, ruins | 3 Imp | 12 Imp | 0.5–2.3 | 1–5 | D–C |
| Spider Nest | Forest, caves, mines | 3 Giant Spider | 14 Giant Spider | 0.5–2.8 | 1–6 | D–C |
| Harpy Flock | Cliffs, coast | 3 Harpy | 12 Harpy | 0.5–2.4 | 1–5 | D–C |
| Wolf Pack | Forest, hills | 3 Grey Wolf | 10 Grey Wolf + 1 Dire Wolf | 0.6–3.0 | 1–6 | D–C |
| Worg Pack | Hills, forest | 2 Worg | 8 Worg | 0.7–3.1 | 1–6 | D–C |
| Restless Dead | Graveyards, villages | 3 Zombie | 16 Zombie | 0.7–3.6 | 1–7 | D–C |
| Poachers | Forest | 2 Poacher | 6 Poacher + 4 Feral Dog | 0.7–3.0 | 1–6 | D–C |
| Cult Cell | Slums, sewers, chapels | 3 Cultist | 12 Cultist | 0.7–3.1 | 1–6 | D–C |
| Skeleton Patrol | Bone Fields, ruins | 3 Skeleton | 14 Skeleton | 0.7–3.4 | 1–7 | D–C |
| Witch Coven | Forest, marsh | 2 Hedge Witch | 5 Hedge Witch | 0.9–2.4 | 2–5 | D–C |
| Goblin Warband | Hills, forest | 6 Goblin | 16 Goblin + 4 Worg + 2 Bugbear | 0.9–4.1 | 2–8 | D–C |
| Giant Crabs | Saltings, coast | 2 Giant Crab | 10 Giant Crab | 0.9–3.9 | 2–8 | D–C |
| Ghoul Pack | Graveyards, ruins | 3 Ghoul | 12 Ghoul | 0.9–3.5 | 2–7 | D–C |
| Bandit Gang | Roads, forest | 3 Bandit | 12 Bandit | 1.0–3.7 | 2–7 | D–C |
| Gnoll Pack | Burned March, hills | 3 Gnoll | 12 Gnoll | 1.1–3.8 | 2–8 | D–C |
| Haunting | Ruins, the Holm | 1 Wraith | 4 Wraith | 1.1–3.8 | 2–8 | D–C |
| Bugbear Ambush | Forest, ruins | 2 Bugbear | 6 Bugbear | 1.2–3.4 | 2–7 | D–C |
| Assassins | City, manors | 1 Assassin | 4 Assassin | 1.4–4.0 | 3–8 | D–C |
| Hellhounds | Burned March | 2 Hellhound | 6 Hellhound | 1.4–3.6 | 3–7 | D–C |
| Lizardfolk Hunters | Marsh, river | 3 Lizardfolk | 10 Lizardfolk | 1.5–3.9 | 3–8 | D–C |
| Brown Bear | Forest | 1 Brown Bear | 2 Brown Bear | 1.6–3.1 | 3–6 | D–C |
| Cult Summoning | Slums, ruins, chapels | 4 Cultist + 1 Hedge Witch | 12 Cultist + 2 Hedge Witch + 6 Imp | 1.6–4.1 | 3–8 | D–C |
| Werewolves | Old forest, villages | 1 Werewolf | 3 Werewolf + 6 Grey Wolf | 1.6–4.5 | 3–9 | D–C |
| Deserters | Roads, Fallow Cross | 2 Mercenary | 6 Mercenary | 1.6–3.7 | 3–7 | D–C |
| Risen Graveyard | Graveyards | 3 Zombie + 3 Skeleton | 10 Zombie + 10 Skeleton | 1.6–4.0 | 3–8 | D–C |
| Dire Wolf Pack | Old forest, mountains | 3 Dire Wolf | 9 Dire Wolf | 1.7–3.9 | 3–8 | D–C |
| Griffon Eyrie | Mountains | 1 Griffon | 3 Griffon | 1.7–4.0 | 3–8 | D–C |
| Ogres | Hills, quarry | 1 Ogre | 4 Ogre | 1.9–5.2 | 4–10 | D–B |
| Gargoyle Roost | Ruins, towers | 2 Gargoyle | 8 Gargoyle | 1.9–5.0 | 4–10 | D–B |
| Hobgoblin Patrol | Roads, hills | 3 Hobgoblin | 8 Hobgoblin | 1.9–3.9 | 4–8 | D–C |
| Brood Nest | Old forest, mines | 1 Spider Broodmother + 2 Giant Spider | 1 Spider Broodmother + 14 Giant Spider | 2.0–3.6 | 4–7 | D–C |
| Cave Bear | Caves, mountains | 1 Cave Bear | 2 Cave Bear | 2.1–3.5 | 4–7 | D–C |
| Owlbear | Old forest | 1 Owlbear | 2 Owlbear | 2.1–3.5 | 4–7 | D–C |
| Banshee | Ruins, the Holm | 1 Banshee | 1 Banshee + 3 Wraith | 2.1–4.2 | 4–8 | D–C |
| Basilisk | Ruins, caves | 1 Basilisk | 2 Basilisk | 2.1–3.5 | 4–7 | D–C |
| Corsairs | Cutter's Cove, the Black Holms | 4 Corsair | 16 Corsair + 1 Hedge Witch | 2.1–5.5 | 4–11 | D–B |
| Orc Raiders | Hills, mountain passes | 3 Orc | 8 Orc | 2.1–4.1 | 4–8 | D–C |
| Renegade Knights | Roads, keeps | 1 Knight | 4 Knight + 6 Mercenary | 2.3–6.6 | 5–13 | D–B |
| Necromancer's Coven | Ruins, the Holm | 1 Necromancer + 2 Cultist + 2 Skeleton | 1 Necromancer + 6 Cultist + 10 Skeleton | 2.3–4.1 | 5–8 | D–C |
| Minotaur | Ruins, labyrinths | 1 Minotaur | 2 Minotaur | 2.3–3.8 | 5–8 | D–C |
| Vampire Spawn | Crypts, Merrow | 2 Vampire Spawn | 6 Vampire Spawn | 2.4–4.9 | 5–10 | D–B |
| Ogre and Goblin Slaves | Hills | 1 Ogre + 4 Goblin | 3 Ogre + 12 Goblin | 2.5–5.2 | 5–10 | D–B |
| Manticore | Hills, Burned March | 1 Manticore | 2 Manticore | 2.6–4.0 | 5–8 | D–C |
| Trolls | Bridges, mountains, old forest | 1 Troll | 4 Troll | 2.6–6.0 | 5–12 | D–B |
| Barrow | Barrows, Bone Fields | 1 Wight + 4 Skeleton | 1 Wight + 16 Skeleton | 2.9–4.4 | 6–9 | D–C |
| Bandit Camp | Forest, Gallow's Gap | 1 Bandit Chief + 5 Bandit | 1 Bandit Chief + 16 Bandit | 2.9–4.8 | 6–10 | D–B |
| Champion and Retinue | Keeps, tourney grounds | 1 Champion | 1 Champion + 3 Knight + 6 Mercenary | 3.1–7.0 | 6–14 | D–B |
| Fire Drakes | Burned March, volcanic hills | 1 Fire Drake | 3 Fire Drake | 3.5–6.2 | 7–12 | C–B |
| Demonic Incursion | Burned March, cult sites | 1 Demon + 2 Imp | 4 Demon + 10 Imp + 4 Hellhound | 3.6–9.0 | 7–18 | C–A |
| Free Company | Roads, Bastion | 1 Mercenary Captain + 4 Mercenary | 1 Mercenary Captain + 14 Mercenary | 3.8–6.3 | 8–13 | C–B |
| Wyverns | Mountains, cliffs | 1 Wyvern | 3 Wyvern | 3.8–7.0 | 8–14 | C–B |
| Hobgoblin Legion | Hill forts | 1 Hobgoblin Captain + 6 Hobgoblin | 1 Hobgoblin Captain + 14 Hobgoblin + 8 Goblin | 4.0–6.2 | 8–12 | C–B |
| Golem Guardians | Old ruins, vaults | 1 Stone Golem | 3 Stone Golem + 4 Gargoyle | 4.0–8.8 | 8–18 | C–A |
| Orc Warband | Mountain passes, Bastion | 1 Orc Warchief + 6 Orc | 1 Orc Warchief + 16 Orc + 4 Worg | 4.5–7.1 | 9–14 | C–B |
| Hill Giant | Hills, Ashen Spine | 1 Hill Giant | 2 Hill Giant | 4.5–6.4 | 9–13 | C–B |
| Hydra | Marsh, Dead Coast | 1 Hydra | 1 Hydra | 4.9 | 10 | C–B |
| Death Knights | Bone Fields | 1 Death Knight | 4 Death Knight | 5.5–13.4 | 11–25+ | C–S |
| Vampire's Court | Merrow, old manors | 1 Vampire + 2 Vampire Spawn | 1 Vampire + 6 Vampire Spawn + 6 Ghoul | 5.7–7.6 | 11–15 | C–A |
| Young Dragon | Mountains | 1 Young Dragon | 1 Young Dragon + 12 Kobold | 5.7–6.1 | 11–12 | C–B |
| Death Host | Bone Fields | 1 Death Knight + 6 Skeleton | 3 Death Knight + 2 Wight + 18 Skeleton | 5.9–13.2 | 12–25+ | B–S |
| Orc Horde | Ashen Spine | 1 Orc Warchief + 10 Orc + 1 Ogre | 2 Orc Warchief + 18 Orc + 4 Ogre | 6.0–10.0 | 12–20 | B–S |
| Giant War Band | Ashen Spine | 2 Hill Giant | 4 Hill Giant + 4 Ogre | 6.4–12.8 | 13–25+ | B–S |
| Lich's Domain | Bone Fields, deep ruins | 1 Lich + 4 Skeleton | 1 Lich + 2 Death Knight + 2 Wight + 12 Skeleton | 6.7–14.6 | 13–25+ | B–S |
| Pit Fiend | A summoning gone wrong | 1 Pit Fiend | 1 Pit Fiend + 3 Demon + 3 Hellhound | 9.5–14.0 | 19–25+ | A–S |
| Dragon's Lair | Ashen Spine | 1 Adult Dragon | 1 Adult Dragon + 1 Young Dragon + 12 Kobold | 10.0–13.8 | 20–25+ | A–S |
| Ancient Dragon | The high Ashen Spine | 1 Ancient Dragon | 1 Ancient Dragon | 13.7 | 25+ | S |
<!-- /bestiary:groups -->

## Coverage (Generated)

The groups that have a mix within a quarter skull of each half skull, up to S rank's top.

<!-- bestiary:coverage -->
| Skulls | Ranks | Groups | Can Be Posted |
|---|---|---|---|
| 0.5 | D | 17 | Rat Nest, Mountain Lion, Slime Pit, Feral Dogs, Kobold Warren, Street Thugs, Goblin Raiders, Wild Boars, Imp Swarm, Spider Nest, Harpy Flock, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol |
| 1.0 | D | 25 | Rat Nest, Mountain Lion, Slime Pit, Feral Dogs, Kobold Warren, Street Thugs, Goblin Raiders, Wild Boars, Imp Swarm, Spider Nest, Harpy Flock, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol, Witch Coven, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Haunting, Bugbear Ambush |
| 1.5 | D | 31 | Slime Pit, Feral Dogs, Kobold Warren, Street Thugs, Goblin Raiders, Wild Boars, Imp Swarm, Spider Nest, Harpy Flock, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol, Witch Coven, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Assassins, Hellhounds, Lizardfolk Hunters, Brown Bear, Cult Summoning, Werewolves, Deserters, Risen Graveyard, Dire Wolf Pack, Griffon Eyrie |
| 2.0 | D | 37 | Slime Pit, Kobold Warren, Street Thugs, Goblin Raiders, Wild Boars, Imp Swarm, Spider Nest, Harpy Flock, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol, Witch Coven, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Bugbear Ambush, Hellhounds, Lizardfolk Hunters, Cult Summoning, Werewolves, Risen Graveyard, Dire Wolf Pack, Ogres, Gargoyle Roost, Hobgoblin Patrol, Brood Nest, Cave Bear, Owlbear, Banshee, Basilisk, Corsairs, Orc Raiders |
| 2.5 | D, C | 35 | Kobold Warren, Street Thugs, Imp Swarm, Spider Nest, Harpy Flock, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol, Witch Coven, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Haunting, Bugbear Ambush, Assassins, Lizardfolk Hunters, Cult Summoning, Werewolves, Deserters, Risen Graveyard, Hobgoblin Patrol, Brood Nest, Corsairs, Renegade Knights, Necromancer's Coven, Minotaur, Vampire Spawn, Ogre and Goblin Slaves, Manticore, Trolls |
| 3.0 | D, C | 34 | Wild Boars, Spider Nest, Wolf Pack, Worg Pack, Restless Dead, Poachers, Cult Cell, Skeleton Patrol, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Bugbear Ambush, Hellhounds, Lizardfolk Hunters, Brown Bear, Cult Summoning, Werewolves, Deserters, Risen Graveyard, Dire Wolf Pack, Gargoyle Roost, Hobgoblin Patrol, Brood Nest, Banshee, Corsairs, Orc Raiders, Renegade Knights, Necromancer's Coven, Ogre and Goblin Slaves, Barrow, Bandit Camp, Champion and Retinue |
| 3.5 | C | 37 | Restless Dead, Skeleton Patrol, Goblin Warband, Giant Crabs, Ghoul Pack, Bandit Gang, Gnoll Pack, Haunting, Bugbear Ambush, Assassins, Hellhounds, Lizardfolk Hunters, Cult Summoning, Werewolves, Deserters, Risen Graveyard, Dire Wolf Pack, Griffon Eyrie, Ogres, Gargoyle Roost, Hobgoblin Patrol, Brood Nest, Cave Bear, Owlbear, Banshee, Basilisk, Corsairs, Orc Raiders, Renegade Knights, Necromancer's Coven, Vampire Spawn, Ogre and Goblin Slaves, Barrow, Bandit Camp, Champion and Retinue, Fire Drakes, Demonic Incursion |
| 4.0 | C | 32 | Goblin Warband, Giant Crabs, Gnoll Pack, Haunting, Assassins, Lizardfolk Hunters, Cult Summoning, Werewolves, Risen Graveyard, Dire Wolf Pack, Griffon Eyrie, Ogres, Gargoyle Roost, Hobgoblin Patrol, Banshee, Corsairs, Orc Raiders, Renegade Knights, Necromancer's Coven, Minotaur, Vampire Spawn, Ogre and Goblin Slaves, Manticore, Trolls, Barrow, Bandit Camp, Champion and Retinue, Demonic Incursion, Free Company, Wyverns, Hobgoblin Legion, Golem Guardians |
| 4.5 | C | 15 | Werewolves, Gargoyle Roost, Corsairs, Renegade Knights, Vampire Spawn, Ogre and Goblin Slaves, Barrow, Bandit Camp, Champion and Retinue, Demonic Incursion, Free Company, Hobgoblin Legion, Golem Guardians, Orc Warband, Hill Giant |
| 5.0 | C, B | 15 | Ogres, Gargoyle Roost, Corsairs, Renegade Knights, Vampire Spawn, Ogre and Goblin Slaves, Bandit Camp, Champion and Retinue, Fire Drakes, Demonic Incursion, Free Company, Hobgoblin Legion, Golem Guardians, Orc Warband, Hydra |
| 5.5 | C, B | 13 | Corsairs, Renegade Knights, Trolls, Champion and Retinue, Demonic Incursion, Free Company, Wyverns, Hobgoblin Legion, Golem Guardians, Orc Warband, Death Knights, Vampire's Court, Young Dragon |
| 6.0 | B | 13 | Renegade Knights, Trolls, Champion and Retinue, Fire Drakes, Demonic Incursion, Free Company, Hobgoblin Legion, Golem Guardians, Orc Warband, Vampire's Court, Young Dragon, Death Host, Orc Horde |
| 6.5 | B | 12 | Renegade Knights, Champion and Retinue, Demonic Incursion, Free Company, Golem Guardians, Orc Warband, Hill Giant, Vampire's Court, Death Host, Orc Horde, Giant War Band, Lich's Domain |
| 7.0 | B | 10 | Champion and Retinue, Demonic Incursion, Wyverns, Golem Guardians, Orc Warband, Vampire's Court, Death Host, Orc Horde, Giant War Band, Lich's Domain |
| 7.5 | B, A | 6 | Demonic Incursion, Golem Guardians, Vampire's Court, Death Host, Orc Horde, Lich's Domain |
| 8.0 | B, A | 7 | Demonic Incursion, Golem Guardians, Death Knights, Death Host, Orc Horde, Giant War Band, Lich's Domain |
| 8.5 | A | 6 | Demonic Incursion, Golem Guardians, Death Host, Orc Horde, Giant War Band, Lich's Domain |
| 9.0 | A | 5 | Demonic Incursion, Golem Guardians, Death Host, Orc Horde, Giant War Band |
| 9.5 | A, S | 4 | Death Host, Orc Horde, Giant War Band, Pit Fiend |
| 10.0 | A, S | 5 | Death Host, Orc Horde, Lich's Domain, Pit Fiend, Dragon's Lair |
| 10.5 | S | 5 | Death Knights, Death Host, Giant War Band, Lich's Domain, Dragon's Lair |
| 11.0 | S | 4 | Death Host, Giant War Band, Lich's Domain, Pit Fiend |
| 11.5 | S | 4 | Death Host, Giant War Band, Lich's Domain, Pit Fiend |
| 12.0 | S | 3 | Death Host, Giant War Band, Pit Fiend |
| 12.5 | S | 3 | Death Host, Lich's Domain, Pit Fiend |
| 13.0 | S | 5 | Death Host, Giant War Band, Lich's Domain, Pit Fiend, Dragon's Lair |
| 13.5 | S | 5 | Death Knights, Lich's Domain, Pit Fiend, Dragon's Lair, Ancient Dragon |
| 14.0 | S | 3 | Lich's Domain, Pit Fiend, Dragon's Lair |
<!-- /bestiary:coverage -->

## What Changes in the Game (Later Steps)

- **Data.** `enemies.json` keeps types with fixed `stats`, `power`, `ai`, `tags`, loadouts, art and drops, and gains
  `groups`. Types lose `levels`, `growthPerLevel`, `growthFactor`, `group` and `groupGrowth`, and the `penetration`
  rule goes (penetration is each type's own). Quest sites (`src/data/region.ts`) list the groups they can host
  instead of `foes`, matching the groups' *Where*.
- **Strength model.** `power.ts` takes the three changes above; `tools/balance` refits the win curve, the numbers
  exponent and the types' `power`, and `skulls.sim.ts` gives way to skulls from the typical-for level.
- **Quest generation.** `board.ts` picks a group and a mix for the rolled skulls instead of a type, a level and a
  group size. `power.ts questFighters` returns the mix's fighters; `expectedEnemy`'s gear-roll weighting goes (enemy
  gear never changed stats). `battle.ts generateEnemies` fields the mix. Quest types keep their `threatScale` and
  `enemyScale` (Defense sends a bigger mix of the same group).
- **Loot.** A drop's value comes from its type's strength per enemy at a level; it becomes one fixed value per type.
- **Quick Battle.** Picks groups by the skulls typical of the chosen level instead of types by level.
- **New mechanics** the abilities ask for: summon (Broodmother, Lich, Necromancer), cone attacks for monsters
  (drakes, dragons, hydra, hellhounds), flying (griffon, wyvern), stealth at the start of battle (mountain lion,
  spider, bugbear, gargoyle), life steal (wight, vampires, necromancer), fire or Holy stopping regeneration (troll,
  hydra, werewolf), incorporeal (wraith, banshee), trap zones (kobold, poacher), a flanking bonus (feral dog,
  kobold), per-type terrain costs (lizardfolk, vampire spawn), projectile resistance (basilisk, skeleton), and one
  each of pull, spawn on death, surviving a killing blow, a line attack, an aura, a taunt, a Stone status (a copy of
  Chilled and Frozen), a permanent Unyielding and per-type morale. Each can wait: a type plays without its new
  ability until it exists.
- **Art.** New art for the boar, mountain lion, crab, harpy, griffon, basilisk, manticore, dragons, hydra, minotaur
  and hill giant; the rest reuse today's kinds (rat, slime, wolf, spider, bear, troll, wraith, wyvern, demon, human)
  in their own colours.
- **Saves.** Enemy ids change, so this is a major version update (see CLAUDE.md): saves don't carry over.

## Open Questions

1. **The strength model changes.** Counting Defense once and taking skulls from the typical-for level change how
   every quest is measured, today's enemies included (they keep their skulls within half a skull on average). Take
   both into the rework?
2. **Human talent.** Humans use talent C, the average. With the gear listed, a level-8 Mercenary duels like a
   level-6 adventurer of the player's usual build (talents averaging B, gear better than a soldier's issue), and a
   level-16 Knight like a level-16 one (fine plate). Keep it, or give humans B talents?
3. **Crowds of the weak at higher ranks.** 16 zombies come to about 3.5 skulls, a C-rank job. Realistic, but should
   big crowds of weak enemies be posted only up to a rank, so that high ranks always meet strong kinds?
4. **The human ceiling.** The strongest human groups (Free Company, Renegade Knights, a Champion's retinue) top out
   around 7 skulls: A and S rank belong to monsters. Intended?
5. **Where groups are found.** The *Where* column is a first pass; which quest sites host which groups is for the
   step that wires groups into the board.
