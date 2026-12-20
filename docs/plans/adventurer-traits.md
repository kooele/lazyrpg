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

Traits come in two categories: **battle** traits change how an adventurer fights and grows, **non-battle** traits
everything else. There are 23 of each, and a rolled adventurer's first two traits are one of each (see Rolling
Traits). Some battle traits suit a build (tanks, physical damage, mages and healers, assassins and archers).

### Battle Traits

#### Nerve

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Brave | + | Rare | Low Morale doesn't lower their battle stats (injuries and Obedience still do). |
| Cowardly | ± | Common | Below half their HP: -25% P.Atk and M.Atk, but +4 Movement. |
| Last Stand | + | Uncommon | Below a quarter of their HP: +30% P.Atk and M.Atk. |
| Slow Burner | ± | Common | -10% P.Atk and M.Atk in a battle's first 2 rounds. From round 3, +5% a round, up to +20% from round 6. |
| Loyal | + | Rare | +15% P.Atk, M.Atk, Defense and Resist while your main character is in the same battle and still standing. |
| Loner | ± | Uncommon | +15% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Their relationship rises half as fast. |

#### Experience

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Quick Learner | + | Uncommon | Gains 25% more XP. |
| Veteran | ± | Uncommon | +10% Defense and Resist in battle, and battle rounds cost them half the Morale. Gains 25% less XP. |

#### Foes

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Northerner | ± | Uncommon | Can't be Chilled (so never Frozen), but Burn and Explosion deal 50% more damage to them. |
| Devout | + | Uncommon | +20% damage against Evil enemies (undead and demons). +5 Morale when the party donates at a church. |
| Superstitious | ± | Common | -15% damage against Evil enemies (undead and demons), but a church blessing gives them twice the bonus. |

#### Tanks

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Hulking | ± | Common | +20% Health in battle, but -4 Movement (one grass tile less). |
| Stalwart | ± | Common | +15% Defense and Resist in battle, but -10% P.Atk and M.Atk. |
| Protective | ± | Uncommon | Allies on the tiles next to them take 10% less damage. They take 10% more. |

#### Physical Damage

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Brawny | ± | Common | +15% P.Atk in battle, but -15% M.Atk. |
| Relentless | + | Uncommon | Each enemy they defeat gives them +10% P.Atk for the rest of the battle (up to +30%). |

#### Mages and Healers

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Bookish | ± | Common | +15% M.Atk in battle, but -15% P.Atk. |
| Deep Well | + | Uncommon | +25% Mana in battle. |
| Mender | + | Uncommon | Their heals restore 20% more HP. |

#### Assassins and Archers

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Nimble | ± | Common | +4 Movement in battle (one grass tile more), but -15% Health. |
| Stealthy | + | Rare | Starts every battle Stealthed: enemies lose sight of them until they attack. |
| Ruthless | + | Uncommon | +20% damage against enemies below half their HP. |
| Eagle-Eyed | + | Uncommon | +2 Vision in battle, and Shortbow and Longbow shots reach 1 tile further. |

### Non-Battle Traits

#### Mood and Upkeep

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Ascetic | ± | Uncommon | Poor food and the stables are all they expect: cheap food and lodging cost them no Morale, but better food and lodging give them none either. |
| Highborn | ± | Uncommon | Expects fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (more than one Highborn adds nothing more). |
| Glutton | ± | Common | Eats for two: their food costs double, and they eat 2 supplies a night camped. Each step of food better than they expect gives +3 Morale a day instead of +1. |
| Heavy Drinker | ± | Common | Drinks give them twice the Morale. Ending the day after a quest without a round of drinks costs them 5 Morale. |
| Restless | ± | Common | A Day Off gives them only +5 Morale, but a day of Training, Odd Jobs or Marketplace duty gives +3. |
| Gloomy | − | Common | Gains 25% less Morale. Morale losses are unchanged. |
| Glory Hound | ± | Uncommon | +3 Morale for each enemy they kill in a battle. A battle where they kill no one costs them 5 Morale. |

#### Health

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Hardy | + | Uncommon | Recovers Health 50% faster. |
| Frail | − | Common | Loses 50% more Health to injuries after a battle. |

#### Social

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Friendly | + | Common | Their relationship with the party rises twice as fast. |
| Stubborn | ± | Common | Their relationship moves half as fast, up or down, and so does a slave's Obedience. |
| Materialistic | ± | Uncommon | A gift of gear raises their relationship twice as much; anything else raises it half as much. |
| Grumbler | − | Common | While their Morale is below 50, everyone who lodges where they do loses 1 Morale a night (the same inn quality, residence or stables in the city; the whole camp on the road). |
| Life of the Party | + | Uncommon | When they share a round of drinks, everyone else in it gains 2 more Morale. |

#### On the Road

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Wanderlust | ± | Uncommon | +2 Morale for each night on the road. After 3 nights in a row in the city, -2 Morale each night until they set out again. |
| Homesick | − | Common | -2 Morale for each night on the road. |
| Wayfinder | + | Uncommon | While they're in the lineup, the party travels 15% faster on the regional map (more than one Wayfinder adds nothing more). |
| Camp Cook | + | Uncommon | On nights camped, supplies count as food one step better for everyone in the camp: more Morale from the same supplies (more than one Camp Cook adds nothing more). |
| Forager | + | Uncommon | On nights camped, they find food for two: the party eats 2 fewer supplies. |
| Watchful | + | Uncommon | While they're travelling, slipping away from a group looking for a fight works 75% of the time instead of 50%. |
| Strong Back | + | Common | While they're in the lineup, the travel pack holds 50% more (more than one Strong Back adds nothing more). |

#### Work

| Trait | Type | Rarity | Effect |
|---|---|---|---|
| Handy | + | Common | Odd Jobs pay them twice as much. |
| Haggler | + | Uncommon | On Marketplace duty, they sell 3 items a day instead of 2, for 10% more than they are worth. |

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
  - Hulking with Nimble; Brawny with Bookish
  - Cowardly with Brave or Last Stand
  - Devout with Superstitious
  - Loner with Loyal, Protective, Life of the Party or Friendly
  - Friendly with Stubborn or Materialistic
  - Life of the Party with Grumbler or Gloomy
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
  - Conditions during battle (`src/game/battle.ts`): Cowardly, Last Stand, Slow Burner, Protective, Loner, Loyal,
    Devout and Superstitious against Evil (like Smite against Evil), Northerner, Eagle-Eyed's range.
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
  with battle traits for builds (Stalwart, Brawny, Relentless, Bookish, Deep Well, Mender, Stealthy, Ruthless) and
  non-battle traits for the road's supplies and encounters (Homesick, Forager, Watchful, Strong Back) and gifts
  (Friendly, Materialistic). Loyal lost its relationship bonus to Friendly (and fights 15% harder instead of 10%);
  Stubborn lost its +50 Resist and is a non-battle trait.
