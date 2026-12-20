# Enemy Rework: Fixed-Strength Enemies and Encounter Groups (Plan)

Status: **in the game.** The roster, groups and location weights now live in `src/data/enemies.json`, and the model
in `src/game/power.ts` (with `strength` in `guild.json`). This plan and its draft roster
([`enemy-rework.json`](enemy-rework.json)) are kept as the record of how it was worked out; the sections marked
*generated* were written from the draft by a tool that's since been retired (`bestiary.sim.ts`), so they no longer
follow changes. Changes made while building it: Harpy Flocks can be a single harpy (so half a skull has three
groups to draw on); every ability is built, as a skill only enemies have, and human types fight with their own enemy
skills instead of their build's adventurer skills (their stats are scaled so each still matches an adventurer of its
level); every type's `power` is measured in battle (`tools/balance/factors.sim.ts`).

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
heroes no ordinary human matches. An adventurer grows by more than stats: every level brings a skill point, and
skills widen the gap between levels (see Skills and Levels).

- **Humans are adventurers of a set level, skills included.** Each human type is written as an adventurer of its
  level (talent C, the average, with the gear listed in the roster). It takes that adventurer's stats and fights
  with its build's skills, as an adventurer of that level would: Thug level 1, Bandit 3, Mercenary (the trained
  soldier) 8, Knight 16, Champion 20. The abilities listed are the ones that set it apart. Humans above the Bandit
  Chief (the Mercenary Captain, Assassin, Necromancer, Knight and Champion) are people of note: their groups are
  very rare outside Bounty Hunts, where they are the usual targets.
- **Every other creature is judged against them.** The roleplaying question is the duel: which adventurer is an even
  match for it one on one? A wolf beats someone with no training, and two wolves beat any level-1 adventurer; a
  trained soldier fights off three, not a pack of five. A bear is too much for a trained soldier and about even for a veteran
  (level 12); a troll is more than a knight can handle; no human of the roster stands against a hill giant, a wyvern
  or a dragon. That judgement is written down as the creature's **worth**: how many trained soldiers (Mercenaries)
  it is worth in a fight. Its **shape** comes from what it is (bulk against bite, hide, speed, armor-piercing), and
  worth scales its Health and attacks together until it is worth that many.
- **Each type is checked three ways** in the bestiary: *Duel*, the level of one adventurer who is its even match;
  *Soldiers*, its worth; and *Alone*, the skulls of a quest against just one of it. The fights that matter most are
  also played out in AI battles (Checked in Battle, below).

Worth in trained soldiers (*generated*):

<!-- bestiary:ladder -->
| Worth in Soldiers | Enemies |
|---|---|
| 0.1–0.3 | Giant Rat (0.15), Kobold (0.21), Green Slime (0.24), Zombie (0.25), Imp (0.25), Feral Dog (0.28), Goblin (0.28), Skeleton (0.28) |
| 0.3–0.6 | Thug (0.31), Harpy (0.31), Giant Spider (0.35), Cultist (0.35), Ghoul (0.39), Grey Wolf (0.39), Poacher (0.42), Hedge Witch (0.44), Bandit (0.48), Giant Crab (0.48), Gnoll (0.51), Lizardfolk (0.51) |
| 0.6–1.5 | Mountain Lion (0.62), Corsair (0.67), Hobgoblin (0.69), Wild Boar (0.80), Bugbear (0.80), Orc (0.80), Dire Wolf (0.85), Worg (0.92), Hellhound (0.93), Mercenary (1.0), Gargoyle (1.1), Vampire Spawn (1.2), Wraith (1.3), Necromancer (1.4), Bandit Chief (1.4) |
| 1.5–5 | Spider Broodmother (1.6), Werewolf (1.6), Brown Bear (1.6), Hobgoblin Captain (1.7), Griffon (1.8), Wight (1.9), Assassin (2.0), Ogre (2.0), Banshee (2.2), Owlbear (2.2), Cave Bear (2.2), Orc Warchief (2.3), Basilisk (2.3), Mercenary Captain (2.4), Manticore (3.2), Minotaur (3.2), Knight (3.6), Troll (4.0), Champion (4.2), Demon (4.7), Fire Drake (4.7), Hill Giant (4.8), Stone Golem (4.9) |
| 5–20 | Wyvern (5.1), Hydra (5.2), Vampire (5.2), Death Knight (5.9), Young Dragon (7.5), Lich (9.6), Pit Fiend (17), Adult Dragon (19) |
| 20+ | Ancient Dragon (31) |
<!-- /bestiary:ladder -->

### Skills and Levels

The strength model rates a fighter by its stats. Adventurers also fight with their skills, so
`tools/balance/bestiary-battles.sim.ts` measures how much stronger than its stats each reference build fights: one on
one against a generic monster, the strength of the monster it beats half the time, over the strength its stats alone
make an even match (1 = as its stats say; *generated*):

<!-- bestiary:factors -->
| Build | Lv 1 | Lv 4 | Lv 8 | Lv 12 | Lv 16 | Lv 20 | Lv 25 |
|---|---|---|---|---|---|---|---|
| Guardian | 1.57 | 1.57 | 1.63 | 1.58 | 1.86 | 1.91 | 2.26 |
| Caster | 0.95 | 1.16 | 1.28 | 1.26 | 1.26 | 1.28 | 1.40 |
| Archer | 1.08 | 1.26 | 1.39 | 1.29 | 1.37 | 1.32 | 1.32 |
| Cleric | 0.98 | 0.96 | 1.05 | 0.90 | 1.01 | 0.97 | 0.92 |
| Bruiser | 1.47 | 1.44 | 1.63 | 1.55 | 1.63 | 1.67 | 1.60 |

What skills and passives add (with them, against without):

| Build | Lv 1 | Lv 4 | Lv 8 | Lv 12 | Lv 16 | Lv 20 | Lv 25 |
|---|---|---|---|---|---|---|---|
| Guardian | −7% | −1% | +0% | +0% | +7% | +10% | +30% |
| Caster | +0% | +21% | +41% | +40% | +50% | +52% | +75% |
| Archer | +10% | +25% | +39% | +25% | +43% | +33% | +35% |
| Cleric | +10% | +7% | +27% | +25% | +49% | +45% | +39% |
| Bruiser | +8% | +5% | +19% | +20% | +23% | +26% | +19% |

Human types (each its own adventurer, talent C): Thug 1.50, Cultist 1.54, Bandit 1.53, Poacher 1.25, Corsair 1.53, Hedge Witch 1.13, Mercenary 1.50, Bandit Chief 1.64, Mercenary Captain 1.75, Assassin 1.67, Necromancer 1.37, Knight 1.85, Champion 1.57.
<!-- /bestiary:factors -->

- **Skills widen the gap between levels.** With two skill points at level 1 they add up to a tenth; by level 8, a
  fifth to two fifths to every build but the Guardian; by level 25, a fifth to three quarters (the Caster most).
  These are the reference builds, which now rank their skills as a player would (a skill listed again in a build is
  its next rank) and put the points left into Body; the factors were measured again for them.
- **Builds differ more than levels.** Armored melee builds fight above their stats even without skills (the Guardian
  about 1.7, the Bruiser 1.3); the Caster and Cleric fight below theirs without skills, as their M.Atk works through
  their spells. Battles are close to deterministic, so one on one against a creature at its Duel level, a Guardian
  in plate wins and a lone Caster or Cleric loses. A Knight (a level-16 Guardian in plate) duels like an average
  level-21 adventurer.
- **The model counts them.** Each reference build's value is multiplied by its factor at its level, and each human
  type's by its own (a Thug and a Mercenary 1.5, a Knight 1.85). Monsters were measured the same way, against the
  reference builds at their Duel level, with their built abilities: from 0.8 (giant rats) to 1.9 (trolls, with
  Regenerate), most between 0.9 and 1.4 (`bestiary-battles.json`). With them the model calls most duels to within
  about 10% for each build. The exception is the Cleric against monsters with high Resist (dragons, spirits): the
  model weighs magic against Defense, not Resist, so it overrates spells against them.
- **One against many, the one does a little better than worth says.** A trained soldier beats four untrained thugs
  (by worth, about three), a Knight four trained soldiers (worth 3.6), a Champion five but not six (worth 4.2).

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

The rework measures everything with `power.ts`'s model, changed in four ways. With every enemy growing in step with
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
2. **Adventurers fight with their skills.** Each adventurer's value, and each human enemy's, is multiplied by its
   skill factor (Skills and Levels). Today's model gives every adventurer a factor of 1.
3. **A group's power is the sum of its members' worth** (power = (Σ value^(2/k))^k, k = 1.75). For a group of one
   kind this is today's formula. Today's, N^k × (average value)², makes a mixed group *weaker* when weak members join
   a strong one, as they drag the average down faster than their numbers add: in the first pass of this roster a
   dragon with 16 kobolds came out at 7.0 skulls and the dragon alone at 7.6. With fixed enemies, mixed groups with a
   leader are the norm.
4. **Skulls come from the party a group takes.** Each group is measured by the level it is a *typical quest* for:
   the level whose reference party is expected to score the usual score for a quest of its level against it (99% at
   level 1, 70% at 5, 60% at 10, 50% at 20, as `skulls.sim.ts` sets them). Its skulls are the skulls today's game
   shows on the typical quest of that level. Today's skull points were placed so that this is exactly half the level
   at 5, 10, 15 and 20 (2.5, 5, 7.5 and 10 skulls); below 5 it is a little more (0.7 at level 1, 1.5 at 2) and past 20
   a little less (11.7 at 25, 13 at 30), and the rework follows today's values there too. Today the skulls come from a
   group's own power instead, which says little about what it takes to beat it when Defense differs: a heavily
   armored knight showed 2.3 skulls by its own power yet needed a level-7 party. Measured by the party it takes,
   skulls mean the same for every shape.

What skulls mean, today and in the rework: the reference party's expected score against quests at its typical skulls
and around them (today / rework; *generated*):

<!-- bestiary:meaning -->
| Party Lv | Typical Skulls | −2 Skulls | −1 Skull | Typical | +1 Skull | +2 Skulls |
|---|---|---|---|---|---|---|
| 2 | 1.5 | – | 100% / 100% | 89% / 88% | 18% / 19% | 3% / 3% |
| 5 | 2.5 | – | 99% / 99% | 73% / 73% | 27% / 26% | 5% / 6% |
| 10 | 5.0 | 98% / 97% | 92% / 84% | 63% / 60% | 28% / 23% | 7% / 6% |
| 15 | 7.5 | 96% / 96% | 83% / 78% | 54% / 55% | 36% / 34% | 21% / 20% |
| 20 | 10.0 | 84% / 81% | 69% / 66% | 52% / 50% | 36% / 30% | 20% / 17% |
| 25 | 11.7 | 86% / 84% | 75% / 71% | 58% / 51% | 41% / 36% | 24% / 25% |
<!-- /bestiary:meaning -->

So a quest of so many skulls is as hard as it is today, within a few points. One skull past a party's typical quest
takes its expected score down by about 45 points at level 5, 35 at level 10 and 15 to 20 from level 15 up; between
levels 5 and 20, 2.5 more skulls is the typical quest of a party five levels higher.

The win curve keeps today's slope, and its intercept is fitted so that today's enemies keep today's skulls:
<!-- bestiary:calibration -->-0.06 (today 0.121); today's enemies' usual groups then keep their skulls within 0.1 on average<!-- /bestiary:calibration -->.
Without the skill factors the intercept had to move to 1.77, and with skulls at exactly half the level today's
enemies kept their skulls only within 0.45: counting skills and following today's skull curve is what made the two
models agree. Before the rework ships, the balance tools should refit the curve and
`numbersExponent` against battles with the new model.

## The Threat Model for Groups

- **A group is a template:** a name, where it is found, and its members, each with a count range (a Wolf Pack is
  3–10 Grey Wolves and up to 1 Dire Wolf). Any mix within the ranges can be posted, at most 20 enemies
  (`encounter.maxEnemies`).
- **Each mix's threat comes from the model:** the level it is a typical quest for, and half that as its skulls.
- **Posting a quest:** roll its skulls in its rank's range as today, pick a location whose trip fits the rank's
  days and where a common group fits the skulls, then a group there by the location's weights and one of its fitting
  mixes ([world-rework.md](world-rework.md), Posting a Quest). The quest's gold, renown and the rivals' chances
  follow from that mix's strength as they do now.
- **Elite humans are for Bounty Hunts.** A group with a human above the Bandit Chief's level 10 (`posting` in the
  roster) has weight 0.05 on the board and in every other quest type, against 1 for every other group. The weight is
  per quest, against the other groups that fit the rolled skulls: an elite group is a twentieth as likely as any one
  common group at the same location. With the locations' weights ([world-rework.md](world-rework.md), Coverage by
  Rank) that makes about 1 quest in 80 to 450 an elite one at B to S rank, and rarer below. In a Bounty Hunt (the
  Hunter's Guild) it has weight 3, and its leader, the elite, is the wanted target, with today's boost on top.
  Monster groups are still Bounty Hunt targets too, led by their strongest member.
- **Size moves skulls about evenly across the scale:** doubling a group of one kind adds 1 to 2.5 skulls (more for
  strong kinds), a typical quest for a party two to five levels higher. A Wolf Pack runs from 2.0 (3 wolves) to
  4.9 (10 wolves and a dire wolf); Trolls from 4.2 (one) to 9.1 (four).
- **Leaders and followers.** Groups with a leader (a Bandit Chief, an Orc Warchief, a Lich) always include it; the
  followers' counts set the size.

Typical quests for some party levels (*generated*):

<!-- bestiary:examples -->
| Party Lv | Skulls | Typical Quests |
|---|---|---|
| 1 | 0.7 | 3 Giant Rat; 1 Thug; 2 Green Slime; 2 Zombie; 2 Imp; 2 Feral Dog |
| 3 | 1.9 | 4 Imp; 4 Zombie; 5 Kobold; 7 Giant Rat; 3 Giant Spider; 4 Green Slime |
| 5 | 2.5 | 6 Thug; 2 Worg; 4 Zombie + 3 Skeleton; 6 Harpy; 9 Kobold; 2 Hellhound |
| 8 | 4.0 | 8 Cultist + 2 Hedge Witch; 8 Giant Crab; 4 Zombie + 10 Skeleton; 12 Harpy; 10 Goblin + 1 Worg; 18 Kobold |
| 10 | 5.0 | 8 Goblin + 3 Worg; 10 Cultist + 2 Hedge Witch + 2 Imp; 10 Zombie + 9 Skeleton; 7 Corsair + 1 Hedge Witch; 1 Wight + 11 Skeleton; 10 Lizardfolk |
| 12 | 6.0 | 10 Goblin + 4 Worg + 1 Bugbear; 1 Hobgoblin Captain + 7 Hobgoblin + 3 Goblin; 1 Demon + 6 Imp + 1 Hellhound; 11 Corsair; 8 Worg; 3 Ogre + 4 Goblin |
| 15 | 7.5 | 1 Death Knight + 2 Wight + 9 Skeleton; 2 Demon + 9 Imp; 2 Death Knight; 1 Lich + 8 Skeleton; 1 Hobgoblin Captain + 12 Hobgoblin + 7 Goblin; 1 Orc Warchief + 11 Orc + 1 Worg |
| 18 | 9.0 | 3 Demon + 3 Imp + 1 Hellhound; 1 Orc Warchief + 15 Orc + 2 Worg; 2 Death Knight + 15 Skeleton; 3 Stone Golem + 1 Gargoyle; 2 Hill Giant + 3 Ogre; 1 Lich + 2 Wight + 9 Skeleton |
| 20 | 10.0 | 1 Lich + 4 Wight + 5 Skeleton; 3 Hill Giant + 2 Ogre; 2 Death Knight + 2 Wight + 13 Skeleton; 3 Demon + 10 Imp + 2 Hellhound; 1 Orc Warchief + 13 Orc + 3 Ogre; 1 Pit Fiend + 1 Hellhound |
| 25 | 11.7 | 1 Lich + 2 Death Knight + 1 Wight + 8 Skeleton; 4 Death Knight + 9 Skeleton; 2 Orc Warchief + 17 Orc + 4 Ogre; 1 Pit Fiend + 1 Demon + 4 Hellhound; 4 Hill Giant + 3 Ogre; 4 Demon + 10 Imp + 4 Hellhound |
<!-- /bestiary:examples -->

## Checked in Battle (Generated)

The fights the yardstick promises, played out by `bestiary-battles.sim.ts` (`PART=checks`): 40 battles each on random
maps, AI on both sides, with the roster's stats. Monsters fight with their abilities that are built skills (a basic
attack that isn't built yet is stood in by Maul, and armed monsters get their first weapon); humans fight as the
adventurers they are written as. A level-L adventurer is each reference build in turn, each one's result in brackets.

<!-- bestiary:battles -->
| Fighter | Against | Fighter Wins | Meant to Show |
|---|---|---|---|
| Thug | Grey Wolf | 0% | a wolf beats someone with no training |
| Level-1 Adventurer | Grey Wolf | 30% (Guardian 98%, Caster 0%, Archer 0%, Cleric 0%, Bruiser 53%) | and is about even for a level-1 adventurer |
| Level-1 Adventurer | 2 Grey Wolves | 0% (Guardian 0%, Caster 0%, Archer 0%, Cleric 0%, Bruiser 0%) | two wolves beat any level-1 adventurer |
| Thug | Feral Dog | 68% | a feral dog is weaker than a man |
| Thug | 2 Giant Rats | 3% | it takes two giant rats to beat one |
| Mercenary | 4 Thugs | 100% | a trained soldier beats four untrained thugs |
| Mercenary | 3 Grey Wolves | 98% | and fights off three wolves |
| Mercenary | 5 Grey Wolves | 0% | but not a pack of five |
| Mercenary | Brown Bear | 0% | a bear is too much for a trained soldier |
| Level-12 Adventurer | Brown Bear | 42% (Guardian 100%, Caster 3%, Archer 8%, Cleric 0%, Bruiser 100%) | a veteran in plate beats one; a mage alone does not |
| Knight | Troll | 25% | a troll is more than a knight can handle |
| Level-20 Adventurer | Troll | 48% (Guardian 100%, Caster 0%, Archer 40%, Cleric 0%, Bruiser 100%) | heroes in armor beat one |
| Knight | 4 Mercenaries | 93% | a knight beats four trained soldiers |
| Champion | 5 Mercenaries | 100% | a champion, five |
| Champion | 6 Mercenaries | 18% | but not six |
| Champion | Wyvern | 5% | no human of the roster stands against a wyvern |
| Champion | Hill Giant | 0% | or a giant |
| Level-25 Adventurer | Wyvern | 40% (Guardian 100%, Caster 0%, Archer 0%, Cleric 0%, Bruiser 100%) | only the greatest heroes in armor do |
<!-- /bestiary:battles -->

## Bestiary (Generated)

Stats are fixed. *Pen* is P.Pen% and M.Pen%. *Duel* is the level of one adventurer who is an even match (the
geometric mean over the Guardian, Caster, Archer and Cleric reference builds, with their skill factors); 25+ is
beyond any adventurer.
*Soldiers* is worth in Mercenaries (level-8 trained soldiers). *Alone* is the skulls of a quest against one of it.
Abilities name an existing skill (`id`), a new skill on existing mechanics, or a new mechanic the engine needs.
Each type's value factor is measured in battle (Skills and Levels); a monster's `power` in the roster is an estimate
for the abilities that aren't built yet (summons, breath, incorporeal spirits), to be measured once they are.

<!-- bestiary:types -->
### Wildlife

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Giant Rat | 390 | 145 | – | 10 | 5 | 20 | – | below 1 | 0.15 | under 0.5 |
| Feral Dog | 630 | 190 | – | 15 | 10 | 24 | – | below 1 | 0.28 | under 0.5 |
| Grey Wolf | 860 | 250 | – | 20 | 15 | 24 | – | 2 | 0.39 | 0.8 |
| Dire Wolf | 1660 | 410 | – | 30 | 20 | 24 | – | 6 | 0.85 | 1.7 |
| Wild Boar | 1450 | 335 | – | 50 | 25 | 20 | 10% P | 6 | 0.80 | 1.6 |
| Mountain Lion | 1150 | 410 | – | 20 | 20 | 24 | – | 5 | 0.62 | 1.3 |
| Brown Bear | 2640 | 495 | – | 60 | 30 | 20 | 20% P | 12 | 1.6 | 2.3 |
| Cave Bear | 3550 | 585 | – | 70 | 35 | 18 | 25% P | 15 | 2.2 | 3.0 |
| Giant Crab | 850 | 195 | – | 160 | 20 | 12 | – | 3 | 0.48 | 1.0 |
| Giant Spider | 640 | 185 | – | 30 | 20 | 20 | – | 1 | 0.35 | 0.7 |
| Spider Broodmother | 2880 | 450 | – | 70 | 40 | 18 | – | 12 | 1.6 | 2.3 |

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
| Green Slime | 730 | 175 | 175 | 0 | 60 | 12 | – | below 1 | 0.24 | under 0.5 |
| Harpy | 530 | 150 | 150 | 20 | 30 | 24 | – | below 1 | 0.31 | under 0.5 |
| Owlbear | 3840 | 680 | – | 60 | 30 | 18 | 20% P | 15 | 2.2 | 3.0 |
| Griffon | 2940 | 570 | – | 50 | 35 | 28 | 15% P | 13 | 1.8 | 2.5 |
| Basilisk | 3790 | 550 | 505 | 140 | 60 | 12 | 15% P, 15% M | 15 | 2.3 | 3.1 |
| Manticore | 5230 | 810 | – | 80 | 50 | 20 | 20% P | 20 | 3.2 | 3.7 |
| Wyvern | 6300 | 830 | – | 110 | 50 | 24 | 30% P | 25+ | 5.1 | 5.1 |
| Fire Drake | 5700 | 725 | 725 | 160 | 60 | 22 | 30% P, 30% M | 25+ | 4.7 | 4.8 |
| Young Dragon | 7920 | 680 | 635 | 230 | 100 | 22 | 40% P, 40% M | 25+ | 7.5 | 6.1 |
| Adult Dragon | 16710 | 885 | 835 | 330 | 150 | 24 | 50% P, 50% M | 25+ | 19 | 10.4 |
| Ancient Dragon | 21980 | 1165 | 1100 | 420 | 200 | 24 | 60% P, 60% M | 25+ | 31 | 13.6 |
| Hydra | 9620 | 520 | – | 110 | 60 | 14 | 25% P | 25+ | 5.2 | 5.2 |
| Werewolf | 2770 | 555 | – | 60 | 50 | 22 | 10% P | 12 | 1.6 | 2.3 |
| Worg | 1820 | 415 | – | 35 | 30 | 24 | – | 7 | 0.92 | 1.8 |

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
| Kobold | 370 | 135 | – | 30 | 15 | 16 | – | below 1 | 0.21 | under 0.5 |
| Goblin | 490 | 165 | 145 | 35 | 15 | 18 | – | below 1 | 0.28 | under 0.5 |
| Hobgoblin | 810 | 190 | – | 130 | 35 | 16 | – | 5 | 0.69 | 1.5 |
| Hobgoblin Captain | 1650 | 345 | – | 190 | 50 | 16 | – | 12 | 1.7 | 2.4 |
| Bugbear | 1130 | 275 | – | 50 | 25 | 16 | – | 6 | 0.80 | 1.6 |
| Gnoll | 810 | 195 | – | 45 | 25 | 20 | – | 3 | 0.51 | 1.1 |
| Orc | 1000 | 245 | – | 80 | 30 | 16 | – | 6 | 0.80 | 1.6 |
| Orc Warchief | 2280 | 440 | – | 170 | 60 | 16 | 10% P | 15 | 2.3 | 3.1 |
| Lizardfolk | 870 | 195 | – | 90 | 30 | 16 | – | 3 | 0.51 | 1.1 |
| Ogre | 3140 | 560 | – | 50 | 15 | 16 | 20% P | 14 | 2.0 | 2.7 |
| Troll | 3650 | 590 | 260 | 60 | 30 | 18 | 20% P | 23 | 4.0 | 4.2 |
| Minotaur | 3750 | 710 | – | 80 | 50 | 18 | 20% P | 20 | 3.2 | 3.7 |
| Hill Giant | 5250 | 590 | – | 90 | 40 | 18 | 35% P | 25+ | 4.8 | 4.9 |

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
| Zombie | 720 | 125 | – | 10 | 100 | 12 | – | below 1 | 0.25 | under 0.5 |
| Skeleton | 400 | 145 | – | 60 | 100 | 16 | – | below 1 | 0.28 | under 0.5 |
| Ghoul | 640 | 170 | – | 30 | 60 | 20 | – | 2 | 0.39 | 0.8 |
| Wight | 2960 | 615 | 545 | 150 | 100 | 16 | – | 13 | 1.9 | 2.6 |
| Wraith | 1510 | – | 390 | 20 | 120 | 20 | 10% M | 10 | 1.3 | 2.1 |
| Banshee | 2420 | – | 745 | 40 | 150 | 20 | 20% M | 15 | 2.2 | 3.0 |
| Vampire Spawn | 1570 | 360 | – | 70 | 80 | 20 | – | 9 | 1.2 | 2.0 |
| Vampire | 4300 | 605 | 575 | 150 | 150 | 22 | 25% P, 25% M | 25+ | 5.2 | 5.2 |
| Lich | 5920 | 140 | 1255 | 160 | 200 | 16 | 45% M | 25+ | 9.6 | 6.7 |
| Death Knight | 3170 | 520 | 300 | 420 | 150 | 16 | 35% P | 25+ | 5.9 | 5.6 |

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
| Imp | 320 | 85 | 175 | 25 | 50 | 20 | – | below 1 | 0.25 | under 0.5 |
| Hellhound | 1260 | 280 | 270 | 60 | 60 | 24 | 10% M | 7 | 0.93 | 1.8 |
| Demon | 4470 | 685 | 585 | 130 | 100 | 20 | 25% P, 25% M | 25+ | 4.7 | 4.8 |
| Pit Fiend | 9990 | 900 | 900 | 280 | 200 | 20 | 45% P, 45% M | 25+ | 17 | 9.6 |

- **Imp** (cat-sized, evil, Evil). *Firebolt*: basic attack: magic at 4 tiles that Burns (1 stack) (new skill); *Sting*: Poisons (1 stack) (`poison_bite`); *Vanish*: Stealthed for a turn (new skill).
- **Hellhound** (100 kg, smouldering, evil, Evil). *Burning Bite*: a bite that Burns (1 stack) (new skill); *Fire Breath*: a 3-tile cone, 70% M.Atk and Burn (new mechanic: cone attack for monsters); *Howl*: allies nearby get Frenzy (`howl`).
- **Demon** (a lesser demon, 3 m, evil, Evil). *Claw*: burning claws, 110% P.Atk (`demon_claw`); *Hellfire*: fire at 4 tiles that Burns (2 stacks) (`hellfire`); *Infernal Leap*: leap 4 tiles and strike (`infernal_leap`).
- **Pit Fiend** (a greater demon, 4 m, evil, Evil). *Claw*: burning claws (`demon_claw`); *Hellfire*: fire at 4 tiles that Burns (`hellfire`); *Infernal Leap*: leap 4 tiles and strike (`infernal_leap`); *Aura of Dread*: enemies within 3 tiles are Blinded (fear) at the start of its turn (new mechanic: aura).

### Constructs

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Gargoyle | 930 | 210 | – | 220 | 80 | 20 | – | 8 | 1.1 | 1.9 |
| Stone Golem | 4310 | 455 | – | 320 | 200 | 12 | 30% P | 25+ | 4.9 | 4.9 |

- **Gargoyle** (living stone, 300 kg, evil). *Claw*: basic claw (`demon_claw`); *Dive*: swoop 4 tiles onto an enemy (`dive`); *Statue*: waits as a statue (Stealthed, doesn't move) until an enemy comes within 3 tiles (new mechanic: stealth at the start of battle).
- **Stone Golem** (3 m of carved stone, 4 t, evil). *Slam*: basic blow (`slam`); *Ground Pound*: every enemy within 1.5 tiles: 70% P.Atk and Staggered (new skill); *Unstoppable*: passive: immune to debuffs (new mechanic: permanent Unyielding).

### Humans

| Enemy | Health | P.Atk | M.Atk | Def | Res | Move | Pen | Duel | Soldiers | Alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Thug (Lv 1) | 500 | 115 | 88 | 15 | 25 | 16 | – | below 1 | 0.31 | under 0.5 |
| Cultist (Lv 2) | 550 | 125 | 96 | 18 | 30 | 16 | – | 2 | 0.35 | 0.7 |
| Bandit (Lv 3) | 600 | 135 | 104 | 75 | 35 | 16 | – | 3 | 0.48 | 1.0 |
| Poacher (Lv 4) | 650 | 150 | 112 | 70 | 40 | 13 | – | 2 | 0.42 | 0.8 |
| Corsair (Lv 5) | 700 | 170 | 128 | 105 | 45 | 16 | – | 5 | 0.67 | 1.5 |
| Hedge Witch (Lv 6) | 750 | 136 | 228 | 30 | 50 | 16 | – | 3 | 0.44 | 0.9 |
| Mercenary (Lv 8) | 950 | 210 | 152 | 168 | 60 | 16 | – | 7 | 1.0 | 1.8 |
| Bandit Chief (Lv 10) | 1250 | 220 | 168 | 210 | 70 | 16 | – | 11 | 1.4 | 2.2 |
| Mercenary Captain (Lv 12) | 1450 | 290 | 200 | 336 | 80 | 16 | – | 15 | 2.4 | 3.2 |
| Assassin (Lv 12) | 1250 | 350 | 200 | 200 | 80 | 16 | – | 13 | 2.0 | 2.7 |
| Necromancer (Lv 14) | 1150 | 216 | 444 | 54 | 90 | 16 | – | 10 | 1.4 | 2.2 |
| Knight (Lv 16) | 1850 | 310 | 232 | 486 | 100 | 16 | – | 21 | 3.6 | 3.9 |
| Champion (Lv 20) | 1850 | 612 | 264 | 432 | 120 | 16 | – | 23 | 4.2 | 4.3 |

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
*Found At* lists the locations it lives at, where it is the larger share first ([world-rework.md](world-rework.md)).
*Typical for Lv* is the party level the group is a typical quest for. Ranks are those whose skull ranges the group
reaches. *Outside Bounty Hunts*: groups led by an elite human are very rare anywhere but in Bounty Hunts.

<!-- bestiary:groups -->
| Group | Found At | Smallest | Largest | Skulls | Typical for Lv | Ranks | Outside Bounty Hunts |
|---|---|---|---|---|---|---|---|
| Slime Pit | The Sewers, Ashford Mine, the Saltings | 1 Green Slime | 12 Green Slime | under 0.5–3.6 | below 1–7 | D–C | Common |
| Restless Dead | The Holm, Saint Avel's Chapel, the Bone Fields, Millbrook, Thornfield | 1 Zombie | 16 Zombie | under 0.5–4.4 | below 1–9 | D–C | Common |
| Feral Dogs | Millbrook, the Slums, the North Toll, Thornfield, the Saltings | 1 Feral Dog | 12 Feral Dog | under 0.5–3.8 | below 1–8 | D–C | Common |
| Goblin Raiders | Millbrook, Thornfield, Lantern Hill, Willow Ford, Hollow Creek, the North Toll | 1 Goblin | 12 Goblin | under 0.5–3.8 | below 1–8 | D–C | Common |
| Skeleton Patrol | The Bone Fields, Tower Seven, the Old Watch | 1 Skeleton | 14 Skeleton | under 0.5–4.2 | below 1–8 | D–C | Common |
| Rat Nest | The Sewers, Millbrook, the Holm, the Slums | 2 Giant Rat | 16 Giant Rat | under 0.5–3.2 | below 1–6 | D–C | Common |
| Street Thugs | The Slums, the North Toll, Millbrook | 1 Thug | 10 Thug | under 0.5–3.6 | below 1–7 | D–C | Common |
| Imp Swarm | The Slums, Tower Seven, Saint Avel's Chapel | 2 Imp | 12 Imp | 1.0–3.6 | 1–7 | D–C | Common |
| Harpy Flock | The Saltings, the Black Holms, Cutter's Cove, Eagle Crag, Merrow | 2 Harpy | 12 Harpy | 1.3–4.0 | 2–8 | D–C | Common |
| Kobold Warren | Ashford Mine, the Dragon's Tooth, Highcairn | 3 Kobold | 20 Kobold | 1.3–4.3 | 2–9 | D–C | Common |
| Mountain Lion | Highcairn, Lantern Hill | 1 Mountain Lion | 3 Mountain Lion | 1.3–2.5 | 2–5 | D–C | Common |
| Spider Nest | Hollow Creek, Raven Hollow, Ashford Mine | 2 Giant Spider | 14 Giant Spider | 1.5–5.0 | 2–10 | D–B | Common |
| Cult Cell | The Slums, the Sewers, Saint Avel's Chapel, Cutter's Cove, the Holm | 2 Cultist | 12 Cultist | 1.5–4.5 | 2–9 | D–C | Common |
| Wild Boars | Thornfield, Millbrook, Hollow Creek, Willow Ford | 1 Wild Boar | 6 Wild Boar | 1.6–4.9 | 2–10 | D–B | Common |
| Poachers | Hollow Creek, Lantern Hill, Willow Ford, the North Toll, Raven Hollow | 2 Poacher | 6 Poacher + 4 Feral Dog | 1.7–3.9 | 2–8 | D–C | Common |
| Witch Coven | Raven Hollow, Hollow Creek, Saint Avel's Chapel | 2 Hedge Witch | 5 Hedge Witch | 1.7–3.0 | 3–6 | D–C | Common |
| Giant Crabs | The Saltings, Cutter's Cove, the Black Holms, Merrow, the Holm | 2 Giant Crab | 10 Giant Crab | 1.8–4.8 | 3–10 | D–B | Common |
| Ghoul Pack | The Holm, Merrow, Saint Avel's Chapel, the Sewers, the Bone Fields | 3 Ghoul | 12 Ghoul | 2.0–4.8 | 3–9 | D–B | Common |
| Wolf Pack | Lantern Hill, Hollow Creek, Willow Ford, Thornfield, the Waystone, Raven Hollow, Millbrook, the North Toll | 3 Grey Wolf | 10 Grey Wolf + 1 Dire Wolf | 2.0–4.9 | 3–10 | D–B | Common |
| Haunting | The Holm, Merrow, Tower Seven, the Old Watch, the Bone Fields, Greymoor Keep, Saint Avel's Chapel | 1 Wraith | 4 Wraith | 2.1–5.3 | 4–10 | D–B | Common |
| Bandit Gang | The North Toll, Lantern Hill, Willow Ford, the Waystone, Fallow Cross, Millbrook, Thornfield, Gallow's Gap, Cutter's Cove, Saint Avel's Chapel | 3 Bandit | 12 Bandit | 2.2–5.6 | 4–11 | D–B | Common |
| Gnoll Pack | Fallow Cross, Tower Seven, Thornfield | 3 Gnoll | 12 Gnoll | 2.3–5.7 | 4–11 | D–B | Common |
| Lizardfolk Hunters | The Saltings, Willow Ford, Cutter's Cove, Hollow Creek | 3 Lizardfolk | 10 Lizardfolk | 2.3–5.1 | 4–10 | D–B | Common |
| Risen Graveyard | The Bone Fields, Saint Avel's Chapel | 3 Zombie + 3 Skeleton | 10 Zombie + 10 Skeleton | 2.3–5.3 | 4–10 | D–B | Common |
| Brown Bear | Hollow Creek, Raven Hollow | 1 Brown Bear | 2 Brown Bear | 2.3–3.7 | 4–7 | D–C | Common |
| Werewolves | Raven Hollow, the Waystone, Hollow Creek | 1 Werewolf | 3 Werewolf + 6 Grey Wolf | 2.3–6.0 | 4–12 | D–B | Common |
| Bugbear Ambush | Raven Hollow, Hollow Creek | 2 Bugbear | 6 Bugbear | 2.3–4.9 | 4–10 | D–B | Common |
| Goblin Warband | Gallow's Gap, the Waystone, the Old Watch, Raven Hollow | 6 Goblin | 16 Goblin + 4 Worg + 2 Bugbear | 2.4–6.6 | 5–13 | D–B | Common |
| Griffon Eyrie | Eagle Crag, Highcairn, the High Pass | 1 Griffon | 3 Griffon | 2.5–5.4 | 5–11 | D–B | Common |
| Worg Pack | The Waystone, Gallow's Gap, Lantern Hill, Thornfield, Fallow Cross, the Old Watch | 2 Worg | 8 Worg | 2.5–6.1 | 5–12 | D–B | Common |
| Hellhounds | Tower Seven, Fallow Cross | 2 Hellhound | 6 Hellhound | 2.5–5.5 | 5–11 | D–B | Common |
| Cult Summoning | Saint Avel's Chapel, the Slums | 4 Cultist + 1 Hedge Witch | 12 Cultist + 2 Hedge Witch + 6 Imp | 2.5–5.9 | 5–12 | D–B | Common |
| Assassins | The Black Holms, the Slums, the North Toll | 1 Assassin | 4 Assassin | 2.7–6.1 | 5–12 | D–B | Very Rare |
| Deserters | The North Toll, Fallow Cross, Lantern Hill, Willow Ford, the Waystone, the High Pass | 2 Mercenary | 6 Mercenary | 2.7–5.6 | 5–11 | D–B | Common |
| Ogres | Redstone Quarry, the High Pass, Gallow's Gap, Lantern Hill, the Waystone | 1 Ogre | 4 Ogre | 2.7–6.2 | 5–12 | D–B | Common |
| Hobgoblin Patrol | Fallow Cross, the Old Watch, the Waystone, Tower Seven | 3 Hobgoblin | 8 Hobgoblin | 2.9–5.4 | 6–11 | D–B | Common |
| Banshee | Merrow, the Holm | 1 Banshee | 1 Banshee + 3 Wraith | 3.0–5.7 | 6–11 | D–B | Common |
| Owlbear | Raven Hollow, Hollow Creek | 1 Owlbear | 2 Owlbear | 3.0–4.6 | 6–9 | D–C | Common |
| Gargoyle Roost | Tower Seven, Greymoor Keep, the Old Watch | 2 Gargoyle | 8 Gargoyle | 3.0–6.3 | 6–13 | D–B | Common |
| Cave Bear | Ashford Mine, Highcairn, the High Pass | 1 Cave Bear | 2 Cave Bear | 3.0–4.6 | 6–9 | D–C | Common |
| Brood Nest | Ashford Mine, Raven Hollow | 1 Spider Broodmother + 2 Giant Spider | 1 Spider Broodmother + 14 Giant Spider | 3.1–5.8 | 6–12 | D–B | Common |
| Basilisk | Ashford Mine, Tower Seven | 1 Basilisk | 2 Basilisk | 3.1–4.7 | 6–9 | D–C | Common |
| Vampire Spawn | Merrow, Greymoor Keep | 2 Vampire Spawn | 6 Vampire Spawn | 3.2–6.0 | 6–12 | D–B | Common |
| Orc Raiders | The High Pass, Gallow's Gap, Redstone Quarry, Fallow Cross | 3 Orc | 8 Orc | 3.2–5.8 | 6–11 | D–B | Common |
| Dire Wolf Pack | Raven Hollow, Highcairn, the High Pass | 3 Dire Wolf | 9 Dire Wolf | 3.3–6.1 | 7–12 | C–B | Common |
| Necromancer's Coven | Saint Avel's Chapel, the Holm, Merrow, the Bone Fields | 1 Necromancer + 2 Cultist + 2 Skeleton | 1 Necromancer + 6 Cultist + 10 Skeleton | 3.4–5.8 | 7–11 | C–B | Very Rare |
| Corsairs | The Black Holms, Cutter's Cove, Merrow, the Saltings | 4 Corsair | 16 Corsair + 1 Hedge Witch | 3.4–7.2 | 7–14 | C–B | Common |
| Barrow | Highcairn, the Bone Fields | 1 Wight + 4 Skeleton | 1 Wight + 16 Skeleton | 3.6–5.8 | 7–12 | C–B | Common |
| Ogre and Goblin Slaves | Redstone Quarry, Gallow's Gap | 1 Ogre + 4 Goblin | 3 Ogre + 12 Goblin | 3.7–6.5 | 7–13 | C–B | Common |
| Manticore | Eagle Crag, Redstone Quarry, Tower Seven, Fallow Cross | 1 Manticore | 2 Manticore | 3.7–5.8 | 7–12 | C–B | Common |
| Minotaur | The Old Watch, Greymoor Keep | 1 Minotaur | 2 Minotaur | 3.7–5.8 | 7–12 | C–B | Common |
| Renegade Knights | Greymoor Keep, Fallow Cross, Gallow's Gap | 1 Knight | 4 Knight + 6 Mercenary | 3.9–10.4 | 8–21 | C–S | Very Rare |
| Bandit Camp | Tower Seven, Gallow's Gap, the Old Watch, Greymoor Keep, the Waystone, Fallow Cross | 1 Bandit Chief + 5 Bandit | 1 Bandit Chief + 16 Bandit | 4.1–6.4 | 8–13 | C–B | Common |
| Trolls | Highcairn, the High Pass, Raven Hollow, Willow Ford, Eagle Crag, Redstone Quarry, the Waystone, Ashford Mine | 1 Troll | 4 Troll | 4.2–9.1 | 8–18 | C–A | Common |
| Champion and Retinue | Greymoor Keep | 1 Champion | 1 Champion + 3 Knight + 6 Mercenary | 4.3–10.5 | 8–21 | C–S | Very Rare |
| Fire Drakes | The Dragon's Tooth, Eagle Crag | 1 Fire Drake | 3 Fire Drake | 4.8–8.4 | 10–17 | C–A | Common |
| Hill Giant | Redstone Quarry, Highcairn, the High Pass | 1 Hill Giant | 2 Hill Giant | 4.9–6.7 | 10–13 | C–B | Common |
| Golem Guardians | Ashford Mine, Greymoor Keep | 1 Stone Golem | 3 Stone Golem + 4 Gargoyle | 4.9–10.2 | 10–21 | C–S | Common |
| Wyverns | Eagle Crag, the Dragon's Tooth, the High Pass | 1 Wyvern | 3 Wyvern | 5.1–8.9 | 10–18 | C–A | Common |
| Hydra | The Black Holms, Merrow | 1 Hydra | 1 Hydra | 5.2 | 10 | C–B | Common |
| Demonic Incursion | Tower Seven, Saint Avel's Chapel | 1 Demon + 2 Imp | 4 Demon + 10 Imp + 4 Hellhound | 5.2–11.5 | 10–24 | C–S | Common |
| Hobgoblin Legion | The Old Watch, Greymoor Keep, Gallow's Gap | 1 Hobgoblin Captain + 6 Hobgoblin | 1 Hobgoblin Captain + 14 Hobgoblin + 8 Goblin | 5.6–8.1 | 11–16 | C–A | Common |
| Death Knights | The Bone Fields, the Old Watch, Greymoor Keep | 1 Death Knight | 4 Death Knight | 5.6–11.2 | 11–24 | C–S | Common |
| Free Company | The North Toll, Fallow Cross, the Old Watch, the High Pass, Greymoor Keep | 1 Mercenary Captain + 4 Mercenary | 1 Mercenary Captain + 14 Mercenary | 5.7–9.1 | 11–18 | C–A | Very Rare |
| Orc Warband | The High Pass, Gallow's Gap, the Old Watch | 1 Orc Warchief + 6 Orc | 1 Orc Warchief + 16 Orc + 4 Worg | 6.0–9.9 | 12–20 | B–S | Common |
| Death Host | The Bone Fields | 1 Death Knight + 6 Skeleton | 4 Death Knight + 2 Wight + 18 Skeleton | 6.1–13.0 | 12–25+ | B–S | Common |
| Vampire's Court | Greymoor Keep, Merrow | 1 Vampire + 2 Vampire Spawn | 1 Vampire + 6 Vampire Spawn + 6 Ghoul | 6.1–8.5 | 12–17 | B–A | Common |
| Young Dragon | The Dragon's Tooth, Eagle Crag, Ashford Mine, Highcairn | 1 Young Dragon | 1 Young Dragon + 12 Kobold | 6.1–6.9 | 12–14 | B | Common |
| Giant War Band | Redstone Quarry, the Dragon's Tooth, Eagle Crag, Highcairn, the High Pass | 2 Hill Giant | 4 Hill Giant + 4 Ogre | 6.7–12.0 | 13–25+ | B–S | Common |
| Lich's Domain | The Bone Fields, Greymoor Keep | 1 Lich + 4 Skeleton | 1 Lich + 3 Death Knight + 4 Wight + 12 Skeleton | 7.2–14.6 | 14–25+ | B–S | Common |
| Orc Horde | The High Pass | 1 Orc Warchief + 10 Orc + 1 Ogre | 2 Orc Warchief + 18 Orc + 4 Ogre | 7.7–11.8 | 15–25+ | B–S | Common |
| Pit Fiend | Greymoor Keep, Saint Avel's Chapel | 1 Pit Fiend | 1 Pit Fiend + 3 Demon + 4 Hellhound | 9.6–13.8 | 19–25+ | A–S | Common |
| Dragon's Lair | The Dragon's Tooth | 1 Adult Dragon | 1 Adult Dragon + 2 Young Dragon + 12 Kobold | 10.4–14.6 | 21–25+ | S | Common |
| Ancient Dragon | The Dragon's Tooth | 1 Ancient Dragon | 1 Ancient Dragon | 13.6 | 25+ | S | Common |
<!-- /bestiary:groups -->

## Coverage (Generated)

The groups that have a mix within a quarter skull of each half skull, up to S rank's top: the common ones (counted),
then those very rare outside Bounty Hunts, and how many quests at those skulls are an elite group's (over the whole
roster; each site hosts only some groups).

<!-- bestiary:coverage -->
| Skulls | Ranks | Groups | Common | Very Rare Outside Bounty Hunts | Elite Quests |
|---|---|---|---|---|---|
| 0.5 | D | 7 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Street Thugs | – | – |
| 1.0 | D | 7 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Imp Swarm | – | – |
| 1.5 | D | 16 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Street Thugs, Imp Swarm, Harpy Flock, Kobold Warren, Mountain Lion, Spider Nest, Cult Cell, Wild Boars, Poachers, Witch Coven | – | – |
| 2.0 | D | 20 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Street Thugs, Imp Swarm, Harpy Flock, Kobold Warren, Mountain Lion, Spider Nest, Cult Cell, Poachers, Witch Coven, Giant Crabs, Ghoul Pack, Wolf Pack, Haunting, Bandit Gang | – | – |
| 2.5 | D, C | 33 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Street Thugs, Imp Swarm, Harpy Flock, Kobold Warren, Mountain Lion, Spider Nest, Cult Cell, Wild Boars, Poachers, Witch Coven, Giant Crabs, Ghoul Pack, Wolf Pack, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Brown Bear, Werewolves, Bugbear Ambush, Goblin Warband, Griffon Eyrie, Worg Pack, Hellhounds, Cult Summoning, Deserters, Ogres | Assassins | 1 in 661 |
| 3.0 | D, C | 35 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Rat Nest, Street Thugs, Imp Swarm, Harpy Flock, Kobold Warren, Spider Nest, Cult Cell, Wild Boars, Poachers, Witch Coven, Giant Crabs, Ghoul Pack, Wolf Pack, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Werewolves, Bugbear Ambush, Goblin Warband, Cult Summoning, Hobgoblin Patrol, Banshee, Owlbear, Gargoyle Roost, Cave Bear, Brood Nest, Basilisk, Vampire Spawn, Orc Raiders | – | – |
| 3.5 | C | 39 | Slime Pit, Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Street Thugs, Imp Swarm, Harpy Flock, Kobold Warren, Spider Nest, Cult Cell, Wild Boars, Poachers, Giant Crabs, Ghoul Pack, Wolf Pack, Haunting, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Brown Bear, Werewolves, Bugbear Ambush, Goblin Warband, Worg Pack, Hellhounds, Cult Summoning, Deserters, Hobgoblin Patrol, Gargoyle Roost, Brood Nest, Orc Raiders, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Manticore, Minotaur | Necromancer's Coven | 1 in 781 |
| 4.0 | C | 38 | Restless Dead, Feral Dogs, Goblin Raiders, Skeleton Patrol, Harpy Flock, Kobold Warren, Spider Nest, Cult Cell, Wild Boars, Poachers, Giant Crabs, Ghoul Pack, Wolf Pack, Haunting, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Werewolves, Bugbear Ambush, Goblin Warband, Griffon Eyrie, Worg Pack, Hellhounds, Cult Summoning, Deserters, Ogres, Hobgoblin Patrol, Banshee, Brood Nest, Vampire Spawn, Orc Raiders, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Bandit Camp, Trolls | Assassins, Necromancer's Coven, Renegade Knights | 1 in 254 |
| 4.5 | C | 26 | Restless Dead, Kobold Warren, Spider Nest, Cult Cell, Giant Crabs, Ghoul Pack, Wolf Pack, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Werewolves, Goblin Warband, Worg Pack, Cult Summoning, Hobgoblin Patrol, Owlbear, Gargoyle Roost, Cave Bear, Brood Nest, Basilisk, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Bandit Camp | Necromancer's Coven, Renegade Knights, Champion and Retinue | 1 in 174 |
| 5.0 | C, B | 31 | Spider Nest, Wild Boars, Giant Crabs, Ghoul Pack, Wolf Pack, Bandit Gang, Gnoll Pack, Lizardfolk Hunters, Risen Graveyard, Werewolves, Bugbear Ambush, Goblin Warband, Hellhounds, Cult Summoning, Deserters, Hobgoblin Patrol, Banshee, Brood Nest, Vampire Spawn, Orc Raiders, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Bandit Camp, Fire Drakes, Hill Giant, Golem Guardians, Wyverns, Hydra, Demonic Incursion | Necromancer's Coven, Champion and Retinue | 1 in 311 |
| 5.5 | C, B | 27 | Haunting, Bandit Gang, Gnoll Pack, Risen Graveyard, Werewolves, Goblin Warband, Griffon Eyrie, Worg Pack, Hellhounds, Cult Summoning, Deserters, Ogres, Hobgoblin Patrol, Banshee, Gargoyle Roost, Brood Nest, Vampire Spawn, Orc Raiders, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Bandit Camp, Golem Guardians, Demonic Incursion, Hobgoblin Legion, Death Knights | Assassins, Necromancer's Coven, Renegade Knights, Champion and Retinue, Free Company | 1 in 109 |
| 6.0 | B | 24 | Werewolves, Goblin Warband, Worg Pack, Cult Summoning, Ogres, Gargoyle Roost, Brood Nest, Vampire Spawn, Orc Raiders, Dire Wolf Pack, Corsairs, Barrow, Ogre and Goblin Slaves, Manticore, Minotaur, Bandit Camp, Trolls, Golem Guardians, Demonic Incursion, Hobgoblin Legion, Orc Warband, Death Host, Vampire's Court, Young Dragon | Assassins, Necromancer's Coven, Renegade Knights, Champion and Retinue, Free Company | 1 in 97 |
| 6.5 | B | 15 | Goblin Warband, Gargoyle Roost, Corsairs, Ogre and Goblin Slaves, Bandit Camp, Fire Drakes, Hill Giant, Golem Guardians, Demonic Incursion, Hobgoblin Legion, Orc Warband, Death Host, Vampire's Court, Young Dragon, Giant War Band | Renegade Knights, Champion and Retinue, Free Company | 1 in 101 |
| 7.0 | B | 10 | Corsairs, Golem Guardians, Wyverns, Demonic Incursion, Hobgoblin Legion, Orc Warband, Death Host, Vampire's Court, Young Dragon, Lich's Domain | Renegade Knights, Champion and Retinue, Free Company | 1 in 68 |
| 7.5 | B, A | 11 | Trolls, Golem Guardians, Demonic Incursion, Hobgoblin Legion, Death Knights, Orc Warband, Death Host, Vampire's Court, Giant War Band, Lich's Domain, Orc Horde | Renegade Knights, Champion and Retinue, Free Company | 1 in 74 |
| 8.0 | B, A | 9 | Golem Guardians, Demonic Incursion, Hobgoblin Legion, Orc Warband, Death Host, Vampire's Court, Giant War Band, Lich's Domain, Orc Horde | Renegade Knights, Champion and Retinue, Free Company | 1 in 61 |
| 8.5 | A | 9 | Fire Drakes, Golem Guardians, Demonic Incursion, Orc Warband, Death Host, Vampire's Court, Giant War Band, Lich's Domain, Orc Horde | Renegade Knights, Champion and Retinue, Free Company | 1 in 61 |
| 9.0 | A | 9 | Trolls, Golem Guardians, Wyverns, Demonic Incursion, Orc Warband, Death Host, Giant War Band, Lich's Domain, Orc Horde | Renegade Knights, Champion and Retinue, Free Company | 1 in 61 |
| 9.5 | A, S | 9 | Golem Guardians, Demonic Incursion, Death Knights, Orc Warband, Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend | Renegade Knights, Champion and Retinue | 1 in 91 |
| 10.0 | A, S | 8 | Golem Guardians, Demonic Incursion, Orc Warband, Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend | Renegade Knights, Champion and Retinue | 1 in 81 |
| 10.5 | S | 7 | Demonic Incursion, Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend, Dragon's Lair | Renegade Knights, Champion and Retinue | 1 in 71 |
| 11.0 | S | 8 | Demonic Incursion, Death Knights, Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend, Dragon's Lair | – | – |
| 11.5 | S | 6 | Demonic Incursion, Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend | – | – |
| 12.0 | S | 6 | Death Host, Giant War Band, Lich's Domain, Orc Horde, Pit Fiend, Dragon's Lair | – | – |
| 12.5 | S | 4 | Death Host, Lich's Domain, Pit Fiend, Dragon's Lair | – | – |
| 13.0 | S | 3 | Death Host, Lich's Domain, Pit Fiend | – | – |
| 13.5 | S | 3 | Lich's Domain, Pit Fiend, Ancient Dragon | – | – |
| 14.0 | S | 3 | Lich's Domain, Pit Fiend, Dragon's Lair | – | – |
<!-- /bestiary:coverage -->

## What Changes in the Game (Later Steps)

- **Data.** `enemies.json` keeps types with fixed `stats`, `power`, `ai`, `tags`, loadouts, art and drops, and gains
  `groups`. Types lose `levels`, `growthPerLevel`, `growthFactor`, `group` and `groupGrowth`, and the `penetration`
  rule goes (penetration is each type's own). Quest sites take their groups from the roster's `locations` (the
  groups found at each, with weights: [world-rework.md](world-rework.md)) instead of `foes`.
- **Strength model.** `power.ts` takes the four changes above, with the skill factors as a table the balance tools
  measure (`bestiary-battles.sim.ts`); `tools/balance` refits the win curve and the numbers exponent, and
  `skulls.sim.ts` gives way to skulls from the typical-for level.
- **Human enemies are adventurers.** `battle.ts` makes a human type as an adventurer of its build, level, talent and
  gear (as `buildCharacter` does), so it fights with that build's skills and passives.
- **Quest generation.** `board.ts` picks a group and a mix for the rolled skulls, by the groups' weights, instead of
  a type, a level and a group size; the Hunter's Guild does the same for Bounty Hunts with the bounty weights, and
  names the group's leader as the target. `power.ts questFighters` returns the mix's fighters; `expectedEnemy`'s gear-roll weighting goes (enemy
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

Settled: 1 (taken, as built), 2 (human foes fight with their own enemy skills, not their build's), 3 (the reference
builds rank their skills; skill factors measured again), 5 (no group of more than 20 enemies: `encounter.maxEnemies`)
and 6 (kept as they are: rare outside Bounty Hunts). 4 is still open.

1. **The strength model changes.** Counting Defense once, giving adventurers their skill factors, summing worth and
   taking skulls from the typical-for level change how every quest is measured, today's enemies included (they keep
   their skulls within 0.3 skulls on average). Take all four into the rework?
2. **Humans with full builds.** Human enemies fight with their build's skills, as adventurers do: a Champion has
   eight skills and two passives. Is that wanted, or should humans keep a short list of abilities, with a factor
   measured for it?
3. **Reference builds and skill ranks.** The skill factors come from the reference builds, which learn each skill
   once and put their other points into Body. A player who ranks skills fights harder than that. Should the
   reference builds rank their skills? (That would change the whole strength model, not only the rework.)
4. **Builds in duels.** One on one, a Guardian in plate beats creatures well above its level and a lone Caster or
   Cleric falls short of its own; the Duel column is their average. Fine for the game, or a balance issue for later?
5. **Crowds of the weak at higher ranks.** 16 zombies come to 4.4 skulls, a C-rank job. Realistic, but should
   big crowds of weak enemies be posted only up to a rank, so that high ranks always meet strong kinds?
6. **Elite humans.** Groups with a human above the Bandit Chief are posted at 0.05 outside Bounty Hunts (about 1
   quest in 80 to 450 at B to S rank, rarer below) and 3 in them. Rare enough, or should they never reach the board?
