# Balance tools

Headless AI-vs-AI battles for tuning enemies against the strength model (`src/game/power.ts`). Nothing here ships
with the game. Reports go to `tools/balance/out/` (gitignored).

## The rules of a balance pass

- **What it tunes:** enemies (their `power` and Health) and how dangerous quests are rated. Never adventurers' skills, gear or
  talents, or the targets below.
- **Armor and Resist are roleplay** (`design.json`, explained in `docs/plans/enemy-armor.md`), from 0 to 600 and 0 to 200: a shell
  or a suit of plate is there for a Mace to break, a soft target for a dagger. A pass makes an enemy stronger or weaker by its
  **Health**, within the range `design.json` gives it. Only when that isn't enough does its Armor move from the design; the pass
  then lists it ("FOR A LOOK"), for the owner to settle by hand. Attacks never change in a pass.
- **How strong an enemy is meant to be:** a human is an even match for one adventurer of its level. Everything else is a typical
  quest for a party of a given level, so many of them at a time (`quest` in `design.json`). That keeps its skulls when the party
  changes: when parties get stronger at high levels, high-level monsters get stronger with them.
- **The expected party** has the members a party of its rank is expected to have (`simulation.rankPartySize` in
  `guild.json`): 3 at D rank's levels (1–5), 4 at C (6–10), 5 at B and above (11 on).
- **Target scores** on a level's typical quest (`strength.typicalScores` in `guild.json`): 80% at level 1, 70% at 5,
  60% at 10, 50% at 15, 40% from 20 up, straight lines between.
- **Fight length** has no target (until 0.5 it was 10 rounds at level 1 rising to 18 at level 20). It's reported, and set by the size of
  the maps, how many enemies a quest type sends and a raid's waves (`questTypes` in `guild.json`), not by the enemies' stats.
- **Quest difficulty goes by the unit.** An enemy isn't as dangerous in every quest type (a slow golem is far worse when the
  party has to hold a village), so each enemy type has a number of its own in each quest type, hunts included (`threat` in
  `enemies.json`), and a quest's skulls follow from the enemies it sends. (Each quest type's average,
  `questTypes.threatScale`, in which each group counts as often as it's posted, is only what those numbers are held toward.) In an
  Assault the enemies' numbers also count for less (`questTypes.numbersExponent`), as they're taken a post at a time.
- **Every unit gets enough battles, however rare it is:** at least 16 in every quest type it can be sent in (8 when only part of the numbers is refitted, as in the last calibration). A battle counts by
  the unit's share of its group's strength, so a boss with a crowd around it (a Hobgoblin Captain) needs many battles, and so
  does a unit few quests send (an Ancient Dragon). `typefit` lists every unit that's short and the groups to fight more
  of; a pass isn't done while there are any.
- **Enough battles that luck doesn't show.** Two battles of the same quest differ by about 21 points of score, and two quests
  of the same level by 13 more, so variety counts for more than repeats: rather another quest than another seed. At least:

  | Step | Battles | Was |
  |---|---|---|
  | 1, 2: duels | 24 a step of the search (the default `N`) | 12 |
  | 3: group battles | `--count 2 --levelOffset -3,0,3 --seeds 6` a round, about 2,500 | 1,270 |
  | 4: each quest type | `--count 12 --seeds 1` a round, about 600 each, then the plan's list | 440 |
  | 5: the check | 200 quests a level, once each (`--count 200 --seeds 1`), 2,200 in all | 700 to 1,060 |

  With that check, luck alone puts a level's score about 1.4 points off its target; with 32 quests twice each it was 2.8. Say
  how much of a miss is luck when reporting one, and don't act on a difference that's within it.
- **The game's own rules:** the simulations play by exactly the rules the game does, with nothing switched off.
- **The simulated party plays together** (`tactics.ts`), as a person would: everyone goes for the enemy worth most to put
  down soonest. Enemies that heal or shield themselves go first if the party can burst them down or lock them down (Burn,
  a Holy hit, engaging one that drains from afar); otherwise they're left for last, then taken down one at a time. With
  the upper hand, members close in around an enemy that could run, hold the blow that would send it running until they can
  shut it in from every side, and save finishing blows for it. Fliers can't be shut in.
- **It knows when to go** (`questsim.ts`): in a Collect, an Explore and a Treasure Hunt, the party pulls out when it's losing
  or has all the quest pays for, taking what's still easy to get on the way to the edge.
- **Enemies use their skills:** before a pass, `skilluse` counts how often each enemy skill had a use and was used. A skill
  that never is means a fault in the AI, or a skill that's worse than the enemy's basic attack.

**The order of a full pass:**

1. The adventurers' skill factors (`bestiary-battles PART=factors`), if skills, the AI or the battle rules changed.
2. Every enemy's `power` one on one, its Health set to what its design takes (`factors`), twice (the second time only those the
   first moved by more than 7%). `KEEP_POWER=1 PART=apply` sets Health alone, after a change to `design.json` or to the party.
3. Rounds of plain group battles and `groupfit`, each followed by that, until power moves by less than about 5%.
4. Battles as each of the seven quest types and `typefit`, twice (the numbers move the levels groups are fought at), the
   second time with other mixes of the groups: what tells the units apart is the variety of quests, more than their seeds.
   Then more battles of the groups `typefit` lists as short of units (`--foes`), until it lists none.
5. The check: `--plan levels` with quests and seeds no fit has used (`--questStart`, `--seedStart`), and `checkranks.py`.
6. What area skills would catch in a player's hands (`areause`), into `strength.skillGroupCorrection`. (Health once more only if it's moved a lot: the
   quest numbers are fitted to the enemies as they are.)
7. Rewards: `strength.skulls` moved along if the same group's skulls moved (`campaign` for the pace), each rank's skulls
   still reaching the strongest group (`questmix`), and the tests.

## The model

- A fighter's **value** is `sqrt(Health × damage per turn)`, the damage being its best attack stat cut by the other
  side's Armor after penetration (Armor counts once), times its **factor**: a reference build's skill factor at
  its level (`strength.skillFactors` in `guild.json`, measured by `bestiary-battles.sim.ts PART=factors`), an
  enemy type's `power` (in `enemies.json`).
- A group's **power** is the sum of its members' worth, `(Σ value^(2/k))^k` with `k = strength.numbersExponent`
  (1.75, fitted by `fitlaws.py`). The **power ratio** of two groups says who should win; `strength.winCurve` maps it
  to an expected **score**.
- **Score**: a win earns 1, a loss the share of enemies defeated, less `HEALTH_WEIGHT` (0.5) × the share of the
  party's Health lost (each member's share of HP at its lowest, all of it for falling); 0 to 1 (`sim.ts`).
- The **expected party** (`src/game/reference.ts`, `POWER` in `power.ts`; each build picks its skills and their ranks
  in its own order, as a player would, then puts the points left into Body): Guardian, Caster, Archer, then Cleric
  (from level 6) and Bruiser (from level 11), talent spreads averaging B, average gear for the level (as hall
  adventurers': 10% / 4% / 1.6% a level for at least Common / at least Fine / Masterwork). Skulls are measured
  against `rulerParty`, which phases the 4th and 5th members in over levels 5–7 and 10–12.
- A group's **skulls** come from the level it is a typical quest for (where the ruler party's expected score is
  `strength.typicalScores`), read off `strength.typicalSkulls`
  (the typical quest's skulls by level, kept from before the enemy rework so a skull means the same).
- **Enemies** have fixed stats (`src/data/enemies.json`); humans are the adventurer they're written as. **Enemy gear**
  is for show and loot.
- Quests are picked by skulls (`board.ts pickEncounter`): a site whose journey fits the rank, a group found there by
  its weight, a mix of it within a quarter skull.

## Running

```bash
npm run balance -- --name grid --seeds 40 --level 4,8,12 --foes bandit --count 3,5,7 --quality expected
```

Every list flag is a comma list and the job is their cross product (`jobs.ts`): `--foes` are the quest's types and
`--count` how many of each. `--workers` defaults to the CPU count; `--random <seeds>` fields random guild-hall
recruits instead of the reference builds. Plans: `--plan types` (each enemy type alone against the party of its
duel level, in groups sized for power ratios around that level's typical score), `--plan levels` (the expected party
of each level against quests at its typical skulls, of the types the board posts, fought as those), `--plan ranks` (against quests posted for its rank), `--plan
skulls --skulls <s>` (quests at given skulls), `--plan board` (`--levelOffset` moves the party), `--plan
questtypes`, `--plan foeskulls --skulls <s> --level <L>` (every group that can be posted at those skulls, side by
side) and `--plan groups` (every group there is, a few of its mixes each at their typical levels: rare groups as often as
common ones; `--qtype` as a quest type). Each report records the model's prediction per cell (`meta.ts`).

Plans that average many quests (`levels`, `groups`, `ranks`, `board`, `skulls`) fight each quest on maps of its own, so an
unlucky map can't drag them all down together; the others fight every cell on the same maps, to compare them.

- `python3 tools/balance/checkranks.py <report>`: score against the target, per level or per skulls.
- `python3 tools/balance/lengths.py <report>`: battle length per enemy type.
- `python3 tools/balance/fitlaws.py <report> [...]`: compare laws of numbers and fit the curve.
- `npx vitest run --config tools/balance/vitest.config.ts tools/balance/<name>.sim.ts` for the probes: `campaign`
  (pace: XP pool, renown thresholds, gold per rank), `questmix` (the board's groups and variety per skull), `burst`,
  `rivals`, `replay` (one battle, turn by turn: `BALANCE_ARGS='{"party":{"level":5},"quest":{"mix":{"bandit":4}}}'`).
- `factors` measures every enemy type's `power` in battle against the duel builds at its duel level (`PART=measure`,
  shard it with `TYPES=` and `NAME=`), then `PART=apply` writes the factors into `enemies.json` with the Armor and Resist of
  `design.json` and the Health (`health.ts`) that keeps each type as strong as it's designed to be.
- `python3 tools/balance/design.py` writes the tables of `docs/plans/enemy-armor.md` from the design and the stats as they are.
- `probe` tries other stats for one enemy type against the expected party (`TYPE=`, `LEVEL=`, `TRY=`, `QTYPES=`): for lone bosses beyond the
  levels parties are measured at, where the model only guesses.
- `areause` (`SHARD=0 SHARDS=4`, one process a shard, then `PART=report SHARDS=4`) counts what the party's area skills catch.
- `lands` (`SHARD=0 SHARDS=4 QUESTS=48`, one process a shard, then `PART=report`) fights the same quests in every landscape, to
  see whether one is harder than another (`docs/plans/terrain.md` has the first results). Posted quests (`levels`, `groups` as a
  quest type) are fought where they are, in that place's landscapes; plain battles in open country.
- `skillvalue` measures what each enemy skill is worth next to the plain attack its user could make instead, and how often it's used when
  it could be (`docs/plans/enemy-skills.md` has the rule and the results).
- `skilluse` (`SHARD=0 SHARDS=4 MIXES=1`, one process a shard, then `PART=report`) counts each enemy skill's chances and uses.
- `groupfit` (`REPORTS=g1,g2 PART=fit`, then `PART=apply`) fits the model to plain battles (`--plan groups --count 2
  --levelOffset -3,0,3`), all at once: the win curve, the expected party's correction by level, and each type's `power` as
  it fights in groups (area attacks and swarms play differently there than one on one). Attacks and Health stay as
  they are.
  After changing enemies, `remeta` brings old reports' model columns up to date, so rounds can be pooled.
- `typefit` (`REPORTS=ty-assault,ty-defense,... PART=fit`, then `PART=apply`) fits what each quest type makes of its
  enemies to battles fought as that type (`--plan groups --qtype assault`, and posted quests: `--plan levels`): its average
  (`questTypes.threatScale`, an Assault's `numbersExponent`), each enemy type's own number (`threat` in `enemies.json`), held
  toward the average as firmly as predicts quests left out of the fit best, and says how far off those are; then the expected party's
  correction by level (`strength.skillGroupCorrection`), so that posted quests come out right.
- `bestiary-battles` with `PART=factors` measures the adventurers' skill factors (into `bestiary-battles.json`; copy
  them into `strength.skillFactors`; `BUILDS=guardian,caster NAME=x` measures only those builds, into
  `out/factors-x.json`, so the builds can run in parallel), and `PART=checks` plays out the enemy rework plan's roleplay fights (from the
  plan's draft roster, `docs/plans/enemy-rework.json`).

## Since the enemy rework

The old loop that rescaled each enemy type's stats until the expected party scored its target (`rebalance.sim.ts`,
`iterate.sh`, `fitfac.py`, `skulls.sim.ts`) is gone: enemy strength is now set by roleplay, and the model carries it
onto the skull scale. Every type's `power` is measured with its real abilities (`factors.sim.ts`), human types with
their own enemy skills, then corrected from group battles (`groupfit`; see Last calibration).

## Before the calibration for 3 AP a turn, off hands and weapon trees

Each change on its own, before the pass that took them all in. Units have 3 AP a turn instead of 2 (attacks cost 2), passive slots open at levels 5, 10, 15 and 20,
Arcane Weapon adds 40% M.Atk, and physical weapons take 25% of M.Atk. Measured with the same quests before and after
(`--plan levels --count 40 --seeds 1 --questStart 900`, 360 battles each, about 7 points of luck a level): the expected party
scores 4 points more on average (give or take 1), nearly all of it from level 13 up. Rounds stay the same.

| Level | 1 | 5 | 8 | 10 | 13 | 15 | 18 | 20 | 25 |
|---|---|---|---|---|---|---|---|---|---|
| Before | 74% | 63% | 73% | 65% | 50% | 57% | 43% | 41% | 35% |
| After | 75% | 68% | 71% | 65% | 61% | 58% | 54% | 50% | 38% |
| Target | 80% | 70% | 64% | 60% | 54% | 50% | 44% | 40% | 40% |

Hall recruits and rivals now follow a class (`src/data/classes.ts`): their gear, skills and Body training agree, so random
parties are worth more. In levels of the expected party, 150 parties each: 2.5 → 2.8 at level 3, 7.5 → 8.3 at 8,
11.3 → 12.2 at 13, 15.0 → 16.6 at 18 and 18.6 → 20.6 at 23.

Off hands (0.5) were measured the same way, with 40 quests a level on the code before and after. Little changes up to level
10. From 13 up the expected party scores about 10 points more (give or take 3 over the four levels together):

| Level | 1 | 3 | 5 | 8 | 10 | 13 | 15 | 18 | 20 |
|---|---|---|---|---|---|---|---|---|---|
| Before | 75% | 74% | 72% | 71% | 68% | 55% | 56% | 53% | 52% |
| After | 77% | 71% | 68% | 70% | 66% | 68% | 63% | 67% | 59% |

Most of it looks to be the expected party's Cleric, who carried a Crystal and now carries a Staff (x1.2 M.Atk, so stronger
heals and shields): with the Crystal put back, levels 13 and 18 score 59% and 53%. The shield's Guard is worth about 2 points.

The weapon trees with the skills the game already had (step 2 of `docs/plans/weapon-trees.md`), measured the same way: the
expected party scores about 3 points less (give or take 1.5 over all levels), and battles take a round longer. Double Strike
fell from 200% to 170%, and each weapon has fewer skills to pick from until the new ones come.

| Level | 1 | 3 | 5 | 8 | 10 | 13 | 15 | 18 | 20 |
|---|---|---|---|---|---|---|---|---|---|
| Before | 77% | 71% | 68% | 70% | 66% | 68% | 63% | 67% | 59% |
| After | 75% | 68% | 61% | 72% | 68% | 60% | 57% | 60% | 55% |

The Mace's and the Greatsword's new skills change little. Same quests, 40 a level:

- The expected party's Bruiser (greatsword) with Cleave, Wind Up, Room to Swing and Whirlwind: 58% to 60% over levels 13 to 20
  (give or take 3).
- A Mace and Shield in place of the Guardian's Sword and Shield (`--builds breaker,caster,archer,cleric,bruiser`): 65% and 66%
  over levels 3 to 18.
- What the area skills catch when the AI uses them, in enemies: Cleave 1.6, Whirlwind 2.7, Earthshaker 4.1. In plate, mana runs out
  before Sunder's cooldown matters.

The Spear's and the Bow's new skills, the same way:

- The expected party's Archer with Snap Shot, Scatter and Light Feet: 60% to 65% over levels 13 to 20 (give or take 3), and no
  change at levels 5 and 8.
- Piercing Shot and Steady in place of Scatter and Light Feet (`--builds guardian,caster,marksman,cleric,bruiser`): the same, 67%
  each over levels 8 to 20.
- A Lancer in the Bruiser's place (`--builds guardian,caster,archer,cleric,lancer`): 65% to 59% over levels 13 to 20 (give or take 3).
- What the AI does with them at levels 12 to 18: Scatter hits 2.9 enemies a use and Piercing Shot 2.0. Butt Strike deals 190 damage
  for its 1 AP with the free attack it brings (Snap Shot 100), and Impale 380 for 3 AP, less an AP than Power Strike.

The Sword's and the Dagger's new skills, the same way:

- The expected party's Guardian (sword and shield) with Parry, Single Combat and Blade Dance: no change, 67% before and after over
  levels 8 to 20 (give or take 2).
- A Rogue with two daggers in the Bruiser's place (`--builds guardian,caster,archer,cleric,rogue`): 67% to 60% over levels 13 to 20
  (give or take 3), about like the Lancer.
- What the AI does with them at levels 12 to 18: Blade Dance deals 310 for 3 AP, less an AP than Double Strike (280 for 2). The
  Guardian parries in 1 turn of 20, as plate leaves little mana for it, and two parries in three are struck at. Sidestep is rare (3
  uses in 340 turns): walking mostly gets to the same tile.

The owner's adjustments to the weapon skills and off hands, and the Staff's tree (`docs/plans/weapon-trees.md`), the same way.
Magic Bolt costs mana and a skill point now, finishers come at level 7 and masteries at 9. The expected party scores the
same, within luck:

| Level | 1 | 3 | 5 | 8 | 13 | 18 | 20 |
|---|---|---|---|---|---|---|---|
| Before | 75% | 68% | 61% | 68% | 69% | 66% | 67% |
| After | 73% | 70% | 68% | 66% | 70% | 64% | 64% |

(Levels 1 to 5 are compared with the trees as they first came, without their new skills.) The Staff's last skills (Shared Light,
Manaflow, and two at level 7 that were taken out again), the new Sidestep and the enemies' Hand Bow change nothing on top: 65%, 74%, 64% and 62% at
levels 8, 13, 18 and 20 (give or take 5).

**Area skills count for 2 to 3 enemies a use** in a pass (Circle Swing, Cleave, Whirlwind, Earthshaker, Scatter, Piercing Shot,
Impale): a player who places people on purpose gets that, and the AI's party, which doesn't try, makes them look worse than they are
(`areause`).

## Last calibration: the full pass for 0.5

A full pass after longer quests (32×32 maps, Dash, waves), Map Area and enemies' mana, in the order above.

- **Skills:** the Guardian gains 2 to 6% one on one up to level 20. The Caster gains 3 to 5% at levels 1 and 4 and loses 3 to 11% from 8 up. The others
  moved by 4% at most.
- **Duels:** each type's `power` moved by its duel now against its duel on the last calibrated code (2.2% on average), so what its group battles
  had taught before wasn't thrown away.
- **Group battles:** 7,638 in three rounds (power moved 3.2%, 2.3% and, in half steps, 1.9%), on maps the size of a fight on the road (16×16).
- **Health** is 6% lower on average and moved by 12%. Down the most: Basilisk (3,040 to 2,010), Demon (3,890 to 2,600), Lich (6,550 to 4,610) and
  wolves, which fight better in numbers than their stats say. Up: Warlord (1,910 to 2,810), Orc Warchief (2,100 to 2,680) and Manticore
  (5,880 to 7,220). Attacks are as they were. Five reached their Health limits and their Armor moved instead; the owner
  kept it, so it's their design now (`docs/plans/enemy-armor.md`, For a Look).
- **The Ancient Dragon** was set by hand: the fit took it to 22,860 Health, where a level-25 party scores 18% in a Subjugation. At 14,520, what it had, 37%;
  it has 13,690 (`power` 1.11).
- **Quest types:** 9,353 battles as each type and 4,860 posted quests, every enemy with 8 or more in each type it's posted in. By hand on top: Defense ×1.03.
- **The party grows in steps.** A passive slot opens at levels 5, 10, 15 and 20, and straight lines between levels 8, 12, 16 and 20 made level 10 come out 9
  points easy and level 18 8 points hard. `skillGroupCorrection` has its points at the steps now (`LEVELS` in `ridge.ts`).
- **Health wasn't fitted again after that:** it moved enemies by another 6% and put 11 against their limits, for no better scores. The quest numbers
  are fitted to the enemies as they are.
- **Pay, renown and pace** are the same, within 2% at every rank. Loot comes to 67% of a quest's gold (from 64%).

The expected party against quests at its level's typical skulls, all of them quests no fit has seen (2,200 battles; before: 880, with this pass's
changes to the rules but the old numbers):

| Level | Before | Score | Target | Wins | Rounds (mean, p90) |
|---|---|---|---|---|---|
| 1 | 76% | 76% | 80% | 73% | 12.5, 18 |
| 3 | 69% | 73% | 75% | 72% | 14.0, 19 |
| 5 | 66% | 66% | 70% | 56% | 16.0, 24 |
| 8 | 68% | 64% | 64% | 68% | 20.7, 29 |
| 10 | 67% | 61% | 60% | 57% | 21.1, 32 |
| 13 | 50% | 57% | 54% | 66% | 24.5, 36 |
| 15 | 47% | 59% | 50% | 72% | 22.5, 33 |
| 18 | 48% | 47% | 44% | 53% | 21.7, 29 |
| 20 | 42% | 41% | 40% | 45% | 21.7, 31 |
| 23 | 45% | 46% | 40% | 51% | 23.9, 34 |
| 25 | 50% | 41% | 40% | 41% | 23.3, 34 |

| Quest type | Before | Score | Target | Rounds | Enemies |
|---|---|---|---|---|---|
| Subjugation | 55% | 58% | 56% | 18.6 | 9.1 |
| Collect Resources | 70% | 64% | 63% | 18.7 | 6.8 |
| Explore | 66% | 69% | 71% | 14.7 | 5.6 |
| Assault | 48% | 50% | 47% | 22.6 | 10.1 |
| Defense | 55% | 50% | 48% | 26.5 | 13.1 |

The scores are 3.0 points off their targets on average, from 4.7 (about 1.4 of it would be luck alone). Known gaps:

- **Level 15** runs 9 points easy.
- **Golem Guardians** (61% where 51% is wanted), **Trolls** (65% for 53%), a **Vampire's Court** (65% for 55%) and a **Worg Pack** (72% for 63%) run easy,
  **Wild Boars** (62% for 72%) hard, on 20 to 68 battles each.
- **A Defense is the hardest to predict:** a quest's score typically lands 18 points from the model, next to 6 to 12 in the other types.
- **An Imp hardly ever uses its Sting:** it keeps its distance and shoots. Making it hit harder or cost 1 AP changed nothing.

For the next pass:

- **One battle each of twice the quests** (`--count 12 --seeds 1`) tells enemies apart better than two of each. `typefit` takes luck off those by a fixed
  amount (`LUCK`).
- **Lone enemies and captains** come up short that way: fight the plan's list (`PART=plan`) in the second round, with `--workers 1` and four jobs at once.
- **Give every report a name of its own:** an unfinished run leaves an older report of the same name in place.

## The calibration before that: longer quests

Quests were made longer: maps of 32×32 for everything but an Assault (30×10) and a Defense (25×25), a second move for 2 AP (Dash) for every
unit, more enemies in a Subjugation (×1.35), and a Defense in 4 waves. Target fight lengths are gone. Only how dangerous each enemy is in
each quest type was fitted again (`threat`, `questTypes.threatScale`, `numbersExponent`): enemies' stats and `power` are as they were.

- **Battles:** about 2,600 as each quest type and 4,400 of the check's earlier rounds, with `KEEP_LEVELS=1 KEEP_SHORT=1 MIN_BATTLES=8` (numbers
  too short of battles moved with their type's average). In the open the party scored 70% where the model says 64%.
- **Every quest type's enemies count for less** than on the small maps (Subjugation ×0.59 from ×0.71, Collect ×0.62 from ×0.87, Treasure Hunts ×0.45
  from ×0.7): a party with more room meets fewer of them at once.
- **A Defense goes by numbers too now** (`numbersExponent` 0.99, its average ×2.23): one to three strong raiders who all come at once are far
  harder than the model thought (parties score 19%), a dozen in 4 waves easier (68%). The typical miss fell from 37 points to 12.
- **By hand:** Subjugation's enemies up to level 4 count 8% more, and the correction at level 1 is 0.96 (from 1): parties of three had a harder time of the
  big patrols than was expected.
- **The simulated party** Dashes toward its goal, and looks for patrols where it hasn't been (`search` in `questsim.ts`): without that, 6% of
  low-level Subjugations never ended.
- **A rank's usual quest** (rivals' promotion trials) is the mix nearest the middle of its skulls now; A rank's had come out half a skull easy, and
  rivals were promoted three levels too soon.

The expected party against quests at its level's typical skulls, all of them quests no fit has seen (2,200 battles; the last two
settings by hand came after it, and a check of levels 1 to 5 with them gave 73%, 78%, 68%, 66% and 67%):

| Level | Before | Score | Target | Wins | Rounds (before) | Rounds | p90 |
|---|---|---|---|---|---|---|---|
| 1 | 78% | 67% | 80% | 49% | 10.5 | 14.5 | 20 |
| 3 | 73% | 68% | 75% | 66% | 11.9 | 15.0 | 21 |
| 5 | 67% | 66% | 70% | 47% | 12.0 | 16.1 | 23 |
| 8 | 58% | 67% | 64% | 64% | 16.5 | 19.5 | 29 |
| 10 | 66% | 64% | 60% | 57% | 16.7 | 20.7 | 31 |
| 13 | 51% | 52% | 54% | 55% | 19.6 | 23.2 | 33 |
| 15 | 49% | 49% | 50% | 55% | 18.9 | 22.8 | 34 |
| 18 | 39% | 43% | 44% | 50% | 19.5 | 23.1 | 33 |
| 20 | 37% | 41% | 40% | 44% | 18.9 | 23.9 | 33 |
| 23 | 39% | 46% | 40% | 46% | 19.0 | 23.4 | 32 |
| 25 | 38% | 43% | 40% | 44% | 19.3 | 23.9 | 34 |

| Quest type | Rounds (before) | Rounds | Score | Target | Enemies |
|---|---|---|---|---|---|
| Subjugation | 15.0 | 19.5 | 52% | 56% | 9.6 |
| Collect Resources | 13.2 | 19.3 | 65% | 65% | 6.2 |
| Explore | 13.5 | 13.2 | 69% | 71% | 5.7 |
| Assault | 25.1 | 23.3 | 48% | 47% | 10.1 |
| Defense | 16.3 | 26.3 | 50% | 47% | 13.4 |

Known gaps:

- **Explore wasn't longer** at first: a Dash makes up for the bigger map. Since then an area has to be mapped with Map Area (2 AP), not just
  seen. Its numbers were fitted again on 967 battles (average ×0.74), and on 400 new quests it takes **16.4 rounds** (p90 25) and scores 67% where 70% is wanted.
- **Enemies pay with mana since** (`docs/plans/enemy-skills.md`), in place of numbers of uses: the same 880 quests score the same (+0.1 points, give or take
  0.1), and so do the healers' own groups, so nothing was fitted again.
- **Rival A-rank parties** are about a level weaker than before all this (15.5 on average over 24 two-year runs, from 16.6).
- **Levels 1, 3 and 4** run 6 or 7 points hard.
- **Trolls** (67% where 51% is wanted) and **Death Knights** (57% for 46%) run easy, a **Haunting** (52% for 76%), **Wyverns** (40% for 51%) and a **Skeleton
  Patrol** (64% for 75%) hard, on 29 to 58 battles each.

## Two calibrations back

After the review of every enemy skill (`docs/plans/enemy-skills.md`): heals and shields that run out, support for 1 AP, weaker low-level poison
and harder-hitting high-level skills, with Smite down to ignoring half of Armor and Explore posted at D and C rank only.

- **Duels:** every enemy measured again one on one, and each type's `power` moved by what its new skills changed (its duel before the review
  against its duel after), so what its group battles had taught before wasn't thrown away. The most: Wight +35%, Vampire +28%, Stone Golem +25%; Giant Rat and
  Spider Broodmother -17%. The Cleric's skills are worth only
  about 4% less one on one from level 8 to 16 with Smite halved, and the same otherwise.
- **Health** follows, 6% lower on average: the strongest lost the most, as their skills hit much harder (Death Knight 4,570 to 2,220, Wight
  1,980 to 1,060, Demon 5,750 to 3,890), and the Basilisk gained the most (1,880 to 3,040). Every one is in its range and has the Armor it was designed with. The four that didn't before were settled by their attacks or their skills.
- **Battles:** 4,234 group battles in two rounds, then 8,200 as each quest type, two earlier rounds of the check below among them (fitted
  with `MIN_BATTLES=8`). After a third round, by hand: a Lich's `threat` up 15% and a Stone Golem's 13%, and the correction by level down 1 to 3%. The Basilisk's attacks are its own now, like the Stone Golem's: parties outwalk it, so a pass would make it hit ever harder to shorten its fights.
- **A lone Werewolf** is a level-3 Subjugation (its `threat` there set by hand: 1.1, from 0.66). The fit took it for a level-1 quest, and level-1 parties scored 18 to 25%.
- **Win curve** a 0.473, b 3.137. **Pay** and pace: the same, within 2% at every rank.

The expected party against quests at its level's typical skulls, of the types the board posts, all of them quests no fit has seen (2,200
battles, as below):

| Level | Before | Score | Target | Wins | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|---|---|
| 1 | 76% | 78% | 80% | 76% | 10.5, 15 | 0% |
| 3 | 77% | 73% | 75% | 72% | 11.9, 17 | 2% |
| 5 | 68% | 67% | 70% | 64% | 12.0, 17 | 3% |
| 8 | 62% | 58% | 64% | 64% | 16.5, 26 | 25% |
| 10 | 60% | 66% | 60% | 70% | 16.7, 25 | 25% |
| 13 | 53% | 51% | 54% | 62% | 19.6, 31 | 39% |
| 15 | 56% | 49% | 50% | 61% | 18.9, 29 | 34% |
| 18 | 38% | 39% | 44% | 44% | 19.5, 30 | 42% |
| 20 | 37% | 37% | 40% | 43% | 18.9, 30 | 32% |
| 23 | 40% | 39% | 40% | 34% | 19.0, 30 | 35% |
| 25 | 43% | 38% | 40% | 35% | 19.3, 33 | 37% |

The scores are 3.1 points off their targets on average, and run 2 points low over all. By quest type: Explore 68% (71% wanted), Collect 64%
(64%), Subjugation 55% (57%), Defense 47% (48%), Assault 42% (47%). Known gaps:

- **Fights still run long** from level 8 up, a quarter to two fifths of them past 20 rounds.
- **Assaults** run hard from level 11 up (38% where 45% is wanted).
- **Fire Drakes** (45% where 53% is wanted), **Pit Fiends** (32% for 41%) and a **Worg Pack** (53% for 62%) run hard, the **Vampire's Court** easy
  (61% for 51%), on 26 to 88 battles each. An Incursion (37% for 45%) and a Wolf Pack (59% for 68%) run a little hard too.

## Three calibrations back

A full pass after the move to 3 AP, off hands, the weapon trees and the armor changes (Cloth; Armor and Resist 20 + 2 a level, no longer
trained; Mana 200 + 20 a level), with every enemy's Armor and Resist chosen anew (`docs/plans/enemy-armor.md`). Before it, the expected
party scored 16 points off its targets on average: 12 too low at level 1, 33 too high at level 20.

- **Skills:** the Guardian gains most one on one (+50% from level 12 up: Parry halves the only blow a lone enemy strikes), the Cleric a
  quarter to a third from level 16; the Caster loses 8 to 18% from level 12. In groups the same model holds with corrections of -10% to +12% by level.
- **What holds an enemy's strength** is now the party level it's a typical quest for (`quest` in `design.json`), no longer how many Renegades
  it's worth: parties gain more from levels than they did, which would have left high-level monsters behind. `worth` and the level shown on a
  monster are worked out from its stats at the end.
- **Health** takes up the slack: a quarter to a third less where Armor went up the most (Skeleton, Gargoyle, Giant Crab, Wyvern), and more
  for the strongest, as parties grow faster (Young Dragon 7,250 to 10,530, Death Knight 2,860 to 4,570). 24 types hit a little less hard,
  for longer fights (the most: Feral Dog and Harpy by a fifth). Four came out with Health that didn't suit them, and their Armor moved instead (Assassin, Spider Broodmother, Orc
  Warchief, Cave Bear). The two great dragons lost 10 to 20% of their attacks, tuned by hand with `probe`.
- **Battles:** two rounds of duels, 6,375 group battles in three rounds (power moved by 2.5% on average in the third), 12,900 as each quest
  type, until every enemy had 16 or more in each. How far a quest's score typically lands from the prediction, for quests left out of the
  fit, every battle alike: 8.7 points in a Subjugation, 11 in a Collect or an Explore, 10 in a Defense, 9.5 in a Treasure Hunt, 13.4 in an
  Assault.
- **Area skills:** Cleave catches 1.4 enemies a use and Blitz 2.0, Scatter 2.8 and Whirlwind 3. Counted at 2.5, the party is worth 2 to 4% more
  from level 12 up than it shows, which a player who places people well should have over the scores below (3 to 4 points).
- **Win curve** a 0.762, b 2.966. **Pay** and pace: the same, within 3% at every rank.

The expected party against quests at its level's typical skulls, of the types the board posts, all of them quests no fit has seen (2,200
battles, 200 a level, each on a map of its own; rounds include the walk to the enemy):

| Level | Before | Score | Target | Wins | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|---|---|
| 1 | 68% | 76% | 80% | 72% | 11.7, 17 | 3% |
| 3 | 69% | 77% | 75% | 78% | 12.1, 17 | 3% |
| 5 | 67% | 68% | 70% | 63% | 12.1, 18 | 5% |
| 8 | 74% | 62% | 64% | 67% | 16.3, 27 | 24% |
| 10 | 76% | 60% | 60% | 66% | 16.5, 24 | 22% |
| 13 | 72% | 53% | 54% | 58% | 19.1, 28 | 45% |
| 15 | 68% | 56% | 50% | 59% | 18.0, 29 | 32% |
| 18 | 66% | 38% | 44% | 41% | 20.0, 31 | 40% |
| 20 | 73% | 37% | 40% | 36% | 19.7, 32 | 38% |
| 23 | 64% | 40% | 40% | 38% | 19.2, 31 | 41% |
| 25 | 56% | 43% | 40% | 43% | 20.2, 32 | 44% |

The scores are 2.6 points off their targets on average (about 1.4 of it would be luck alone). Known gaps:

- **Explore still runs easy** from level 11 up (63% where 47% is wanted), and a Collect a little hard there (37% for 46%).
- **Fights still run long** from level 13 up, a third to nearly half of them past 20 rounds.
- **Smite ignores Armor,** so it is the best answer to everything armored: the Cleric's alone is a fifth to a quarter of the party's damage
  from level 8 up. The party these numbers are for has no Mace.
- **Never worth using:** a Zombie's Grab and a Giant Crab's Crushing Grip (a weaker hit that slows someone who is standing still), and a
  Mountain Lion's Pounce.
- **Golem Guardians** (38% where 49% is wanted) and Fire Drakes (45% for 54%) run hard, the Dragon's Lair easy (50% for 41%).

## Four calibrations back

A full pass after Spacing (walls, rocks and buildings count too), Circling, Collisions and all-round Overwatch, with enemies
that use all their skills, a simulated party that knows when to leave, and quest difficulty by the unit.

- **Skills:** the caster gains most (+17% at level 12, +15% at 20 and 25): with its movement AP to spare it casts Ignite or
  Freeze before its main spell. The others moved by a few percent.
- **Enemies:** power moved by 10% on average one on one, 1.6% in the second round, and by 2% in the third round of group
  battles. Those whose skills now count for more lost stats: the Spider Broodmother 28% of its Health and attacks, the Werewolf
  23%, the Renegade 21% of its Health (its fights ran long). The Stone Golem hits 31% harder, the Hydra, Basilisk,
  Orc Warchief and Ogre gained about 10% in both.
- **Quest difficulty by the unit** (four rounds of battles as each quest type, with the posted ones about 15,000 battles of over
  5,600 quests; the fourth for the units that were short, mostly bosses and lone monsters: every unit has its 8 or more). How far a quest's score typically lands from the prediction, for quests left out of the fit, with each quest
  type's average alone and with each unit's own number:

  | | Subjugation | Collect | Explore | Assault | Defense | Treasure | Bounty |
  |---|---|---|---|---|---|---|---|
  | Average alone | 7.5 | 14.1 | 13.4 | 17.7 | 14.9 | 13.1 | 3.0 |
  | Each unit's own | 7.2 | 10.7 | 9.8 | 12.7 | 11.0 | 9.4 | 3.0 |

  Averages alone (tried first) left whole groups 20 to 40 points off wherever a quest type suits them: a Lich's Domain or
  Golem Guardians in a Defense, a Demonic Incursion in an Assault. An Assault also needed numbers to count for less: a
  multiplier alone missed by 25 points.
- **Explore, Treasure and Bounty Hunts** were off the most: the party now leaves an Explore when it's done, and a Bounty Hunt's
  whole band is ordinary enemies.
- **Win curve** a 0.655, b 3.255.
- **Pay:** the same group's skulls moved by 0.1 on average (0.2 either way), so nothing had to follow: quests of a rank pay
  within 3% of what they did, and a party keeps its pace.

The expected party against quests at its level's typical skulls, of the types the board posts, all of them quests no fit has
seen (704 battles of 352 quests, each on a map of its own; rounds include the walk to the enemy):

| Level | Score | Target | Wins | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|---|
| 1 | 72% | 80% | 66% | 12.3, 17 | 3% |
| 3 | 78% | 75% | 75% | 12.8, 19 | 6% |
| 5 | 69% | 70% | 50% | 14.5, 22 | 16% |
| 8 | 67% | 64% | 69% | 17.8, 25 | 28% |
| 10 | 65% | 60% | 72% | 17.7, 25 | 28% |
| 13 | 55% | 54% | 62% | 21.5, 41 | 42% |
| 15 | 55% | 50% | 50% | 17.8, 28 | 36% |
| 18 | 47% | 44% | 56% | 19.9, 28 | 36% |
| 20 | 43% | 40% | 42% | 17.4, 28 | 23% |
| 23 | 50% | 40% | 56% | 18.8, 28 | 36% |
| 25 | 40% | 40% | 38% | 22.3, 32 | 58% |

The scores are 3.8 points off their targets on average (about 2.8 of it would be luck alone), and 3.2 in a check just before the last 34 numbers were filled in
(7.0 before this pass). By quest type they land within 3 points of what was expected, except Explore (an Assault and a
Defense were 7 and 8 too hard with one number for each quest type). A win is every enemy gone; leaving with a
Collect or an Explore done isn't one. The Hunter's Guild's hunts, 144 battles each: Bounty Hunts 59% where 55% is wanted, Treasure Hunts 49% where 50% is. Known gaps:

- **Explore runs easy,** 7 points on average and about 20 from level 11 up: the party leaves once it has seen enough, so how
  strong the enemies are hardly shows in its score, and no number for them puts that right.
- **Single quests still land about 10 points off** either way (15 with one number for each quest type).
- **Level 1 runs a little hard:** 72% to 79% in the last three checks, for 80%. Even a quest paid in full costs its party
  about half its Health, and its quests can't be made weaker.
- **Fights run long** from level 10 up: a third to a half of them past 20 rounds.
- **Fliers still get away,** and S rank still has few kinds of group.
- **Overwatch, zones and teleports:** the simulated party hardly uses them, so how strong they are in a player's hands isn't
  measured.

## Five calibrations back

A full pass after Injury (units slow down as they lose HP) and with the simulated party playing together (`tactics.ts`),
under the current rules: fights of 10 to 18 rounds, and enemies' own threat in an Assault and a Defense.

- **The smarter party** scores 8 to 10 points more against enemies that heal or shield themselves, and with the upper hand
  catches most lone enemies it used to lose. With Injury on top, a lone beast or human in a Subjugation paid half its
  reward on average, up from an eighth. Since an escape counts as half a kill, it always pays at least 63%.
- **Enemies:** beasts and many weaker types have more Health and weaker attacks, for longer fights. A Stone Golem kept its
  strength: slowed, it never catches an archer one on one, so its duels say nothing (`factors` now leaves such types be).
  The Ancient Dragon lost 15% of its Health and attacks: at 13.5 skulls it was a quest for level 32, now it's 12, the
  hardest there is.
- **Quest types:** enemies' own threat cuts the typical miss in score from 21 points to 12 in an Assault and from 12 to 9
  in a Defense. In a Collect the party gathers together, and strong groups count for more: only the items pay, so a lost
  fight costs far more there (level 18 and up scored about 20-25%, now 45% where 41% is wanted). Subjugation was
  refitted when escapes came to count as half a kill and full pay moved to 80%: 57% on average, where 56% is wanted.
- **Win curve** a 0.676, b 3.265.
- **Pay:** a quest of a rank pays about what it did, so parties keep the same pace (C at level 6, B at 10.3, A at 15.3);
  a given group pays 5 to 20% less than before the target scores changed, as quests send stronger ones.

The expected party against quests at its level's typical skulls, of the types the board posts, in battles no fit has used
(792, each on a map of its own; rounds include the walk to the enemy, which plain fights don't have):

| Level | Score | Target | Wins | Rounds (mean, p90) | Over 25 rounds |
|---|---|---|---|---|---|
| 1 | 70% | 80% | 85% | 13.8, 20 | 4% |
| 3 | 78% | 75% | 96% | 12.7, 18 | 0% |
| 5 | 66% | 70% | 76% | 14.3, 20 | 1% |
| 8 | 61% | 64% | 74% | 18.0, 27 | 12% |
| 10 | 62% | 60% | 72% | 18.2, 28 | 15% |
| 13 | 47% | 54% | 47% | 18.9, 28 | 19% |
| 15 | 51% | 50% | 60% | 17.8, 28 | 12% |
| 18 | 47% | 44% | 58% | 19.5, 31 | 19% |
| 20 | 34% | 40% | 33% | 20.4, 31 | 19% |
| 23 | 50% | 40% | 60% | 19.2, 29 | 18% |
| 25 | 46% | 40% | 51% | 19.6, 30 | 18% |

The scores are 5.1 points off their targets on average. Known gaps:

- **Fliers still get away:** Griffons and Wyverns pass over whoever is in their way, so they can't be shut in.
- **A few groups are off for a quest type:** at high levels a Pit Fiend is too easy in an Assault, and a Lich's Domain
  still somewhat too hard in a Subjugation.
- **S rank has few kinds of group:** over half of its quests are a Lich's Domain or a Giant War Band.

## Before the target scores of 80% to 40%

The reference builds rank their skills as a player would (a skill listed again in a build is its next rank; Body
gets the points left), so they hold 3-8 skill ranks by level 25 and 4-8 fewer Body points. Their one-on-one skill
factors were measured again (`bestiary-battles PART=factors`): the Archer and Bruiser gain the most (up to 0.3), the
Guardian and Caster barely move. In group battles the ranked party then did better than its duel factors say from
level 13 up, so the model multiplies them by `strength.skillGroupCorrection` (none at level 3, +7% at 25), fitted to
two rounds of the expected party against its level's typical quests (the first uncorrected, the second over-corrected
at +13%; each round's battles give the correction it called for). Enemies, the win curve and the skull scale are
unchanged; groups lost under a tenth of a skull on average (the strongest up to 0.4, Lich's Domain now topping out
at 12.8). The expected party against quests at its level's
typical skulls (1,584 battles):

| Level | Score | Target | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|
| 1 | 95% | 99% | 4.3, 6 | 0% |
| 3 | 76% | 84% | 7.3, 12 | 0% |
| 5 | 70% | 70% | 9.6, 14 | 0.7% |
| 8 | 73% | 64% | 10.9, 14 | 0.7% |
| 10 | 57% | 60% | 13.6, 21 | 10.4% |
| 13 | 60% | 57% | 14.2, 23 | 18.1% |
| 15 | 52% | 55% | 14.3, 23 | 13.2% |
| 18 | 52% | 52% | 13.0, 18 | 3.5% |
| 20 | 47% | 50% | 15.7, 20 | 8.3% |
| 23 | 54% | 50% | 15.5, 24 | 13.9% |
| 25 | 49% | 50% | 18.8, 27 | 35.4% |

From level 3 up the scores are 3.4 points off their targets on average (5.3 before). Past level 20 only a few kinds
of group are left, so each run's twelve quests a level swing a level's score by up to 10 points (and its fight
lengths: level 25 averaged 16 to 19 rounds across the three runs).

## Before the ranked reference builds

After the enemy rework: every ability built, human foes on their own skills (casters on four skills and adventurer
stats, the others' stats scaled to their level), power measured one on one (`factors`, three passes), then two rounds
of group corrections and fight-length shifts (`groupfit`; the second at half steps), the win curve refitted to the
battles' scores each round (now a 1.028, b 1.965; the old curve said 48% at even power where the battles gave 76%),
and S rank capped at the strongest group (13 skulls). The expected party against quests at its level's typical skulls
(1,584 battles):

| Level | Score | Target | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|
| 1 | 95% | 99% | 4.2, 5 | 0% |
| 3 | 76% | 84% | 7.1, 10 | 0% |
| 5 | 73% | 70% | 8.9, 13 | 0% |
| 8 | 76% | 64% | 10.2, 14 | 0.7% |
| 10 | 64% | 60% | 12.5, 18 | 5.6% |
| 13 | 72% | 57% | 14.2, 20 | 5.6% |
| 15 | 55% | 55% | 14.8, 20 | 8.3% |
| 18 | 52% | 52% | 15.2, 20 | 8.3% |
| 20 | 45% | 50% | 16.6, 21 | 11.8% |
| 23 | 51% | 50% | 17.1, 24 | 20.1% |
| 25 | 55% | 50% | 17.3, 23 | 20.8% |

Levels 8 and 13 run high: the party's 4th and 5th members have just joined. Levels 1 and 3 run a little low: even a
clean win costs Health. Before these corrections the same check gave 78-86% from level 5 up, and fights at level 25
averaged 25 rounds (62% over 20). Twelve quests a level leave a few points of noise per level.

## Calibration before the enemy rework

After the skull scale rework (S rank past ten), narrower enemy ranges and six new types (Hobgoblin, Dire Wolf,
Death Knight, Banshee, Fire Drake, Pit Fiend), proportional Defense, capped attack growth, the party's 4th and 5th
members a level earlier and enemy gear no longer counting for stats; seventeen simulation iterations. Then v0.3
Phase 5: Sellsword and Renegade removed (Bandit now 3-11, the Ogre added at 11-15) and armor penetration fixed by
level and size instead of fitted (`penetration` in `enemies.json`: 0% at level 1 to 40% at 25 for a full-threat
type, less for small ones); five more iterations, every type's power factor within 0.98-1.01. The expected party against quests at its level's typical skulls (4,992
battles):

| Level | Score | Target | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|
| 1 | 96% | 99% | 5.0, 6 | 0% |
| 3 | 83% | 84% | 7.0, 9 | 0% |
| 5 | 77% | 70% | 8.1, 10 | 0.3% |
| 7 | 72% | 66% | 8.7, 12 | 0.3% |
| 8 | 79% | 64% | 8.2, 10 | 0% |
| 10 | 62% | 60% | 10.1, 13 | 0% |
| 12 | 55% | 58% | 11.9, 17 | 0.8% |
| 13 | 58% | 57% | 12.0, 16 | 2.1% |
| 15 | 60% | 55% | 12.5, 18 | 2.6% |
| 18 | 51% | 52% | 12.7, 17 | 2.3% |
| 20 | 49% | 50% | 13.3, 18 | 2.6% |
| 23 | 53% | 50% | 14.4, 20 | 6.0% |
| 25 | 56% | 50% | 14.4, 19 | 8.1% |

Level 8 runs high: its typical quest has level 7's skulls, with the 4th member a level in. Anchors: half a skull,
eight random level-1 trios: 89-94% (all wins); one skull: 84-91%; ten skulls, five level-20 Adventurers: 56%.
Typical skulls: 0.7 at level 1, 2.5 at 5, 5 at 10, 7.5 at 15, 10 at 20, 11.6 at 25; S rank posts up to 14. Pace:
XP pool 50 x skulls + 140; levels 6.1 / 10.9 / 15.5 / 20.3 at the end of D, C, B and A; renown C 65, B 525, A 2625,
S 7885 (a four-member party reaches C at level 6.9, B at 11.4, A at 16.3, after 7, 17 and 33 quests). Win curve:
a 0.121, b 2.366. Rival parties over a year (`rivals`): D 6 -> 7-8, C 10 -> 9-10, B 3 -> 3-4, A 1 -> 1. Trolls' Regenerate heals about
1.2% of their Health a round (about a tenth of the party's damage on a group of four); their fights average 11 rounds (1.8% over 20).
