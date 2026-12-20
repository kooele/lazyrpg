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
  /** While in the lineup: multiplies what the travel pack holds (Strong Back). */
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
  /** Each enemy they defeat in a battle: +pct to these stats for the rest of it, for up to `max` of them (Relentless). */
  perKill?: { stats: StatKey[]; pct: number; max: number };
  /** Damage dealt to enemies below a share of their HP (0.2 = +20%; Ruthless). */
  vsLowHp?: { below: number; pct: number };
  /** Starts every battle Stealthed (Stealthy). */
  startStealth?: boolean;
  /** Multiplies the HP their heals restore (Mender). */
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

  // ---- Nerve ----
  brave: {
    name: 'Brave',
    description: "Low Morale doesn't lower their battle stats (injuries and Obedience still do).",
    kind: 'good', group: 'nerve', rarity: 'rare',
    clashes: ['cowardly'],
    ignoresMorale: true,
  },
  cowardly: {
    name: 'Cowardly',
    description: 'Below half their HP: -25% P.Atk and M.Atk, but +4 Movement.',
    kind: 'mixed', group: 'nerve', rarity: 'common',
    clashes: ['last_stand'],
    lowHp: { below: 0.5, statPct: { pAtk: -0.25, mAtk: -0.25 }, statFlat: { movement: 4 } },
  },
  last_stand: {
    name: 'Last Stand',
    description: 'Below a quarter of their HP: +30% P.Atk and M.Atk.',
    kind: 'good', group: 'nerve', rarity: 'uncommon',
    lowHp: { below: 0.25, statPct: { pAtk: 0.3, mAtk: 0.3 } },
  },
  slow_burner: {
    name: 'Slow Burner',
    description: "-10% P.Atk and M.Atk in a battle's first 2 rounds. From round 3, +5% a round, up to +20% from round 6.",
    kind: 'mixed', group: 'nerve', rarity: 'common',
    slowBurn: { early: -0.1, earlyRounds: 2, perRound: 0.05, max: 0.2 },
  },
  loyal: {
    name: 'Loyal',
    description: '+15% P.Atk, M.Atk, Defense and Resist while your main character is in the same battle and still standing.',
    kind: 'good', group: 'nerve', rarity: 'rare',
    clashes: ['loner'],
    withLeader: { pAtk: 0.15, mAtk: 0.15, defense: 0.15, resist: 0.15 },
  },
  loner: {
    name: 'Loner',
    description: '+15% P.Atk, M.Atk and Defense while no ally is within 2 tiles. Their relationship rises half as fast.',
    kind: 'mixed', group: 'nerve', rarity: 'uncommon',
    clashes: ['protective', 'life_of_the_party', 'friendly'],
    alone: { range: 2, statPct: { pAtk: 0.15, mAtk: 0.15, defense: 0.15 } },
    relationshipGain: 0.5,
  },

  // ---- Experience ----
  quick_learner: {
    name: 'Quick Learner',
    description: 'Gains 25% more XP.',
    kind: 'good', group: 'experience', rarity: 'uncommon',
    clashes: ['veteran'],
    xp: 1.25,
  },
  veteran: {
    name: 'Veteran',
    description: '+10% Defense and Resist in battle, and battle rounds cost them half the Morale. Gains 25% less XP.',
    kind: 'mixed', group: 'experience', rarity: 'uncommon', minLevel: 8,
    statPct: { defense: 0.1, resist: 0.1 },
    roundMorale: 0.5,
    xp: 0.75,
  },

  // ---- Foes ----
  northerner: {
    name: 'Northerner',
    description: "Can't be Chilled (so never Frozen), but Burn and Explosion deal 50% more damage to them.",
    kind: 'mixed', group: 'foes', rarity: 'uncommon',
    immune: ['chilled', 'frozen'],
    statusDamage: { statuses: ['burn', 'explosion'], mult: 1.5 },
  },
  devout: {
    name: 'Devout',
    description: '+20% damage against Evil enemies (undead and demons). +5 Morale when the party donates at a church.',
    kind: 'good', group: 'foes', rarity: 'uncommon',
    clashes: ['superstitious'],
    vsTag: { tag: 'evil', pct: 0.2 },
    churchMorale: 5,
  },
  superstitious: {
    name: 'Superstitious',
    description: '-15% damage against Evil enemies (undead and demons), but a church blessing gives them twice the bonus.',
    kind: 'mixed', group: 'foes', rarity: 'common',
    vsTag: { tag: 'evil', pct: -0.15 },
    blessing: 2,
  },

  // ---- Tanks ----
  hulking: {
    name: 'Hulking',
    description: '+20% Health in battle, but -4 Movement (one grass tile less).',
    kind: 'mixed', group: 'tank', rarity: 'common',
    clashes: ['nimble'],
    statPct: { health: 0.2 },
    statFlat: { movement: -4 },
  },
  stalwart: {
    name: 'Stalwart',
    description: '+15% Defense and Resist in battle, but -10% P.Atk and M.Atk.',
    kind: 'mixed', group: 'tank', rarity: 'common',
    statPct: { defense: 0.15, resist: 0.15, pAtk: -0.1, mAtk: -0.1 },
  },
  protective: {
    name: 'Protective',
    description: 'Allies on the tiles next to them take 10% less damage. They take 10% more.',
    kind: 'mixed', group: 'tank', rarity: 'uncommon',
    guardAllies: -0.1,
    guardSelf: 0.1,
  },

  // ---- Physical Damage ----
  brawny: {
    name: 'Brawny',
    description: '+15% P.Atk in battle, but -15% M.Atk.',
    kind: 'mixed', group: 'physical', rarity: 'common',
    clashes: ['bookish'],
    statPct: { pAtk: 0.15, mAtk: -0.15 },
  },
  relentless: {
    name: 'Relentless',
    description: 'Each enemy they defeat gives them +10% P.Atk for the rest of the battle (up to +30%).',
    kind: 'good', group: 'physical', rarity: 'uncommon',
    perKill: { stats: ['pAtk'], pct: 0.1, max: 3 },
  },

  // ---- Mages and Healers ----
  bookish: {
    name: 'Bookish',
    description: '+15% M.Atk in battle, but -15% P.Atk.',
    kind: 'mixed', group: 'mage', rarity: 'common',
    statPct: { mAtk: 0.15, pAtk: -0.15 },
  },
  deep_well: {
    name: 'Deep Well',
    description: '+25% Mana in battle.',
    kind: 'good', group: 'mage', rarity: 'uncommon',
    statPct: { mana: 0.25 },
  },
  mender: {
    name: 'Mender',
    description: 'Their heals restore 20% more HP.',
    kind: 'good', group: 'mage', rarity: 'uncommon',
    healing: 1.2,
  },

  // ---- Assassins and Archers ----
  nimble: {
    name: 'Nimble',
    description: '+4 Movement in battle (one grass tile more), but -15% Health.',
    kind: 'mixed', group: 'assassin', rarity: 'common',
    statPct: { health: -0.15 },
    statFlat: { movement: 4 },
  },
  stealthy: {
    name: 'Stealthy',
    description: 'Starts every battle Stealthed: enemies lose sight of them until they attack.',
    kind: 'good', group: 'assassin', rarity: 'rare',
    startStealth: true,
  },
  ruthless: {
    name: 'Ruthless',
    description: '+20% damage against enemies below half their HP.',
    kind: 'good', group: 'assassin', rarity: 'uncommon',
    vsLowHp: { below: 0.5, pct: 0.2 },
  },
  eagle_eyed: {
    name: 'Eagle-Eyed',
    description: '+2 Vision in battle, and Shortbow and Longbow shots reach 1 tile further.',
    kind: 'good', group: 'assassin', rarity: 'uncommon',
    statFlat: { vision: 2 },
    bowRange: 1,
  },

  // ======== Non-Battle ========

  // ---- Mood and Upkeep ----
  ascetic: {
    name: 'Ascetic',
    description: 'Poor food and the stables are all they expect: cheap food and lodging cost them no Morale, but better food and lodging give them none either.',
    kind: 'mixed', group: 'upkeep', rarity: 'uncommon',
    clashes: ['highborn', 'glutton', 'heavy_drinker'],
    expectsNothing: true,
  },
  highborn: {
    name: 'Highborn',
    description: 'Expects fine food and a high-end inn, one step better than other adventurers. Quests they go on earn 10% more renown (more than one Highborn adds nothing more).',
    kind: 'mixed', group: 'upkeep', rarity: 'uncommon',
    expectsMore: 1,
    renown: 1.1,
  },
  glutton: {
    name: 'Glutton',
    description: 'Eats for two: their food costs double, and they eat 2 supplies a night camped. Each step of food better than they expect gives +3 Morale a day instead of +1.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    foodCost: 2,
    foodMoraleAbove: 3,
  },
  heavy_drinker: {
    name: 'Heavy Drinker',
    description: 'Drinks give them twice the Morale. Ending the day after a quest without a round of drinks costs them 5 Morale.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    drinksMorale: 2,
    skippedDrinksMorale: -5,
  },
  restless: {
    name: 'Restless',
    description: 'A Day Off gives them only +5 Morale, but a day of Training, Odd Jobs or Marketplace duty gives +3.',
    kind: 'mixed', group: 'upkeep', rarity: 'common',
    dayOffMorale: 5,
    workMorale: 3,
  },
  gloomy: {
    name: 'Gloomy',
    description: 'Gains 25% less Morale. Morale losses are unchanged.',
    kind: 'bad', group: 'upkeep', rarity: 'common',
    clashes: ['life_of_the_party'],
    moraleGain: 0.75,
  },
  glory_hound: {
    name: 'Glory Hound',
    description: '+3 Morale for each enemy they kill in a battle. A battle where they kill no one costs them 5 Morale.',
    kind: 'mixed', group: 'upkeep', rarity: 'uncommon',
    killMorale: 3,
    noKillMorale: -5,
  },

  // ---- Health ----
  hardy: {
    name: 'Hardy',
    description: 'Recovers Health 50% faster.',
    kind: 'good', group: 'health', rarity: 'uncommon',
    clashes: ['frail'],
    healthRecovery: 1.5,
  },
  frail: {
    name: 'Frail',
    description: 'Loses 50% more Health to injuries after a battle.',
    kind: 'bad', group: 'health', rarity: 'common',
    injury: 1.5,
  },

  // ---- Social ----
  friendly: {
    name: 'Friendly',
    description: 'Their relationship with the party rises twice as fast.',
    kind: 'good', group: 'social', rarity: 'common',
    clashes: ['stubborn', 'materialistic'],
    relationshipGain: 2,
  },
  stubborn: {
    name: 'Stubborn',
    description: "Their relationship moves half as fast, up or down, and so does a slave's Obedience.",
    kind: 'mixed', group: 'social', rarity: 'common',
    relationshipGain: 0.5,
    relationshipLoss: 0.5,
  },
  materialistic: {
    name: 'Materialistic',
    description: 'A gift of gear raises their relationship twice as much; anything else raises it half as much.',
    kind: 'mixed', group: 'social', rarity: 'uncommon',
    relationshipGain: 0.5,
    giftRelationship: 2,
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

  // ---- On the Road ----
  wanderlust: {
    name: 'Wanderlust',
    description: '+2 Morale for each night on the road. After 3 nights in a row in the city, -2 Morale each night until they set out again.',
    kind: 'mixed', group: 'road', rarity: 'uncommon',
    clashes: ['homesick'],
    roadMorale: 2,
    cityNights: 3,
    cityMorale: -2,
  },
  homesick: {
    name: 'Homesick',
    description: '-2 Morale for each night on the road.',
    kind: 'bad', group: 'road', rarity: 'common',
    roadMorale: -2,
  },
  wayfinder: {
    name: 'Wayfinder',
    description: "While they're in the lineup, the party travels 15% faster on the regional map (more than one Wayfinder adds nothing more).",
    kind: 'good', group: 'road', rarity: 'uncommon',
    travelSpeed: 1.15,
  },
  camp_cook: {
    name: 'Camp Cook',
    description: 'On nights camped, supplies count as food one step better for everyone in the camp: more Morale from the same supplies (more than one Camp Cook adds nothing more).',
    kind: 'good', group: 'road', rarity: 'uncommon',
    roadFood: 1,
  },
  forager: {
    name: 'Forager',
    description: 'On nights camped, they find food for two: the party eats 2 fewer supplies.',
    kind: 'good', group: 'road', rarity: 'uncommon',
    forage: 2,
  },
  watchful: {
    name: 'Watchful',
    description: "While they're travelling, slipping away from a group looking for a fight works 75% of the time instead of 50%.",
    kind: 'good', group: 'road', rarity: 'uncommon',
    getaway: 0.75,
  },
  strong_back: {
    name: 'Strong Back',
    description: "While they're in the lineup, the travel pack holds 50% more (more than one Strong Back adds nothing more).",
    kind: 'good', group: 'road', rarity: 'common',
    packBulk: 1.5,
  },

  // ---- Work ----
  handy: {
    name: 'Handy',
    description: 'Odd Jobs pay them twice as much.',
    kind: 'good', group: 'work', rarity: 'common',
    oddJobs: 2,
  },
  haggler: {
    name: 'Haggler',
    description: 'On Marketplace duty, they sell 3 items a day instead of 2, for 10% more than they are worth.',
    kind: 'good', group: 'work', rarity: 'uncommon',
    marketItems: 3,
    marketPrice: 1.1,
  },
};

/** Battle or non-battle: the category of the trait's group. */
export const traitCategory = (id: TraitId): TraitCategory => TRAIT_GROUPS.find((g) => g.id === TRAITS[id].group)!.category;
