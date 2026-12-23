# Tactical Battles, First Set: Spacing, Circling, Collisions, Overwatch and the Danger Readout (Plan)

Status: built, all five parts. The rules were first tried out in a throwaway copy of the game (see
[What the Prototype Showed](#what-the-prototype-showed)); how the finished game compares with the old one is under
[Balance Pass](#6-balance-pass).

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
- **Walls count too** (added later): a wall, rock or building next to a unit takes as much as a unit there would. Deep water,
  fences and the map's edge don't.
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

### Collisions

Knockback stays as it is: each skill throws its target a fixed 1 or 2 tiles, however hard it hits. What's new is that a
unit thrown into another unit, or into something it can't enter (rock, wall, building, deep water), takes **5% of its max
Health for each tile of the throw that was left**.

| Throw | Moved before it hit something | Damage |
|---|---|---|
| 1 tile | 0 | 5% |
| 2 tiles | 0 | 10% |
| 2 tiles | 1 | 5% |

- It is Physical damage, **reduced by Defense and absorbed by shields, like Burn's 5%**. At 60 Defense, a 2-tile throw
  stopped at once takes about 6%.
- **Only the thrown unit is hurt**, not the one it lands on. The edge of the map just stops it, as now.
- It covers Arcane Pulse, Circle Swing, Sonic Boom, Shove, Smash, Tusk Charge, Ride Down, Tail Sweep, Wing Buffet and
  Set Spear. Luring Song pulls, so it doesn't collide.
- A throw that is blocked at once still doesn't break an engagement.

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
| 14 | 96 / 48 / 96 | 43% | 41% | 32% | 60% | 54% |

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
- **Collisions are a small bonus.** At level 14 the party threw enemies into something 67 times in 96 battles, for 3.5%
  of their max Health each. That was 0.5% of its damage. The AI hardly aims for walls, so a player will see more.
- **They matter most against big monsters**, whose Health makes other hits look small. A 2-tile collision takes 6% off a
  Troll, where the Arcane Pulse that caused it takes 3% at level 14. An Ancient Dragon loses 2%. Without Defense reducing
  it, that would be 10%, many times what any hit does to it.
- **The score changes are rough.** The margin of error is about 3 points at level 8 and 4 at level 14, so the balance
  pass has to settle them. Battles last about as long as before.

## Build Order

Each step ends with the tests passing and the game playable. (The Danger Readout was built last, since it goes by
Spacing and Circling.)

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

### 4. Collisions

- `pushUnit` takes the pusher, and deals the damage where it stops today. A new damage cause, `collision`, keeps
  enchantments out of it. Kills count for the pusher.
- `pushPath` also says what the throw would hit, for the preview: "→ Bandit: 130 dmg, Thrown into the Rock (+45 dmg)".
- AI: `scoreSkill` counts the collision damage, and takes it away when the thrown unit is a friend. Today it gives pushes
  no worth of their own.
- Skill texts, the Knockback tag and the README.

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

(A full pass followed after all, once walls counted for Spacing and enemies used all their skills: see Last calibration in
`tools/balance/README.md`.) The plan was a full pass. It turned out not to be needed then: the finished game was measured against the old one first, on the
same battles.

- **The party does slightly worse:** 1.6 points of score (±0.4) over 1,272 battles, two sizes of every enemy group
  against parties below, at and above their level. Battles last 11.5 rounds instead of 10.8.
- **No kind of enemy got much stronger or weaker.** Fitted anew, each type's power moved by about 5%, the point where a
  pass counts as settled. So no enemy was changed.
- **Quests are as close to their targets as before:** 7.0 points off on average, 7.4 with the old rules (528 battles
  from level 1 to 25). From level 13 up they're about 4 points harder.
- **Fighters move.** The share of the party's turns that end where they started fell from 30% to 22% at level 3, 45% to
  35% at 8, 49% to 33% at 13 and 46% to 31% at 18.
- **Overwatch is still unmeasured.** Teaching the simulated party to hold and watch as melee enemies come closer changed
  nothing (within a point at levels 3, 8 and 14), so that was left out. How strong it is in a player's hands only play
  can say.

### Tests, Guide and Saves

- **Tests:** one block per rule, covering each "counts" and "doesn't count" line above, preview against real damage, and
  one AI case for each temperament. In the prototype 34 battle tests failed, nearly all because they expect exact damage
  between neighbours. `Battle` already takes its rules as an argument, so the shared test setup can switch Spacing off
  where it isn't the subject. The 3 tests that say engaged units can't move change to the new rule, and so does the one
  that lists the exact tiles a Spear watches.
- **Guide:** new entries Spacing, Circling, Collisions and Threats. Engagement, Overwatch and Move Preview are updated.
- **Saves:** nothing a save stores changes, so this fits the current version line.

## Decisions

- **Spacing instead of Flanking.** An earlier draft gave attacks from behind +20% damage. It was dropped for a general
  rule about where units stand.
- **Diagonal neighbours count for 70%.**
- **No Defense bonus for adjacent allies.** An earlier draft gave +10% each. Blocking a tile is benefit enough.
- **Overwatch covers all 8 tiles around the unit.**
- **Heals and shields get weaker in a crowd too**, since they scale with M.Atk.
- **Knockback stays flat, and collisions take 5% of max Health per tile left.** Two drafts tied the distance to the
  damage dealt. They left the weak push skills (Shove, Sonic Boom, Wing Buffet) unable to push. Arcane Pulse's extra 5% of
  max Health, meant to help it push, went with them.
- **Only the thrown unit takes collision damage.**
