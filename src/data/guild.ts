// Loads src/data/guild.json (management and simulation numbers) and checks every field.
import raw from './guild.json';
import { ENEMY_AIS, QUEST_TYPES, RANKS, SPECIAL_QUEST_TYPES, SPONSOR_PAYS, TALENT_GRADES, isKg, type EnemyAi, type QuestType, type Rank, type Sex, type SponsorPays, type Talent } from './types';
import { TRAIT_RARITIES, type TraitRarity } from './traits';

export interface QuestTier {
  /** Enemy level range. */
  stages: [number, number];
  /** The skulls its quests are posted at (above 10 is shown as 10). */
  skulls: [number, number];
  days: [number, number];
}

/** How a quest's strength (src/game/power.ts) turns into gold, renown and skulls. */
export interface StrengthConfig {
  /** The AI party's win rate at a quest's par level. */
  parWinRate: number;
  /** How numbers count in a group's power: N^k x (average value)^2 (2: Lanchester's square law; 1: the linear law). */
  numbersExponent: number;
  /** AI win chance: 1 / (1 + e^-(a + b ln ratio)), ratio being the party's power ratio against the quest. */
  winCurve: { a: number; b: number };
  /**
   * A quest's reward base: its units x (strength per unit)^rewardExponent (board.ts questRewardBase). Usual gold is
   * the base x goldPerReward, renown the base x renownPerReward.
   */
  rewardExponent: number;
  goldPerReward: number;
  renownPerReward: number;
  /** Renown x (1 + renownPayFactor x (1 - pay roll)): low-paying quests earn more renown, high-paying ones less. */
  renownPayFactor: number;
  /** The old skull scale, kept for rewards: [threat, skulls] points (threat: a log of power), rising, linear between. */
  skulls: [number, number][];
  /** The score a typical quest of a level expects from the reference party: [level, score] points. */
  typicalScores: [number, number][];
  /** The skulls of the typical quest of a level: [level, skulls] points, rising (linear between and past the ends). */
  typicalSkulls: [number, number][];
  /** Each reference build's skill factor (how much stronger than its stats it fights) one on one: [level, factor] points. */
  skillFactors: Record<string, [number, number][]>;
  /** What the skill factors are multiplied by in the model, from the expected party's group battles: [level, x] points. */
  skillGroupCorrection: [number, number][];
}

export type InnTier = 'standard' | 'highEnd' | 'luxury';

/** A wealth tier (see guild.json wealth): shown instead of the gold, and how they live and bargain in the guild hall. */
/** A way for a rival party's members to live: see guild.json simulation._living. */
export interface Living {
  food: FoodTier;
  lodging: 'stables' | InnTier;
  /** Days of it the party must have the gold for. */
  days: number;
}

export interface WealthTier {
  name: string;
  /** Wealth below this many gold (the last tier: no limit). */
  below: number;
  /** What they eat and where they sleep while in the guild hall (paid from their wealth). */
  food: FoodTier;
  lodging: 'stables' | InnTier;
  /** Multiplies what they ask in a contract negotiation. */
  demand: number;
}
export const INN_TIERS: readonly InnTier[] = ['standard', 'highEnd', 'luxury'];
/** Residences, cheapest first (ids kept from when the city had three rings: 'outer' and 'outer2' are the two houses in the Outer City, 'middle' and 'inner' in the Inner City). */
export type Ring = 'outer' | 'outer2' | 'middle' | 'inner';
export const RINGS: readonly Ring[] = ['outer', 'outer2', 'middle', 'inner'];
export interface InnConfig {
  name: string;
  pricePerPerson: number;
  /** A round of drinks after a quest: gold per member who went, and Morale for each of them. */
  drinksPerPerson: number;
  drinksMorale: number;
}

/** Where a member spends a night: an inn, a residence (by ring), the stables, outside (No Lodging), or on the road during a quest. */
export type Lodging = InnTier | Ring | 'stables' | 'outside' | 'road';
/** A night in the city (not on the road). */
export type CityLodging = Exclude<Lodging, 'road'>;
/** Night quality (for adventurers' expectations): outside -1, the stables 0, then each inn or residence 1-3. */
export const LODGING_QUALITY: Record<CityLodging, number> = { outside: -1, stables: 0, standard: 1, outer: 1, outer2: 1, highEnd: 2, middle: 2, luxury: 3, inner: 3 };
export const isResidence = (l: Lodging): l is Ring => (RINGS as readonly string[]).includes(l);

/** Food tiers, worst first: none (No Food) -1, then poor 0 ... luxury 3, compared like lodging quality. */
export type FoodTier = 'none' | 'poor' | 'common' | 'fine' | 'luxury';
export const FOOD_TIERS: readonly FoodTier[] = ['none', 'poor', 'common', 'fine', 'luxury'];
export const foodQuality = (t: FoodTier) => FOOD_TIERS.indexOf(t) - 1;
/** The food tier of a quality (-1 to 3). */
export const foodOfQuality = (q: number): FoodTier => FOOD_TIERS[Math.max(-1, Math.min(3, q)) + 1];

/** Work the Workshop does: paid up front, its days of work, and the rush order for it (fewer days, for renown on top). */
export interface WorkshopJob {
  price: number;
  days: number;
  rush: { days: number; renown: number };
}
/** A step the carriage's speed or cargo can be bettered to: `bonus` is the total it then gives. */
export interface CarriageStep extends WorkshopJob {
  bonus: number;
}

export type ChurchId = 'church' | 'central';
export const CHURCHES: readonly ChurchId[] = ['church', 'central'];
export interface ChurchConfig {
  name: string;
  /** Gold for a blessing: +blessingPct% to every battle stat on the next quest. */
  donations: { gold: number; blessingPct: number }[];
  /** Gold to restore `health` Health to one member at once. */
  heal: { gold: number; health: number };
}

/** Sponsor terms in the pool a campaign's sponsors are rolled from (guild.json sponsors.effects). */
export interface SponsorEffect {
  pays: SponsorPays;
  /** pays quest: only these quest types (missing: any quest). */
  types?: QuestType[];
  /** pays kill: enemies of this AI kind (enemies.json ai). */
  ai?: EnemyAi;
  /** Gold each time, at D rank and a tier scale of 1. */
  gold: number;
  /** Only a sponsor asking for at least this much renown has these terms. */
  fromRenown: number;
  /** ...and only one asking for no more than this. */
  toRenown: number;
  /** Who might offer these terms ("Royal Cartographer"). */
  titles: string[];
}

export type Activity = 'recover' | 'training' | 'minorQuests' | 'dayOff' | 'marketplace';
export const ACTIVITIES: readonly Activity[] = ['dayOff', 'recover', 'training', 'minorQuests', 'marketplace'];
/** What a member can be set to: one activity every day, or 'auto', which picks one each day (see autoActivity). */
export type Schedule = Activity | 'auto';
export const SCHEDULES: readonly Schedule[] = ['auto', ...ACTIVITIES];

/** How a Collect Resources item (or a Treasure Hunt's chest) is drawn on the map. */
export const RESOURCE_LOOKS = ['herb', 'mushroom', 'ore', 'logs', 'crystal', 'roots', 'crate', 'sack', 'chest'] as const;
export type ResourceLook = (typeof RESOURCE_LOOKS)[number];

/** A resource a Collect Resources quest asks for (questTypes.collect.resources in guild.json). */
export interface ResourceDef {
  id: string;
  /** On the quest card: "Gather Herbs at Mill Road". */
  name: string;
  /** One item of it, singular: "Herb Bundle". */
  item: string;
  look: ResourceLook;
  /** The weight of one, in kg, and its price in gold. */
  kg: number;
  value: number;
}

export interface CollectConfig {
  /** The map's size (square). */
  mapSize: number;
  /** Items on the map. */
  onMap: number;
  resources: Record<string, ResourceDef>;
}

export interface GuildConfig {
  city: string;
  startingGold: number;
  startingRenown: number;
  maxRoster: number;
  partyRankWeights: Record<Rank, number>;
  ranks: { renown: Record<Exclude<Rank, 'D'>, number>; highestPromotion: Rank; demotionDays: number; failedQuestRenown: number; deathRenown: number; quitRenownPerLevel: number };
  /** First level of each adventurer rank above D. */
  adventurerRanks: Record<'C' | 'B' | 'A' | 'S', number>;
  boardSize: number;
  board: {
    maxPostsPerDay: number;
    rankWeights: Record<Rank, number>;
    pay: [number, number];
    /** Per day of the journey beyond the first: a share of the quest's gold and renown, plus a flat amount. */
    travel: { goldShare: number; gold: number; renownShare: number; renown: number };
  };
  /** How quests are scored (src/game/objective.ts): fail below failBelow; each type pays in full from fullAt. */
  questTypes: {
    failBelow: number;
    fullAt: Record<QuestType, number>;
    /** How often each type is posted, per rank (relative weights; a promotion quest is always a Subjugation). */
    weights: Record<Rank, Record<QuestType, number>>;
    /** Each type's enemy group size, relative to the group its rolled skulls would bring (pay and skulls follow it). */
    enemyScale: Record<QuestType, number>;
    /** Each type's average of what it makes of an enemy's power next to a plain fight, for enemies without a number of their own there (EnemyDef.threat). Skulls, pay, renown and rival chances follow it. */
    threatScale: Record<QuestType, number>;
    /** Quest types whose enemies are met a part at a time (an Assault's posts): how much their numbers count, in place of strength.numbersExponent. */
    numbersExponent: Partial<Record<QuestType, number>>;
    /** Each type's gold and renown on top of what its strength pays. */
    rewardScale: Record<QuestType, number>;
    /** Collect Resources: items on the map, what an extra one is worth, and the resources a quest can ask for. */
    collect: CollectConfig;
    /** Defense: the share of the village each raider in it carries off per round, while the party isn't there. */
    /** waves: how many the raid comes in, and when the next comes (rounds after the last, or after the last raider on the map is gone). */
    defense: { plunderPerRaider: number; mapSize: number; villageSize: number; villageShift: number; waves: { count: number; every: number; rest: number } };
    /** Assault: the hideout's size, deep from the entrance and across. */
    assault: { length: number; width: number };
    /** Subjugation: the map's size and how many patrols the enemies are split into. */
    /** escapedShare: how much of a defeated enemy one that escaped counts as. */
    subjugation: { mapSize: number; groups: { min: number; max: number }; escapedShare: number };
    /** Explore: the map's size and how many groups the enemies wander in. */
    explore: { mapSize: number; groups: { min: number; max: number } };
    /** Bounty Hunt: patrols like a Subjugation's, and the wanted levels of the band's ringleader and the rest as prisoners. */
    bounty: { mapSize: number; groups: { min: number; max: number }; wanted: { leader: number; band: number } };
    /** Treasure Hunt: roaming groups like an Explore's, the chests, what each holds, and the prize per rank. */
    treasure: {
      mapSize: number; groups: { min: number; max: number }; chests: number; payoff: [number, number]; relicShare: number;
      /** The hunt's relic, by its danger: any of the names listed from that many skulls up. */
      relics: { skulls: number; names: { name: string; kg: number }[] }[];
      /** What chests can hold, each with its weight in kg. */ valuables: { name: string; kg: number }[];
    };
  };
  /** Showmatches against rival parties (see guild.json showmatch). */
  showmatch: { minRank: Rank; betShare: number; placesApart: number; cooldownDays: number; injuryShare: number; /** A rival refuses while its lineup's battle penalties average more than this. */ maxPenalty: number; mapWidth: number; mapHeight: number; fighters: number; /** Relationship for a win, for the contract members and slaves who fought. */ relationship: number };
  /** Custom recruits (see guild.json scouting). */
  scouting: { startGrade: Talent; renownPerDay: number; traitRenown: Record<TraitRarity, number>; greed: number; relationship: number };
  /** The Hunter's Guild's special quests (see guild.json huntersGuild). */
  huntersGuild: { offers: number; startOffers: number; newEveryDays: number; staysDays: number; claimRenownShare: number; skulls: [number, number]; weights: Record<QuestType, number> };
  /** Sponsors (see guild.json sponsors). */
  sponsors: {
    cooldownDays: number; termDays: number; renownUnit: number; rankBonus: Record<Rank, number>; goldSpread: number; tiers: { minRenown: number; scale: number }[];
    effects: SponsorEffect[]; honorifics: Record<Sex, string[]>; surnames: string[];
  };
  quests: Record<Rank, QuestTier>;
  strength: StrengthConfig;
  food: Record<FoodTier, { name: string; pricePerPerson: number }> & { default: FoodTier; moraleAbovePerStep: number; moraleBelowPerStep: number };
  inns: Record<InnTier, InnConfig>;
  /** Out on the regional map: supplies, cargo, and nights camped or at a settlement's inn (see guild.json travel). */
  travel: {
    supplyPrice: number;
    /**
     * In kg: what each member can carry, and what a supply and a prisoner take of it. Loot and gear have weights of
     * their own (itemKg in src/game/cargo.ts); `other` is for loot no longer in the game.
     */
    cargo: { perMember: number; supply: number; prisoner: number; other: number };
    /** Morale lost, on top of the road's poor food, by a member who goes a night without supplies. */
    hungryMorale: number;
    /** Relationship for each contract member and slave in a camp of two or more where nobody went without supplies. */
    campRelationship: number;
    roadFood: FoodTier;
    innTier: InnTier;
    innFood: FoodTier;
    /** Enemy groups met on the way (src/game/encounters.ts). */
    encounters: {
      /** Chance of meeting a group, each hour travelled on a road / on a path into the wild (none at sea). */
      roadChancePerHour: number;
      pathChancePerHour: number;
      /**
       * How dangerous the groups on a road are, in skulls: the average encounter of the roadNeighbours quest sites
       * nearest by land, less roadBelow, give or take roadSpread.
       */
      roadNeighbours: number;
      roadBelow: number;
      roadSpread: number;
      /** A group wants a fight when the party's expected score against it is below this (strength.winCurve). */
      engageBelow: number;
      /** A group that doesn't want one slips away unseen this often. */
      evadeChance: number;
      /** XP for a fight: this share of the XP pool a quest against the same group would give. */
      xpShare: number;
      /** The fight's map: this many tiles a side. */
      mapSize: number;
      /**
       * Getting away from a group that wants a fight succeeds getawayChance of the time; failing, the party is ambushed:
       * the group's fastest ambushShare deploys right next to it, the rest from their edge, and the foes act first.
       */
      getawayChance: number;
      ambushShare: number;
    };
  };
  lodging: {
    /** Food and night quality everyone expects, slaves included. */
    expectedQuality: number;
    /** Where members nobody has placed sleep: the stables or an inn. */
    default: 'stables' | InnTier;
    moraleAbovePerStep: number;
    moraleBelowPerStep: number;
    stablesPerPerson: number;
  };
  /** The Workshop: the carriage it builds (what it gives from the start), and the steps its speed and cargo can be bettered by. */
  workshop: { carriage: WorkshopJob & { speed: number; cargo: number }; speed: CarriageStep[]; cargo: CarriageStep[] };
  residences: Record<Ring, { name: string; price: number }> & {
    sellShare: number;
    capacity: number;
    /** Buying with a loan: downShare of the price up front, then repayShare x the rest over `weeks` paydays. */
    loan: { downShare: number; repayShare: number; weeks: number };
  };
  /** Days before a member can be healed again (at either church). */
  churches: Record<ChurchId, ChurchConfig> & { healCooldownDays: number };
  condition: {
    maxHealthLoss: number;
    healthPerDay: number;
    lowMorale: number;
    lowMoraleRelationshipPerDay: number;
    /** Morale someone gets back by quitting a party at 0 Morale. */
    quitMorale: number;
    /** Whoever quit a party is back in the guild hall from this Morale. */
    hallMorale: number;
    startingMorale: number;
    moralePerTurn: number;
    moraleFailedQuest: number;
    moralePerHealthLost: number;
    moraleMemberDied: number;
    /** Health someone bleeding out loses a turn: they have one turn for each of these left (rounded up). */
    bleedPerTurn: number;
    /** When the party leaves without its fallen: the chance a stabilized one gets away. */
    leftBehindEscape: number;
  };
  /** Battle stats -1% per moraleStep points of missing Morale, and per obedienceStep of missing Obedience (slaves). */
  combat: { moraleStep: number; obedienceStep: number };
  market: {
    stock: [number, number];
    shipmentWeekdays: number[];
    shipmentSize: [number, number];
    dailySales: [number, number];
    priceIndex: [number, number];
    drift: number;
    stockReference: number;
  };
  /** Quest XP: each member gets a day of training XP plus an equal share of the pool (a x skulls^2 + b x skulls + c). */
  xp: { pool: { a: number; b: number; c: number } };
  schedule: {
    recoverMultiplier: number;
    /** XP for a day of training, perLevel x level + flat (see trainingXp()). */
    trainingXp: { perLevel: number; flat: number };
    /** Gold for a day of Minor Quests, perLevel x level + flat (see minorQuestsPay()). */
    minorQuestsGold: { perLevel: number; flat: number };
    dayOffMorale: number;
    /** Morale a day's work costs (Minor Quests, the Marketplace stall). */
    workMorale: number;
    /** On Auto, a member at this Morale or less takes a Day Off instead of working. */
    autoDayOffMorale: number;
    marketplaceItemsPerDay: number;
  };
  /** Party Members (see guild.json partyMember). */
  partyMember: { relationshipBase: number; perDoubling: number; greedWeight: number; minGreed: number; fireRenownShare: number; fireRelationshipShare: number };
  /** A drink for an adventurer at the guild (see guild.json guildDrink). */
  guildDrink: { price: number; relationship: number };
  /** Gifts of gear to party members (see guild.json gift). */
  gift: { /** Gold of a gift's price for each point of relationship: for a better piece than they had, and for any other. */ goldPerRelationship: { upgrade: number; other: number } };
  /** Personal wealth (see guild.json wealth). */
  wealth: { startingPerLevel: number; startingSpread: [number, number]; upgradeChanceExponent: number; tiers: WealthTier[] };
  /** Renown contract members want before they'll sign (see guild.json hiring). */
  hiring: { hardShare: number; maxPremium: number; patienceAboveRank: number };
  contract: {
    /** A candidate's weekly worth: worthPerLevel x level x talent (before greed, term, wealth and premium). */
    worthPerLevel: number;
    /** Share of their worth they expect as base pay. */
    wageShare: number;
    /** The loot cut (% of each reward) a candidate expects at any level, before greed, term and premium. */
    cutPct: number;
    /** The loot cut a new offer starts at. */
    openingCutPct: number;
    /** Counter-offers ask for what they expect, marked up by counterMarkupPerGreed x greed, +/- half of counterMarkupSpread at random. */
    counterMarkupPerGreed: number;
    counterMarkupSpread: number;
    terms: number[];
    termDemand: Record<string, number>;
    expectedWeeklyLoot: Record<Rank, number>;
    patience: number;
    /** +1 patience in negotiations for every this much relationship. */
    patiencePerRelationship: number;
    startingRelationship: number;
    relationshipPerQuest: number;
    /** A failed quest costs relationshipFailedQuest, plus up to relationshipFailedQuestShortfall more by how far short it fell. */
    relationshipFailedQuest: number;
    relationshipFailedQuestShortfall: number;
    relationshipUnpaid: number;
    renewalDiscountAtMax: number;
    graceDays: number;
    /** Releasing a contract member early pays them the smaller of releaseMinWeeks of their compensation and releaseShareOfRemaining of what the rest of the term is worth. */
    releaseMinWeeks: number;
    releaseShareOfRemaining: number;
  };
  slave: {
    priceBase: number;
    pricePerLevel: number;
    sellBackShare: number;
    /** Weekly property tax per slave: this share of its normal market value. */
    weeklyTaxShare: number;
    /** Share of a slave's price lost at Obedience 0 (in proportion to missing Obedience). */
    priceObedienceShare: number;
    /** Market slaves' Obedience: the average of this many rolls of 0-100 (a bell curve around 50). */
    obedienceMarketRolls: number;
    /** Share of market slaves above level 10: each level is less likely than the one below by one factor, set from this. */
    marketAboveTenShare: number;
    /** A new slave's relationship by personality: the greediest start at the first, the most modest at the second. */
    startingRelationship: [number, number];
    /** Each day Obedience moves this share of the way toward the relationship... */
    obedienceDriftShare: number;
    /** ...but at least this much (without passing it). */
    obedienceDriftMin: number;
    /** Obedience a slave loses for each battle fought (a quest's, one on the road, a showmatch). */
    obediencePerFight: number;
    /** Obedience a slave loses for a day of Minor Quests or at the Marketplace stall. */
    obediencePerWorkDay: number;
    /** Below this, a slave can't do Minor Quests or mind the Marketplace stall. */
    workObedience: number;
  };
  simulation: {
    targetAdventurers: number;
    targetParties: number;
    poolTarget: number;
    partySize: [number, number];
    /**
     * The members a party is expected to have at each rank (also the reference party's size at the rank's
     * levels: power.ts referenceSize): a share (fullPartyShare) of new parties start with at least that many.
     */
    rankPartySize: Record<Rank, number>;
    fullPartyShare: number;
    questChancePerDay: number;
    /** Rival parties' chance to complete a quest is clamped to minSuccess-maxSuccess. */
    minSuccess: number;
    maxSuccess: number;
    /** A rival party tries its promotion trial once its chance of passing it is at least this. */
    promotionChance: number;
    /** Share of newcomers who are fresh recruits (levels 1-3); the rest follow the starting rank spread. */
    freshRecruitShare: number;
    /** How much more each rank above D weighs in newcomers' levels per year (0 = the starting spread for good). */
    arrivalGrowthPerYear: number;
    lossChanceOnSuccess: number;
    lossChanceOnFailure: number;
    wipeChanceOnFailure: number;
    levelUpChanceOnSuccess: number;
    levelUpFalloff: number;
    deathLevelFalloff: number;
    minDeathFactor: number;
    recruitLevelGap: number;
    /** Rival members' injuries, as shares of their max HP: see guild.json simulation._condition. */
    winInjury: number;
    failInjury: [number, number];
    battleRounds: [number, number];
    fitPenalty: number;
    /** Rival parties' gold, and who they take on: see guild.json simulation._hiring. */
    lootShare: number;
    startingWeeks: [number, number];
    /** Worst first. */
    living: Living[];
    hireChance: number;
    extraHireChance: number;
    maxExtras: number;
    reserveWeeks: number;
    slaverShare: number;
    retireChancePerDay: number;
    maxLevel: number;
  };
}

function fail(path: string, msg: string): never {
  throw new Error(`guild.json: "${path}" ${msg}`);
}
function obj(v: unknown, path: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, 'must be an object');
  return v as Record<string, unknown>;
}
function num(v: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(path, `must be a number from ${min} to ${max}`);
  return v;
}
function range(v: unknown, path: string, min = 0): [number, number] {
  if (!Array.isArray(v) || v.length !== 2) fail(path, 'must be a [min, max] pair');
  const a = num(v[0], `${path}[0]`, min);
  const b = num(v[1], `${path}[1]`, a);
  return [a, b];
}

function parseSponsors(v: unknown): GuildConfig['sponsors'] {
  const o = obj(v, 'sponsors');
  const names = (x: unknown, path: string, blank = false): string[] => (Array.isArray(x) && x.length
    && x.every((n) => typeof n === 'string' && (blank || n)) ? x as string[] : fail(path, 'must be a non-empty list of names'));
  if (!Array.isArray(o.tiers) || !o.tiers.length) fail('sponsors.tiers', 'must list at least one tier');
  const tiers = (o.tiers as unknown[]).map((x, i) => {
    const t = obj(x, `sponsors.tiers[${i}]`);
    return { minRenown: num(t.minRenown, `sponsors.tiers[${i}].minRenown`), scale: num(t.scale, `sponsors.tiers[${i}].scale`) };
  });
  if (!Array.isArray(o.effects) || !o.effects.length) fail('sponsors.effects', 'must list at least one effect');
  const effects = (o.effects as unknown[]).map((x, i): SponsorEffect => {
    const p = `sponsors.effects[${i}]`;
    const d = obj(x, p);
    if (!(SPONSOR_PAYS as readonly unknown[]).includes(d.pays)) fail(`${p}.pays`, `must be one of ${SPONSOR_PAYS.join(', ')}`);
    const pays = d.pays as SponsorPays;
    const out: SponsorEffect = {
      pays, gold: num(d.gold, `${p}.gold`, 1), fromRenown: d.fromRenown === undefined ? 0 : num(d.fromRenown, `${p}.fromRenown`),
      toRenown: d.toRenown === undefined ? Infinity : num(d.toRenown, `${p}.toRenown`),
      titles: names(d.titles, `${p}.titles`),
    };
    if (pays === 'quest' && d.types !== undefined) {
      if (!Array.isArray(d.types) || !d.types.length) fail(`${p}.types`, 'must be a non-empty list of quest types');
      out.types = (d.types as unknown[]).map((t, k) => ((QUEST_TYPES as readonly unknown[]).includes(t) ? t as QuestType : fail(`${p}.types[${k}]`, `must be one of ${QUEST_TYPES.join(', ')}`)));
    }
    if (pays === 'kill') {
      if (!(ENEMY_AIS as readonly unknown[]).includes(d.ai)) fail(`${p}.ai`, `must be one of ${ENEMY_AIS.join(', ')}`);
      out.ai = d.ai as EnemyAi;
    }
    return out;
  });
  for (const t of tiers) if (!effects.some((e) => e.fromRenown <= t.minRenown && t.minRenown <= e.toRenown)) fail('sponsors.effects', `has none for the ${t.minRenown}-renown tier`);
  const h = obj(o.honorifics, 'sponsors.honorifics');
  return {
    cooldownDays: num(o.cooldownDays, 'sponsors.cooldownDays', 0, 365), termDays: num(o.termDays, 'sponsors.termDays', 1, 365),
    renownUnit: num(o.renownUnit, 'sponsors.renownUnit', 1), rankBonus: perRank(o.rankBonus, 'sponsors.rankBonus', 10),
    goldSpread: num(o.goldSpread, 'sponsors.goldSpread', 0, 0.9), tiers, effects,
    honorifics: { male: names(h.male, 'sponsors.honorifics.male', true), female: names(h.female, 'sponsors.honorifics.female', true) },
    surnames: names(o.surnames, 'sponsors.surnames'),
  };
}

/** [x, y] points with x rising (and y rising too, if `rising`). */
function points(v: unknown, path: string, rising: boolean): [number, number][] {
  if (!Array.isArray(v) || !v.length) fail(path, 'must be a list of [x, y] points');
  const pts = (v as unknown[]).map((p, i): [number, number] => {
    if (!Array.isArray(p) || p.length !== 2) fail(`${path}[${i}]`, 'must be [x, y]');
    return [num(p[0], `${path}[${i}][0]`, -1000, 1000), num(p[1], `${path}[${i}][1]`, -1000, 1000)];
  });
  for (let i = 1; i < pts.length; i++) if (!(pts[i][0] > pts[i - 1][0]) || (rising && !(pts[i][1] > pts[i - 1][1]))) fail(`${path}[${i}]`, rising ? 'must rise in both' : 'must rise in x');
  return pts;
}

function numbers<T>(v: unknown, path: string, keys: string[], max = Number.MAX_SAFE_INTEGER, min = 0): T {
  const o = obj(v, path);
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = num(o[k], `${path}.${k}`, min, max);
  return out as T;
}
/** A weight in kg (see isKg). */
const kg = (v: unknown, path: string): number => (isKg(v) ? v : fail(path, 'must be a weight in tenths of a kg, at least 0.1'));
const perRank = (v: unknown, path: string, max?: number) => numbers<Record<Rank, number>>(v, path, [...RANKS], max);

function parseInns(v: unknown): Record<InnTier, InnConfig> {
  const o = obj(v, 'inns');
  const out = {} as Record<InnTier, InnConfig>;
  for (const t of INN_TIERS) {
    const inn = obj(o[t], `inns.${t}`);
    if (typeof inn.name !== 'string' || !inn.name) fail(`inns.${t}.name`, 'must be a name');
    out[t] = {
      name: inn.name as string,
      pricePerPerson: num(inn.pricePerPerson, `inns.${t}.pricePerPerson`),
      drinksPerPerson: num(inn.drinksPerPerson, `inns.${t}.drinksPerPerson`),
      drinksMorale: num(inn.drinksMorale, `inns.${t}.drinksMorale`, 0, 100),
    };
  }
  return out;
}

/** A default lodging: the stables or an inn tier (residences can't be a default: the party may not own one). */
function defaultLodging(v: unknown, path: string): 'stables' | InnTier {
  if (v === 'stables' || (INN_TIERS as readonly unknown[]).includes(v)) return v as 'stables' | InnTier;
  return fail(path, `must be "stables" or one of ${INN_TIERS.join(', ')} (got ${JSON.stringify(v)})`);
}

function parseFood(v: unknown): GuildConfig['food'] {
  const o = obj(v, 'food');
  const out = {
    moraleAbovePerStep: num(o.moraleAbovePerStep, 'food.moraleAbovePerStep', 0, 100),
    moraleBelowPerStep: num(o.moraleBelowPerStep, 'food.moraleBelowPerStep', 0, 100),
  } as GuildConfig['food'];
  for (const t of FOOD_TIERS) {
    const f = obj(o[t], `food.${t}`);
    if (typeof f.name !== 'string' || !f.name) fail(`food.${t}.name`, 'must be a name');
    out[t] = { name: f.name as string, pricePerPerson: num(f.pricePerPerson, `food.${t}.pricePerPerson`) };
  }
  if (!(FOOD_TIERS as readonly unknown[]).includes(o.default)) fail('food.default', `must be one of: ${FOOD_TIERS.join(', ')}`);
  out.default = o.default as FoodTier;
  return out;
}

function parseLiving(v: unknown): Living[] {
  if (!Array.isArray(v) || !v.length) fail('simulation.living', 'must be a non-empty list');
  return (v as unknown[]).map((t, i) => {
    const p = `simulation.living[${i}]`;
    const x = obj(t, p);
    if (!(FOOD_TIERS as readonly unknown[]).includes(x.food)) fail(`${p}.food`, `must be one of: ${FOOD_TIERS.join(', ')}`);
    return { food: x.food as FoodTier, lodging: defaultLodging(x.lodging, `${p}.lodging`), days: num(x.days, `${p}.days`, 1) };
  });
}

function parseWealth(v: unknown): GuildConfig['wealth'] {
  const o = obj(v, 'wealth');
  const spread = range(o.startingSpread, 'wealth.startingSpread');
  if (!Array.isArray(o.tiers) || !o.tiers.length) fail('wealth.tiers', 'must be a non-empty list');
  let last = -Infinity;
  const tiers = (o.tiers as unknown[]).map((t, i): WealthTier => {
    const p = `wealth.tiers[${i}]`;
    const x = obj(t, p);
    if (typeof x.name !== 'string' || !x.name) fail(`${p}.name`, 'must be a name');
    const isLast = i === (o.tiers as unknown[]).length - 1;
    const below = isLast && x.below === undefined ? Infinity : num(x.below, `${p}.below`, 1);
    if (below <= last) fail(`${p}.below`, 'must be above the previous tier\'s');
    last = below;
    if (!(FOOD_TIERS as readonly unknown[]).includes(x.food)) fail(`${p}.food`, `must be one of: ${FOOD_TIERS.join(', ')}`);
    return { name: x.name as string, below, food: x.food as FoodTier, lodging: defaultLodging(x.lodging, `${p}.lodging`), demand: num(x.demand, `${p}.demand`, 0.1, 10) };
  });
  if (tiers[tiers.length - 1].below !== Infinity) fail('wealth.tiers', 'the last tier must have no "below"');
  return { startingPerLevel: num(o.startingPerLevel, 'wealth.startingPerLevel'), startingSpread: spread, upgradeChanceExponent: num(o.upgradeChanceExponent, 'wealth.upgradeChanceExponent', 0.1, 10), tiers };
}

function parseChurches(v: unknown): GuildConfig['churches'] {
  const o = obj(v, 'churches');
  const out = { healCooldownDays: num(o.healCooldownDays, 'churches.healCooldownDays', 0, 365) } as GuildConfig['churches'];
  for (const id of CHURCHES) {
    const c = obj(o[id], `churches.${id}`);
    if (typeof c.name !== 'string' || !c.name) fail(`churches.${id}.name`, 'must be a name');
    if (!Array.isArray(c.donations) || !c.donations.length) fail(`churches.${id}.donations`, 'must list donations');
    out[id] = {
      name: c.name as string,
      donations: (c.donations as unknown[]).map((d, i) => {
        const p = `churches.${id}.donations[${i}]`;
        const x = obj(d, p);
        return { gold: num(x.gold, `${p}.gold`, 1), blessingPct: num(x.blessingPct, `${p}.blessingPct`, 0, 100) };
      }),
      heal: { gold: num(obj(c.heal, `churches.${id}.heal`).gold, `churches.${id}.heal.gold`, 1), health: num(obj(c.heal, `churches.${id}.heal`).health, `churches.${id}.heal.health`, 1, 100) },
    };
  }
  return out;
}

function parseWorkshop(v: unknown): GuildConfig['workshop'] {
  const o = obj(v, 'workshop');
  const job = (x: Record<string, unknown>, path: string): WorkshopJob => {
    const out = {
      ...numbers<Pick<WorkshopJob, 'price' | 'days'>>(x, path, ['price', 'days'], undefined, 1),
      rush: numbers<WorkshopJob['rush']>(x.rush, `${path}.rush`, ['days', 'renown'], undefined, 1),
    };
    if (out.rush.days >= out.days) fail(`${path}.rush.days`, `must be fewer than the ${out.days} days of a usual order`);
    return out;
  };
  const c = obj(o.carriage, 'workshop.carriage');
  const base = { ...job(c, 'workshop.carriage'), ...numbers<{ speed: number; cargo: number }>(c, 'workshop.carriage', ['speed', 'cargo']) };
  const steps = (part: 'speed' | 'cargo'): CarriageStep[] => {
    const list = o[part];
    if (!Array.isArray(list)) return fail(`workshop.${part}`, 'must be a list of steps');
    let last = base[part];
    return (list as unknown[]).map((s, i) => {
      const path = `workshop.${part}[${i}]`;
      const x = obj(s, path);
      const bonus = num(x.bonus, `${path}.bonus`);
      if (bonus <= last) fail(`${path}.bonus`, 'must be above the step before it');
      last = bonus;
      return { ...job(x, path), bonus };
    });
  };
  return { carriage: base, speed: steps('speed'), cargo: steps('cargo') };
}

function parseResidences(v: unknown): GuildConfig['residences'] {
  const o = obj(v, 'residences');
  const l = obj(o.loan, 'residences.loan');
  const loan = {
    downShare: num(l.downShare, 'residences.loan.downShare', 0, 1),
    repayShare: num(l.repayShare, 'residences.loan.repayShare', 1, 10),
    weeks: num(l.weeks, 'residences.loan.weeks', 1, 520),
  };
  const out = { sellShare: num(o.sellShare, 'residences.sellShare', 0, 1), capacity: num(o.capacity ?? 6, 'residences.capacity', 1, 99), loan } as GuildConfig['residences'];
  for (const r of RINGS) {
    const h = obj(o[r], `residences.${r}`);
    if (typeof h.name !== 'string' || !h.name) fail(`residences.${r}.name`, 'must be a name');
    out[r] = { name: h.name as string, price: num(h.price, `residences.${r}.price`) };
  }
  return out;
}

export function parseGuildConfig(data: unknown): GuildConfig {
  const d = obj(data, '(root)');
  const weights = (v: unknown, path: string) => {
    const w = perRank(v, path);
    if (RANKS.reduce((s, r) => s + w[r], 0) <= 0) fail(path, 'at least one weight must be above 0');
    return w;
  };
  const partyRankWeights = weights(d.partyRankWeights, 'partyRankWeights');
  const rk = obj(d.ranks, 'ranks');
  const thresholds = numbers<Record<'C' | 'B' | 'A' | 'S', number>>(rk.renown, 'ranks.renown', ['C', 'B', 'A', 'S']);
  if (!(thresholds.C < thresholds.B && thresholds.B < thresholds.A && thresholds.A < thresholds.S)) fail('ranks.renown', 'must grow from C to B to A to S');
  const advRanks = numbers<Record<'C' | 'B' | 'A' | 'S', number>>(d.adventurerRanks, 'adventurerRanks', ['C', 'B', 'A', 'S']);
  if (!(1 < advRanks.C && advRanks.C < advRanks.B && advRanks.B < advRanks.A && advRanks.A < advRanks.S)) fail('adventurerRanks', 'must grow from C to B to A to S (and C above 1)');
  const q = obj(d.quests, 'quests');
  const quests = {} as Record<Rank, QuestTier>;
  for (const r of RANKS) {
    const t = obj(q[r], `quests.${r}`);
    quests[r] = {
      stages: range(t.stages, `quests.${r}.stages`, 1),
      skulls: range(t.skulls, `quests.${r}.skulls`, 0.5),
      days: range(t.days, `quests.${r}.days`, 0),
    };
  }
  const c = obj(d.contract, 'contract');
  const terms = Array.isArray(c.terms) && c.terms.length ? c.terms.map((t, i) => num(t, `contract.terms[${i}]`, 1, 520)) : fail('contract.terms', 'must be a non-empty list of week counts');
  const termDemand = obj(c.termDemand, 'contract.termDemand');
  for (const t of terms) num(termDemand[String(t)], `contract.termDemand.${t}`, 0.1, 10);
  const s = obj(d.simulation, 'simulation');
  if (typeof d.city !== 'string' || !d.city) fail('city', 'must be a name');
  return {
    city: d.city,
    startingGold: num(d.startingGold, 'startingGold'),
    startingRenown: num(d.startingRenown, 'startingRenown'),
    maxRoster: num(d.maxRoster, 'maxRoster', 1, 20),
    partyRankWeights,
    ranks: {
      renown: thresholds,
      highestPromotion: (() => {
        const r = rk.highestPromotion ?? 'S';
        if (typeof r !== 'string' || !RANKS.includes(r as Rank)) fail('ranks.highestPromotion', 'must be a rank (D to S)');
        return r as Rank;
      })(),
      demotionDays: num(rk.demotionDays, 'ranks.demotionDays', 1, 365),
      failedQuestRenown: num(rk.failedQuestRenown, 'ranks.failedQuestRenown', 0, 10),
      deathRenown: num(rk.deathRenown, 'ranks.deathRenown', 0, 10),
      quitRenownPerLevel: num(rk.quitRenownPerLevel, 'ranks.quitRenownPerLevel', 0, 1000),
    },
    adventurerRanks: advRanks,
    boardSize: num(d.boardSize, 'boardSize', 1, 60),
    board: (() => {
      const b = obj(d.board, 'board');
      return {
        maxPostsPerDay: num(b.maxPostsPerDay, 'board.maxPostsPerDay', 1, 60),
        rankWeights: weights(b.rankWeights, 'board.rankWeights'),
        pay: range(b.pay, 'board.pay', 0.1),
        travel: (() => {
          const t = obj(b.travel ?? {}, 'board.travel');
          return {
            goldShare: num(t.goldShare ?? 0, 'board.travel.goldShare', 0, 10),
            gold: num(t.gold ?? 0, 'board.travel.gold', 0),
            renownShare: num(t.renownShare ?? 0, 'board.travel.renownShare', 0, 10),
            renown: num(t.renown ?? 0, 'board.travel.renown', 0),
          };
        })(),
      };
    })(),
    questTypes: (() => {
      const t = obj(d.questTypes, 'questTypes');
      const full = obj(t.fullAt, 'questTypes.fullAt');
      const fullAt = {} as Record<QuestType, number>;
      for (const k of QUEST_TYPES) fullAt[k] = num(full[k], `questTypes.fullAt.${k}`, 0.01, 1);
      const w = obj(t.weights, 'questTypes.weights');
      const weights = {} as Record<Rank, Record<QuestType, number>>;
      for (const r of RANKS) {
        const row = obj(w[r], `questTypes.weights.${r}`);
        weights[r] = {} as Record<QuestType, number>;
        for (const k of QUEST_TYPES) weights[r][k] = SPECIAL_QUEST_TYPES.includes(k) ? 0 : num(row[k] ?? 0, `questTypes.weights.${r}.${k}`, 0, 1000); // special quests come from the Hunter's Guild only
        if (!QUEST_TYPES.some((k) => weights[r][k] > 0)) fail(`questTypes.weights.${r}`, 'needs at least one type above 0');
      }
      const es = obj(t.enemyScale, 'questTypes.enemyScale');
      const enemyScale = {} as Record<QuestType, number>;
      for (const k of QUEST_TYPES) enemyScale[k] = num(es[k] ?? 1, `questTypes.enemyScale.${k}`, 0.1, 5);
      const perType = (name: 'threatScale' | 'rewardScale') => {
        const o = obj(t[name] ?? {}, `questTypes.${name}`);
        const out = {} as Record<QuestType, number>;
        for (const k of QUEST_TYPES) out[k] = num(o[k] ?? 1, `questTypes.${name}.${k}`, 0.1, 10);
        return out;
      };
      /** A map size and patrol groups (Subjugation, Explore). */
      const patrols = (type: 'subjugation' | 'explore' | 'bounty' | 'treasure') => {
        const e = obj(t[type], `questTypes.${type}`);
        const g = obj(e.groups, `questTypes.${type}.groups`);
        const min = Math.round(num(g.min, `questTypes.${type}.groups.min`, 1, 10));
        return {
          mapSize: Math.round(num(e.mapSize, `questTypes.${type}.mapSize`, 8, 60)),
          groups: { min, max: Math.round(num(g.max, `questTypes.${type}.groups.max`, min, 10)) },
        };
      };
      return {
        failBelow: num(t.failBelow, 'questTypes.failBelow', 0, 1), fullAt, weights, enemyScale,
        threatScale: perType('threatScale'),
        numbersExponent: Object.fromEntries(Object.entries(obj(t.numbersExponent ?? {}, 'questTypes.numbersExponent')).map(([k, v]) => {
          if (!(QUEST_TYPES as readonly string[]).includes(k)) fail(`questTypes.numbersExponent.${k}`, 'is not a quest type');
          return [k, num(v, `questTypes.numbersExponent.${k}`, 0.5, 3)];
        })),
        rewardScale: perType('rewardScale'),
        defense: (() => {
          const d = obj(t.defense, 'questTypes.defense');
          const mapSize = num(d.mapSize, 'questTypes.defense.mapSize', 12, 40);
          const villageSize = num(d.villageSize, 'questTypes.defense.villageSize', 4, mapSize - 8);
          return {
            plunderPerRaider: num(d.plunderPerRaider, 'questTypes.defense.plunderPerRaider', 0, 1),
            mapSize,
            villageSize,
            // Off the middle, the fence and the 2 clear tiles round it still fit on the map.
            villageShift: num(d.villageShift ?? 0, 'questTypes.defense.villageShift', 0, Math.floor((mapSize - villageSize) / 2) - 4),
            waves: (() => {
              const w = obj(d.waves, 'questTypes.defense.waves');
              const n = (k: string, hi: number) => Math.round(num(w[k], `questTypes.defense.waves.${k}`, 1, hi));
              return { count: n('count', 6), every: n('every', 40), rest: n('rest', 40) };
            })(),
          };
        })(),
        assault: (() => {
          const a = obj(t.assault, 'questTypes.assault');
          return {
            length: Math.round(num(a.length, 'questTypes.assault.length', 12, 60)),
            width: Math.round(num(a.width, 'questTypes.assault.width', 6, 30)),
          };
        })(),
        subjugation: { ...patrols('subjugation'), escapedShare: num(obj(t.subjugation, 'questTypes.subjugation').escapedShare ?? 0, 'questTypes.subjugation.escapedShare', 0, 1) },
        explore: patrols('explore'),
        bounty: (() => {
          const b = obj(t.bounty, 'questTypes.bounty');
          return {
            ...patrols('bounty'),
            wanted: (() => {
              const w = obj(b.wanted, 'questTypes.bounty.wanted');
              return { leader: Math.round(num(w.leader, 'questTypes.bounty.wanted.leader', 1, 10)), band: Math.round(num(w.band, 'questTypes.bounty.wanted.band', 1, 10)) };
            })(),
          };
        })(),
        treasure: (() => {
          const tr = obj(t.treasure, 'questTypes.treasure');
          const things = (v: unknown, path: string) => (Array.isArray(v) && v.length ? v as unknown[] : fail(path, 'must be a non-empty list')).map((x, i) => {
            const at = `${path}[${i}]`;
            const o = obj(x, at);
            return { name: typeof o.name === 'string' && o.name ? o.name : fail(`${at}.name`, 'must be a name'), kg: kg(o.kg, `${at}.kg`) };
          });
          return {
            ...patrols('treasure'),
            chests: Math.round(num(tr.chests, 'questTypes.treasure.chests', 1, 20)),
            payoff: (() => {
              const r = Array.isArray(tr.payoff) && tr.payoff.length === 2 ? tr.payoff as unknown[] : fail('questTypes.treasure.payoff', 'must be [lowest, highest]');
              const lo = num(r[0], 'questTypes.treasure.payoff[0]', 0);
              return [lo, num(r[1], 'questTypes.treasure.payoff[1]', lo)] as [number, number];
            })(),
            relicShare: num(tr.relicShare, 'questTypes.treasure.relicShare', 0, 1),
            relics: (Array.isArray(tr.relics) && tr.relics.length ? tr.relics as unknown[] : fail('questTypes.treasure.relics', 'must be a non-empty list')).map((x, i) => {
              const at = `questTypes.treasure.relics[${i}]`;
              const o = obj(x, at);
              return { skulls: num(o.skulls, `${at}.skulls`, 0), names: things(o.names, `${at}.names`) };
            }).sort((a, b) => a.skulls - b.skulls),
            valuables: things(tr.valuables, 'questTypes.treasure.valuables'),
          };
        })(),
        collect: (() => {
          const c = obj(t.collect, 'questTypes.collect');
          const res = obj(c.resources, 'questTypes.collect.resources');
          const resources: Record<string, ResourceDef> = {};
          for (const [id, v] of Object.entries(res)) {
            if (id.startsWith('_')) continue;
            const r = obj(v, `questTypes.collect.resources.${id}`);
            const text = (k: string) => (typeof r[k] === 'string' && r[k] ? r[k] as string : fail(`questTypes.collect.resources.${id}.${k}`, 'must be a name'));
            const look = text('look') as ResourceLook;
            if (!RESOURCE_LOOKS.includes(look)) fail(`questTypes.collect.resources.${id}.look`, `must be one of ${RESOURCE_LOOKS.join(', ')}`);
            resources[id] = { id, name: text('name'), item: text('item'), look, kg: kg(r.kg, `questTypes.collect.resources.${id}.kg`), value: Math.round(num(r.value, `questTypes.collect.resources.${id}.value`, 1)) };
          }
          if (!Object.keys(resources).length) fail('questTypes.collect.resources', 'needs at least one resource');
          return {
            mapSize: Math.round(num(c.mapSize, 'questTypes.collect.mapSize', 8, 60)),
            onMap: Math.round(num(c.onMap, 'questTypes.collect.onMap', 1, 30)),
            resources,
          };
        })(),
      };
    })(),
    quests,
    strength: (() => {
      const t = obj(d.strength, 'strength');
      const curve = obj(t.winCurve, 'strength.winCurve');
      return {
        parWinRate: num(t.parWinRate, 'strength.parWinRate', 0.01, 0.99),
        numbersExponent: num(t.numbersExponent ?? 2, 'strength.numbersExponent', 0.5, 3),
        winCurve: { a: num(curve.a, 'strength.winCurve.a', -100, 100), b: num(curve.b, 'strength.winCurve.b', 0.01, 100) },
        rewardExponent: num(t.rewardExponent ?? 1, 'strength.rewardExponent', 0.1, 2),
        goldPerReward: num(t.goldPerReward, 'strength.goldPerReward', 0),
        renownPerReward: num(t.renownPerReward, 'strength.renownPerReward', 0),
        renownPayFactor: num(t.renownPayFactor, 'strength.renownPayFactor', 0, 10),
        skulls: (() => {
          if (!Array.isArray(t.skulls) || t.skulls.length < 2) fail('strength.skulls', 'must be a list of at least 2 [threat, skulls] points');
          const pts = (t.skulls as unknown[]).map((p, i): [number, number] => {
            if (!Array.isArray(p) || p.length !== 2) fail(`strength.skulls[${i}]`, 'must be [threat, skulls]');
            return [num(p[0], `strength.skulls[${i}][0]`, -1000, 1000), num(p[1], `strength.skulls[${i}][1]`, -20, 30)];
          });
          for (let i = 1; i < pts.length; i++) if (!(pts[i][0] > pts[i - 1][0] && pts[i][1] > pts[i - 1][1])) fail(`strength.skulls[${i}]`, 'must rise in both threat and skulls');
          return pts;
        })(),
        typicalScores: points(t.typicalScores, 'strength.typicalScores', false),
        typicalSkulls: points(t.typicalSkulls, 'strength.typicalSkulls', true),
        skillFactors: Object.fromEntries(Object.entries(obj(t.skillFactors, 'strength.skillFactors')).map(([b, v]) => [b, points(v, `strength.skillFactors.${b}`, false)])),
        skillGroupCorrection: points(t.skillGroupCorrection ?? [[1, 1]], 'strength.skillGroupCorrection', false),
      };
    })(),
    food: parseFood(d.food),
    inns: parseInns(d.inns),
    travel: (() => {
      const t = obj(d.travel, 'travel');
      const tier = <T extends string>(v: unknown, p: string, of: readonly T[]): T => (of.includes(v as T) ? (v as T) : fail(p, `must be one of: ${of.join(', ')}`));
      return {
        ...numbers<Pick<GuildConfig['travel'], 'supplyPrice' | 'hungryMorale' | 'campRelationship'>>(d.travel, 'travel', ['supplyPrice', 'hungryMorale', 'campRelationship']),
        cargo: (() => {
          const c = obj(t.cargo, 'travel.cargo');
          const weight = (k: string) => kg(c[k], `travel.cargo.${k}`);
          return { perMember: num(c.perMember, 'travel.cargo.perMember', 1), supply: weight('supply'), prisoner: weight('prisoner'), other: weight('other') };
        })(),
        roadFood: tier(t.roadFood, 'travel.roadFood', FOOD_TIERS),
        innTier: tier(t.innTier, 'travel.innTier', INN_TIERS),
        innFood: tier(t.innFood, 'travel.innFood', FOOD_TIERS),
        encounters: (() => {
          const e = obj(t.encounters, 'travel.encounters');
          const p = (k: string, hi = 1) => num(e[k], `travel.encounters.${k}`, 0, hi);
          return {
            roadChancePerHour: p('roadChancePerHour'), pathChancePerHour: p('pathChancePerHour'),
            roadNeighbours: Math.max(1, Math.round(p('roadNeighbours', 20))), roadBelow: p('roadBelow', 20), roadSpread: p('roadSpread', 20), engageBelow: p('engageBelow'), evadeChance: p('evadeChance'), xpShare: p('xpShare', 10),
            getawayChance: p('getawayChance'), ambushShare: p('ambushShare'), mapSize: Math.round(num(e.mapSize, 'travel.encounters.mapSize', 12, 60)),
          };
        })(),
      };
    })(),
    lodging: {
      ...numbers<Pick<GuildConfig['lodging'], 'moraleAbovePerStep' | 'moraleBelowPerStep' | 'stablesPerPerson'>>(d.lodging, 'lodging', ['moraleAbovePerStep', 'moraleBelowPerStep', 'stablesPerPerson']),
      expectedQuality: num(obj(d.lodging, 'lodging').expectedQuality, 'lodging.expectedQuality', 0, 3),
      default: defaultLodging(obj(d.lodging, 'lodging').default, 'lodging.default'),
    },
    workshop: parseWorkshop(d.workshop),
    residences: parseResidences(d.residences),
    churches: parseChurches(d.churches),
    condition: numbers<GuildConfig['condition']>(d.condition, 'condition', ['maxHealthLoss', 'healthPerDay', 'startingMorale', 'moralePerTurn',
      'moraleFailedQuest', 'moralePerHealthLost', 'moraleMemberDied', 'lowMorale', 'lowMoraleRelationshipPerDay', 'quitMorale', 'hallMorale', 'bleedPerTurn', 'leftBehindEscape'], 100),
    xp: {
      pool: numbers(obj(d.xp, 'xp').pool, 'xp.pool', ['a', 'b', 'c']),
    },
    schedule: {
      ...numbers<Omit<GuildConfig['schedule'], 'trainingXp' | 'minorQuestsGold'>>(d.schedule, 'schedule', ['recoverMultiplier', 'dayOffMorale', 'workMorale', 'autoDayOffMorale', 'marketplaceItemsPerDay']),
      trainingXp: numbers(obj(d.schedule, 'schedule').trainingXp, 'schedule.trainingXp', ['perLevel', 'flat']),
      minorQuestsGold: numbers(obj(d.schedule, 'schedule').minorQuestsGold, 'schedule.minorQuestsGold', ['perLevel', 'flat']),
    },
    partyMember: (() => {
      const p = numbers<GuildConfig['partyMember']>(d.partyMember, 'partyMember', ['relationshipBase', 'perDoubling', 'greedWeight', 'minGreed', 'fireRenownShare', 'fireRelationshipShare']);
      if (p.fireRenownShare > 1) fail('partyMember.fireRenownShare', 'must be from 0 to 1');
      if (p.fireRelationshipShare > 1) fail('partyMember.fireRelationshipShare', 'must be from 0 to 1');
      return p;
    })(),
    guildDrink: numbers<GuildConfig['guildDrink']>(d.guildDrink, 'guildDrink', ['price', 'relationship']),
    gift: (() => {
      const g = obj(d.gift, 'gift');
      return {
        goldPerRelationship: numbers<GuildConfig['gift']['goldPerRelationship']>(g.goldPerRelationship, 'gift.goldPerRelationship', ['upgrade', 'other'], undefined, 1),
      };
    })(),
    showmatch: (() => {
      const o = obj(d.showmatch, 'showmatch');
      const m = numbers<Omit<GuildConfig['showmatch'], 'minRank'>>(o, 'showmatch', ['betShare', 'placesApart', 'cooldownDays', 'injuryShare', 'maxPenalty', 'mapWidth', 'mapHeight', 'fighters', 'relationship']);
      if (m.betShare > 1) fail('showmatch.betShare', 'must be from 0 to 1');
      if (!(RANKS as readonly unknown[]).includes(o.minRank)) fail('showmatch.minRank', `must be one of ${RANKS.join(', ')}`);
      if (m.mapWidth < 8 || m.mapWidth > 40 || m.mapHeight < 8 || m.mapHeight > 40) fail('showmatch', 'mapWidth and mapHeight must be from 8 to 40');
      if (m.fighters < 1) fail('showmatch.fighters', 'must be at least 1');
      return { ...m, minRank: o.minRank as Rank };
    })(),
    scouting: (() => {
      const sc = obj(d.scouting, 'scouting');
      if (!(TALENT_GRADES as readonly unknown[]).includes(sc.startGrade)) fail('scouting.startGrade', `must be one of ${TALENT_GRADES.join(', ')}`);
      return {
        startGrade: sc.startGrade as Talent,
        renownPerDay: num(sc.renownPerDay, 'scouting.renownPerDay', 1),
        traitRenown: (() => {
          const t = obj(sc.traitRenown, 'scouting.traitRenown');
          const out = {} as Record<TraitRarity, number>;
          for (const r of TRAIT_RARITIES) out[r] = Math.round(num(t[r], `scouting.traitRenown.${r}`, 0, 100000));
          return out;
        })(),
        greed: num(sc.greed, 'scouting.greed', 0.1, 5),
        relationship: num(sc.relationship, 'scouting.relationship', 0, 100),
      };
    })(),
    huntersGuild: (() => {
      const g = obj(d.huntersGuild, 'huntersGuild');
      const w = obj(g.weights, 'huntersGuild.weights');
      const weights = {} as Record<QuestType, number>;
      for (const k of QUEST_TYPES) weights[k] = SPECIAL_QUEST_TYPES.includes(k) ? num(w[k] ?? 0, `huntersGuild.weights.${k}`, 0, 1000) : 0;
      if (!SPECIAL_QUEST_TYPES.some((k) => weights[k] > 0)) fail('huntersGuild.weights', `needs a weight above 0 for one of ${SPECIAL_QUEST_TYPES.join(', ')}`);
      const offers = Math.round(num(g.offers, 'huntersGuild.offers', 0, 20));
      return {
        offers,
        startOffers: Math.round(num(g.startOffers, 'huntersGuild.startOffers', 0, offers)),
        newEveryDays: Math.round(num(g.newEveryDays, 'huntersGuild.newEveryDays', 1, 365)),
        staysDays: Math.round(num(g.staysDays, 'huntersGuild.staysDays', 1, 365)),
        claimRenownShare: num(g.claimRenownShare, 'huntersGuild.claimRenownShare', 0, 100),
        skulls: (() => {
          const r = Array.isArray(g.skulls) && g.skulls.length === 2 ? g.skulls as unknown[] : fail('huntersGuild.skulls', 'must be [lowest, highest]');
          const lo = num(r[0], 'huntersGuild.skulls[0]', 0.5);
          return [lo, num(r[1], 'huntersGuild.skulls[1]', lo)] as [number, number];
        })(),
        weights,
      };
    })(),
    sponsors: parseSponsors(d.sponsors),
    wealth: parseWealth(d.wealth),
    hiring: (() => {
      const h = obj(d.hiring ?? {}, 'hiring');
      return {
        hardShare: num(h.hardShare ?? 0, 'hiring.hardShare', 0, 1),
        maxPremium: num(h.maxPremium ?? 0, 'hiring.maxPremium', 0, 10),
        patienceAboveRank: num(h.patienceAboveRank ?? 0, 'hiring.patienceAboveRank', 0, 10),
      };
    })(),
    contract: {
      ...numbers<Omit<GuildConfig['contract'], 'terms' | 'termDemand' | 'expectedWeeklyLoot' | 'relationshipUnpaid'>>(c, 'contract',
        ['worthPerLevel', 'wageShare', 'cutPct', 'openingCutPct', 'counterMarkupPerGreed', 'counterMarkupSpread', 'patience', 'patiencePerRelationship', 'startingRelationship', 'relationshipPerQuest', 'relationshipFailedQuest', 'relationshipFailedQuestShortfall', 'renewalDiscountAtMax', 'graceDays', 'releaseMinWeeks', 'releaseShareOfRemaining']),
      relationshipUnpaid: num(c.relationshipUnpaid, 'contract.relationshipUnpaid', -100, 0),
      terms,
      termDemand: termDemand as Record<string, number>,
      expectedWeeklyLoot: perRank(c.expectedWeeklyLoot, 'contract.expectedWeeklyLoot'),
    },
    slave: (() => {
      const n = numbers<Omit<GuildConfig['slave'], 'startingRelationship'>>(d.slave, 'slave', ['priceBase', 'pricePerLevel', 'sellBackShare', 'weeklyTaxShare',
        'priceObedienceShare', 'obedienceMarketRolls', 'marketAboveTenShare', 'obedienceDriftShare', 'obedienceDriftMin', 'obediencePerFight', 'obediencePerWorkDay', 'workObedience']);
      const s: GuildConfig['slave'] = { ...n, startingRelationship: range(obj(d.slave, 'slave').startingRelationship, 'slave.startingRelationship') };
      if (s.startingRelationship[1] > 100) fail('slave.startingRelationship', 'must be from 0 to 100');
      if (s.priceObedienceShare > 1) fail('slave.priceObedienceShare', 'must be from 0 to 1');
      if (s.obedienceDriftShare > 1) fail('slave.obedienceDriftShare', 'must be from 0 to 1');
      if (s.workObedience > 100) fail('slave.workObedience', 'must be from 0 to 100');
      if (s.marketAboveTenShare <= 0 || s.marketAboveTenShare >= 1) fail('slave.marketAboveTenShare', 'must be above 0 and below 1');
      if (!Number.isInteger(s.obedienceMarketRolls) || s.obedienceMarketRolls < 1) fail('slave.obedienceMarketRolls', 'must be a whole number, at least 1');
      return s;
    })(),
    combat: (() => {
      const c = numbers<GuildConfig['combat']>(d.combat, 'combat', ['moraleStep', 'obedienceStep'], 100);
      if (c.moraleStep <= 0 || c.obedienceStep <= 0) fail('combat', 'moraleStep and obedienceStep must be above 0');
      return c;
    })(),
    market: (() => {
      const m = obj(d.market, 'market');
      const days = Array.isArray(m.shipmentWeekdays) && m.shipmentWeekdays.length
        ? m.shipmentWeekdays.map((v, i) => num(v, `market.shipmentWeekdays[${i}]`, 0, 6)) : fail('market.shipmentWeekdays', 'must list days of the week (0-6)');
      return {
        stock: range(m.stock, 'market.stock'),
        shipmentWeekdays: days,
        shipmentSize: range(m.shipmentSize, 'market.shipmentSize'),
        dailySales: range(m.dailySales, 'market.dailySales'),
        priceIndex: range(m.priceIndex, 'market.priceIndex', 0.01),
        drift: num(m.drift, 'market.drift', 0, 1),
        stockReference: num(m.stockReference, 'market.stockReference', 1),
      };
    })(),
    simulation: {
      ...numbers<Omit<GuildConfig['simulation'], 'partySize' | 'rankPartySize' | 'failInjury' | 'battleRounds' | 'startingWeeks' | 'living'>>(s, 'simulation',
        ['targetAdventurers', 'targetParties', 'poolTarget', 'fullPartyShare', 'questChancePerDay', 'minSuccess', 'maxSuccess', 'promotionChance', 'freshRecruitShare', 'arrivalGrowthPerYear', 'lossChanceOnSuccess',
          'lossChanceOnFailure', 'wipeChanceOnFailure', 'levelUpChanceOnSuccess', 'levelUpFalloff', 'deathLevelFalloff', 'minDeathFactor', 'recruitLevelGap', 'retireChancePerDay', 'maxLevel',
          'winInjury', 'fitPenalty', 'lootShare', 'hireChance', 'extraHireChance', 'maxExtras', 'reserveWeeks', 'slaverShare']),
      failInjury: range(s.failInjury, 'simulation.failInjury', 0),
      battleRounds: range(s.battleRounds, 'simulation.battleRounds', 1),
      startingWeeks: range(s.startingWeeks, 'simulation.startingWeeks', 0),
      living: parseLiving(s.living),
      partySize: range(s.partySize, 'simulation.partySize', 1),
      rankPartySize: perRank(s.rankPartySize, 'simulation.rankPartySize', 10),
    },
  };
}

export const GUILD: GuildConfig = parseGuildConfig(raw);

/** XP for a day of training at `level`: schedule.trainingXp perLevel x level + flat (22 at level 1). */
export const trainingXp = (level: number) => {
  const { perLevel, flat } = GUILD.schedule.trainingXp;
  return Math.round(perLevel * Math.max(1, level) + flat);
};

/** Gold for a day of Minor Quests at `level`: schedule.minorQuestsGold perLevel x level + flat (11 at level 1). */
export const minorQuestsPay = (level: number) => {
  const { perLevel, flat } = GUILD.schedule.minorQuestsGold;
  return Math.round(perLevel * Math.max(1, level) + flat);
};
