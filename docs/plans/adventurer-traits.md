# Adventurer Traits (Design)

Status: built (all 32 traits), with the decisions below. Before this the game had one trait, **Protagonist**
(`src/data/traits.ts`), which only the main character has. This plan adds 32 traits that are rolled when an adventurer
is created. They make two adventurers with the same talents and build feel and play differently.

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

Type: **+** purely good, **−** purely bad, **±** both. Rarity sets how often a trait is rolled (weights below).
Build: **S** = an existing hook or one number in one place; **M** = a new rule in one place; **L** = a new
battle rule (a condition checked during the fight).

### Mood and Upkeep

| Trait | Type | Rarity | Effect (as the tooltip would say it) | Build |
|---|---|---|---|---|
| Ascetic | ± | Uncommon | Poor food and the stables are all they expect. Cheap food and lodging cost them no Morale, but better food and lodging give them none either. | M |
| Highborn | ± | Uncommon | Expects fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (more than one Highborn doesn't add more). | M |
| Glutton | ± | Common | Their food costs twice as much. Each step of food better than they expect gives +3 Morale a day instead of +1. | M |
| Heavy Drinker | ± | Common | Drinks give them twice the Morale. Coming back from a quest and ending the day without a round of drinks costs them 5 Morale. | M |
| Restless | ± | Common | A Day Off gives them only +5 Morale, but Training, Odd Jobs and Marketplace duty each give +3 Morale a day. | S |
| Wanderlust | ± | Uncommon | +2 Morale for each night on the road. After 3 nights in a row in the city, −2 Morale each night until they set out again. | M |
| Glory Hound | ± | Uncommon | +3 Morale for each enemy they kill. A quest battle where they kill no one costs them 5 Morale. | M |
| Gloomy | − | Common | Gains 25% less Morale. Morale losses are unchanged. | S |

### Body and Growth

| Trait | Type | Rarity | Effect | Build |
|---|---|---|---|---|
| Hardy | + | Uncommon | Recovers Health 50% faster (7.5 a night, 22.5 on Recover). | S |
| Frail | − | Uncommon | Injuries after a battle are 50% worse (a fall costs 90 Health instead of 60). | S |
| Quick Learner | + | Rare | +25% XP from quests and Training. | S |
| Veteran | ± | Uncommon | +10% Defense and Resist. Battle rounds cost them half the Morale. Gains 25% less XP. Only rolled for adventurers of level 8 or more. | M |
| Hulking | ± | Common | +20% Health in battle, −4 Movement (one grass tile less). | S |
| Nimble | ± | Common | +4 Movement (one grass tile more), −15% Health in battle. | S |

### Battle

| Trait | Type | Rarity | Effect | Build |
|---|---|---|---|---|
| Brave | + | Rare | Low Morale doesn't lower their battle stats (injuries and Obedience still do). | S |
| Cowardly | ± | Common | Below half HP: −25% P.Atk and M.Atk, +4 Movement. | L |
| Last Stand | + | Uncommon | Below a quarter of their HP: +30% P.Atk and M.Atk. | L |
| Slow Burner | ± | Common | −10% P.Atk and M.Atk in rounds 1 and 2. From round 3, +5% a round, up to +20% from round 6. | L |
| Protective | ± | Uncommon | Allies on the tiles next to them take 10% less damage. They take 10% more. | L |
| Eagle-Eyed | + | Uncommon | +2 Vision. Shortbow and Longbow attacks reach 1 tile further. | M |
| Northerner | ± | Uncommon | Immune to Chilled, so never Frozen. Burn and Explosion deal 50% more damage to them. | M |
| Devout | + | Uncommon | +20% P.Atk and M.Atk against Evil enemies (undead and demons). +5 Morale when the party donates at a church. | M |
| Superstitious | ± | Common | −15% P.Atk and M.Atk against Evil enemies, but a church blessing gives them twice the bonus. | M |

### Social

| Trait | Type | Rarity | Effect | Build |
|---|---|---|---|---|
| Loyal | + | Rare | Relationship rises twice as fast. +10% to every battle stat while your main character is in the same battle and still standing. | L |
| Stubborn | ± | Common | +50 Resist. Their relationship moves half as fast, up or down, and so does a slave's Obedience, which follows it. | S |
| Loner | ± | Uncommon | +15% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Relationship rises half as fast. | L |
| Grumbler | − | Common | While their Morale is below 50, everyone who lodges where they do loses 1 Morale a night: the same inn quality, residence or stables in the city, and the whole camp on the road. | M |
| Life of the Party | + | Uncommon | When they're part of a round of drinks, everyone else in it gains 2 more Morale. | M |

### Party Skills

These traits help the whole party while the member is in the lineup, or on their schedule. More than one member
with the same trait doesn't add more.

| Trait | Type | Rarity | Effect | Build |
|---|---|---|---|---|
| Wayfinder | + | Uncommon | While they're in the lineup, the party travels 15% faster on the regional map. | M |
| Camp Cook | + | Uncommon | While they're in the lineup, food on the road counts one step better for everyone (more Morale, same price). | M |
| Handy | + | Common | Odd Jobs pay them 20 gold a day instead of 10. | S |
| Haggler | + | Uncommon | On Marketplace duty, they sell 3 items a day instead of 2, at 10% above their value. | M |

## Rolling Traits

- **Who rolls them:** every adventurer made by `randomAdventurer` (Guild Hall newcomers, rival party recruits, the
  Slave Market, prisoners). Enemies never have traits.
- **How many:** 1 trait (50%), 2 (40%) or 3 (10%). Every rolled adventurer has at least one.
- **Which ones:** each trait has a weight: Common 6, Uncommon 3, Rare 1. Of the 32 traits, 12 are Common, 17
  Uncommon and 3 Rare, so about 62% of rolls are double-edged (±), 26% purely good and 12% purely bad.
- **Clashes:** some traits can't go together. If a roll clashes with a trait the adventurer already has, roll again.
  - Ascetic with Highborn, Glutton or Heavy Drinker
  - Hardy with Frail
  - Quick Learner with Veteran
  - Hulking with Nimble
  - Cowardly with Brave or Last Stand
  - Devout with Superstitious
  - Loner with Loyal, Protective or Life of the Party
  - Life of the Party with Grumbler or Gloomy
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
