# Adventurer Traits (Design)

Status: built (46 traits: 23 battle, 23 non-battle), with the decisions below. Before this the game had one trait,
**Protagonist** (`src/data/traits.ts`), which only the main character has. This plan adds traits that are rolled when
an adventurer is created. They make two adventurers with the same talents and build feel and play differently.

## Goals

- **Personality, not power.** Most traits are double-edged: they make a member better at one thing and worse at
  another, or good in some situations and bad in others. Only about a quarter of rolls are purely good.
- **Decisions on both layers.** About half the traits work on the Strategic Layer (food, lodging, drinks, the
  schedule, relationship, travel). The rest work on the Tactical Layer. Some traits link the two (Glory Hound: kills
  raise Morale).
- **Built on systems the game already has.** Every trait changes a number or rule that already exists: Morale
  sources, lodging and food quality, injuries, XP, Resist, enemy tags (Evil), statuses (Chilled, Burn), engagement,
  vision, blessings, odd jobs, the Marketplace stall and regional travel.
- **Visible when hiring.** Traits show in the Guild Hall and the Slave Market, so who to hire is a real choice.
  Traits change prices, so an adventurer with a flaw can be a bargain.

## The Traits

Type: **+** purely good, **−** purely bad, **±** both. Rarity sets how often a trait is rolled (weights below). The
descriptions are the game's tooltips; `src/data/traits.ts` holds the numbers.

Traits are who an adventurer is: temperament, upbringing, habits and old grudges, each with an effect that follows
from it. They come in two categories: **battle** traits change how an adventurer fights and grows, **non-battle**
traits everything else. There are 23 of each, and a rolled adventurer's first two traits are one of each (see
Rolling Traits). Some battle traits suit a build (tanks, physical damage, mages and healers, assassins and archers).
No trait repeats what a passive skill does (starting Stealthed, a bonus or a heal after a kill, mana regeneration,
less injury): those stay the skills' own. Battle traits are **minor** next to a passive: passives give about +20-25%
(Pack Tactics, Mana Burn, Stony Hide) or 4 Movement (Scout); a battle trait about ±5-10% to a stat or to damage, or
1-2 Movement or Vision.

### Battle Traits

#### Nerve

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Professional | + | Rare | Keeps their feelings out of the job: Morale's effect on their battle stats is halved. |
| Cowardly | + | Common | Always has one eye on the way out: moving away from enemies costs them 25% less Movement. |
| Hot-Headed | + | Common | Charges in without a second thought: moving toward enemies costs them 25% less Movement. |
| Slow to Anger | ± | Common | Takes a beating to get going: -5% P.Atk and M.Atk at the start of a battle, +5% each time an enemy attacks them, up to 3 times (+10%). |
| Loyal | + | Rare | Would follow the party leader anywhere: +5% P.Atk, M.Atk, Defense and Resist while fighting alongside them. |
| Loner | ± | Uncommon | Fights best on their own: +5% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Their relationship rises half as fast. |

#### Experience

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Quick Learner | + | Uncommon | Picks things up fast: gains 10% more XP. |
| Veteran | ± | Uncommon | Has seen it all before: +3% Defense and Resist in battle, and battle rounds cost them a third less Morale. Set in their ways, they gain 10% less XP. |

#### Foes

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Devout | + | Uncommon | Faith steadies their hand: +5% damage against Evil enemies (undead and demons), and +5 Morale when the party donates at a church. |
| Superstitious | ± | Common | Spooked by the dead: -5% damage against Evil enemies (undead and demons), but a church blessing gives them half again the bonus. |
| Northerner | ± | Uncommon | Grew up in the snow: they resist Chilled 20% more often, but Burn and Explosion deal 10% more damage to them. |
| Manslayer | + | Uncommon | Has fought men all their life: +10% damage against human foes (bandits, soldiers, rival adventurers), and 10% less damage taken from them. |
| Manhunter | + | Uncommon | Used to bring in bounties: after a won battle, each Manhunter has a 50% chance to catch a human enemy that escaped and take them prisoner, one a battle each. |

#### Tanks

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Hulking | ± | Common | Built like a barn door: +10% Health in battle, but -2 Movement. |
| Shieldmate | + | Uncommon | Years on a city wall taught them to hold a line: +5% Defense and Resist while an ally stands next to them. |

#### Physical Damage

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Brawny | ± | Common | Learned to fight in taverns, not schools: +5% P.Atk in battle, but -5% M.Atk. |
| Duelist | ± | Rare | Trained for single combat: while engaged, +10% damage to the foe they are engaged with and 10% less damage taken from it, but 10% more damage taken from everyone else. |

#### Mages and Healers

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Bookworm | ± | Common | Always had their nose in a book: +5% M.Atk in battle, but -5% P.Atk. |
| Hedge Witch | + | Uncommon | Learned village curses from an old woman in the woods: the statuses they put on enemies ignore 15% of their Resist, as penetration ignores Defense. |
| Mender | + | Uncommon | Grew up tending the sick at a temple: their heals restore 5% more HP. |

#### Assassins and Archers

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Nimble | + | Common | Quick on their feet: 30% less damage taken from opportunity attacks when they break away. |
| Predator | + | Uncommon | Grew up in the slums, where you pick off the straggler: +10% damage against enemies with none of their allies within 2 tiles. |
| Hunter | + | Uncommon | Grew up tracking game: +10% damage against wild animals, and +1 Vision in battle. |

### Non-Battle Traits

#### Mood and Upkeep

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Ascetic | ± | Uncommon | Raised in a monastery, poor food and the stables are all they expect: cheap food and lodging cost them no Morale, but better food and lodging give them none either. |
| Highborn | ± | Rare | Born to a noble house, they expect fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (each Highborn adds another 10%). |
| Glutton | ± | Common | Eats twice as much as anyone: their food costs double and they eat 2 supplies a night camped, but a good meal does them good: +3 Health each day they eat. |
| Heavy Drinker | ± | Common | Never says no to another round: drinks twice as much as anyone, so their share of a round costs double and gives them twice the Morale. |
| Restless | ± | Common | Can't sit still: a Day Off gives them only +5 Morale, but a day of Training, Odd Jobs or Marketplace duty gives +3. |
| Apathetic | ± | Common | Nothing much moves them, good or bad: every Morale change is 25% smaller. |
| Glory Hound | ± | Uncommon | Lives for the songs about them: +3 Morale for each enemy they kill in a battle. A battle where they kill no one costs them 5 Morale. |

#### Health

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Hardy | + | Uncommon | Tough as old boots: recovers Health 50% faster. |
| Frail | − | Common | Never had much of a constitution: loses 50% more Health to injuries after a battle. |

#### Social

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Friendly | + | Common | Makes friends wherever they go: their relationship with the party rises twice as fast. |
| Stubborn | ± | Common | Once their mind is made up, it stays made up: their relationship moves half as fast, up or down. |
| Materialistic | ± | Uncommon | Measures friendship in steel: relationship changes from gifts are doubled, and from everything else halved. |
| Grumbler | − | Common | Never happy, and makes sure everyone knows it: while their Morale is below 50, everyone who lodges where they do loses 1 Morale a night (the same inn quality, residence or stables in the city; the whole camp on the road). |
| Life of the Party | + | Uncommon | Knows every drinking song: when they share a round of drinks, everyone else in it gains 2 more Morale. |

#### On the Road

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Wanderlust | ± | Uncommon | Always wondering what's over the next hill: +2 Morale for each night on the road. After 3 nights in a row in the city, -2 Morale each night until they set out again. |
| Homesick | ± | Common | Misses their own bed: -2 Morale for each night on the road, but +1 for each night in the city. |
| Wayfinder | + | Uncommon | Has never lost a road yet: while they're in the lineup, the party travels 15% faster on the regional map (more than one Wayfinder adds nothing more). |
| Camp Cook | + | Uncommon | Can make a stew out of anything: on nights camped, supplies count as food one step better for everyone in the camp: more Morale from the same supplies (more than one Camp Cook adds nothing more). |
| Forager | + | Uncommon | Knows which berries won't kill you: on nights camped, they find food for two: the party eats 2 fewer supplies. |
| Watchful | + | Uncommon | Sleeps with one eye open: while they're travelling, slipping away from a group looking for a fight works 75% of the time instead of 50%. |
| Strong Back | + | Common | Hauled sacks at the docks for years: they carry twice as much of the travel pack as anyone else. |

#### Work

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Handy | + | Common | Can fix anything: Odd Jobs pay them twice as much. |
| Haggler | + | Uncommon | Grew up behind a market stall: on Marketplace duty, they sell 3 items a day instead of 2, for 10% more than they are worth. |

## Rolling Traits

- **Who rolls them:** every adventurer made by `randomAdventurer` (Guild Hall newcomers, rival party recruits, the
  Slave Market, prisoners). Enemies never have traits.
- **How many:** 1 trait (50%), 2 (40%) or 3 (10%). Every rolled adventurer has at least one.
- **Battle and non-battle:** the first trait is a battle or a non-battle trait alike (50/50), the second is of the
  other category, a third can be either. So an adventurer with two traits has one of each, and one with three has
  two of one and one of the other. Picked traits (the main character, custom recruits, Quick Battle) follow the same
  rule.
- **Which ones:** each trait has a weight: Common 6, Uncommon 3, Rare 1, drawn among the traits of the category
  being rolled.
- **Clashes:** some traits can't go together. If a roll clashes with a trait the adventurer already has, roll again.
  - Ascetic with Highborn, Glutton or Heavy Drinker
  - Hardy with Frail
  - Quick Learner with Veteran
  - Hulking with Nimble; Brawny with Bookworm; Hot-Headed with Cowardly or Slow to Anger
  - Devout with Superstitious
  - Loner with Loyal, Shieldmate, Life of the Party or Friendly
  - Friendly with Stubborn or Materialistic; Stubborn with Materialistic
  - Life of the Party with Grumbler or Apathetic
  - Wanderlust with Homesick
- **Level gate:** Veteran is only rolled for adventurers of level 8 or more.
- **Traits are permanent.** For now nothing adds or removes them after they're rolled.

## Price

Traits change what an adventurer costs, the same way talent does (`talentPriceFactor` in `src/game/contracts.ts`).
They multiply a contract candidate's demands and a slave's price:

- **+** traits ×1.1 each (Rare ones ×1.2)
- **±** traits ×1
- **−** traits ×0.9 each

Each trait has a `value` field, so one can be tuned on its own (Highborn may be worth more than ×1).

## Examples

How two adventurers with the same build can play differently:

- **A Hulking, Cowardly Glutton.** A big frontliner who is expensive to feed and runs when hurt. The extra Movement
  when below half HP becomes a way to get them back out of a fight.
- **A Nimble, Glory Hound Loner.** A flanker who wants to be off on their own picking off stragglers. Sitting on
  the bench makes them unhappy.
- **A Stubborn, Ascetic slave.** Cheap to keep and hard to debuff, but their Obedience is slow to move in either
  direction.
- **A Highborn Wayfinder.** Costs a high-end inn and fine food, but the party gets to quests faster and earns more
  renown from them.

## Building It

- **Data:** extend `TraitDef` in `src/data/traits.ts` with optional fields per effect (most traits use one or two),
  plus `type`, `rarity`, `value` and `clashes`. Add the ids to `TRAIT_IDS` in `src/data/types.ts`. Protagonist keeps
  its two multipliers and is never rolled.
- **Rolling:** a `rollTraits(level, rng)` next to `rollTalents`, called from `randomAdventurer` in
  `src/game/people.ts`.
- **Hooks by system:**
  - Morale and Health (`src/game/condition.ts`, End Day in `src/game/city.ts`): Ascetic, Highborn, Glutton, Heavy
    Drinker, Restless, Wanderlust, Gloomy, Hardy, Frail, Grumbler, Life of the Party. Gloomy and Hardy fit the
    existing `moraleGain` and `healthRecovery` multipliers.
  - Stats at the start of a battle (`makeUnit` and `combatPenalty`): Hulking, Nimble, Veteran, Stubborn's Resist,
    Brave, Superstitious's doubled blessing. Feed these into `partyFighters` (`src/game/power.ts`) too, so the
    strength model and rival parties see them.
  - Conditions during battle (`src/game/battle.ts`): Cowardly and Hot-Headed (movement cost by direction), Slow to
    Anger, Loner, Loyal, Shieldmate, Devout and Superstitious against Evil, Manslayer and Hunter against kinds of foe,
    Duelist, Predator, Hedge Witch, Mender, Nimble, Northerner; after the battle, Manhunter.
  - XP and relationship: Quick Learner, Veteran, Loyal, Stubborn, Loner.
  - Travel, schedule and Marketplace (`src/game/travel.ts`, `src/game/marketplace.ts`): Wayfinder, Camp Cook,
    Handy, Haggler.
- **Suggested order:** first the S and M traits (26 of the 32), which need no new rule that's checked during a
  fight. Then the 6 L traits.
- **UI:** trait chips with hover tooltips already exist in Manage Party. Add them to the Guild Hall, the Slave Market
  and the rival party view. Trait names are Title Case tags. Tooltips are sentences.
- **Guide:** one "Traits" entry in `src/game/glossary.ts` that lists each trait and what it does, with example
  values where a number helps. Protagonist keeps its own entry.
- **Saves:** adding trait ids doesn't break saves, since `save.ts` checks traits against `TRAIT_IDS`. No version
  change is needed. Adventurers already in a save have no rolled traits. They could get some the first time a save
  loads (see the open questions).

## Decisions

- **The main character** picks up to 3 traits (or none) in the character creator, on a Traits page, on top of
  Protagonist. **Random** there rolls a new name, look and traits. Quick Battle recruits pick theirs the same way.
  Veteran comes with experience: it can't be picked below level 8.
- **Custom recruits** (the renown expansion) pick up to 3 traits too. Each good one costs renown by rarity
  (`scouting.traitRenown` in `guild.json`: common 25, uncommon 50, rare 150); mixed and bad traits are free.
- **Hidden traits:** every rolled trait (Guild Hall newcomers, rival party members, the Slave Market, prisoners) is
  hidden (`hiddenTraits` on the character) and shows as **?** until the first time it takes effect for them. Then it's
  revealed for good, with a line in the battle log or the day's report. Previews (Morale, food, lodging, schedule,
  travel time) and prices go by the traits the party knows. Picked traits are never hidden.
- **Old saves:** adventurers already in a save keep no traits. No version change.
- **Earned traits:** none for now.
- **Battle and non-battle categories, and build traits** (a later pass): the list grew to 46, 23 of each category,
  with battle traits for builds and non-battle traits for the road's supplies and encounters (Homesick, Forager,
  Watchful, Strong Back) and gifts (Friendly, Materialistic). Loyal lost its relationship bonus to Friendly (and
  fights 15% harder instead of 10%); Stubborn lost its +50 Resist and is a non-battle trait.
- **Roleplaying, not perks** (the pass after): battle traits are backgrounds and temperaments (Former Guard, Tavern
  Brawler, Bookworm, Hedge Witch, Temple-Raised, Cutthroat, Hunter's Child, Vengeful, Hot-Headed, Duelist), and none
  repeats a passive skill. Gone: Stealthy (Scout, Ambush, Lurk), Relentless (Soul Reaper), Ruthless (Execute), Deep
  Well (Mana Core), Last Stand (Iron Will), and the bare stat perks Stalwart, Brawny, Bookish, Mender and Eagle-Eyed.
  Every trait's tooltip starts with who they are, then what it does.
- **Minor battle effects** (the pass after that): battle traits do at most a third of what a passive does, about ±5%
  (Hulking +6% Health and -1 Movement, Brave halves the Morale penalty, Northerner resists Chilled 10% more often
  instead of being immune). Quick Learner and Veteran's XP changes are 10%.
- **Second tuning pass** (the user's list): Brave became Professional, Vengeful Manslayer (+10% dealt, -10% taken
  against humans), Former Guard Shieldmate, Tavern Brawler Brawny, Temple-Raised Mender, Cutthroat Predator (+10%),
  Hunter's Child Hunter (+10%), Gloomy Apathetic (every Morale change 25% smaller). Cowardly and Hot-Headed make
  moving away from or toward the nearest known enemy 25% cheaper; Slow to Anger starts at -5% attack and gains 5% per
  enemy attack, up to 3; Duelist (rare) works while engaged; Hedge Witch ignores 15% of Resist; Nimble takes 30% less
  from opportunity attacks; Northerner resists Chilled 20% more often (Burn and Explosion +10%); Hulking +10% Health,
  -2 Movement. New: Manhunter (a 50% roll per Manhunter to catch an escaped human, one a battle each; Hedge Witch's 15% works
  like percentage penetration on Defense). Protective is gone. Highborn stacks and is rare; a Glutton recovers 3 Health a day they
  eat; a Heavy Drinker's share of a round costs double; Stubborn no longer touches Obedience; Materialistic halves
  losses too; Homesick gains 1 Morale a night in the city. The travel pack holds 4 bulk per member carrying it, 8 for
  a Strong Back.
