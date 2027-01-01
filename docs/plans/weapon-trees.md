# Weapon Skill Trees and New Weapons (Plan)

Status: **proposal, nothing built.** Numbers are starting points for a balance pass. Skills marked ★ need a new mechanic;
the rest use what battles already have (several are enemy skills today). Questions to settle are under
[Decisions](#decisions).

## How it works

- **The Weapon tab holds two trees:** Weapon Master (moved from Warrior, the same for every weapon) and the tree of the
  weapon in hand. Each weapon's free skill (Circle Swing, Shield Slam, Quick Attack...) stays free.
- **A tree belongs to a weapon type.** A better Greatsword keeps it. Changing to a Spear unlearns the Greatsword tree and
  gives its points back to spend; Weapon Master isn't touched.
- **Every tree has the same five rows**, so a weapon can be read at a glance:

  | Level | What it is |
  |---|---|
  | 1 | The main attack, 3 ranks |
  | 3 | A 1 AP skill: what this weapon does with its spare AP |
  | 5 | Pick one of two |
  | 8 | Mastery: always in effect, takes no passive slot |
  | 12 | The finisher |

- **Cost:** a whole tree is 7 points (5 skills, 2 extra ranks) out of 26 at level 25. Level 12 is also something to
  look forward to: today the last skill unlocks at level 9.
- **Price guide**, from today's skills: 1 AP is worth 40–80% for 15–40 mana, 2 AP 150% for 40, and 3 AP about 230% for 60,
  as it also gives up the move.

## The role of each weapon

| Weapon | Role | Its 3 AP turn |
|---|---|---|
| Greatsword | Area damage up close | Wind up, then swing |
| Spear | Reach: keeps enemies at 2 tiles | Strike, then shove away whoever got close |
| Sword and Shield | Protects allies | Move, raise shield, challenge |
| Mace and Shield | Breaks armor for the party | Sunder, then concuss |
| Twin Daggers | The most hits in a turn | Three 1 AP cuts |
| Dagger and Hand Bow | Tricks: poison, traps, both ranges | Lay a trap, then strike or shoot |
| Shortbow | Shoots on the move | Shoot, then walk away |
| Longbow | Sniper: stands still, hits hardest at range | One 3 AP shot |
| Crystal | Magic damage on one target | Overcharge, then one big spell |
| Staff | Supports, and makes area spells safe | Cast, then ward an ally |

## The trees

### Greatsword: Area Damage

Its problem today: Circle Swing wants a crowd, and Spacing weakens whoever stands in one.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Cleave | 2 AP, 20 / 30 / 40 mana, cd 2 | 90 / 100 / 110% to the target and the tiles on either side of it |
| 3 | Wind Up ★ | 1 AP, 20 mana, cd 2 | Your next attack this turn deals 30% more |
| 5 | Whirlwind *or* | 3 AP, 60 mana, cd 4 | Circle Swing twice, throwing enemies back after the second |
| 5 | Earthsplitter | 3 AP, 60 mana, cd 4 | 180% in a line of 3 tiles; breaks stone walls and cover |
| 8 | Room to Swing ★ | Mastery | Enemies next to you no longer lower your attack (Spacing) |
| 12 | Unbroken Swing ★ | Mastery | A kill gives back 1 AP, once a turn |

### Spear: Reach

It hits from 2 tiles without engaging, but has nothing for an enemy that closes in.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Long Thrust | 2 AP, 20 / 30 / 40 mana, cd 2 | 100 / 115 / 130% to both tiles in a line |
| 3 | Butt Strike | 1 AP, 20 mana, cd 3 | 40%, and pushes an adjacent enemy back a tile, which ends the engagement |
| 5 | Set Spear *or* | 2 AP, 30 mana, cd 2 | Overwatch that stops the first enemy to come in and throws it back |
| 5 | Vault | 1 AP, 30 mana, cd 3 | Leap 3 tiles over units and cover, even while engaged |
| 8 | Keep Away ★ | Mastery | The first enemy to step next to you each turn takes a free 50% basic attack |
| 12 | Impale | 3 AP, 60 mana, cd 4 | 220%, and the target can't move on its next turn |

### Sword and Shield: Protector

It's the sturdiest weapon, but enemies can walk past it. This tree gives them a reason not to.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Raise Shield | 1 AP, 15 / 25 / 35 mana, cd 2 | +30 / 40 / 50% Defense until your next turn |
| 3 | Challenge | 1 AP, 20 mana, cd 3 | An enemy within 4 tiles has to attack you |
| 5 | Shield Wall *or* | 2 AP, 40 mana, cd 3 | You and allies next to you get +30% Defense |
| 5 | Intercept ★ | 1 AP, 30 mana, cd 3 | Step to an ally within 3 tiles; the next attack on them hits you instead |
| 8 | Bulwark ★ | Mastery | You count as heavy cover for allies behind you |
| 12 | Hold the Line ★ | 3 AP, 60 mana, cd 5 | Until your next turn, enemies that attack you or an ally beside you take a Shield Slam |

### Mace and Shield: Armor Breaker

Its 50% P.Pen only helps the mace. The tree shares it with the party.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Sunder | 2 AP, 20 / 30 / 40 mana, cd 2 | 100 / 115 / 130%, and Corrode (−25% Defense) for 2 turns |
| 3 | Concuss ★ | 1 AP, 25 mana, cd 3 | 40%; a Corroded target is also Staggered |
| 5 | Crushing Blow *or* | 3 AP, 60 mana, cd 4 | 180% that ignores Defense |
| 5 | Battle Prayer ★ | 2 AP, 40 mana, cd 3 | 80%, and heals allies within 2 tiles for 40% of your M.Atk (for Paladins) |
| 8 | Deep Dents ★ | Mastery | Your Corrode takes 40% Defense instead of 25% |
| 12 | Earthshaker | 3 AP, 70 mana, cd 5 | 100% to everyone within 2 tiles, and Staggers them |

### Twin Daggers: Many Hits

The best home for enchantments, which add their full damage to every hit, and for Serial.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Twin Fangs | 1 AP, 15 / 20 / 25 mana, cd 1 | 50 / 60 / 70% |
| 3 | Sidestep | 1 AP, 20 mana, cd 3 | Move to any tile around an adjacent enemy, such as the one behind it |
| 5 | Flurry *or* | 3 AP, 50 mana, cd 3 | Four basic attacks at 60% |
| 5 | Crippling Cut | 1 AP, 25 mana, cd 3 | 50%, and Slow for 2 turns |
| 8 | Rhythm ★ | Mastery | Each attack on the same enemy in a turn deals 10% more than the last, up to +30% |
| 12 | Last Cut ★ | Mastery | After three attacks in a turn, a free one at 80% |

### Dagger and Hand Bow: Tricks

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Poisoned Blade | 2 AP, 20 / 30 / 40 mana, cd 2 | 100% and 1 / 2 / 3 stacks of Poison, by blade or bolt |
| 3 | Snare | 1 AP, 25 mana, cd 3 | A hidden trap within 3 tiles: Slows and Staggers the first enemy on it |
| 5 | Quick Draw *or* | 1 AP, 25 mana, cd 2 | A 70% Hand Bow shot, without readying it |
| 5 | Smoke Bomb ★ | 1 AP, 30 mana, cd 4 | A 3×3 cloud for 2 turns: shots into or out of it deal half |
| 8 | Point Blank ★ | Mastery | You can fire the Hand Bow while engaged |
| 12 | Death Mark | 2 AP, 50 mana, cd 5 | An enemy within 4 tiles has no Defense for 2 turns |

### Shortbow: Shoots on the Move

This is where "unless otherwise specified" comes in: the one weapon that can shoot first and walk after.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Snap Shot | 1 AP, 20 / 25 / 30 mana, cd 2 | A 50 / 60 / 70% shot |
| 3 | Spring Back | 1 AP, 20 mana, cd 2 | Jump back 2 tiles, even while engaged |
| 5 | Hamstring Shot *or* | 2 AP, 25 mana, cd 3 | 70%, and Slow for 2 turns |
| 5 | Scatter | 2 AP, 35 mana, cd 3 | 50% to three enemies in range |
| 8 | Light Feet ★ | Mastery | Shots use your action AP first, so you can still move after one |
| 12 | Arrow Storm ★ | 3 AP, 60 mana, cd 4 | Four 50% shots, each at any enemy in range |

### Longbow: Sniper

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Aimed Shot | 3 AP, 30 / 40 / 50 mana, cd 2 | A 160 / 180 / 200% shot with 1 more tile of range |
| 3 | Mark Target ★ | 1 AP, 20 mana, cd 3 | Until your next turn, an enemy is Revealed and takes 15% more from your side |
| 5 | Pinning Shot *or* | 2 AP, 30 mana, cd 3 | 70%, and Staggers |
| 5 | Volley | 2 AP, 50 mana, cd 3 | 50% over a cross of 5 tiles, over cover |
| 8 | Steady ★ | Mastery | While you haven't moved this turn, cover and undergrowth don't weaken your shots |
| 12 | Kill Zone ★ | 2 AP, 40 mana, cd 4 | Overwatch that fires at the first three enemies |

### Crystal: Magic Burst

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Focused Beam | 3 AP, 50 / 60 / 70 mana, cd 3 | 200 / 225 / 250% M.Atk to one enemy |
| 3 | Overcharge ★ | Free, 30 mana, cd 2 | Your next spell this turn deals 30% more |
| 5 | Piercing Ray *or* | 2 AP, 50 mana, cd 3 | 90% M.Atk to everyone in a line of 5 tiles |
| 5 | Unravel ★ | 1 AP, 25 mana, cd 3 | Strips shields, and −50 Resist for 2 turns |
| 8 | Resonance ★ | Mastery | A spell on the enemy you last hit deals 15% more |
| 12 | Feedback ★ | Mastery | A kill gives back the mana the spell cost, once a turn |

### Staff: Support and Safe Areas

Its ×1.2 M.Atk already makes it the best all-round mage weapon, so the tree adds options, not damage.

| Lv | Skill | Cost | Effect |
|---|---|---|---|
| 1 | Ward | 1 AP, 20 / 30 / 40 mana, cd 2 | An ally within 5 tiles gets a shield of 30 / 40 / 50% of your M.Atk for a turn |
| 3 | Far Cast ★ | Free, 20 mana, cd 3 | Your next spell this turn reaches 2 tiles further |
| 5 | Beacon *or* | 2 AP, 50 mana, cd 4 | A 3×3 area for 3 turns: allies ending a turn in it heal 20% of your M.Atk ★ |
| 5 | Repel | 1 AP, 30 mana, cd 3 | Pushes every adjacent enemy back 2 tiles |
| 8 | Gentle Hand ★ | Mastery | Your area spells deal half damage to allies |
| 12 | Sanctuary | 3 AP, 90 mana, cd 5 | Cleanses allies within 3 tiles and heals them for 60% of your M.Atk |

## What's missing: new weapons

Roles no weapon fills today:

| Missing role | Why nothing covers it |
|---|---|
| Ranged damage against armor | Both bows deal 80% with no penetration; only the Mace has any worth counting |
| Support for physical fighters | Every buff, heal and shield runs on M.Atk |
| Casting in the front line | Both mage weapons have no Defense |
| Using P.Atk and M.Atk together | Each weapon cuts one of them; only a level 5 passive gets around it |
| Dragging enemies out of position | Players can push, never pull; only monsters can |

Five weapons for them, the most useful first:

1. **Crossbow** (ranged, against armor). Range 5, 130% P.Atk, 40% P.Pen, no Indirect or Melee mode. After each shot it
   needs a **1 AP reload** ★. So it shoots every turn if it stands still, and every other turn if it keeps moving.
   It gets the most out of the 3 AP turn.
2. **War Banner** (physical support). Range 2, ×0.7 P.Atk. Allies within 3 tiles get +10% P.Atk and M.Atk ★. Its free
   skill is Rally: 1 AP, +4 Movement for an ally. It's worth more the bigger the party, so it comes into its own from C rank.
3. **Scepter and Shield** (front-line caster). ×1 M.Atk, ×0.7 P.Atk, +10 Defense. Free skill: Magic Bolt. This is what
   the Paladin class should carry. Mostly numbers, so it's the cheapest to add.
4. **Runeblade** (hybrid). Its basic attack is 60% P.Atk + 50% M.Atk, with no penalty to either. It overlaps with the
   Spellblade passive, which would stay the better choice for a Greatsword with Arcane Weapon.
5. **Hook and Chain** (control). Range 3, ×0.8 P.Atk. Free skill: pull an enemy 2 tiles and engage it. Strong with
   Overwatch, Firestorm and the Collisions rules.

Left out: **gauntlets** (Infighter is already that tree, and Twin Daggers have the many hits), a **grimoire** (the
Elementalist and the Staff own ground spells), an **axe** (a Greatsword with other numbers) and **javelins** (between the
Shortbow and the Hand Bow).

## Decisions

1. **One tree per weapon, or per family?** The plan is one each: 10 trees, 60 skills. Per family (two-handed, shield,
   dagger, bow, mage) is half the work, but the pairs above have quite different roles.
2. **Does Weapon Master stay?** Suggested: yes, beside the weapon's tree. Splitting its four skills among the
   weapons would take Double Strike and Execute away from most builds.
3. **Double Strike sets the bar too high.** At rank 3 it deals 200% for 2 AP and 40 mana every turn, and no 2 AP skill above
   beats it. Suggested: rank 3 costs 3 AP.
4. **Masteries without a passive slot?** Suggested: yes. They define the weapon, and the slots stay for the build.
5. **Remember a weapon's tree?** Suggested: yes, so that switching back relearns it if the points are free.
6. **Which new weapons come first?** Suggested: Crossbow and War Banner.

## Order of work

1. The Weapon tab with Weapon Master in it, the refund on switching, and two trees to try it out: Spear and Shortbow,
   which need the fewest new mechanics (three between them) and play very differently.
2. The other eight trees, and their skills in each class's build (`src/data/classes.ts`).
3. New weapons, each with its art, tree and a class that carries it.
4. A full balance pass (`tools/balance/README.md`), which also covers the move to 3 AP.
