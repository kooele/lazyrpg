# Balance tools

Headless AI-vs-AI battles for tuning enemies against the strength model (`src/game/power.ts`). Nothing here ships
with the game. Reports go to `tools/balance/out/` (gitignored).

## The rules of a balance pass

- **What it tunes:** enemies (their `power`, Health and attacks) and how dangerous quests are rated. Never adventurers'
  skills, gear or talents, an enemy's `worth`, or the targets below.
- **The expected party** has the members a party of its rank is expected to have (`simulation.rankPartySize` in
  `guild.json`): 3 at D rank's levels (1–5), 4 at C (6–10), 5 at B and above (11 on).
- **Target scores** on a level's typical quest (`strength.typicalScores` in `guild.json`): 80% at level 1, 70% at 5,
  60% at 10, 50% at 15, 40% from 20 up, straight lines between.
- **Fight length:** 10 rounds at level 1 rising to 18 at level 20 (and on). An enemy type is corrected only when its
  fights run more than 25% under or 33% over that, and only back to that limit (`groupfit`).
- **Quest types** have one number each, hunts included: how dangerous their enemies are (`questTypes.threatScale`), or in an
  Assault how much their numbers count (`questTypes.numbersExponent`), as the defenders are taken a post at a time.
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
2. Every enemy's `power` one on one, stats rescaled to its worth (`factors`), twice.
3. Rounds of plain group battles and `groupfit`, until power moves by less than about 5% and fight lengths are in range.
4. Battles as each of the seven quest types and `typefit`, twice (the numbers move the levels groups are fought at).
5. The check: `--plan levels` with seeds no fit has used (`--seedStart 100`), and `checkranks.py`.
6. Rewards: `strength.skulls` moved along if the same group's skulls moved (`campaign` for the pace), each rank's skulls
   still reaching the strongest group (`questmix`), and the tests.

## The model

- A fighter's **value** is `sqrt(Health × damage per turn)`, the damage being its best attack stat cut by the other
  side's Defense after penetration (Defense counts once), times its **factor**: a reference build's skill factor at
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
  shard it with `TYPES=` and `NAME=`), then `PART=apply` writes the factors into `enemies.json` and rescales stats so
  each type keeps its designed strength (humans: duel level = level; monsters: their `worth`). Run both twice.
- `skilluse` (`SHARD=0 SHARDS=4 MIXES=1`, one process a shard, then `PART=report`) counts each enemy skill's chances and uses.
- `groupfit` (`REPORTS=g1,g2 PART=fit`, then `PART=apply`) fits the model to plain battles (`--plan groups --count 2
  --levelOffset -3,0,3`), all at once: the win curve, the expected party's correction by level, and each type's `power` as
  it fights in groups (area attacks and swarms play differently there than one on one). It also moves value from Health
  to attacks for types whose fights run too long, the other way for those too short (worth and skulls stay the same).
  After changing enemies, `remeta` brings old reports' model columns up to date, so rounds can be pooled.
- `typefit` (`REPORTS=ty-assault,ty-defense,... PART=fit`, then `PART=apply`) fits what each quest type makes of its
  enemies to battles fought as that type (`--plan groups --qtype assault`, and posted quests: `--plan levels`): one number
  a type (`questTypes.threatScale`, an Assault's `numbersExponent`). It also says what a number for each enemy type on top
  would add, which is not used; then the expected party's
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

## Last calibration

A full pass after Spacing (walls, rocks and buildings count too), Circling, Collisions and all-round Overwatch, with enemies
that use all their skills, a simulated party that knows when to leave, and one number for each quest type.

- **Skills:** the caster gains most (+17% at level 12, +15% at 20 and 25): with its movement AP to spare it casts Ignite or
  Freeze before its main spell. The others moved by a few percent.
- **Enemies:** power moved by 10% on average one on one, 1.6% in the second round, and by 2% in the third round of group
  battles. Those whose skills now count for more lost stats: the Spider Broodmother 28% of its Health and attacks, the Werewolf
  23%, the Renegade 21% of its Health (its fights ran long). The Stone Golem hits 31% harder, the Hydra, Basilisk,
  Orc Warchief and Ogre gained about 10% in both.
- **Quest types:** scores typically land 9 points from the prediction in a Subjugation, 13 in a Collect, 11 in an Explore,
  15.5 in an Assault, 14 in a Defense, 13 in a Treasure Hunt and next to nothing in a Bounty Hunt. A multiplier for an Assault
  missed by 25, and by 17 with 52 enemies' own on top: what it needed was numbers counting for less.
- **Explore, Treasure and Bounty Hunts** were off the most: the party now leaves an Explore when it's done, and a Bounty Hunt's
  whole band is ordinary enemies.
- **Win curve** a 0.655, b 3.255.
- **Pay:** the same group's skulls moved by 0.01 on average (0.2 either way), so nothing had to follow: quests of a rank pay
  within 3% of what they did, and a party keeps its pace.

The expected party against quests at its level's typical skulls, of the types the board posts, in battles no fit has used
(792, each on a map of its own; rounds include the walk to the enemy):

| Level | Score | Target | Wins | Rounds (mean, p90) | Over 20 rounds |
|---|---|---|---|---|---|
| 1 | 72% | 80% | 61% | 11.7, 17 | 1% |
| 3 | 79% | 75% | 67% | 12.5, 18 | 0% |
| 5 | 71% | 70% | 64% | 13.3, 20 | 8% |
| 8 | 69% | 64% | 65% | 15.8, 22 | 14% |
| 10 | 58% | 60% | 60% | 17.9, 31 | 24% |
| 13 | 54% | 54% | 50% | 18.1, 32 | 31% |
| 15 | 46% | 50% | 47% | 16.2, 22 | 14% |
| 18 | 40% | 44% | 39% | 18.7, 29 | 32% |
| 20 | 35% | 40% | 31% | 21.0, 34 | 47% |
| 23 | 45% | 40% | 46% | 19.5, 27 | 40% |
| 25 | 36% | 40% | 38% | 18.8, 29 | 38% |

The scores are 3.8 points off their targets on average (5.1 after the last pass, 7.0 just before this one). A win is every enemy
gone; leaving with a Collect or an Explore done isn't one. The Hunter's Guild's hunts, 144 fresh battles each: Bounty Hunts 58%
where 55% is wanted, Treasure Hunts 57% where 50% is. Known gaps:

- **Assault and Defense as posted run hard:** 42% where 49% was expected, and 38% where 46% was.
- **Level 1 runs hard** (72% for 80%), as before.
- **Fliers still get away,** and S rank still has few kinds of group.
- **Overwatch, zones and teleports:** the simulated party hardly uses them, so how strong they are in a player's hands isn't
  measured.

## The calibration before that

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
