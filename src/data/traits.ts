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
/** Where a trait shows up in lists (the character creator's Traits page, the Guide). */
export type TraitGroup = 'mood' | 'body' | 'battle' | 'social' | 'party';

export const TRAIT_GROUPS: { id: TraitGroup; name: string }[] = [
  { id: 'mood', name: 'Mood and Upkeep' },
  { id: 'body', name: 'Body and Growth' },
  { id: 'battle', name: 'Battle' },
  { id: 'social', name: 'Social' },
  { id: 'party', name: 'Party Skills' },
];

/** Relative chance of each rarity when a trait is rolled. */
export const TRAIT_RARITY_WEIGHT: Record<TraitRarity, number> = { common: 6, uncommon: 3, rare: 1 };

/** Chance a rolled adventurer has 1, 2 or 3 traits (in that order). */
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
  /** Multiplies Morale gained. Morale losses are unchanged. */
  moraleGain?: number;
  /** Expects only poor food and the stables, and gets no Morale from anything better (Ascetic). */
  expectsNothing?: boolean;
  /** Expects food and lodging this many steps better than others do (Highborn). */
  expectsMore?: number;
  /** Multiplies what their food costs (Glutton). */
  foodCost?: number;
  /** Morale per step of food better than they expect, instead of food.moraleAbovePerStep (Glutton). */
  foodMoraleAbove?: number;
  /** Multiplies the Morale a round of drinks gives them (Heavy Drinker). */
  drinksMorale?: number;
  /** Morale lost when a quest day ends without a round of drinks (Heavy Drinker; negative). */
  skippedDrinksMorale?: number;
  /** Morale from a Day Off, instead of schedule.dayOffMorale (Restless). */
  dayOffMorale?: number;
  /** Morale from a day of Training, Odd Jobs or Marketplace duty (Restless). */
  workMorale?: number;
  /** Morale for each night on the road (Wanderlust). */
  roadMorale?: number;
  /** After this many nights in a row in the city, cityMorale each night (Wanderlust). */
  cityNights?: number;
  cityMorale?: number;
  /** Morale per enemy they kill in a quest battle, and for a quest battle with no kill of their own (Glory Hound). */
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
  /** Multiply relationship gains and losses (Loyal, Stubborn, Loner). */
  relationshipGain?: number;
  relationshipLoss?: number;
  /** While their Morale is below grumbleBelow, everyone lodging with them loses grumbleMorale a night (Grumbler). */
  grumbleBelow?: number;
  grumbleMorale?: number;
  /** Extra Morale for everyone else in a round of drinks they're part of (Life of the Party). */
  partyDrinks?: number;
  /** Party skill: multiplies the party's travel speed while they're in it (Wayfinder). */
  travelSpeed?: number;
  /** Party skill: food on the road counts this many steps better for everyone (Camp Cook). */
  roadFood?: number;
  /** Multiplies what Odd Jobs pay them (Handy). */
  oddJobs?: number;
  /** On Marketplace duty: items sold a day instead of schedule.marketplaceItemsPerDay, and the price multiplier (Haggler). */
  marketItems?: number;
  marketPrice?: number;

  // ---- Tactical Layer ----
  /** Battle stats at the start of every battle: percentages (0.2 = +20%) and flat amounts. */
  statPct?: Partial<Record<StatKey, number>>;
  statFlat?: Partial<Record<StatKey, number>>;
  /** Low Morale doesn't lower their battle stats (Brave). */
  ignoresMorale?: boolean;
  /** Below a share of their HP: stat changes (Cowardly, Last Stand). */
  lowHp?: { below: number; statPct?: Partial<Record<StatKey, number>>; statFlat?: Partial<Record<StatKey, number>> };
  /** Slow Burner: `early` to P.Atk and M.Atk in the first `earlyRounds` rounds, then +perRound a round, up to max. */
  slowBurn?: { early: number; earlyRounds: number; perRound: number; max: number };
  /** Damage taken by allies next to them (-0.1 = 10% less), and by them (Protective). */
  guardAllies?: number;
  guardSelf?: number;
  /** Stat changes while no ally is within `range` tiles (Loner). */
  alone?: { range: number; statPct: Partial<Record<StatKey, number>> };
  /** Stat changes while the main character is in the battle and standing (Loyal). */
  withLeader?: Partial<Record<StatKey, number>>;
  /** Damage dealt to enemies with this tag (0.2 = +20%; Devout, Superstitious). */
  vsTag?: { tag: string; pct: number };
  /** Statuses that can't be put on them (Northerner). */
  immune?: string[];
  /** Multiplies damage taken from these statuses (Northerner: Burn and Explosion). */
  statusDamage?: { statuses: string[]; mult: number };
  /** Extra range (tiles) for bow attacks: Shortbow and Longbow projectiles (Eagle-Eyed). */
  bowRange?: number;
}

export const TRAITS: Record<TraitId, TraitDef> = {
  protagonist: {
    name: 'Protagonist',
    description: 'The hero of this story. Recovers from injuries 50% faster and gains 50% more Morale.',
    kind: 'good',
    group: 'mood',
    healthRecovery: 1.5,
    moraleGain: 1.5,
  },

  // ---- Mood and Upkeep ----
  ascetic: {
    name: 'Ascetic',
    description: 'Poor food and the stables are all they expect: cheap food and lodging cost them no Morale, but better food and lodging give them none either.',
    kind: 'mixed', group: 'mood', rarity: 'uncommon',
    clashes: ['highborn', 'glutton', 'heavy_drinker'],
    expectsNothing: true,
  },
  highborn: {
    name: 'Highborn',
    description: 'Expects fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (more than one Highborn adds nothing more).',
    kind: 'mixed', group: 'mood', rarity: 'uncommon',
    expectsMore: 1,
    renown: 1.1,
  },
  glutton: {
    name: 'Glutton',
    description: 'Their food costs twice as much. Each step of food better than they expect gives +3 Morale a day instead of +1.',
    kind: 'mixed', group: 'mood', rarity: 'common',
    foodCost: 2,
    foodMoraleAbove: 3,
  },
  heavy_drinker: {
    name: 'Heavy Drinker',
    description: 'Drinks give them twice the Morale. Ending the day after a quest without a round of drinks costs them 5 Morale.',
    kind: 'mixed', group: 'mood', rarity: 'common',
    drinksMorale: 2,
    skippedDrinksMorale: -5,
  },
  restless: {
    name: 'Restless',
    description: 'A Day Off gives them only +5 Morale, but a day of Training, Odd Jobs or Marketplace duty gives +3.',
    kind: 'mixed', group: 'mood', rarity: 'common',
    dayOffMorale: 5,
    workMorale: 3,
  },
  wanderlust: {
    name: 'Wanderlust',
    description: '+2 Morale for each night on the road. After 3 nights in a row in the city, -2 Morale each night until they set out again.',
    kind: 'mixed', group: 'mood', rarity: 'uncommon',
    roadMorale: 2,
    cityNights: 3,
    cityMorale: -2,
  },
  glory_hound: {
    name: 'Glory Hound',
    description: '+3 Morale for each enemy they kill in a quest battle. A quest battle where they kill no one costs them 5 Morale.',
    kind: 'mixed', group: 'mood', rarity: 'uncommon',
    killMorale: 3,
    noKillMorale: -5,
  },
  gloomy: {
    name: 'Gloomy',
    description: 'Gains 25% less Morale. Morale losses are unchanged.',
    kind: 'bad', group: 'mood', rarity: 'common',
    clashes: ['life_of_the_party'],
    moraleGain: 0.75,
  },

  // ---- Body and Growth ----
  hardy: {
    name: 'Hardy',
    description: 'Recovers Health 50% faster.',
    kind: 'good', group: 'body', rarity: 'uncommon',
    clashes: ['frail'],
    healthRecovery: 1.5,
  },
  frail: {
    name: 'Frail',
    description: 'Injuries after a battle are 50% worse (a fall costs 90 Health instead of 60).',
    kind: 'bad', group: 'body', rarity: 'uncommon',
    injury: 1.5,
  },
  quick_learner: {
    name: 'Quick Learner',
    description: '+25% XP from everything (quests, Training, crystals).',
    kind: 'good', group: 'body', rarity: 'rare',
    clashes: ['veteran'],
    xp: 1.25,
  },
  veteran: {
    name: 'Veteran',
    description: '+10% Defense and Resist in battle, and battle rounds cost them half the Morale. Gains 25% less XP.',
    kind: 'mixed', group: 'body', rarity: 'uncommon', minLevel: 8,
    statPct: { defense: 0.1, resist: 0.1 },
    roundMorale: 0.5,
    xp: 0.75,
  },
  hulking: {
    name: 'Hulking',
    description: '+20% Health in battle, but -4 Movement (one grass tile less).',
    kind: 'mixed', group: 'body', rarity: 'common',
    clashes: ['nimble'],
    statPct: { health: 0.2 },
    statFlat: { movement: -4 },
  },
  nimble: {
    name: 'Nimble',
    description: '+4 Movement in battle (one grass tile more), but -15% Health.',
    kind: 'mixed', group: 'body', rarity: 'common',
    statPct: { health: -0.15 },
    statFlat: { movement: 4 },
  },

  // ---- Battle ----
  brave: {
    name: 'Brave',
    description: "Low Morale doesn't lower their battle stats (injuries and Obedience still do).",
    kind: 'good', group: 'battle', rarity: 'rare',
    clashes: ['cowardly'],
    ignoresMorale: true,
  },
  cowardly: {
    name: 'Cowardly',
    description: 'Below half their HP: -25% P.Atk and M.Atk, but +4 Movement.',
    kind: 'mixed', group: 'battle', rarity: 'common',
    clashes: ['last_stand'],
    lowHp: { below: 0.5, statPct: { pAtk: -0.25, mAtk: -0.25 }, statFlat: { movement: 4 } },
  },
  last_stand: {
    name: 'Last Stand',
    description: 'Below a quarter of their HP: +30% P.Atk and M.Atk.',
    kind: 'good', group: 'battle', rarity: 'uncommon',
    lowHp: { below: 0.25, statPct: { pAtk: 0.3, mAtk: 0.3 } },
  },
  slow_burner: {
    name: 'Slow Burner',
    description: "-10% P.Atk and M.Atk in a battle's first 2 rounds. From round 3, +5% a round, up to +20% from round 6.",
    kind: 'mixed', group: 'battle', rarity: 'common',
    slowBurn: { early: -0.1, earlyRounds: 2, perRound: 0.05, max: 0.2 },
  },
  protective: {
    name: 'Protective',
    description: 'Allies on the tiles next to them take 10% less damage. They take 10% more.',
    kind: 'mixed', group: 'battle', rarity: 'uncommon',
    clashes: ['loner'],
    guardAllies: -0.1,
    guardSelf: 0.1,
  },
  eagle_eyed: {
    name: 'Eagle-Eyed',
    description: '+2 Vision in battle, and Shortbow and Longbow shots reach 1 tile further.',
    kind: 'good', group: 'battle', rarity: 'uncommon',
    statFlat: { vision: 2 },
    bowRange: 1,
  },
  northerner: {
    name: 'Northerner',
    description: "Can't be Chilled (so never Frozen), but Burn and Explosion deal 50% more damage to them.",
    kind: 'mixed', group: 'battle', rarity: 'uncommon',
    immune: ['chilled', 'frozen'],
    statusDamage: { statuses: ['burn', 'explosion'], mult: 1.5 },
  },
  devout: {
    name: 'Devout',
    description: '+20% damage against Evil enemies (undead and demons). +5 Morale when the party donates at a church.',
    kind: 'good', group: 'battle', rarity: 'uncommon',
    clashes: ['superstitious'],
    vsTag: { tag: 'evil', pct: 0.2 },
    churchMorale: 5,
  },
  superstitious: {
    name: 'Superstitious',
    description: '-15% damage against Evil enemies (undead and demons), but a church blessing gives them twice the bonus.',
    kind: 'mixed', group: 'battle', rarity: 'common',
    vsTag: { tag: 'evil', pct: -0.15 },
    blessing: 2,
  },

  // ---- Social ----
  loyal: {
    name: 'Loyal',
    description: 'Relationship rises twice as fast. +10% P.Atk, M.Atk, Defense and Resist while your main character is in the same battle and still standing.',
    kind: 'good', group: 'social', rarity: 'rare',
    clashes: ['loner'],
    relationshipGain: 2,
    withLeader: { pAtk: 0.1, mAtk: 0.1, defense: 0.1, resist: 0.1 },
  },
  stubborn: {
    name: 'Stubborn',
    description: "+50 Resist in battle. Their relationship moves half as fast, up or down, and so does a slave's Obedience.",
    kind: 'mixed', group: 'social', rarity: 'common',
    statFlat: { resist: 50 },
    relationshipGain: 0.5,
    relationshipLoss: 0.5,
  },
  loner: {
    name: 'Loner',
    description: '+15% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Relationship rises half as fast.',
    kind: 'mixed', group: 'social', rarity: 'uncommon',
    clashes: ['life_of_the_party'],
    alone: { range: 2, statPct: { pAtk: 0.15, mAtk: 0.15, defense: 0.15 } },
    relationshipGain: 0.5,
  },
  grumbler: {
    name: 'Grumbler',
    description: 'While their Morale is below 50, everyone who lodges where they do loses 1 Morale a night (the same inn quality, residence or stables in the city; the whole camp on the road).',
    kind: 'bad', group: 'social', rarity: 'common',
    clashes: ['life_of_the_party'],
    grumbleBelow: 50,
    grumbleMorale: -1,
  },
  life_of_the_party: {
    name: 'Life of the Party',
    description: 'When they share a round of drinks, everyone else in it gains 2 more Morale.',
    kind: 'good', group: 'social', rarity: 'uncommon',
    partyDrinks: 2,
  },

  // ---- Party Skills ----
  wayfinder: {
    name: 'Wayfinder',
    description: "While they're in the lineup, the party travels 15% faster on the regional map (more than one Wayfinder adds nothing more).",
    kind: 'good', group: 'party', rarity: 'uncommon',
    travelSpeed: 1.15,
  },
  camp_cook: {
    name: 'Camp Cook',
    description: "While they're in the lineup, food on the road counts one step better for everyone in it: more Morale for the same price (more than one Camp Cook adds nothing more).",
    kind: 'good', group: 'party', rarity: 'uncommon',
    roadFood: 1,
  },
  handy: {
    name: 'Handy',
    description: 'Odd Jobs pay them twice as much.',
    kind: 'good', group: 'party', rarity: 'common',
    oddJobs: 2,
  },
  haggler: {
    name: 'Haggler',
    description: 'On Marketplace duty, they sell 3 items a day instead of 2, for 10% more than they are worth.',
    kind: 'good', group: 'party', rarity: 'uncommon',
    marketItems: 3,
    marketPrice: 1.1,
  },
};
