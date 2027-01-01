# Weapons, Off Hands and Weapon Skill Trees (Plan)

Status: **steps 1 to 3 are built, in 0.5:** the hands, the weapons' trees, and their skills with the owner's adjustments of
January 2027. Open: the Staff's level-7 skill, and options for its 1 AP skill and mastery (see [Staff](#staff-the-mages-weapon)).
Then step 4, the balance pass. Main weapons and off hands are separate pieces, each main weapon gets its own tree, off hands
bring skills of their own, and Weapon Master is broken up among the weapons. The weapons are there for physical fighters:
spellcasters all carry a Staff for now, and magic weapons are a design of their own for later. Numbers are starting points for
the balance pass.

## Weapons (Built)

| Hands | Weapons |
|---|---|
| One hand | Sword, Mace, Dagger |
| Off hand | Shield, Dagger, Hand Bow |
| Two hands | Greatsword, Spear, Bow, Staff |

- **One-handed weapons and off hands share what a two-handed weapon is worth, 60% and 40%:** in price (a Fine Sword 300 gold, a
  Fine Shield 200, a Fine Greatsword 500), in rush renown, and in base stats (18 points and 12, next to 30).
- **Each has a quality of its own.** The off hand is a third slot, and can be left empty.
- **A two-handed weapon** takes up the off hand: putting one on takes the off hand off, and none can be put on beside it. The
  Greatsword (Circle Swing) and the Bow (Switch Mode) come with a skill; the Spear's Circle Swing and the Staff's Magic Bolt
  are learned in their trees.
- **One Bow** replaces the Longbow and Shortbow: range 5, no Movement penalty, 80% up close. Its tree splits into the two styles at
  level 9.

### Off hands

| Off hand | Base stats (Crude) | Effect |
|---|---|---|
| Shield | 12 Armor | **Block:** 25% less damage from the enemy you're engaged with or, while you aren't engaged, from attacks made from 2 or more tiles away. **Shield Slam:** 2 AP, 60% P.Atk + 120% Armor, 30 mana, cooldown 2 |
| Dagger | 6 P.Atk, 4 M.Atk, 2 P.Pen | **Quick Attack:** 1 AP, a 50% basic attack, no mana, cooldown 3. **Dagger Throw:** 1 AP, 100%, range 4, once a battle: after it the off hand has no skills left |
| Hand Bow | 8 P.Atk, 4 M.Atk | **Hand Bow Shot:** 2 AP, 100%, range 4, no mana, no cooldown, counts as a basic attack, not while engaged. It starts each battle loaded. **Reload:** 1 AP, 20 mana |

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

**Area skills are worth two to three hits a use.** A player who places people on purpose gets 2 or 3 enemies into nearly
every Circle Swing (the owner's own experience). An earlier measurement over 48 quest battles came to one turn in four
to ten, but that was where the AI's party happened to stand, not what someone who tries would get, so it's no guide to the numbers.
The balance pass has to count area skills at 2 to 3 hits, whatever the AI gets out of them.

A 1 AP skill is worth about 50% to 60% for 20 mana. Slowing, staggering or throwing enemies costs some of the damage. A
condition (from behind, a badly hurt target, a blow that lands next turn) or a risk earns more.

## How trees work

- **The Weapon tab** shows the main weapon's tree, the off hand's effect and the basic abilities.
- **Changing the main weapon** refunds its tree. A skill the new weapon has too stays learned. A better quality of the same
  weapon changes nothing, and neither does another off hand.
- **Five rows,** the same for every weapon: the main attack (level 1, 3 ranks), something for the spare AP (3), a pick-one (5), a
  finisher (7), and a **mastery** that's always in effect and takes no passive slot (9). A whole tree costs 7 of the 26
  points at level 25.
- **Percentages are of the weapon's Basic Attack,** so a Mace's 130% keeps its penetration and a Bow's starts
  from its 80%. Magic ones say M.Atk.

### Where today's skills go

Built as the table says, in `weaponTrees` in `skills.json`.

| Skill | From | To |
|---|---|---|
| Double Strike | Weapon Master | Sword, Bow |
| Execute | Weapon Master | Sword, Greatsword |
| Power Strike | Weapon Master | Spear |
| In the Zone | Weapon Master | Dagger, Bow |
| Backstab | Assassin | Dagger |
| Life-Risking Strike | Assassin | Dagger, Greatsword |
| Brutalize | Infighter | Mace, Greatsword |
| Quick Cast | Arcane | Staff |
| Magic Bolt | The Staff itself | Staff |
| Circle Swing (Spear) | The Spear itself | Spear |

The Warrior tab keeps three trees of four skills that work with any weapon: **Vanguard** (Charge, Engage, Blitz, Heroic Leap),
**Infighter** (Kick, Pocket Sand, Tough It Out, Sucker Punch) and **Assassin** (Stealth, Shadow Step, Flicker Strike, Hit
and Run).

## The trees

### Sword: Duelist (Built)

Wins one on one. The plainest weapon, so the off hand matters most here.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Double Strike | 2 AP, 20 / 30 / 40 mana, cd 2 | Two hits, 100% and 40 / 60 / 80% |
| 3 | Parry | 1 AP, 20 mana, cd 2 | Until your next turn, the first attack from your opponent deals half, and you hit back for 50% |
| 5 | Execute *or* | 2 AP, 30 mana, cd 3 | 100%, up to 200% on a badly hurt enemy |
| 5 | Lunge | 2 AP, 30 mana, cd 2 | Dash up to 2 tiles and strike for 60%, and 30% more for each tile |
| 7 | Blade Dance | 3 AP, 60 mana, cd 4 | Three hits of 80% |
| 9 | Single Combat | Mastery | +15% damage to the enemy you're engaged with while no other enemy is next to you |

### Mace: Armor Breaker (Built)

Half of the target's Armor already means nothing to it. The tree opens the armor up for everyone else.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Sunder | 2 AP, 20 / 30 / 40 mana, cd 2 | 100 / 115 / 130%, and Sundered (−30 / 35 / 40% Armor) for 2 turns |
| 3 | Concuss | 1 AP, 25 mana, cd 3 | 40%; a Sundered enemy is also Staggered (loses 1 AP) |
| 5 | Brutalize *or* | 2 AP, 40 mana, cd 2 | 250% on a tile at the start of your next turn |
| 5 | Concussive Slam | 2 AP, 30 mana, cd 3 | 50%, and the enemy loses 2 AP on its next turn |
| 7 | Earthshaker | 3 AP, 70 mana, cd 5 | 130% to everyone within 2 tiles, and Staggers them |
| 9 | Deep Dents | Mastery | Every attack leaves the enemy Sundered, as deep as your Sunder would, for 3 turns |

### Dagger: Assassin (Built)

Small hits that add up, and big ones from the right place. The best weapon for enchantments.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Backstab | 2 AP, 20 / 30 / 40 mana, cd 1 | 150 / 175 / 200% from behind an engaged enemy, with extra P.Pen |
| 3 | Sidestep | 1 AP, 20 mana, cd 3 | Move to any tile around an adjacent enemy, such as the one behind it |
| 5 | Life-Risking Strike *or* | 2 AP, 40 mana, cd 4 | 250%, but it leaves you open, and hurts you if the enemy lives |
| 5 | Poisoned Blade | 2 AP, 30 mana, cd 2 | 100%, and 2 stacks of Poison |
| 7 | In the Zone | 2 AP, 60 mana, cd 3 | Next turn, two basic attacks are free, and with the Dagger every basic attack can dash a tile |
| 9 | Rhythm | Mastery | Each attack on the same enemy in a turn deals 10% more than the last, up to +30% |

### Greatsword: Area Damage (Built)

The only weapon built around hitting several enemies. Circle Swing comes free. Its area skills, like the Mace's, hit allies too.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Cleave | 2 AP, 20 / 30 / 40 mana, cd 2 | 100 / 115 / 130% to the three tiles in front |
| 3 | Wind Up | 1 AP, 20 mana, cd 2 | Your next attack this turn deals 20% more |
| 5 | Execute *or* | 2 AP, 30 mana, cd 3 | 100%, up to 200% on a badly hurt enemy |
| 5 | Life-Risking Strike *or* | 2 AP, 40 mana, cd 4 | 250%, but it leaves you open, and hurts you if the enemy lives |
| 5 | Brutalize | 2 AP, 40 mana, cd 2 | 250% on a tile at the start of your next turn |
| 7 | Whirlwind | 3 AP, 60 mana, cd 4 | 140% to everyone around you |
| 9 | Room to Swing | Mastery | Enemies next to you no longer lower your attack (Spacing) |

### Spear: Reach (Built)

Strikes from 2 tiles away, which doesn't engage. The tree keeps enemies there.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Power Strike | 2 AP, 20 / 30 / 40 mana, cd 2 | 120 / 130 / 140%, and half that to whoever stands behind |
| 3 | Butt Strike | 1 AP, 20 mana, cd 3 | 40%, and pushes an adjacent enemy back a tile, which ends the engagement |
| 5 | Set Spear *or* | 2 AP, 30 mana, cd 2 | Overwatch that stops the first enemy to come in and throws it back, for 20% more a tile it has moved |
| 5 | Hook *or* | 1 AP, 25 mana, cd 3 | 40%, and pulls an enemy up to 3 tiles away next to you |
| 5 | Circle Swing | 2 AP, 50 mana, cd 4 | 125% to everyone around you, and throws them back a tile |
| 7 | Impale | 3 AP, 60 mana, cd 4 | 200% to both tiles in front, and whoever stands there can't move on their next turn |
| 9 | Keep Away | Mastery | The first enemy to step next to you each turn takes a free 50% basic attack |

### Bow: Ranged (Built)

Level 9 decides what kind of archer this is: one who never stands still, or one who never moves.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Double Strike | 2 AP, 20 / 30 / 40 mana, cd 2 | Two shots, 100% and 40 / 60 / 80% |
| 3 | Snap Shot *or* | 1 AP, 20 mana, cd 2 | A 60% shot at up to 3 tiles |
| 3 | Aim | 1 AP, 20 mana, cd 2 | Your next attack this turn reaches 1 tile further and ignores 25% of the Armor |
| 5 | Scatter *or* | 2 AP, 40 mana, cd 3 | 75% to three enemies in range |
| 5 | Piercing Shot | 2 AP, 40 mana, cd 3 | 130% to everyone in a line, ignoring 40% of their Armor |
| 7 | In the Zone | 2 AP, 60 mana, cd 3 | Next turn, two basic attacks are free |
| 9 | Light Feet *or* | Mastery | Shots use your action AP first, so you can still move after one |
| 9 | Steady | Mastery | While you haven't moved this turn: +1 range, and cover doesn't weaken your shots |

### Staff: The Mage's Weapon

Built, but for the level-7 skill. It doesn't add spells next to the Mage trees': it makes the ones they teach better.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Magic Bolt | 2 AP, 20 / 30 / 40 mana, cd 1 | 50 / 60 / 70% of P.Atk and of M.Atk, range 5 |
| 3 | Focus | 1 AP, no mana, cd 2 | Your next attack this turn, spells included, ignores 50% of the Armor |
| 5 | Meditate *or* | 2 AP, no mana, no cd, 4 uses | 20% of your max mana back |
| 5 | Quick Cast | Free, 30 mana, cd 2, 3 uses | Your next Mage spell this turn costs 1 AP |
| 7 | *To be picked* | | |
| 9 | Gentle Hand | Mastery | You do half damage to your own side |

#### Options to pick from

One for each school in each open row, so that one Staff serves all three (pick-ones, as in the other trees). None is a spell of
its own: each changes what the mage's other spells do. Nothing here is built.

| Lv | School | Skill | Cost | Effect |
|---|---|---|---|---|
| 3 | Arcane | Far Cast | 1 AP, 20 mana, cd 2 | Your next spell this turn reaches 2 tiles further and needs no line of sight |
| 3 | Elemental | Stoke | 1 AP, 20 mana, cd 2 | Your next spell this turn that burns or chills adds one more stack |
| 3 | Holy | Shared Light | 1 AP, 20 mana, cd 2 | Your next heal or shield this turn also goes, at half, to the ally nearest the one you cast it on |
| 7 | Arcane | Twin Cast | 1 AP, 50 mana, cd 4 | Your next single-target spell this turn is cast twice, the second at 60% and for no mana |
| 7 | Elemental | Flashpoint | 3 AP, 70 mana, cd 5 | Within 5 tiles, every enemy that's Burning Explodes and every enemy that's Chilled Freezes, as if by a third stack |
| 7 | Holy | Sanctuary | 3 AP, 80 mana, cd 5 | For 2 turns, allies within 2 tiles of where you stood take 25% less damage and heal 15% of your M.Atk at the end of their turns |
| 9 | Arcane | Clean Kill | Mastery | A spell that defeats an enemy gives its mana back |
| 9 | Elemental | Gentle Hand (built) | Mastery | You do half damage to your own side |
| 9 | Holy | Overflowing Grace | Mastery | Healing past full Health becomes a shield for a turn, up to 20% of max Health |

## Decisions

Kept from the first draft unless you say otherwise: masteries take no passive slot, and a weapon's tree is remembered, so
switching back relearns it if the points are free.

## Order of work

1. **Hands** (built in 0.5): the off-hand slot, the split weapons and their art, the Smithy and Equipment screens, enemies' kits
   and the classes.
2. **Trees with today's skills** (built in 0.5): the Weapon tab, refunds, the skills the game already had in their new places, and the new Double Strike.
3. **New skills,** a weapon at a time (built, and adjusted once by the owner); only the Staff's open rows are left.
4. **A full balance pass** (`tools/balance/README.md`), which also covers the move to 3 AP and steps 1 to 3. Area skills count
   for 2 to 3 hits a use there.
