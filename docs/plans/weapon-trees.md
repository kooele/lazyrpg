# Weapons, Off Hands and Weapon Skill Trees (Plan)

Status: **steps 1 and 2 are built, in 0.5:** the hands, and the weapons' trees with the skills the game already had. Of the new
skills (step 3), the **Mace's, the Greatsword's, the Spear's and the Bow's** are built too. Main weapons and off hands are separate pieces, each main weapon
gets its own tree, off hands bring a small fixed effect, and Weapon Master is broken up among the weapons. The weapons are
there for physical fighters: spellcasters all carry a Staff for now, and magic weapons are a design of their own for
later. Numbers are starting points for a balance pass. ★ needs a new mechanic; ✓ is a skill the game has today.

## Weapons (Built)

| Hands | Weapons |
|---|---|
| One hand | Sword, Mace, Dagger |
| Off hand | Shield, Dagger, Hand Bow |
| Two hands | Greatsword, Spear, Bow, Staff |

- **One-handed weapons and off hands share what a two-handed weapon is worth, 60% and 40%:** in price (a Fine Sword 300 gold, a
  Fine Shield 200, a Fine Greatsword 500), in rush renown, and in base stats (18 points and 12, next to 30).
- **Each has a quality of its own.** The off hand is a third slot, and can be left empty.
- **A two-handed weapon** brings a skill of its own instead: Circle Swing (Greatsword, Spear), Switch Mode (Bow), Magic Bolt
  (Staff). It takes up the off hand: putting one on takes the off hand off, and none can be put on beside it.
- **One Bow** replaces the Longbow and Shortbow: range 5, no Movement penalty, 80% up close. Its tree splits into the two styles at
  level 8.

### Off hands

| Off hand | Base stats (Crude) | Effect |
|---|---|---|
| Shield | 12 Def | **Guard:** the enemy you're engaged with deals 15% less damage to you, and each ally with a shield next to you gives you +10% Defense, up to +30%. |
| Dagger | 6 P.Atk, 4 M.Atk, 2 P.Pen | **Quick Attack:** 1 AP, a 60% basic attack, 15 mana, cooldown 2 |
| Hand Bow | 8 P.Atk, 4 M.Atk | **Hand Bow Shot:** 1 AP, 70%, range 4, no mana, not while engaged. It starts each battle loaded. **Reload:** 1 AP |

The Dagger and the Hand Bow give about the same damage a turn. The Dagger costs mana and the Hand Bow an extra AP, which a
unit that stands still has to spare.

Left for later: pulling enemies out of position (Hook, in the Spear's tree), ranged damage against armor (Piercing Shot, in
the Bow's), and support for physical fighters. A **Horn** in the off hand could do that one: 1 AP, allies within 3 tiles get
+10% P.Atk and M.Atk for a turn.

### Who carries what

| Class | Weapons |
|---|---|
| Guardian | Sword or Mace + Shield |
| Bruiser | Greatsword |
| Lancer | Spear |
| Rogue | Dagger + Dagger or Hand Bow |
| Archer | Bow |
| Elementalist, Arcanist, Cleric | Staff |
| Paladin | Mace or Sword + Shield |
| Spellblade | Greatsword, Spear, or Sword or Dagger + Dagger or Shield |

## What a hit is worth

Measured over 48 quest battles at levels 4 to 20: every turn a party member could reach an enemy in melee (1,548 of
them), and what each shape would have caught from the best tile in reach, less any allies in the way.

| Shape | Turns it catches 2 or more | Enemies caught on those turns |
|---|---|---|
| Three tiles in front | 10% | 2.2 |
| Two tiles in a line | 10% | 2.0 |
| All around | 24% | 2.3 |
| Within 2 tiles | 30% | 2.6 |
| Three enemies of your choice within 7 tiles (2,072 turns) | 55% | 2.5 |

So area skills are for one turn in four to ten, and damage on a second enemy is worth less than finishing off the first. (A
player who herds enemies together will do better than this party, which doesn't try.) An area skill should clearly win with
two enemies, and clearly lose with one:

| Hits | 2 AP, 40 mana | 3 AP, 60 mana |
|---|---|---|
| One enemy | 170% | 240% |
| Three in front, or two in a line | 130% each | 185% each |
| All around | 120% each | 170% each |
| Within 2 tiles | 110% each | 155% each |
| Three of your choice | 85% each | 120% each |

A 1 AP skill is worth 60% for 20 mana. Slowing, staggering or throwing enemies costs some of the damage. A condition (from
behind, a badly hurt target, a blow that lands next turn) or a risk earns more than the table.

**Double Strike** is the one skill far above it: 200% every turn for 2 AP. It becomes **150 / 160 / 170%** for 20 / 30 / 40
mana, with a 2-turn cooldown at every rank (3 / 2 / 1 today). It still applies enchantments twice. Execute, Backstab,
Life-Risking Strike and Brutalize all have their condition or risk, and keep their numbers.

## How trees work

- **The Weapon tab** shows the main weapon's tree, the off hand's effect and the basic abilities.
- **Changing the main weapon** refunds its tree. A skill the new weapon has too stays learned. A better quality of the same
  weapon changes nothing, and neither does another off hand.
- **Five rows,** the same for every weapon: the main attack (level 1, 3 ranks), something for the spare AP (3), a pick-one (5), a
  **mastery** that's always in effect and takes no passive slot (8), and a finisher (12). A whole tree costs 7 of the 26
  points at level 25.
- **Percentages are of the weapon's Basic Attack,** so a Mace's 130% keeps its penetration and a Bow's starts
  from its 80%. Magic ones say M.Atk.

### Where today's skills go

Built as the table says, in `weaponTrees` in `skills.json`. Until the new skills come, the Staff teaches nothing at
all.

| Skill | From | To |
|---|---|---|
| Double Strike | Weapon Master | Sword, Bow |
| Execute | Weapon Master | Sword, Greatsword |
| Power Strike | Weapon Master | Spear |
| In the Zone | Weapon Master | Dagger, Bow |
| Backstab | Assassin | Dagger |
| Life-Risking Strike | Assassin | Dagger, Greatsword |
| Brutalize | Infighter | Mace, Greatsword |
| Shield Slam | Shields | Sword, Mace (needs a shield) |

Some change on the way: Execute unlocks at level 5 (3 today), In the Zone at 12 (6 today), Power Strike at level 1 with
three ranks (one rank at level 4 today), and Shield Slam costs a point instead of coming free.

The Warrior tab keeps three trees of four skills that work with any weapon: **Vanguard** (Charge, Engage, Blitz, Heroic Leap),
**Infighter** (Kick, Pocket Sand, Tough It Out, Sucker Punch) and **Assassin** (Stealth, Shadow Step, Flicker Strike, Hit
and Run).

## The trees

### Sword: Duelist

Wins one on one. The plainest weapon, so the off hand matters most here.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Double Strike ✓ | 2 AP, 20 / 30 / 40 mana, cd 2 | 150 / 160 / 170% in two hits |
| 3 | Parry ★ | 1 AP, 20 mana, cd 2 | Until your next turn, the first attack from your opponent deals half, and you hit back for 50% |
| 5 | Execute ✓ *or* | 2 AP, 20 / 30 mana, cd 3 | 100%, up to 200 / 250% on a badly hurt enemy |
| 5 | Shield Slam ✓ | 2 AP, 30 mana, cd 2 | Needs a shield: 60% P.Atk + 120% Defense |
| 8 | Single Combat ★ | Mastery | +15% damage to the enemy you're engaged with while no other enemy is next to you |
| 12 | Blade Dance | 3 AP, 60 mana, cd 4 | Three hits of 80% |

### Mace: Armor Breaker (Built)

Half of the target's Defense already means nothing to it. The tree opens the armor up for everyone else.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Sunder | 2 AP, 20 / 30 / 40 mana, cd 2 | 100 / 115 / 130%, and Corrode (−25% Defense) for 2 turns |
| 3 | Concuss ★ | 1 AP, 25 mana, cd 3 | 40%; a Corroded enemy is also Staggered |
| 5 | Brutalize ✓ *or* | 2 AP, 40 mana, cd 2 | 250% on a tile at the start of your next turn |
| 5 | Shield Slam ✓ | 2 AP, 30 mana, cd 2 | Needs a shield: 60% P.Atk + 120% Defense |
| 8 | Deep Dents ★ | Mastery | Your Corrode takes 40% Defense instead of 25% |
| 12 | Earthshaker | 3 AP, 70 mana, cd 5 | 130% to everyone within 2 tiles, and Staggers them |

### Dagger: Assassin

Small hits that add up, and big ones from the right place. The best weapon for enchantments.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Backstab ✓ | 2 AP, 20 / 30 / 40 mana, cd 1 | 150 / 175 / 200% from behind an engaged enemy, with extra P.Pen |
| 3 | Sidestep | 1 AP, 20 mana, cd 3 | Move to any tile around an adjacent enemy, such as the one behind it |
| 5 | Life-Risking Strike ✓ *or* | 2 AP, 40 mana, cd 4 | 250%, but it leaves you open, and hurts you if the enemy lives |
| 5 | Poisoned Blade | 2 AP, 30 mana, cd 2 | 100%, and 2 stacks of Poison |
| 8 | Rhythm ★ | Mastery | Each attack on the same enemy in a turn deals 10% more than the last, up to +30% |
| 12 | In the Zone ✓ | 2 AP, 60 mana, cd 3 | Next turn, two basic attacks are free |

### Greatsword: Area Damage (Built)

The only weapon built around hitting several enemies. Circle Swing comes free. Its area skills, like the Mace's, hit allies too.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Cleave | 2 AP, 20 / 30 / 40 mana, cd 2 | 110 / 120 / 130% to the three tiles in front |
| 3 | Wind Up ★ | 1 AP, 20 mana, cd 2 | Your next attack this turn deals 30% more |
| 5 | Execute ✓ *or* | 2 AP, 20 / 30 mana, cd 3 | 100%, up to 200 / 250% on a badly hurt enemy |
| 5 | Life-Risking Strike ✓ *or* | 2 AP, 40 mana, cd 4 | 250%, but it leaves you open, and hurts you if the enemy lives |
| 5 | Brutalize ✓ | 2 AP, 40 mana, cd 2 | 250% on a tile at the start of your next turn |
| 8 | Room to Swing ★ | Mastery | Enemies next to you no longer lower your attack (Spacing) |
| 12 | Whirlwind | 3 AP, 60 mana, cd 4 | 170% to everyone around you |

### Spear: Reach (Built)

Strikes from 2 tiles away, which doesn't engage. The tree keeps enemies there. Circle Swing comes free.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Power Strike ✓ | 2 AP, 20 / 30 / 40 mana, cd 2 | 130 / 140 / 150%, and 80 / 90 / 100% to whoever stands behind |
| 3 | Butt Strike | 1 AP, 20 mana, cd 3 | 40%, and pushes an adjacent enemy back a tile, which ends the engagement |
| 5 | Set Spear *or* | 2 AP, 30 mana, cd 2 | Overwatch that stops the first enemy to come in and throws it back |
| 5 | Hook | 1 AP, 25 mana, cd 3 | 40%, and pulls an enemy up to 3 tiles away next to you |
| 8 | Keep Away ★ | Mastery | The first enemy to step next to you each turn takes a free 50% basic attack |
| 12 | Impale | 3 AP, 60 mana, cd 4 | 220%, and the target can't move on its next turn |

### Bow: Ranged (Built)

Level 8 decides what kind of archer this is: one who never stands still, or one who never moves.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Double Strike ✓ | 2 AP, 20 / 30 / 40 mana, cd 2 | 150 / 160 / 170% in two shots |
| 3 | Snap Shot | 1 AP, 20 mana, cd 2 | A 60% shot |
| 5 | Scatter *or* | 2 AP, 40 mana, cd 3 | 85% to three enemies in range |
| 5 | Piercing Shot | 2 AP, 40 mana, cd 3 | 130% to everyone in a line, ignoring 40% of their Defense |
| 8 | Light Feet ★ *or* | Mastery | Shots use your action AP first, so you can still move after one |
| 8 | Steady ★ | Mastery | While you haven't moved this turn: +1 range, and cover doesn't weaken your shots |
| 12 | In the Zone ✓ | 2 AP, 60 mana, cd 3 | Next turn, two basic attacks are free |

### Staff: Support and Safe Areas

Its ×1.2 M.Atk already makes it strong, so the tree adds options, not damage. Magic Bolt comes free.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Ward | 1 AP, 20 / 30 / 40 mana, cd 2 | An ally within 5 tiles gets a shield of 30 / 40 / 50% of your M.Atk for a turn |
| 3 | Far Cast ★ | Free, 20 mana, cd 3 | Your next spell this turn reaches 2 tiles further |
| 5 | Beacon ★ *or* | 2 AP, 50 mana, cd 4 | A 3×3 area for 3 turns: allies ending a turn in it heal 20% of your M.Atk |
| 5 | Repel | 1 AP, 30 mana, cd 3 | Pushes every adjacent enemy back 2 tiles |
| 8 | Gentle Hand ★ | Mastery | Your area spells deal half damage to allies |
| 12 | Sanctuary | 3 AP, 90 mana, cd 5 | Cleanses allies within 3 tiles and heals them for 60% of your M.Atk |

## Decisions

Kept from the first draft unless you say otherwise: masteries take no passive slot, and a weapon's tree is remembered, so
switching back relearns it if the points are free.

## Order of work

1. **Hands** (built in 0.5): the off-hand slot, the split weapons and their art, the Smithy and Equipment screens, enemies' kits
   and the classes.
2. **Trees with today's skills** (built in 0.5): the Weapon tab, refunds, the eight ✓ skills in their new places, and the new Double Strike.
3. **New skills,** a weapon at a time: Mace, Greatsword, Spear and Bow (built), then Sword and Dagger, and the Staff last.
4. **A full balance pass** (`tools/balance/README.md`), which also covers the move to 3 AP and steps 1 and 2.
