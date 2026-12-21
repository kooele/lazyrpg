// Traits: lasting qualities of an adventurer, rolled when they're made (or picked in the character creator).
// Most are double-edged. Each lists only the effects it has; the code that applies them reads the fields below
// (see src/game/traits.ts). Numbers here are the tuning: the descriptions say the same in words.
import type { StatKey, TraitId } from './types';

/** good: only helps; mixed: helps and hurts; bad: only hurts. */
export type TraitKind = 'good' | 'mixed' | 'bad';
/** How often a trait is rolled (see TRAIT_RARITY_WEIGHT). */
export type TraitRarity = 'common' | 'uncommon' | 'rare';
export const TRAIT_RARITIES: TraitRarity[] = ['common', 'uncommon', 'rare'];
export const TRAIT_RARITY_NAMES: Record<TraitRarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' };
export const TRAIT_KIND_NAMES: Record<TraitKind, string> = { good: 'Good', mixed: 'Mixed', bad: 'Bad' };
/**
 * battle: what they're like in a fight (battle stats, how a fight goes for them, how they grow). life: everything
 * else (Morale and upkeep, Health, relationships, the road, work). A rolled adventurer's first two traits are one of
 * each.
 */
export type TraitCategory = 'battle' | 'life';
export const TRAIT_CATEGORIES: { id: TraitCategory; name: string }[] = [
  { id: 'battle', name: 'Battle' },
  { id: 'life', name: 'Non-Battle' },
];

/** Where a trait shows up in lists (the character creator's Traits page, the Guide); each group is in one category. */
export type TraitGroup =
  | 'nerve' | 'experience' | 'foes' | 'tank' | 'physical' | 'mage' | 'assassin'
  | 'upkeep' | 'health' | 'social' | 'road' | 'work';

export const TRAIT_GROUPS: { id: TraitGroup; name: string; category: TraitCategory }[] = [
  { id: 'nerve', name: 'Nerve', category: 'battle' },
  { id: 'experience', name: 'Experience', category: 'battle' },
  { id: 'foes', name: 'Foes', category: 'battle' },
  { id: 'tank', name: 'Tanks', category: 'battle' },
  { id: 'physical', name: 'Physical Damage', category: 'battle' },
  { id: 'mage', name: 'Mages and Healers', category: 'battle' },
  { id: 'assassin', name: 'Assassins and Archers', category: 'battle' },
  { id: 'upkeep', name: 'Mood and Upkeep', category: 'life' },
  { id: 'health', name: 'Health', category: 'life' },
  { id: 'social', name: 'Social', category: 'life' },
  { id: 'road', name: 'On the Road', category: 'life' },
  { id: 'work', name: 'Work', category: 'life' },
];

/** Relative chance of each rarity when a trait is rolled. */
export const TRAIT_RARITY_WEIGHT: Record<TraitRarity, number> = { common: 6, uncommon: 3, rare: 1 };

/**
 * Chance a rolled adventurer has 1, 2 or 3 traits (in that order). The first is battle or non-battle alike, the
 * second the other kind, the third either.
 */
export const TRAIT_COUNT_CHANCE = [0.5, 0.4, 0.1];

/** The most traits anyone can have (rolled or picked), not counting Protagonist. */
export const MAX_TRAITS = 3;

/** Price multiplier per trait kind (contract demands, slave prices), unless a trait sets its own `value`. */
export const TRAIT_KIND_VALUE: Record<TraitKind, number> = { good: 1.1, mixed: 1, bad: 0.9 };
/** A rare good trait's price multiplier. */
export const RARE_GOOD_VALUE = 1.2;

export interface TraitDef {
  name: string;
  /** What it does, as the tooltip says it (a sentence). */
  description: string;
  kind: TraitKind;
  group: TraitGroup;
  /** How often it's rolled. Missing: never rolled or picked (Protagonist). */
  rarity?: TraitRarity;
  /** Traits it can't be combined with (both ways: listing it on one side is enough). */
  clashes?: TraitId[];
  /** Only rolled for adventurers of at least this level. */
  minLevel?: number;
  /** Price multiplier (contract demands, slave prices); default from its kind (TRAIT_KIND_VALUE). */
  value?: number;

  // ---- Strategic Layer ----
  /** Multiplies Health recovered (nightly recovery and the Recover schedule). */
  healthRecovery?: number;
  /** Multiply Morale gained and lost (Protagonist, Apathetic). */
  moraleGain?: number;
  moraleLoss?: number;
  /** Expects only poor food and the stables, and gets no Morale from anything better (Ascetic). */
  expectsNothing?: boolean;
  /** Expects food and lodging this many steps better than others do (Highborn). */
  expectsMore?: number;
  /** Multiplies what their food costs (Glutton). */
  foodCost?: number;
  /** Health they recover each day they eat (city food, supplies or an inn on the road; Glutton). */
  mealHealth?: number;
  /** Multiplies the Morale a round of drinks gives them (Heavy Drinker). */
  drinksMorale?: number;
  /** Multiplies what their share of a round of drinks costs (Heavy Drinker). */
  drinksCost?: number;
  /** Morale from a Day Off, instead of schedule.dayOffMorale (Restless). */
  dayOffMorale?: number;
  /** Morale from a day of Training, Odd Jobs or Marketplace duty (Restless). */
  workMorale?: number;
  /** Morale for each night on the road (Wanderlust; Homesick, negative). */
  roadMorale?: number;
  /** After this many nights in a row in the city, cityMorale each night (Wanderlust). */
  cityNights?: number;
  cityMorale?: number;
  /** Morale per enemy they kill in a battle, and for a battle with no kill of their own (Glory Hound). */
  killMorale?: number;
  noKillMorale?: number;
  /** Multiplies the Health lost to injuries after a battle (Frail). */
  injury?: number;
  /** Multiplies XP gained (Quick Learner, Veteran). */
  xp?: number;
  /** Multiplies the Morale a quest's rounds of battle cost (Veteran). */
  roundMorale?: number;
  /** Multiplies the renown of quests they go on; several don't add up (Highborn). */
  renown?: number;
  /** Morale when the party donates at a church (Devout). */
  churchMorale?: number;
  /** Multiplies a church blessing's bonus (Superstitious). */
  blessing?: number;
  /** Multiply relationship gains and losses (Friendly, Stubborn, Loner, Materialistic). */
  relationshipGain?: number;
  relationshipLoss?: number;
  /** Multiplies the relationship a gift of gear gives, instead of relationshipGain (Materialistic). */
  giftRelationship?: number;
  /** While their Morale is below grumbleBelow, everyone lodging with them loses grumbleMorale a night (Grumbler). */
  grumbleBelow?: number;
  grumbleMorale?: number;
  /** Extra Morale for everyone else in a round of drinks they're part of (Life of the Party). */
  partyDrinks?: number;
  /** Party skill: multiplies the party's travel speed while they're in it (Wayfinder). */
  travelSpeed?: number;
  /** Party skill: on nights camped, supplies count as food this many steps better for everyone (Camp Cook). */
  roadFood?: number;
  /** On nights camped, the supplies they save the party by finding food (Forager). */
  forage?: number;
  /** While travelling: the chance a getaway roll succeeds, instead of travel.encounters.getawayChance (Watchful). */
  getaway?: number;
  /** Multiplies what they carry of the travel pack (travel.packBulkPerMember; Strong Back). */
  packBulk?: number;
  /** Multiplies what Odd Jobs pay them (Handy). */
  oddJobs?: number;
  /** On Marketplace duty: items sold a day instead of schedule.marketplaceItemsPerDay, and the price multiplier (Haggler). */
  marketItems?: number;
  marketPrice?: number;

  // ---- Tactical Layer ----
  /** Battle stats at the start of every battle: percentages (0.2 = +20%) and flat amounts. */
  statPct?: Partial<Record<StatKey, number>>;
  statFlat?: Partial<Record<StatKey, number>>;
  /** Multiplies how much low Morale lowers their battle stats (Professional). */
  moralePenalty?: number;
  /** Stat changes while no ally is within `range` tiles (Loner). */
  alone?: { range: number; statPct: Partial<Record<StatKey, number>> };
  /** Stat changes while the main character is in the battle and standing (Loyal). */
  withLeader?: Partial<Record<StatKey, number>>;
  /** Damage dealt to enemies with this tag (0.2 = +20%; Devout, Superstitious). */
  vsTag?: { tag: string; pct: number };
  /**
   * Multiply the Movement a step costs them when it takes them away from (moveAway) or toward (moveToward) the nearest
   * enemy they know of (Cowardly, Hot-Headed).
   */
  moveAway?: number;
  moveToward?: number;
  /**
   * P.Atk and M.Atk: `start` at the start of a battle, then perAttack more each time an enemy attacks them, up to `max`
   * times (Slow to Anger).
   */
  riled?: { start: number; perAttack: number; max: number };
  /** Damage taken from enemies of this category (human also counts adventurers; Manslayer). */
  fromCategory?: { category: string; pct: number };
  /**
   * After a won battle: each escaped enemy of this category is caught with `chance`, rolled by each adventurer with the
   * trait who fought in it and hasn't caught one yet: one a battle each (Manhunter).
   */
  catchEscaped?: { category: string; chance: number };
  /** While engaged: damage dealt to and taken from the foe they're engaged with, and taken from anyone else (Duelist). */
  duel?: { dealt: number; taken: number; others: number };
  /** Share of the target's Resist their statuses ignore (Hedge Witch). */
  resistPen?: number;
  /** Multiplies the damage opportunity attacks deal them (Nimble). */
  opportunityTaken?: number;
  /** Multiplies their chance to resist these statuses (Northerner). */
  resistMore?: { statuses: string[]; mult: number };
  /** Multiplies damage taken from these statuses (Northerner: Burn and Explosion). */
  statusDamage?: { statuses: string[]; mult: number };
  /** Damage dealt to enemies of this category (human also counts adventurers; Vengeful, Hunter's Child). */
  vsCategory?: { category: string; pct: number };
  /** Damage dealt to enemies with none of their allies within `range` tiles (Cutthroat). */
  vsIsolated?: { range: number; pct: number };
  /** Stat changes while an ally stands on a tile next to them (Former Guard). */
  withAlly?: Partial<Record<StatKey, number>>;
  /** Multiplies the HP their heals restore (Temple-Raised). */
  healing?: number;
}

export const TRAITS: Record<TraitId, TraitDef> = {
  protagonist: {
    name: 'Protagonist',
    description: 'The hero of this story. Recovers from injuries 50% faster and gains 50% more Morale.',
    kind: 'good',
    group: 'upkeep',
    healthRecovery: 1.5,
    moraleGain: 1.5,
  },

  // ======== Battle ========
  // Who they are in a fight: temperament, upbringing and old grudges. Their effects are their own (none repeats what a
  // passive skill does) and minor next to a passive's: about +5-10% where a passive gives +20-25%.

  // ---- Nerve ----
  professional: {
    name: 'Professional',
    description: "Keeps their feelings out of the job: Morale's effect on their battle stats is halved.",
    kind: 'good', group: 'nerve', rarity: 'rare',
    moralePenalty: 0.5,
  },
  cowardly: {
    name: 'Cowardly',
    description: 'Always has one eye on the way out: moving away from enemies costs them 25% less Movement.',
    kind: 'good', group: 'nerve', rarity: 'common',
    clashes: ['hot_headed'],
    moveAway: 0.75,
  },
  hot_headed: {
    name: 'Hot-Headed',
    description: 'Charges in without a second thought: moving toward enemies costs them 25% less Movement.',
    kind: 'good', group: 'nerve', rarity: 'common',
    clashes: ['slow_to_anger'],
    moveToward: 0.75,
  },
  slow_to_anger: {
    name: 'Slow to Anger',
    description: 'Takes a beating to get going: -5% P.Atk and M.Atk at the start of a battle, +5% each time an enemy attacks them, up to 3 times (+10%).',
    kind: 'mixed', group: 'nerve', rarity: 'common',
    riled: { start: -0.05, perAttack: 0.05, max: 3 },
  },
  loyal: {
    name: 'Loyal',
    description: 'Would follow the party leader anywhere: +5% P.Atk, M.Atk, Defense and Resist while fighting alongside them.',
    kind: 'good', group: 'nerve', rarity: 'rare',
    clashes: ['loner'],
    withLeader: { pAtk: 0.05, mAtk: 0.05, defense: 0.05, resist: 0.05 },
  },
  loner: {
    name: 'Loner',
    description: 'Fights best on their own: +5% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Their relationship rises half as fast.',
    kind: 'mixed', group: 'nerve', rarity: 'uncommon',
    clashes: ['shieldmate', 'life_of_the_party', 'friendly'],
    alone: { range: 2, statPct: { pAtk: 0.05, mAtk: 0.05, defense: 0.05 } },
    relationshipGain: 0.5,
  },

  // ---- Experience ----
  quick_learner: {
    name: 'Quick Learner',
    description: 'Picks things up fast: gains 10% more XP.',
    kind: 'good', group: 'experience', rarity: 'uncommon',
    clashes: ['veteran'],
    xp: 1.1,
  },
  veteran: {
    name: 'Veteran',
    description: 'Has seen it all before: +3% Defense and Resist in battle, and battle rounds cost them a third less Morale. Set in their ways, they gain 10% less XP.',
    kind: 'mixed', group: 'experience', rarity: 'uncommon', minLevel: 8,
    statPct: { defense: 0.03, resist: 0.03 },
    roundMorale: 0.67,
    xp: 0.9,
  },

  // ---- Foes ----
  devout: {
    name: 'Devout',
    description: 'Faith steadies their hand: +5% damage against Evil enemies (undead and demons), and +5 Morale when the party donates at a church.',
    kind: 'good', group: 'foes', rarity: 'uncommon',
    clashes: ['superstitious'],
    vsTag: { tag: 'evil', pct: 0.05 },
    churchMorale: 5,
  },
  superstitious: {
    name: 'Superstitious',
    description: 'Spooked by the dead: -5% damage against Evil enemies (undead and demons), but a church blessing gives them half again the bonus.',
    kind: 'mixed', group: 'foes', rarity: 'common',
    vsTag: { tag: 'evil', pct: -0.05 },
    blessing: 1.5,
  },
  northerner: {
    name: 'Northerner',
    description: 'Grew up in the snow: they resist Chilled 20% more often, but Burn and Explosion deal 10% more damage to them.',
    kind: 'mixed', group: 'foes', rarity: 'uncommon',
    resistMore: { statuses: ['chilled'], mult: 1.2 },
    statusDamage: { statuses: ['burn', 'explosion'], mult: 1.1 },
  },
  manslayer: {
    name: 'Manslayer',
    description: 'Has fought men all their life: +10% damage against human foes (bandits, soldiers, rival adventurers), and 10% less damage taken from them.',
    kind: 'good', group: 'foes', rarity: 'uncommon',
    vsCategory: { category: 'human', pct: 0.1 },
    fromCategory: { category: 'human', pct: -0.1 },
  },
  manhunter: {
    name: 'Manhunter',
    description: 'Used to bring in bounties: after a won battle, each Manhunter has a 50% chance to catch a human enemy that escaped and take them prisoner, one a battle each.',
    kind: 'good', group: 'foes', rarity: 'uncommon',
    catchEscaped: { category: 'human', chance: 0.5 },
  },

  // ---- Tanks ----
  hulking: {
    name: 'Hulking',
    description: 'Built like a barn door: +10% Health in battle, but -2 Movement.',
    kind: 'mixed', group: 'tank', rarity: 'common',
    clashes: ['nimble'],
    statPct: { health: 0.1 },
    statFlat: { movement: -2 },
  },
  shieldmate: {
    name: 'Shieldmate',
    description: 'Years on a city wall taught them to hold a line: +5% Defense and Resist while an ally stands next to them.',
    kind: 'good', group: 'tank', rarity: 'uncommon',
    withAlly: { defense: 0.05, resist: 0.05 },
  },

  // ---- Physical Damage ----
  brawny: {
    name: 'Brawny',
    description: 'Learned to fight in taverns, not schools: +5% P.Atk in battle, but -5% M.Atk.',
    kind: 'mixed', group: 'physical', rarity: 'common',
    clashes: ['bookworm'],
    statPct: { pAtk: 0.05, mAtk: -0.05 },
  },
  duelist: {
    name: 'Duelist',
    description: 'Trained for single combat: while engaged, +10% damage to the foe they are engaged with and 10% less damage taken from it, but 10% more damage taken from everyone else.',
    kind: 'mixed', group: 'physical', rarity: 'rare',
    duel: { dealt: 0.1, taken: -0.1, others: 0.1 },
  },

  // ---- Mages and Healers ----
  bookworm: {
    name: 'Bookworm',
    description: 'Always had their nose in a book: +5% M.Atk in battle, but -5% P.Atk.',
    kind: 'mixed', group: 'mage', rarity: 'common',
    statPct: { mAtk: 0.05, pAtk: -0.05 },
  },
  hedge_witch: {
    name: 'Hedge Witch',
    description: 'Learned village curses from an old woman in the woods: the statuses they put on enemies ignore 15% of their Resist, as penetration ignores Defense.',
    kind: 'good', group: 'mage', rarity: 'uncommon',
    resistPen: 0.15,
  },
  mender: {
    name: 'Mender',
    description: 'Grew up tending the sick at a temple: their heals restore 5% more HP.',
    kind: 'good', group: 'mage', rarity: 'uncommon',
    healing: 1.05,
  },

  // ---- Assassins and Archers ----
  nimble: {
    name: 'Nimble',
    description: 'Quick on their feet: 30% less damage taken from opportunity attacks when they break away.',
    kind: 'good', group: 'assassin', rarity: 'common',
    opportunityTaken: 0.7,
  },
  predator: {
    name: 'Predator',
    description: 'Grew up in the slums, where you pick off the straggler: +10% damage against enemies with none of their allies within 2 tiles.',
    kind: 'good', group: 'assassin', rarity: 'uncommon',
    vsIsolated: { range: 2, pct: 0.1 },
  },
  hunter: {
    name: 'Hunter',
    description: 'Grew up tracking game: +10% damage against wild animals, and +1 Vision in battle.',
    kind: 'good', group: 'assassin', rarity: 'uncommon',
    vsCategory: { category: 'wildlife', pct: 0.1 },
    statFlat: { vision: 1 },
  },

  // ======== Non-Battle ========

  // ---- Mood and Upkeep ----
  ascetic: {
    name: 'Ascetic',
    description: 'Raised in a monastery, poor food and the stables are all they expect: cheap food and lodging cost them no Morale, but better food and lodging give them none either.',
    kind: 'mixed', group: 'upkeep', rarity: 'uncommon',
    clashes: ['highborn', 'glutton', 'heavy_drinker'],
    expectsNothing: true,
  },
  highborn: {
    name: 'Highborn',
    description: 'Born to a noble house, they expect fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (each Highborn adds another 10%).',
    kind: 'mixed', group: 'upkeep', rarity: 'rare',
    expectsMore: 1,
    renown: 1.1,
  },
  glutton: {
    name: 'Glutton',
    description: 'Eats twice as much as anyone: their food costs double and they eat 2 supplies a night camped, but a good meal does them good: +3 Health each day they eat.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    foodCost: 2,
    mealHealth: 3,
  },
  heavy_drinker: {
    name: 'Heavy Drinker',
    description: 'Never says no to another round: drinks twice as much as anyone, so their share of a round costs double and gives them twice the Morale.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    drinksMorale: 2,
    drinksCost: 2,
  },
  restless: {
    name: 'Restless',
    description: "Can't sit still: a Day Off gives them only +5 Morale, but a day of Training, Odd Jobs or Marketplace duty gives +3.",
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    dayOffMorale: 5,
    workMorale: 3,
  },
  apathetic: {
    name: 'Apathetic',
    description: 'Nothing much moves them, good or bad: every Morale change is 25% smaller.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    clashes: ['life_of_the_party'],
    moraleGain: 0.75,
    moraleLoss: 0.75,
  },
  glory_hound: {
    name: 'Glory Hound',
    description: 'Lives for the songs about them: +3 Morale for each enemy they kill in a battle. A battle where they kill no one costs them 5 Morale.',
    kind: 'mixed', group: 'upkeep', rarity: 'uncommon',
    killMorale: 3,
    noKillMorale: -5,
  },

  // ---- Health ----
  hardy: {
    name: 'Hardy',
    description: 'Tough as old boots: recovers Health 50% faster.',
    kind: 'good', group: 'health', rarity: 'uncommon',
    clashes: ['frail'],
    healthRecovery: 1.5,
  },
  frail: {
    name: 'Frail',
    description: 'Never had much of a constitution: loses 50% more Health to injuries after a battle.',
    kind: 'bad', group: 'health', rarity: 'common',
    injury: 1.5,
  },

  // ---- Social ----
  friendly: {
    name: 'Friendly',
    description: 'Makes friends wherever they go: their relationship with the party rises twice as fast.',
    kind: 'good', group: 'social', rarity: 'common',
    clashes: ['stubborn', 'materialistic'],
    relationshipGain: 2,
  },
  stubborn: {
    name: 'Stubborn',
    description: 'Once their mind is made up, it stays made up: their relationship moves half as fast, up or down.',
    kind: 'mixed', group: 'social', rarity: 'common',
    clashes: ['materialistic'],
    relationshipGain: 0.5,
    relationshipLoss: 0.5,
  },
  materialistic: {
    name: 'Materialistic',
    description: 'Measures friendship in steel: relationship changes from gifts are doubled, and from everything else halved.',
    kind: 'mixed', group: 'social', rarity: 'uncommon',
    relationshipGain: 0.5,
    relationshipLoss: 0.5,
    giftRelationship: 2,
  },
  grumbler: {
    name: 'Grumbler',
    description: 'Never happy, and makes sure everyone knows it: while their Morale is below 50, everyone who lodges where they do loses 1 Morale a night (the same inn quality, residence or stables in the city; the whole camp on the road).',
    kind: 'bad', group: 'social', rarity: 'common',
    clashes: ['life_of_the_party'],
    grumbleBelow: 50,
    grumbleMorale: -1,
  },
  life_of_the_party: {
    name: 'Life of the Party',
    description: 'Knows every drinking song: when they share a round of drinks, everyone else in it gains 2 more Morale.',
    kind: 'good', group: 'social', rarity: 'uncommon',
    partyDrinks: 2,
  },

  // ---- On the Road ----
  wanderlust: {
    name: 'Wanderlust',
    description: "Always wondering what's over the next hill: +2 Morale for each night on the road. After 3 nights in a row in the city, -2 Morale each night until they set out again.",
    kind: 'mixed', group: 'road', rarity: 'uncommon',
    clashes: ['homesick'],
    roadMorale: 2,
    cityNights: 3,
    cityMorale: -2,
  },
  homesick: {
    name: 'Homesick',
    description: 'Misses their own bed: -2 Morale for each night on the road, but +1 for each night in the city.',
    kind: 'mixed', group: 'road', rarity: 'common',
    roadMorale: -2,
    cityNights: 0,
    cityMorale: 1,
  },
  wayfinder: {
    name: 'Wayfinder',
    description: "Has never lost a road yet: while they're in the lineup, the party travels 15% faster on the regional map (more than one Wayfinder adds nothing more).",
    kind: 'good', group: 'road', rarity: 'uncommon',
    travelSpeed: 1.15,
  },
  camp_cook: {
    name: 'Camp Cook',
    description: 'Can make a stew out of anything: on nights camped, supplies count as food one step better for everyone in the camp: more Morale from the same supplies (more than one Camp Cook adds nothing more).',
    kind: 'good', group: 'road', rarity: 'uncommon',
    roadFood: 1,
  },
  forager: {
    name: 'Forager',
    description: "Knows which berries won't kill you: on nights camped, they find food for two: the party eats 2 fewer supplies.",
    kind: 'good', group: 'road', rarity: 'uncommon',
    forage: 2,
  },
  watchful: {
    name: 'Watchful',
    description: "Sleeps with one eye open: while they're travelling, slipping away from a group looking for a fight works 75% of the time instead of 50%.",
    kind: 'good', group: 'road', rarity: 'uncommon',
    getaway: 0.75,
  },
  strong_back: {
    name: 'Strong Back',
    description: 'Hauled sacks at the docks for years: they carry twice as much of the travel pack as anyone else.',
    kind: 'good', group: 'road', rarity: 'common',
    packBulk: 2,
  },

  // ---- Work ----
  handy: {
    name: 'Handy',
    description: 'Can fix anything: Odd Jobs pay them twice as much.',
    kind: 'good', group: 'work', rarity: 'common',
    oddJobs: 2,
  },
  haggler: {
    name: 'Haggler',
    description: 'Grew up behind a market stall: on Marketplace duty, they sell 3 items a day instead of 2, for 10% more than they are worth.',
    kind: 'good', group: 'work', rarity: 'uncommon',
    marketItems: 3,
    marketPrice: 1.1,
  },
};

/** Battle or non-battle: the category of the trait's group. */
export const traitCategory = (id: TraitId): TraitCategory => TRAIT_GROUPS.find((g) => g.id === TRAITS[id].group)!.category;
