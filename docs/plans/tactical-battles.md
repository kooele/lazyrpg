# Tactical Battles, First Set: Spacing, Circling, Knockback, Overwatch and the Danger Readout (Plan)

Status: proposed, nothing built. The rules were tried out in a throwaway copy of the game to check the numbers
(see [What the Prototype Showed](#what-the-prototype-showed)).

## Goals

- **Where a unit stands decides how well it fights.** Today two engaged units stand still and trade blows, and it hardly
  matters who is next to them.
- **The same rules for both sides.** Enemies get in each other's way, circle, and shove the party into walls too.
- **Nothing random.** Every effect shows in the preview before the player commits to it.
- **Built on what's there.** Stats that change in battle, pushes, move previews and enemy reach already exist.

## The Rules

The numbers go in `stats.json`, next to `injury` and `forestProjectileReduction`.

### Spacing

Units need room to fight. Every unit standing next to another, **friend or foe**, takes some of its P.Atk and M.Atk:
**10%** if it stands straight beside it, **7%** if it stands diagonally.

- **Each neighbour takes its share of what's left**, with no cap, like any other penalty in the game (`pctFactor`). Two
  straight neighbours make -19%, four make -34%, and a unit surrounded on all 8 sides fights at about half strength.
- **Allies give no bonus.** What a friend beside you does is take up a tile an enemy can't stand on. That protects you
  already, so it doesn't add Defense on top.
- **Doesn't count:** units bleeding out, those that have left, and Stealthed units the other side can't see (or the
  stat would give them away).
- **A skill uses the count from when it lands**, after any dash or leap that is part of it, for all its hits. So the
  preview is exact, even when the first target of a Cleave falls.

What follows from it:

- Reach is worth more. A Spear or Staff strikes from 2 tiles away without crowding anyone, and so do archers and mages.
- Surrounding a strong monster weakens it: four straight neighbours cost it 34% of its attack.
- Attackers do best spread around a target. Two on opposite sides don't get in each other's way.
- Heals and shields scale with M.Atk, so a Cleric in the middle of the fight heals for less.
- Circle Swing and Cleave hit softer the more they hit: 27% less with three straight neighbours.

### Circling

An engaged unit can spend its **movement AP** to step around its opponent, using **half its Movement** and never
leaving the 8 tiles around it. On grass that is 2 steps, a quarter turn. In forest, or with a Longbow, Chilled or badly
hurt, it is 1 step or none.

- With Spacing, this is how a fighter in melee gets out of a crowd or makes room for a friend.
  It also turns the opponent's back toward someone with Backstab.
- There is no free attack for the opponent. Leaving the ring still takes Disengage.
- It is a normal walk in every other way: overwatch, traps and ground effects catch it, and Undo Move takes it back.
- Dash and Movement skills still need the engagement broken first. Hit and Run's free move can circle.

### Knockback and Collisions

How far a knockback skill throws its target depends on how hard it hit: **1 tile for every full 20% of the target's max
Health** the hit took off. That replaces the fixed 1 or 2 tiles each skill has now, so strong units are hard to move and
weak ones fly.

A unit thrown into another unit, or into something it can't enter (rock, wall, building, deep water), takes **half the
hit's damage again, times the share of the throw that was left**.

| Health the hit took | Thrown | Moved before it hit something | Extra damage |
|---|---|---|---|
| 15% | 0 tiles | - | - |
| 20% | 1 tile | 0 | 10% |
| 60% | 3 tiles | 0 | 30% |
| 60% | 3 tiles | 1 | 20% |
| 60% | 3 tiles | 2 | 10% |

- **The damage that counts** is the Health the skill took off, weapon enchantments included, after Defense and shields.
  So a shield also helps against being thrown.
- **The extra damage isn't reduced by Defense again**, since the hit already was. Shields still absorb it.
- **Only the thrown unit is hurt**, not the one it lands on. The edge of the map just stops it, as now.
- It covers Arcane Pulse, Circle Swing, Sonic Boom (in the direction you pick), Shove, Smash, Tusk Charge, Ride Down,
  Tail Sweep, Wing Buffet and Set Spear. Luring Song pulls, and keeps its fixed distance.
- A throw of 0 tiles, or one that is blocked at once, doesn't break an engagement.

**Arcane Pulse** also deals **5% of the target's max Health**, on top of 100% M.Atk. It is Magical damage, reduced by
Defense like Burn's.

### All-Round Overwatch

Overwatch always watches the **8 tiles around the unit**, on top of its 60° arc. It is still one shot: the first enemy to
step onto any watched tile takes the basic attack, and the watch is spent.

- An enemy already next to the watcher sets it off by moving to another tile around it, not by staying or walking away.
- Weapons that reach 1.5 tiles only reach those 8 tiles, so the direction no longer matters for them. For a bow, a Spear
  or a Staff, the arc still adds what lies further out.
- An enemy that leaps in next to the watcher is shot too. Teleports still slip past.
- Set Spear is a skill of its own and keeps its 90° arc.

### Danger Readout

It has two parts, and neither changes a rule.

- **On the move preview:** "→ 3 Enemies Can Hit You Here (~210 dmg)" for the hovered or planned tile. It counts
  every alerted enemy the party can see that has an attack ready next turn which reaches that tile, and adds up the
  strongest hit of each. An enemy engaged with someone else doesn't count.
- **A Threats button** by the zoom buttons (key **T**): shades every tile those enemies can hit, darker where more of
  them reach. It stays on until it is pressed again.

Enemies the party can't see are never counted or hinted at. The line says "Visible Enemies" while fog hides part of the
map.

## What the Prototype Showed

AI against AI, the expected party against quests at its level, on the same quests for each rule set. "Stands still" is
the share of the party's turns that end on the tile they started on. The score is the balance tools' own
(`tools/balance/README.md`).

| Level | Battles (now / Spacing / full set) | Stands still now | With Spacing | With the full set | Score now | With the full set |
|---|---|---|---|---|---|---|
| Packs, up to 6 | 60 / 60 / 60 | 40% | 35% | 29% | 76% | 75% |
| 3 | 72 / 72 / 72 | 31% | 32% | 22% | 76% | 78% |
| 8 | 144 / 72 / 144 | 45% | 45% | 36% | 65% | 59% |
| 14 | 96 / 48 / 96 | 43% | 41% | 32% | 60% | 53% |

- **Diagonals at 70% work well.** At level 8 the score came out the same as with diagonals in full, within the margin of
  error (measured while allies still gave Defense). Standing diagonally is slightly better for attacking, but it didn't
  take over: 44% to 64% of attacks on a neighbour were diagonal, and half the tiles around a unit are.
- **Spacing alone doesn't get fighters moving, Circling does.** An engaged unit can't act on a crowd it can't step out
  of. The two belong together.
- **Crowding costs enemies more:** they attack at 6 to 12% less on average, the party at 4 to 6% less.
- **Dropping the Defense bonus changed nothing measurable.** The simulated party had rarely stood together for it.
- **Overwatch goes from 1 tile to 8 with a 1.5-tile weapon.** Today its arc is so narrow up close that a sword watches a
  single tile. In the prototype, an enemy coming from behind was shot, and so was one already beside the watcher that
  stepped to another tile around it. One that walked away wasn't.
- **These battles can't say how strong the new Overwatch is.** The AI only uses it when it has nothing else to do, so it
  dealt under 0.5% of the party's damage before and after. A player will get much more out of it.
- **At 20% a tile, knockback almost never happens in the fights that matter.** Battles are long, so one hit takes about
  10 to 15% of a target's Health, and Spacing weakens a Circle Swing just when it has the most targets. Pushes at
  level 14:

  | Skill | Health a hit takes | Pushed at 20% a tile | Pushed at 10% a tile |
  |---|---|---|---|
  | Circle Swing | 11% | 0 of 57 | 98 of 127 (0.8 tiles on average) |
  | Arcane Pulse | 15% | 5 of 19 | 33 of 48 (1 tile) |
  | An Ogre's Smash | 13% | 0 of 26 | 45 of 58 (0.8 tiles) |
  | Ride Down | 22 to 31% | 12 of 13 | 35 of 35 (1.8 tiles) |

  At 10% strong units still stand firm: a level 20 Arcane Pulse takes 8% off a Troll, 6% off a Hill Giant and 2% off an
  Ancient Dragon.
- **Skills that are all about the push hit too softly for either.** Shove takes about 5% of an even opponent's Health, a
  Griffon's Wing Buffet 3%, and Sonic Boom 5% at level 8.
- **The score changes are rough.** The margin of error is about 3 points at level 8 and 4 at level 14, so the balance
  pass has to settle them. Battles last about as long as before.

## Build Order

Each step ends with the tests passing and the game playable. Step 1 can ship alone. Steps 2 to 5 should ship together,
since each changes the balance.

### 1. Danger Readout

- `Battle.dangerAt(u, tile)`: which visible, alerted enemies could hit `u` there, and for how much. It checks every
  attack that will be ready, not only the longest-ranged one as `threat` does. One tile takes 1-2 ms.
- `Battle.dangerMap()` for the Threats button. **Calling `threat` for every enemy is too slow** (0.2 to 0.6 seconds for
  12 to 20 enemies), because it scans the whole map from every tile an enemy could move to. Scan only the box within the
  attack's range, and keep the result until a unit moves, falls or uses a skill, as `calmSight` does.
- `BattleScene`: the line in `onHover` and the move preview, the button and key, and the shading in `drawOverlay`. The
  overlay is a live `Graphics`, so shade each tile once. Measure it as `docs/performance.md` says.

### 2. Spacing

- `Battle.stat` adds a penalty per neighbour to P.Atk and M.Atk, so damage, heals, shields and the stat panel all follow.
  `stat` runs very often, so the neighbour count has to be cheap.
- **Previews need an "as if it stood there".** `previewHits` works from where the attacker stands now. It needs the tile
  the attack would come from (the landing tile for Charge and leaps), or a planned move would show the wrong damage. The
  healing and shield previews and `dangerAt` need the same.
- AI: `scoreSkill` passes the tile it is considering. A new score for crowding counts what a tile takes from its
  neighbours' attacks: good next to foes, bad next to friends. **Beasts** only mind their own attack, **evil** ones
  ignore their friends, **tribal** and **human** ones weigh it all.
- Screen: the stat panel already turns changed stats red or green. While a move is previewed, it shows the stats on the
  planned tile. The unit's effects gain a line such as "Crowded: -19% Attack", and `statTip` explains it.

### 3. Circling

- `canMove` allows engaged units, and `reachable` keeps them to the ring at half Movement. The highlights, move preview,
  overwatch and undo follow from those two.
- AI:
  - **`canGetAway` calls `reachable` while the unit is still engaged.** It has to ask for the free version, or no enemy
    will ever break away again.
  - `planMove` needs its own branch for engaged units: circle or stay. Otherwise the branches for fleeing, raiding and
    advancing would steer them around the ring.
  - Engaged units act first in the enemy's turn, so the others can use the room they make. This goes in `BattleScene`'s
    enemy turn and in the balance tools.
- Screen: **Disengage currently takes the place of Confirm Move and Undo Move.** While engaged, the row becomes
  Disengage, Confirm Move or Undo, and End Turn. Stabilize gives up its place there, since an engaged unit can't use it.
- Texts that say engaged units can't move: the Engage tag, Hit and Run, the enemy reach label and the README.

### 4. Knockback and Collisions

- `knockback` in `skills.json` becomes the share of max Health that throws a unit 1 tile, instead of a number of tiles,
  so a skill can have its own. `perform` adds up what the skill took off each target, and works the distance out from
  that. Sonic Boom's `push` does the same.
- `pushUnit` takes the pusher and the damage, and deals the extra damage where it stops today. A new damage cause,
  `collision`, keeps enchantments out of it. Kills count for the pusher.
- `DamagePart` gets a share of the target's max Health, for Arcane Pulse.
- **Preview:** damage is known in advance, so the throw is too: "→ Bandit: 130 dmg, Knocked Back 1 Tile into the Rock
  (+65 dmg)". When a hit is too weak, it says so: "Too Weak to Knock Back (needs 100 dmg)".
- AI: `scoreSkill` counts the extra damage, and takes it away when the thrown unit is a friend. Today it gives pushes no
  worth of their own, so it uses a skill like Sonic Boom only for its damage.
- Skill texts, the Knockback tag, the README, and the tests that expect a fixed distance.

### 5. All-Round Overwatch

- A setting on the skill (`cone.around` in `skills.json`), so Set Spear stays as it is. One helper works out the watched
  tiles for the watch itself (`perform`), the aiming preview (`areaTiles`) and the tile diagram (`reach.ts`), so they
  can't drift apart. The board already shades whatever tiles a watch holds.
- With a 1.5-tile weapon there is nothing to aim: pressing Overwatch sets it at once, like a toggle.
- AI: humans and tribal enemies walk around watched tiles where they can, but there is no way around the ring to a
  watcher they want to fight. The code that sends one of them in to draw the shot already covers a whole group that
  waits. It needs a test for a single watcher with a melee weapon.
- Texts: the skill's description, the Guide's Overwatch entry and the README.

### 6. Balance Pass

A full pass in the order given in `tools/balance/README.md`, starting from the skill factors, because the battle rules
and the AI both changed. Before it, teach the simulated party (`tactics.ts`) to act in the new order, to weigh the
crowd when it closes in around an enemy, and to use Overwatch on purpose. Otherwise the pass will rate quests as if
nobody did.

The result to look for: the scores are back on their targets, and at levels 8 and 14 no more than about 35% of the
party's turns end where they started.

### Tests, Guide and Saves

- **Tests:** one block per rule, covering each "counts" and "doesn't count" line above, preview against real damage, and
  one AI case for each temperament. In the prototype 34 battle tests failed, nearly all because they expect exact damage
  between neighbours. `Battle` already takes its rules as an argument, so the shared test setup can switch Spacing off
  where it isn't the subject. The 3 tests that say engaged units can't move change to the new rule, and so does the one
  that lists the exact tiles a Spear watches.
- **Guide:** new entries Spacing, Circling, Knockback and Threats. Engagement, Overwatch and Move Preview are updated.
- **Saves:** nothing a save stores changes, so this fits the current version line.

## Decisions

- **Spacing instead of Flanking.** An earlier draft gave attacks from behind +20% damage. It was dropped for a general
  rule about where units stand.
- **Diagonal neighbours count for 70%.**
- **No Defense bonus for adjacent allies.** An earlier draft gave +10% each. Blocking a tile is benefit enough.
- **Overwatch covers all 8 tiles around the unit.**
- **Heals and shields get weaker in a crowd too**, since they scale with M.Atk.
- **Knockback goes by the damage dealt**, and only the thrown unit takes collision damage.

Still to confirm:

1. **How much Health a tile of knockback takes.** The plan says 20%. Recommended: 10%, because at 20% most knockback
   skills stop pushing anyone (see the table above).
2. **Push skills need a lower step of their own.** Recommended: about 5% a tile for Sonic Boom and Shove, and less for a
   Griffon's Wing Buffet. At 5%, Sonic Boom moves most enemies up to level 14 by 1 to 2 tiles, close to its 2 tiles today.
