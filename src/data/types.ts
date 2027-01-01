// Shared type definitions for game data. Everything here is plain data so it
// can be written to and read from human-readable JSON save files.

export const STAT_KEYS = ['health', 'mana', 'pAtk', 'mAtk', 'defense', 'resist', 'movement', 'vision', 'pPen', 'pPenPct', 'mPen', 'mPenPct'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number>;

export const STAT_INFO: Record<StatKey, { name: string; short: string; description: string }> = {
  health: { name: 'Health', short: 'HP', description: 'Maximum health. The unit falls at 0.' },
  mana: { name: 'Mana', short: 'MP', description: 'Maximum mana. (No skill costs mana yet.)' },
  pAtk: { name: 'Physical Attack', short: 'P.Atk', description: 'Power of physical skills. A skill deals a % of this as damage.' },
  mAtk: { name: 'Magic Attack', short: 'M.Atk', description: 'Power of magic skills and healing.' },
  defense: { name: 'Armor', short: 'Armor', description: 'Reduces damage taken: each point of Armor is +1% effective health.' },
  resist: { name: 'Resist', short: 'Res', description: 'Shrugs off debuffs: each point of Resist is +1% effective resistance to debuffs.' },
  movement: { name: 'Movement', short: 'Move', description: 'Movement points per turn: grass costs 4 a tile, undergrowth 6, shallow water and mud 8; diagonal steps cost 1.414x.' },
  vision: { name: 'Vision', short: 'Vis', description: 'How far the unit can see, in tiles. Enemies outside your units\' vision (or behind rocks) are hidden in fog of war.' },
  pPen: { name: 'Physical Penetration', short: 'P.Pen', description: 'Flat Armor ignored by your Physical damage (after the percent part).' },
  pPenPct: { name: 'Physical Penetration %', short: 'P.Pen%', description: 'Percent of Armor ignored by your Physical damage. Percents from different sources multiply (50% and 25% = 62.5%).' },
  mPen: { name: 'Magic Penetration', short: 'M.Pen', description: 'Flat Armor ignored by your Magical damage (after the percent part).' },
  mPenPct: { name: 'Magic Penetration %', short: 'M.Pen%', description: 'Percent of Armor ignored by your Magical damage. Percents from different sources multiply (50% and 25% = 62.5%).' },
};

/** Penetration stats: shown together as one line per damage type ("P.Pen: 50% | 10"), not in the usual stat lists. */
export const PEN_KEYS = ['pPen', 'pPenPct', 'mPen', 'mPenPct'] as const satisfies readonly StatKey[];
/** Stats with an icon (src/art/stats/<stat>.svg, bundled; see src/art/statIcons.ts). Penetration shares one icon per damage type. */
export const STAT_ICONS: readonly StatKey[] = ['health', 'mana', 'pAtk', 'mAtk', 'defense', 'resist', 'movement', 'vision', 'pPen', 'mPen'];
/** Penetration stats that are whole percents (50 = 50%). */
export const PEN_PCT_KEYS: readonly StatKey[] = ['pPenPct', 'mPenPct'];

/** Talent grades, worst to best. A stat's talent sets how fast it grows with level. */
export const TALENT_GRADES = ['F', 'D', 'C', 'B', 'A', 'S'] as const;
export type Talent = (typeof TALENT_GRADES)[number];
export type Talents = Partial<Record<StatKey, Talent>>;
export type BodyInvestment = Partial<Record<StatKey, number>>;

/**
 * What must be clear between attacker and target:
 *  sight – no sight-blocking terrain (rocks, walls, trees, higher ground). Used by spells and arcing projectiles.
 *  fire  – line of FIRE: no blocking terrain AND no unit (friend or foe) in the way.
 */
export type LosRule = 'sight' | 'fire';

/** Equipment quality tier (equipment.json "qualities"). Base stats scale with it; stat modifiers don't. */
export type QualityId = string;

export interface QualityDef {
  id: QualityId;
  name: string;
  /** Multiplier on the equipment's base stats (Crude 1, Common 2, Fine 4, Masterwork 7). */
  baseMultiplier: number;
  /** Gold value of a two-handed weapon or armor of this quality (a one-handed weapon and an off hand share it: pairSplit). */
  value: number;
  /** Only enemies use it (Goblin-Made): can't be equipped by the party. */
  enemyOnly: boolean;
}

/** What a piece of equipment gives: flat base stats (x quality), then multipliers on the unit's stats. */
interface GearStats {
  /** Flat stats added before the multipliers, times the quality's baseMultiplier. */
  base: Partial<Stats>;
  /** Multipliers on the unit's stats (1.2 = 120%), applied after base stats. Penetration % (pPenPct, mPenPct) combines multiplicatively with other sources instead (see combinePenPct). */
  modifiers: Partial<Stats>;
}

export interface WeaponDef extends GearStats {
  id: string;
  name: string;
  /** Hands it takes: a one-handed weapon goes with an off hand, a two-handed one leaves no hand for it. */
  hands: 1 | 2;
  description: string;
  /** Pose and weapon drawn on figures (src/art/unitArt.js). */
  art: string;
  /** Skills granted by the weapon. The first one is the basic attack. */
  skills: string[];
  /** The weapon's range in tiles (the Basic Attack's, and skills with a `weaponRange`). */
  range: number;
  /** Its weight in kg: what it takes of the cargo on the road when nobody has it equipped (see isKg). */
  kg: number;
  /** Unarmed: not an item (what a unit without a weapon fights with). */
  builtIn: boolean;
}

/** What goes in the other hand beside a one-handed weapon (equipment.json offhands): its stats and the skills it brings. */
export interface OffhandDef extends GearStats {
  id: string;
  name: string;
  /** What it's called beside its weapon ("Sword and Dagger"). */
  pairName: string;
  description: string;
  /** Skills it gives while it's in use (passives included). */
  skills: string[];
  /** Its weight in kg: what it takes of the cargo on the road when nobody has it equipped (see isKg). */
  kg: number;
  /** Always false: having none takes no entry. */
  builtIn: false;
}

/** Any piece of equipment's definition. */
export type GearDef = WeaponDef | OffhandDef | ArmorDef;

export interface ArmorDef extends GearStats {
  id: string;
  name: string;
  description: string;
  /** Outfit drawn on figures (src/art/unitArt.js). */
  outfit: string;
  /** Its weight in kg: what it takes of the cargo on the road when nobody has it equipped (see isKg). */
  kg: number;
  /** No Armor: not an item. */
  builtIn: boolean;
}

/** An equipped weapon, off hand or armor: its type (equipment.json id) and quality. */
export interface Gear {
  type: string;
  quality: QualityId;
}

/** Kinds of equipment (and of the slots a character wears them in). */
export const GEAR_KINDS = ['weapon', 'offhand', 'armor'] as const;
export type GearKind = (typeof GEAR_KINDS)[number];
/**
 * Kinds of loot: materials (useful parts of a creature, gathered resources: sold at the marketplace), trophies (proof of a
 * kill, turned in at the city gate), essences (hold a soul or magical power: used on a member for XP, or sold) and
 * valuables (belongings and treasure: sold).
 */
export const LOOT_KINDS = ['material', 'trophy', 'essence', 'valuable'] as const;
/** Kinds of item in the party's stash: equipment and loot. */
export const ITEM_KINDS = [...GEAR_KINDS, ...LOOT_KINDS] as const;

/** An item enemies of a type leave behind (enemies.json drops). */
export interface DropDef {
  name: string;
  kind: LootItem['kind'];
  /** How many each one leaves. */
  count: number;
  /** The weight of one, in kg (see isKg). */
  kg: number;
  /** The gold one is worth. */
  value: number;
}

/** A weight in kg: in tenths, at least 0.1. */
export const isKg = (v: unknown): v is number => typeof v === 'number' && v >= 0.1 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9;

/** A piece of equipment in the party's stash (or its cargo). */
export interface GearItem {
  id: string;
  kind: GearKind;
  type: string;
  quality: QualityId;
  /**
   * Who it was made to fit (character id): nobody else can wear it. Missing: it fits nobody in the party (looted gear, a
   * chest's prize, what someone who died or was sold wore), so it can only be sold.
   */
  for?: string;
}

/**
 * Loot that isn't equipment: a material (a pelt, spider silk, a Collect Resources quest's extra herbs...) to sell, a
 * trophy (an ear, a tusk...) to turn in at the city gate, an essence (a mana core, a soul gem...) to use on a member for XP
 * or sell, or a valuable (a ring, a stolen purse, a chest's goblet...) to sell. Name and value are fixed when it drops.
 */
export interface LootItem {
  id: string;
  kind: (typeof LOOT_KINDS)[number];
  name: string;
  /** Gold it's worth. */
  value: number;
  /** Where it came from: the enemy type, `resource:<id>` or `treasure` (a chest). */
  source: string;
}

export type Item = GearItem | LootItem;

/** A piece of gear ordered from the Smithy (paid up front). */
export interface SmithyOrder {
  id: string;
  kind: GearKind;
  type: string;
  quality: QualityId;
  /** Days of work done so far (it's ready at the quality's orderDays). */
  worked: number;
  /** Gold paid (refunded if cancelled before work starts). */
  paid: number;
  /** Day it was ordered. */
  day: number;
  /** Who the party has it made for (character id): it fits only them, and it's theirs once it's done. Missing for a member's own (owner). */
  for?: string;
  /** A member's own upgrade, paid from their wealth (character id): the party can't cancel it. */
  owner?: string;
  /** A rush order: the renown paid for it (equipment.json smithy.rush). It takes the rush days and goes ahead of other orders. */
  rush?: number;
}
/** The party's carriage (guild.json workshop): how many steps its speed and its cargo have been bettered by (0 = as built). */
export interface Carriage {
  speed: number;
  cargo: number;
}

/** What the Workshop works on: building the carriage, or the next step of its speed or cargo. */
export const WORKSHOP_PARTS = ['carriage', 'speed', 'cargo'] as const;
export type WorkshopPart = (typeof WORKSHOP_PARTS)[number];

/** Work ordered from the Workshop (paid up front), at most one order a part. */
export interface WorkshopOrder {
  id: string;
  part: WorkshopPart;
  /** Days of work done so far. */
  worked: number;
  /** Gold paid (refunded if cancelled before work starts). */
  paid: number;
  /** Day it was ordered. */
  day: number;
  /** A rush order: the renown paid for it. It takes the rush days. */
  rush?: number;
}

export const isGearItem = (i: Item): i is GearItem => (GEAR_KINDS as readonly string[]).includes(i.kind);

export interface TagDef {
  id: string;
  name: string;
  description: string;
}

/** A status effect definition (Burn, Chilled...). Shields are handled separately. */
export interface StatusDef {
  id: string;
  name: string;
  description: string;
  /** Cleanse removes debuffs. */
  debuff: boolean;
  /** Re-applying adds stacks (otherwise it just refreshes the duration). */
  stacking: boolean;
  /** When the duration counts down: at the start or the end of the affected unit's turn. */
  tick: 'start' | 'end';
  /** Damage per stack at the start of the unit's turn, as a fraction of max health. */
  damagePctMaxHpPerStack?: number;
  /** Stat changes while active (per stack for stacking effects). */
  statMods?: Partial<Stats>;
  /** Percent stat changes while active (-0.25 = -25%), applied after flat changes and terrain. */
  statPct?: Partial<Stats>;
  /**
   * A flat stat bonus worked out from the caster's stats when applied (Protection:
   * Armor + 25% of the caster's M.Atk). Kept on the unit's status as its `amount`.
   */
  casterScaled?: { stat: StatKey; pAtk?: number; mAtk?: number };
  /** Enemies can't target the unit directly or trigger overwatch on it (area attacks still hit). Ends when it attacks. */
  stealth?: boolean;
  /** Taunted (Challenge): while the one who applied it can be attacked, attacks must be aimed at it. */
  taunt?: boolean;
  /** Dormant (a Gargoyle's Statue): it holds still until an enemy comes near or it's hurt. */
  dormant?: boolean;
  /** Stacking statuses: the most stacks it can have. One more turns it into `overflow` instead. */
  maxStacks?: number;
  /** What a stack past `maxStacks` becomes (Chilled -> Frozen), and for how many turns. */
  overflow?: { status: string; turns: number };
  /**
   * Gained, for `turns`, whenever a stacking status overflows on the unit (Burn's Explosion, Chilled's Freeze), so
   * the next one is harder to land (Steeled: +100 Resist).
   */
  overflowGuard?: { turns: number };
  /** Each application is its own entry with its own timer: they add up and run out one by one, never refreshed (Steeled). */
  separate?: boolean;
  /** Can't move (walk, Dash, Movement skills) and loses its movement AP at the start of its turn. */
  frozen?: boolean;
  /** Loses one stack each time it ticks and ends at 0 stacks (Burn, Chilled), instead of lasting a number of turns. Stacks are turns, not strength. */
  decay?: boolean;
  /** Its damage (damagePctMaxHpPerStack, instantDamagePctMaxHp) is reduced by Armor and absorbed by shields, like a hit. */
  mitigated?: boolean;
  /** Instant: applying it deals this share of the unit's max Health at once (ignores Armor and shields); it isn't kept. */
  instantDamagePctMaxHp?: number;
  /** Toggled on and off by a skill (see SkillDef.toggleStatus); lasts until switched off. */
  toggle?: boolean;
  /** Mana the unit pays at the start of each of its turns to keep it; it switches off when it can't. */
  manaPerTurn?: number;
  /**
   * Toggles: a share of max HP (ignoring Armor and shields) paid when switched on and at the start of each turn
   * (Soul Ignition). It can't be switched on, and switches off, when the unit has no more HP than that.
   */
  hpPctPerTurn?: number;
  /** The next time the unit spends 2 or more AP at once this turn, or its last AP, it gets one free movement action (Hit and Run). */
  bonusMove?: boolean;
  /** The share of its Movement that free move has (Nimble Escape: half). Missing = all of it. */
  bonusMoveShare?: number;
  /** Runs out unused at the end of the turn: the skill that gave it refunds its mana and cooldown (Hit and Run). */
  refundIfUnused?: boolean;
  /** Weapon attacks (basic attacks, Overwatch, opportunity attacks, 'weapon' skills) add this hit to each target they hit. */
  weaponOnHit?: DamagePart;
  /** Statuses each weapon on-hit adds to the target (Fire Weapon: a stack of Burn). */
  weaponOnHitStatus?: { status: string; turns: number; stacks?: number }[];
  /** A weapon enchantment (Arcane, Fire, Ice Weapon): a weapon holds one at a time, so switching one on switches the others off. */
  enchantment?: boolean;
  /** Can't be shrugged off by Resist (Revealed). */
  unresisted?: boolean;
  /** Visible to the other team through fog of war, and can't be Stealthed (Revealed). */
  reveals?: boolean;
  /** Immune to debuffs while active (Tough It Out). */
  debuffImmune?: boolean;
  /** Loses this many AP at the start of its turn, the movement AP first (Staggered from Sucker Punch). */
  apLoss?: number;
  /** The next spell that costs more than 1 AP costs 1 AP instead; used up by it (Quick Cast). */
  quickCast?: boolean;
  /** A toggle that only lasts the turn it's switched on: it switches off by itself when the unit's turn ends (Quick Cast). */
  thisTurnOnly?: boolean;
  /** Basic attacks cost no AP and ignore their cooldown, one stack per attack (In the Zone). */
  freeBasicAttacks?: boolean;
  /** Each free basic attack this status pays for deals this share less than the one before it that turn (Serial: 0.2
   *  = 80%, 60%...); none is gained once it would deal nothing. */
  freeAttackFalloff?: number;
  /** The unit's next weapon attack deals this much more, and uses the status up (Wound Up: 0.3). */
  nextWeaponAttackPct?: number;
  /** The unit's next attack, spells included, ignores this % more of the target's Armor, and uses the status up (Focused: 50, Aiming: 25). */
  nextAttackPen?: number;
  /** ...and this % of its Resist, against the debuffs it brings (Focused: 50). */
  nextResistPen?: number;
  /** The unit's next heal or shield also goes, at this share, to the friend nearest its target (Shared Light: 0.5). */
  nextSupportShare?: number;
  /** The unit's next spell (toggles and teleports aside) strikes again at the start of its next turn, for free (Double Cast). */
  nextSpellAgain?: boolean;
  /** It lasts until it's used up, whatever its turns (Double Cast). */
  untilUsed?: boolean;
  /** The unit's next shot with its weapon reaches this many tiles further (Aiming: 1). */
  nextShotRange?: number;
  /** Does nothing on the turn it's gained: it waits for its last turn (In the Zone). */
  nextTurn?: boolean;
  /** With that weapon, the unit's basic attacks can dash this many tiles to their target (In the Zone: dagger, 1). */
  basicDash?: { weapon: string; tiles: number };
  /** The first attack from the unit's opponent changes by `damage` (-0.5 = half), and it hits back at `counter` of its basic attack; that uses the status up (Parrying). */
  parry?: { damage: number; counter: number };
  /** From onKillStatus: only given for a kill on the unit's own turn (Serial's extra basic attack). */
  ownTurnOnly?: boolean;
  /** Leaves a zone on the unit's tile when applied (Explosion: Burning Ground), from the applier's stats. */
  zone?: ZoneDef;
  /** Mana each weapon attack's extra hit costs; without it the status switches off. */
  manaPerHit?: number;
  /** Each move (walk, Dash) and skill the unit uses, toggles aside, fails with this chance (0-1); its AP, mana and cooldown are still spent (Shocked). */
  failChance?: number;
}

/**
 * Damage types. A hit is split by what it scales with: P.Atk, Def and missing Health deal
 * Physical damage, M.Atk deals Magical damage. Both are reduced by Armor for now; the split is
 * where type-specific rules (magic resistance, physical / magic penetration) will hook in.
 */
export const DAMAGE_TYPES = ['physical', 'magical'] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

/** One hit of a damaging skill. Values are fractions (0.8 = 80%). */
export interface DamagePart {
  pAtk?: number;
  mAtk?: number;
  /** Scales with the attacker's Armor (e.g. a shield bash). */
  def?: number;
  /** Fraction of the target's missing health. */
  missingHp?: number;
  /** Flat Magical damage (Explosion!: worked out from the mana it spent). */
  flatMagical?: number;
  /** The hit isn't reduced by the target's Armor (Smite). */
  ignoreDefense?: boolean;
  /** This % more of the target's Armor is ignored, whatever the damage type (set by Focus and Aim: see Battle.nextPen). */
  pen?: number;
}

/**
 * How a skill is aimed:
 *  unit      – click a tile in range; affects the unit standing there (empty tiles allowed)
 *  self      – centered on the caster (optionally hitting everything within aoeRadius)
 *  line      – aim at a tile in range; hits the first matching unit on the straight path to it
 *  cone      – pick a direction; sets up an overwatch cone
 *  emptyTile – an empty, walkable tile (e.g. teleport)
 *  move      – a tile the unit can walk to (Dash)
 *  ground    – any tile in range; places a lasting zone there (see ZoneDef), or hits the `shape` around it (Smite)
 *  passive   – never used: always in effect while learned (Fighting Spirit)
 */
export type SkillTarget = 'unit' | 'self' | 'line' | 'cone' | 'emptyTile' | 'move' | 'ground' | 'passive';

/**
 * A lasting area on the ground (Firestorm, Blizzard). Every tile a unit enters inside it
 * hits it once; a unit that ends its turn inside is hit `endTurnHits` times.
 * A hit = `hit` damage (from the caster's stats) + `applyStatus`.
 */
export interface ZoneDef {
  /** Display name (status zones such as Burning Ground; skill zones use the skill's name). */
  name?: string;
  /**
   * Fire, ice or water. A tile holds one elemental effect at a time: a new one replaces the old there.
   * Draft spreads fire zones.
   */
  element?: ZoneElement;
  /** Tiles within this distance of the aimed tile (1.5 = a 3x3 square). */
  radius: number;
  /** How many of the caster's team's turns it lasts (it counts down at the start of each). */
  turns: number;
  /** Damage per hit (none: the zone only applies statuses, e.g. Rain, Burning Ground). */
  hit?: DamagePart;
  applyStatus: { status: string; turns: number; stacks?: number; strength?: number }[];
  /** Status stacks moved per hit, only on units that already have that status (Rain: +1 Chilled, -1 Burn). */
  shiftStatus?: { status: string; stacks: number }[];
  endTurnHits: number;
  /** Hits on every affected unit standing in it when it's placed (Firestorm, Blizzard: 1). */
  castHits?: number;
  /** What it leaves on its tiles when it runs out (Firestorm: Burning Ground). */
  leaves?: ZoneDef;
  /** Who it affects: everyone ('any', the default) or only the caster's enemies (Rain). */
  affects?: 'any' | 'enemy';
  /** Percent stat changes for affected units standing in it (Rain: -25% P.Atk and M.Atk). */
  statPct?: Partial<Stats>;
  /**
   * A wind-up (Brutalize): harmless to walk through or end a turn on; at the start of the caster's next turn it hits
   * every unit it affects standing on it once, then it's gone.
   */
  delayed?: boolean;
  /** Extra Magical damage per hit for each point of mana the skill spent (Explosion!). */
  hitPerMana?: number;
  /** The hit falls off with distance from the aimed tile, down to this share at the zone's edge (Explosion!: 1/3). */
  edgeDamage?: number;
  /** A trap (Spike Trap, Snare): unseen by the other side, which doesn't steer around it. */
  hidden?: boolean;
  /** Gone once it has hit someone (a trap springs once). */
  once?: boolean;
}

export const ELEMENTS = ['fire', 'ice', 'water'] as const;
export type ZoneElement = (typeof ELEMENTS)[number];

/**
 * Action points a skill costs. Units have 3 AP a turn: a movement AP, spent first if it's still there, and two action AP.
 *  0 – free action
 *  1 – two of them fit after a move, or one on top of a 2 AP skill by a unit that doesn't move
 *  2 – most attacks and spells: can follow a move, or a 1 AP skill
 *  3 – the whole turn: can't follow a move
 * Nothing ends the turn: it goes on while there are AP left or free actions to use.
 */
export type ApCost = 0 | 1 | 2 | 3;
export const AP_COSTS: readonly ApCost[] = [0, 1, 2, 3];

export interface ConeDef {
  /** Full width of the cone in degrees. */
  angle: number;
  /** Reach in tiles (Euclidean). Omitted = the skill's range (for 'weapon' skills, the weapon's). */
  radius?: number;
  /** Stop the enemy's movement on the tile where it is hit. */
  interrupt: boolean;
  los?: LosRule;
  /** An attack on everyone in the cone now (Fire Breath), instead of a watch (Overwatch). */
  attack?: boolean;
  /** It also covers the 8 tiles around the user, whichever way it points (Overwatch). */
  around?: boolean;
  /** A watch: this much more damage for each tile the target has moved on its way in (Set Spear: 0.2). */
  perTile?: number;
}

export interface SkillDef {
  id: string;
  name: string;
  description: string;
  target: SkillTarget;
  /** Which units the skill affects. 'any' = friend and foe alike. */
  affects: 'enemy' | 'ally' | 'any';
  /** Euclidean range in tiles (1 = orthogonal neighbours, 1.5 = includes diagonals). */
  range: number;
  minRange: number;
  /** Line requirement for the target tile (omit for melee / no requirement). */
  los?: LosRule;
  /** Turns the skill is unavailable after use (1 = can't be used next turn; 0 = every turn). */
  cooldown: number;
  /** Limited use: how many times a unit can use it in one battle (Heal, Emergency Heal). Leave out for no limit. */
  uses?: number;
  /** Action points it costs (see ApCost). */
  ap: ApCost;
  /** Mana spent on use. */
  mana: number;
  /** Spends all the user's remaining mana; `mana` is then the least it needs (Explosion!). */
  allMana?: boolean;
  /** Classification tags (see skills.json "tags"). engage / movement / weapon / free change behavior. */
  tags: string[];
  /** For 'movement' skills: range = floor(rangeScale x Movement). */
  rangeScale?: number;
  /** Damage hits, applied in order. */
  hits?: DamagePart[];
  /** Heals mAtk x the caster's M.Atk, plus missingHp x the target's missing HP (Emergency Heal). */
  heal?: { mAtk: number; missingHp?: number; maxHpPct?: number };
  /** Shield points: a fraction of the target's max HP, of its missing HP and/or of the caster's M.Atk. */
  shield?: { maxHpPct?: number; missingHpPct?: number; mAtk?: number; turns: number };
  /** `ifStatus`: only on a target that already had this one as the skill landed (Concuss). */
  applyStatus?: { status: string; turns: number; stacks?: number; ifStatus?: string; strength?: number }[];
  knockback?: number;
  cleanse?: boolean;
  /** For target 'self': affect units within this distance of the caster. For 'emptyTile' (Heroic Leap): of the tile it lands on. */
  aoeRadius?: number;
  /** For target 'emptyTile': the user steps onto a tile next to it or, while engaged, can stay where it is (Sidestep). */
  step?: boolean;
  cone?: ConeDef;
  /** For target 'ground': the zone it places. */
  zone?: ZoneDef;
  teleport?: boolean;
  /** Dash next to the target (path of at most `range` steps, diagonals allowed) before hitting it. With `teleport`: appear next to it instead. */
  charge?: boolean;
  /** Skill-tree skills: the character level needed to learn it (1 = from the start). */
  level: number;
  /** Skill-tree skills: how many ranks it has (1 + the `ranks` list in skills.json). Each rank costs a skill point. */
  maxRank: number;
  /** The skill at rank 2, 3, ... (index 0 = rank 2): `ranks[i]` from skills.json applied over the rank before. */
  higherRanks?: SkillDef[];
  /** Skill-tree skills needed first: skill id → rank (a number, or 'max'; see requiredRank in content.ts). */
  requires?: Record<string, number | 'max'>;
  /** The skill this upgrade replaces once learned (Double Strike II → Double Strike). Implies requiring it at any rank (rank 1). */
  upgradeOf?: string;
  /** Upgrades: fields taken from the skill they replace, at its rank (Blitz uses Charge's rangeScale and hits). */
  inherits?: string[];
  /** Upgrades: added to an inherited number (Blitz costs Charge's mana + 20). Each key must be in `inherits`. */
  inheritBonus?: Record<string, number>;
  /** Skills sharing a choice name exclude each other: only one of them can be learned. (Weapon trees list their own: WeaponTreeDef.choices.) */
  choice?: string;
  /** Hit with the user's weapon basic attack this many times (in place of `hits`). */
  basicAttack?: number;
  /** For `basicAttack` skills: damage multiplier for each swing in order (Double Strike: [1, 0.5]). Missing = 1. */
  basicAttackDamage?: number[];
  /**
   * Set by Battle.skillFor on weapon attacks, not in skills.json: the weapon's basic-attack ratio for each swing, its
   * P.Atk ratio against a 100% basic attack (Direct Shot 0.8; Double Strike [1, 1], whatever its own damage). Weapon
   * on-hit effects scale by it.
   */
  swingDamage?: number[];
  /**
   * Damage multiplier from the target's missing Health (Execute): 1x at full Health, growing smoothly to `max`
   * at `atHealth` of max Health and below. Uses Health before the hit; on-hit effects aren't multiplied.
   */
  missingHpBonus?: { max: number; atHealth: number };
  /** Engage the target (as the Engage tag does) only when it is within this many tiles (Basic Attack: adjacent = 1.5). */
  engageWithin?: number;
  /** Statuses put on the user before the skill resolves (never resisted). */
  selfStatus?: { status: string; turns: number; stacks?: number }[];
  /** Damage the user takes (after its own Armor) when the target survives the hits. */
  recoilIfSurvives?: DamagePart;
  /** A basic attack with switchable modes (the Bow): skill ids, the first is the default. */
  modes?: string[];
  /** Short name of a mode skill (Direct, Indirect, Melee). */
  modeName?: string;
  /** Range as a multiple of the weapon's range (needs `range` on the weapon). */
  weaponRange?: number;
  /** Cycles the user's weapon to its next mode. */
  switchMode?: boolean;
  /** Switch this status on (paying the skill's mana) or, if it's on, off again (free). */
  toggleStatus?: string;
  /** Toggles: the cooldown starts when it switches off, not when it's switched on (Soul Ignition). */
  cooldownAfterOff?: boolean;
  /** Has to be loaded: it starts each battle loaded, and each use empties it until the skill that `loads` it is used (Hand Bow Shot). */
  loaded?: boolean;
  /** The skill this one readies again; usable only while that one is empty (Reload). */
  loads?: string;
  /** The user gets a stack of this status per unit the skill hit, allies included (Heroic Leap: Heroic Guard). */
  selfStatusPerUnitHit?: { status: string; turns: number };
  /** Passives: extra Vision while Stealthed (Scout). */
  stealthVision?: number;
  /** Engage skills: may target a unit engaged with someone else, taking over that engagement (Engage). */
  stealEngagement?: boolean;
  /** After the hit, jump to the nearest other enemy within `range` of the last unit hit; each jump does `falloff` less of the full damage, stopping before one that would do none (Arcane Flux). */
  bounce?: { range: number; falloff: number };
  /** Passives: extra Movement while Stealthed (Scout). */
  stealthMovement?: number;
  /** Passives: share of missing mana regained at the start of each of the unit's turns (Mana Core). */
  manaRegenMissing?: number;
  /** Passives: statuses the unit gets on each kill (turns 0 = the rest of the battle). Never resisted. */
  onKillStatus?: { status: string; turns: number; stacks?: number }[];
  /** Passives: share of max Health healed on each kill (Bloodlust). */
  onKillHealPct?: number;
  /** Passives: extra share added to every mana cost the unit pays (Amplify: 0.5 = +50%). */
  manaCostPct?: number;
  /** Passives: lasting stat changes as fractions (Amplify: +25% M.Atk). */
  statPct?: Partial<Stats>;
  /** Passives: opportunity attacks also apply this status, stop the target where it is and take its unspent movement AP (Lockdown). */
  opportunityPin?: { status: string; turns: number };
  /** Passives: a debuff put on an enemy that fails (resisted, or its chance to apply missed) is rolled once more (Afflictor). */
  rerollStatus?: boolean;
  /** Passives: what a supporting Mage spell also gives each ally it's used on, not the caster (Surge). */
  allySpellStatus?: { status: string; turns: number; stacks?: number };
  allySpellShield?: NonNullable<SkillDef['shield']>;
  /** Stops the bleeding of a fallen ally next to the user (Stabilize): aimed at the body, and never on the skill bar. */
  stabilize?: boolean;
  /** Passives: Strategic Layer Health lost after a battle is multiplied by this (Iron Will: 0.5). */
  injuryRatio?: number;
  /** Passives: +this share of Armor per share of missing HP (Iron Will: 1 = +1% per 1%). */
  /** Passives: every attack of the unit's puts the status of `skill` on the enemy it hits, as strong as at the unit's rank of it, for `turns`, and `skill` itself for `ownTurns` (Deep Dents: Sunder's). */
  attackStatus?: { skill: string; turns: number; ownTurns: number };
  /** Passives: the damage the unit does to its own side changes by this share (Gentle Hand: -0.5). */
  allyDamage?: number;
  /** Enemies next to the unit don't lower its attack (Spacing; Room to Swing). */
  roomToSwing?: boolean;
  /** More damage to the enemy the unit is engaged with, by this share, while no other enemy is next to it (Single Combat: 0.15). */
  duelBonus?: number;
  /** Each attack on the same enemy in a turn deals `step` more than the last, up to `max` (Rhythm). */
  rhythm?: { step: number; max: number };
  /** The first enemy to walk, charge or leap next to the unit each turn takes its basic attack at this share, for free, while it isn't engaged (Keep Away: 0.5). */
  stepAttack?: number;
  /** Shots (see Battle.isShot) spend the unit's movement AP last, so it can still move after one (Light Feet). */
  shotsKeepMove?: boolean;
  /** While it hasn't moved this turn, the unit's shots reach this many tiles further, and cover doesn't weaken them (Steady: 1). */
  steadyRange?: number;
  block?: number; // this share less damage from the enemy it's engaged with or, while it isn't engaged, from projectiles (Block: 0.25)
  defensePerMissingHp?: number; // + this share of base Armor (stats) per share of missing HP, flat
  /** For target 'ground' without a zone: the tiles it hits around the aimed tile ('cross' = the tile and its 4 neighbours). */
  shape?: 'cross';
  /** Damage multiplier against units with a unit tag (Smite: x1.5 against Evil). */
  bonusVsTag?: { tag: string; mult: number };
  /** Status stacks moved on targets that already have that status (Draft: +1 Burn on burning targets). */
  shiftStatus?: { status: string; stacks: number }[];
  /** Fire zones on the tiles hit spread to every tile within this distance of them, keeping their duration (Draft). */
  spreadFire?: number;
  /** After hitting the target, push it this many tiles in a direction the user picks (Sonic Boom). */
  push?: number;
  /** After the first strike, break away for free and charge this many more targets, one after another, each within range of where you landed (Blitz). */
  followUp?: number;
  /** Only on an engaged target (engaged with someone else), from one of the 3 tiles behind it (Backstab). */
  backstab?: boolean;
  /** Extra Physical Penetration % on this skill's hits, combined multiplicatively with the user's own. */
  pPenPct?: number;
  /** The unit right behind the target (away from the user) takes this share of the user's basic attack (Power Strike: 1 = 100%). */
  pierce?: number;
  /** 'weapon' skills that reach as far as the weapon: added to its range (Circle Swing (Spear), Butt Strike: -0.5; Hook: 1). */
  weaponRangeBonus?: number;
  /** Heals the user for this share of the damage its hits deal (Life Drain). */
  lifeSteal?: number;
  /** Pulls each target this many tiles toward the user (Luring Song), stopping when something is in the way. */
  pull?: number;
  /**
   * Also hits up to `count` other enemies within `range` of the user, nearest first (Many Heads, Tail Spikes), with `hits`
   * (default: the skill's). Without a range: ones it could be aimed at itself (Scatter).
   */
  extraTargets?: { count: number; range?: number; hits?: DamagePart[] };
  /** Line skills: hits every unit on the line instead of the first (Keening). */
  pierceLine?: boolean;
  /** Line skills: the line is always this many tiles long, past the tile aimed at if that's nearer (Impale: 2). */
  lineLength?: number;
  /** 'weapon' skills that reach as far as the weapon: at most this far (Snap Shot: 3). */
  maxRange?: number;
  /** Charges: the most tiles it can run, when that isn't its range (Lunge: 2). */
  dash?: number;
  /** Charges: each hit gains this share of P.Atk for each tile run (Lunge: 0.3). */
  dashDamage?: number;
  /** It's a basic attack too, for what makes those free (Hand Bow Shot with In the Zone, Serial). */
  countsAsBasic?: boolean;
  /** It throws the user's off hand: none of that one's skills can be used for the rest of the battle (Dagger Throw). */
  throwsOffhand?: boolean;
  /** Gives the user back this share of its max mana (Meditate: 0.2). */
  restoreMana?: number;
  /** Every enemy on the map with one of these statuses gets what its last stack would turn into, unresisted (Flashpoint: Burn explodes, Chilled freezes). */
  setsOff?: string[];
  /** Passives: changes the mana the first spell after moving costs (Manaflow: -0.25). */
  moveManaPct?: number;
  /** Brings `count` units of enemy type `type` onto the field: next to the user, or where the fallen lie within `radius` (Raise Dead). `label`: what they are, for the text ("Skeletons"). `ground`: with fewer bodies than that near, it raises up to that many from the earth beside it. */
  summon?: { type: string; count: number; from: 'adjacent' | 'corpses'; radius?: number; healthPct?: number; label: string; ground?: number };
  /** Can't be used while the user has one of these statuses (Regenerate: Burn). */
  blockedBy?: string[];
  // Passives of enemy types:
  /** Starts every battle Stealthed (Lurk, Ambush). */
  startStealth?: boolean;
  /** Starts every battle with this status (a Gargoyle's Statue: Dormant). */
  startStatus?: string;
  /** Attacks from Stealth deal this much more (Ambush: 0.5). */
  stealthStrikeBonus?: number;
  /** More damage against an enemy an ally of the user stands next to (Pack Tactics: 0.2). */
  flankBonus?: number;
  /** Less damage from projectiles (Stony Hide: 0.2). */
  projectileResist?: number;
  /** Less Physical damage (Incorporeal: 0.5). */
  physicalResist?: number;
  /** Heals this share of max Health at the start of each of its turns, unless hit by a skill tagged `regenBlockedBy` since its last turn. */
  regenPct?: number;
  regenBlockedBy?: string;
  /** Once a battle, a blow that would drop it leaves it at 1 Health instead (not from a skill tagged "holy"). */
  surviveLethal?: boolean;
  /** Immune to debuffs (Unstoppable). */
  debuffImmune?: boolean;
  /** Never flees or surrenders (Fanatic). */
  fanatic?: boolean;
  /** At the start of its turn (every `every` turns, from the first), gains this status (Nimble Escape, Aggressive). */
  turnStatus?: { status: string; turns: number; every?: number };
  /** Movement points to enter these terrains instead of their usual cost (Swamp Strider). */
  terrainCosts?: Partial<Record<string, number>>;
  /** All ground costs it what grass does, and cover and ledges don't hold it up (Flight, Spider Climb). */
  lightFooted?: boolean;
  /** Moves through tiles with units on them ('units'), or units and rock, walls and buildings too ('all'), without stopping there. */
  passThrough?: 'units' | 'all';
  /** On death, `count` copies of it (or units of `type`) with `healthPct` of its max Health appear around it (Split). Units spawned so don't. */
  onDeathSpawn?: { type?: string; count: number; healthPct: number; name?: string };
  /** At the start of its turn, every enemy within `radius` gets `status` (Aura of Dread; resisted as usual). */
  aura?: { status: string; turns: number; radius: number };
}

export type SkillTab = string;

export interface SkillTreeDef {
  id: string;
  name: string;
  tab: SkillTab;
  skills: string[];
}

/** What a weapon teaches: tree skills that can only be learned, and kept, with that weapon in hand. */
export interface WeaponTreeDef {
  weapon: string;
  skills: string[];
  /** Groups of its skills of which only one can be learned. */
  choices: string[][];
}

export const BODY_MODELS = ['m1', 'm2', 'm3', 'm4', 'f1', 'f2', 'f3', 'f4'] as const;
export type BodyModel = (typeof BODY_MODELS)[number];
/** Body models only enemies use (bandits). */
export const ENEMY_MODELS = ['b1', 'b2', 'b3', 'b4', 'g1', 'g2', 'g3', 'o1', 'o2', 's1', 's2', 'k1', 'l1', 'n1', 'r1', 'z1', 'h1', 'w1', 'v1', 'v2', 'd1'] as const;
export type EnemyModel = (typeof ENEMY_MODELS)[number];
export type UnitModel = BodyModel | EnemyModel;

export const SEXES = ['male', 'female'] as const;
export type Sex = (typeof SEXES)[number];
export const SKIN_TONES = ['pale', 'light', 'fair', 'olive', 'lightBrown', 'brown'] as const;
export type SkinTone = (typeof SKIN_TONES)[number];
export const HAIR_STYLES = {
  male: ['crewCut', 'bowlCut', 'permed', 'tied', 'longLoose', 'topknot', 'shaggy', 'sidePart', 'buzzCut', 'spiky'],
  female: [
    'bobCut', 'ponytail', 'crownBraid', 'downWithBangs', 'braided', 'bun',
    'longStraight', 'longWaves', 'curtainBangs', 'twinTails', 'halfUp', 'sideShave', 'wavyLob', 'pixieCut',
  ],
} as const;
export type HairStyle = (typeof HAIR_STYLES)[Sex][number];
export const HAIR_COLORS = ['black', 'darkBrown', 'brown', 'auburn', 'red', 'blonde', 'ash'] as const;
export type HairColor = (typeof HAIR_COLORS)[number];
export const FACE_COUNT = 8;
/** Head shapes (src/art/unitArt.js HEAD_SHAPES); each sex has its own take on each. */
export const FACE_SHAPES = ['normal', 'narrow', 'wide'] as const;
export type FaceShape = (typeof FACE_SHAPES)[number];
/** Men's facial hair (src/art/unitArt.js lookModel). */
export const FACIAL_HAIR = ['none', 'stubble', 'beard', 'moustache'] as const;
export type FacialHair = (typeof FACIAL_HAIR)[number];

/** A custom look, drawn at runtime by src/art/unitArt.js. */
export interface Look {
  sex: Sex;
  skin: SkinTone;
  /** Expression, 1-8 (src/art/unitArt.js EXPRESSIONS; shared by both sexes, drawn differently for each). */
  face: number;
  /** Head shape; missing (preset looks) = 'normal'. */
  faceShape?: FaceShape;
  /** Men only; missing (preset looks) = clean-shaven. */
  facial?: FacialHair;
  hair: HairStyle;
  hairColor: HairColor;
}

export interface Appearance {
  /** Color of the unit's base (the disc it stands on) and of an adventurer's clothes. */
  color: string;
  /** Body model drawn for enemies (src/art/unitArt.js), dressed in its armor. */
  model?: UnitModel;
  /** Custom look (adventurers). Used instead of `model` when present. */
  look?: Look;
}

export const MONSTER_KINDS = [
  'rat', 'slime', 'wolf', 'dog', 'worg', 'hellhound', 'cat', 'boar', 'bear', 'owlbear', 'spider', 'broodmother', 'crab',
  'harpy', 'griffon', 'manticore', 'basilisk', 'wyvern', 'dragon', 'hydra', 'werewolf', 'troll', 'ogre', 'giant',
  'minotaur', 'golem', 'gargoyle', 'imp', 'demon', 'wraith', 'banshee', 'lich', 'human',
] as const;
/** How a monster is drawn (src/art/unitArt.js monsterSvg); 'human' types are drawn as people. */
export type MonsterKind = (typeof MONSTER_KINDS)[number];

/**
 * How an enemy type fights (see ai.ts):
 *  beast  – acts alone, goes for the nearest target, flees when hurt
 *  tribal – fights as a group in a loose formation; the whole group may flee
 *  human  – fights tactically, flees from danger, surrenders when it can't escape (can be taken prisoner)
 *  evil   – spirits and demons: no self-preservation, goes for kills
 */
export type EnemyAi = 'beast' | 'tribal' | 'human' | 'evil';
export const ENEMY_AIS: readonly EnemyAi[] = ['beast', 'tribal', 'human', 'evil'];

/** An enemy type from enemies.json: fixed stats, no levels and no growth. */
export interface EnemyDef {
  id: string;
  name: string;
  /** Its kind of creature (enemies.json categories): wildlife, monster, tribe, undead, fiend, construct or human. */
  category: string;
  /**
   * The level of adventurer who is its even match one on one (humans: the level they're written as): shown on it, and
   * a prisoner's level.
   */
  level: number;
  /** Design (tools/balance/bestiary.sim.ts): how many of the unit type (enemies.json unit) it's worth in a fight. */
  worth?: number;
  /** Design: the shape of its stats, before they're scaled to its worth. */
  shape?: Partial<Stats>;
  /** Humans: the adventurer it's written as (talent C): its stats are that adventurer's, its loadout its gear and skills. */
  adventurer?: { build: string; weapon: string; offhand?: string; armor: string | null; quality: QualityId };
  /** A word on its size or kind ("40 kg", "a trained soldier for hire"). */
  size?: string;
  /**
   * How much its value counts in the strength model (src/game/power.ts), for what its stats don't show (skills,
   * speed, how it fights): measured in battle, times powerEstimate. 1 = its stats alone.
   */
  power: number;
  /** The part of power that is an estimate, for abilities not built yet (missing = 1). */
  powerEstimate?: number;
  /** How it fights. */
  ai: EnemyAi;
  /** The great beasts: what an Assault on one's home calls it ("Lair", "Eyrie"). */
  lair?: string;
  /**
   * How dangerous it is in each quest type next to a plain fight (its power is multiplied by this). Types left out go by
   * the quest type's average (questTypes.threatScale in guild.json). Measured by tools/balance/typefit.sim.ts.
   */
  threat?: Partial<Record<QuestType, number>>;
  /** Monsters: public/art/monsters/<type id>.svg, drawn as `kind` in `color` (tools/generate-art.mjs).
   *  Humans: body models to pick from (default: the adventurer models). */
  /** How it's drawn; scale: its height in battle beside a person's (1, the default). */
  art: { kind: MonsterKind; color?: string; models?: UnitModel[]; scale?: number };
  stats: Stats;
  /** First skill = basic attack (for types with a weapon, the weapon's basic attack comes first). */
  skills: string[];
  /** Humanoid types: the gear they can turn up with (one is picked per enemy). Empty = fights with its body. */
  loadouts: EnemyLoadout[];
  /**
   * Quality of their gear: for show, and for what they leave (enemies' stats are their type's alone). A human's is rolled
   * by level instead (enemies.json loot.humanGear).
   */
  gearQuality: QualityId;
  /** 'basic' = only the weapon's basic attack; 'all' = every weapon skill. */
  weaponSkillUse: 'basic' | 'all';
  /** Unit tags ("evil"): see enemies.json "unitTags". Skills can do more against some (Smite vs Evil). */
  tags: string[];
  /**
   * What each one leaves behind besides its gear: whatever of it is worth something (none for some of those who carry
   * weapons; see game/loot.ts).
   */
  drops: DropDef[];
  /** Its abilities as designed: built ones name a skill; the rest are skills to make or mechanics the engine needs. */
  abilities: EnemyAbility[];
}

/** One of an enemy type's abilities as designed (enemies.json abilities). */
export interface EnemyAbility {
  name: string;
  does: string;
  /** A skills.json id it fights with. */
  skill?: string;
  /** A skill still to make, on existing mechanics. */
  new?: boolean;
  /** Something the engine doesn't do yet. */
  mechanic?: string;
}

/** An encounter group (enemies.json groups): its members, each from its smallest to its largest count. */
export interface EnemyGroup {
  id: string;
  name: string;
  members: { type: string; min: number; max: number }[];
}

/** One way a humanoid enemy type can be equipped. */
export interface EnemyLoadout {
  /** Display name ("Bandit Thug"). */
  name: string;
  weapon: string;
  /** What's in its other hand; missing = nothing. */
  offhand?: string;
  /** Armor type; missing = no armor. */
  armor?: string;
  /** Extra skills this loadout fights with. */
  skills: string[];
  /** How often it turns up, relative to the type's other loadouts (default 1). Ranged ones are rarer. */
  weight: number;
}

/** Traits an adventurer can have (see traits.ts). */
export const TRAIT_IDS = [
  // Battle
  'professional', 'cowardly', 'hot_headed', 'slow_to_anger', 'loyal', 'loner', 'quick_learner', 'veteran',
  'devout', 'superstitious', 'northerner', 'manslayer', 'manhunter', 'hulking', 'shieldmate',
  'brawny', 'duelist', 'bookworm', 'hedge_witch', 'mender', 'nimble', 'predator', 'hunter',
  // Non-battle
  'ascetic', 'highborn', 'glutton', 'heavy_drinker', 'restless', 'apathetic', 'glory_hound', 'hardy', 'frail',
  'friendly', 'stubborn', 'materialistic', 'grumbler', 'life_of_the_party',
  'wanderlust', 'homesick', 'wayfinder', 'camp_cook', 'forager', 'watchful', 'strong_back', 'handy', 'haggler',
] as const;
export type TraitId = (typeof TRAIT_IDS)[number];

/** A party member (Adventurer) or an enemy. Adventurers' stats come from level + weapon. */
export interface Character {
  id: string;
  name: string;
  level: number;
  xp: number;
  /** Enemies only: the enemies.json type. Their stats and skills come from that type. */
  enemyType?: string;
  /** Equipped weapon (missing / null = Unarmed). Monsters fight with their bodies and never have one. */
  weapon?: Gear | null;
  /** What's in the other hand (missing / null = nothing). Always empty while the weapon takes both hands (see `wear`). */
  offhand?: Gear | null;
  /** Equipped armor (missing / null = No Armor). */
  armor?: Gear | null;
  /**
   * Adventurers other than the leader: personal wealth in gold (missing = 0), from the pay they receive (wages, loot
   * cuts). They spend it on upgrading their own gear (wealth.ts). It goes with them if they leave.
   */
  wealth?: number;
  /**
   * Adventurers: their relationship with the player's party, 0-100 (missing = 0). It moves while they're a contract
   * member or a slave (quests, showmatches and camping together, low Morale, pay, drinks, gifts), lowers a contract
   * member's demands on renewal and drives a slave's Obedience, and they keep it wherever they go: the guild hall, a
   * rival party, the slave market.
   */
  relationship?: number;
  /** The last day the player's party bought them a drink at the guild (guildDrink: once a day). */
  drinkDay?: number;
  /** Skills picked from the skill trees, in the order learned (weapon skills are always available). */
  skillIds: string[];
  /** Adventurers: ranks above 1 of learned tree skills (skill id → rank; a learned skill not listed is rank 1). */
  skillRanks?: Record<string, number>;
  /** Adventurers: what they had learned with each weapon they don't hold now (weapon id → skill id → rank): learned again when they take it up (see `wear`). */
  weaponSkills?: Record<string, Record<string, number>>;
  /** Adventurers: passive skills picked on the Passives tab, one per slot (a slot opens at each of passives.levels). */
  passiveIds?: string[];
  appearance: Appearance;
  /** Adventurers: talent grade per growing stat (rolled at creation). Missing = C (100% growth). */
  talents?: Talents;
  /** Adventurers: skill points invested per stat (Body tab). Each adds 2x the stat's base growth per level. */
  body?: BodyInvestment;
  /** Adventurers: the battle skill bar, slot by slot (10 per page, hotkeys 1-0; null = empty slot). */
  skillBar?: (string | null)[];
  /** Last selected mode of a weapon with modes (a mode skill id, e.g. "indirect_shot"). Kept between battles. */
  weaponMode?: string;
  /** Party members only: how they are bound to the party. */
  contract?: Contract;
  /** Strategic Layer: 0-100, separate from battle HP. Below 100 = injured (can't go on quests). Missing = 100. */
  health?: number;
  /** Strategic Layer: 0-100. Missing = the starting morale (guild.json condition.startingMorale). */
  morale?: number;
  /** Adventurers: lasting traits. */
  traits?: TraitId[];
  /**
   * Traits of `traits` the party doesn't know about yet: an adventurer met in the guild, a rival party or the slave
   * market shows none of theirs until each first takes effect (see game/traits.ts revealTrait). Missing = all known.
   */
  hiddenTraits?: TraitId[];
  /** Party members: nights in a row spent in the city (reset by a night on the road; Wanderlust). Missing = 0. */
  cityNights?: number;
}

// ---- management: contracts, the guild, Arch City ----------------------------------------

/** Party and quest ranks, best first. */
export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';
export const RANKS: readonly Rank[] = ['S', 'A', 'B', 'C', 'D'];
/** An adventurer's own rank, from their level (the same letters as party ranks). */
export type AdventurerRank = 'S' | Rank;

/**
 * main      – the party's leader, the player's character: no contract to run out, can't be dismissed (see leader.ts).
 * contract – permanent member under a negotiated contract (weekly pay, loot cut, term; food & lodging always included).
 *             The UI calls them contract members.
 * slave     – permanent member bought at the market or registered from a prisoner: no pay, but needs food & lodging.
 */
export type Contract =
  | { type: 'main' }
  | {
    type: 'contract';
    /** Gold paid every 7th day. */
    basePay: number;
    /** % of each quest reward. */
    lootPct: number;
    termWeeks: number;
    startDay: number;
    /** The contract runs out on this day; renew it within the grace period or they leave. */
    endDay: number;
    /** How demanding they are (1 = average). */
    greed: number;
    /** Wages earned under earlier terms since the last payday (a renewal carries them over), paid on the next payday. */
    carriedWages?: number;
    /**
     * A Party Member: permanent (no term: endDay is ignored), on the least pay and cut anyone at their level would
     * take, adjusted automatically as they level. Firing them costs renown and halves their relationship.
     */
    permanent?: true;
  }
  | {
    type: 'slave';
    price: number;
    origin: 'market' | 'prisoner';
    /** 0-100 (in quarter points). Below 100, battle stats and price drop (see combatPenalty, slavePrice). */
    obedience: number;
    /** Their personality, as a contract member's greed (missing = 1). It set the relationship they started at. */
    greed?: number;
  };

/** Terms of a contract while negotiating. */
export interface ContractTerms {
  basePay: number;
  lootPct: number;
  termWeeks: number;
}

/** A member of a rival party: a full adventurer, simulated day by day (guild.ts). */
/** A member of a rival party. Slaves have a slave's contract on their character; everyone else none. */
export interface RivalMember {
  character: Character;
  /** How demanding they are (1 = average): their personality. */
  greed: number;
}

export interface RivalParty {
  id: string;
  name: string;
  renown: number;
  /** Rank at the last ranking update (ranks come from leaderboard position). */
  rank: Rank;
  members: RivalMember[];
  founded: number;
  wins: number;
  losses: number;
  /** Day of the last quest, and what happened. */
  lastDay: number;
  last: string;
  /** First day of the current stretch below its rank's renown threshold (0 = not below). */
  belowSince?: number;
  /** The party's own gold: its share of rewards, less wages, upkeep and whoever it buys. */
  gold: number;
  /** One of the few that keep slaves. */
  slavers?: true;
  /** Its leader (a member's character id). */
  leader?: string;
}

/** An unaffiliated adventurer at the guild: can be signed to a contract. */
export interface FreeAdventurer {
  character: Character;
  /** How demanding they are (1 = average). */
  greed: number;
  /** Offers they'll still hear before walking away from the table. */
  patience: number;
  /** They won't negotiate again before this day. */
  refusedUntil: number;
  /** They quit a party at low Morale: they live on in the city, but stay out of the guild hall until they feel better (contracts.ts quitter). */
  lyingLow?: true;
}

/**
 * What a quest asks of the party (see src/game/objective.ts). More types are coming (docs/plans/v0.3-quest-types.md).
 * Bounty Hunts and Treasure Hunts are special quests: the Hunter's Guild offers them (src/game/huntersGuild.ts), the
 * board never posts them, and they earn no renown.
 */
export type QuestType = 'subjugation' | 'collect' | 'explore' | 'assault' | 'defense' | 'bounty' | 'treasure';
export const QUEST_TYPES: readonly QuestType[] = ['subjugation', 'collect', 'explore', 'assault', 'defense', 'bounty', 'treasure'];
/** The special quest types (the Hunter's Guild's), never posted on the board. */
export const SPECIAL_QUEST_TYPES: readonly QuestType[] = ['bounty', 'treasure'];

/**
 * How a quest went, for the report at the city gate (GameState.questReport). Gold, renown and the full amounts are
 * the party's whole reward (before members' cuts).
 */
export interface QuestReport {
  title: string;
  rank: Rank;
  type: QuestType;
  /** How the battle ended: the enemy driven off, the party got out, or it fell. */
  ending: 'victory' | 'left' | 'defeat';
  /** 0-1: how much of the quest was done. */
  completion: number;
  /** 0-1: the share of the reward it earned (completion / the type's fullAt, at most 1). */
  share: number;
  success: boolean;
  gold: number;
  fullGold: number;
  /** Renown gained (negative: lost, deaths included). */
  renown: number;
  fullRenown: number;
  /** The quest's whole report, line by line (injuries, XP, loot, the way home). */
  lines: string[];
  /** Members who died in its battle. */
  deaths?: number;
  /** Bounty and Treasure Hunts: the gold what came home is worth (the prisoners, or the treasure), and all it could be. */
  prize?: { got: number; full: number };
  /** Fought, but the party isn't back yet: the gold and renown are what it gets once it is (completeQuest in city.ts). */
  pending?: boolean;
}

export interface Quest {
  id: string;
  /** What it asks of the party (objective.ts). */
  type: QuestType;
  title: string;
  /** Its rank on the Quest Board. A special quest has none of its own: this is the one of board quests as dangerous, and nothing goes by it. */
  rank: Rank;
  /** The party level its enemies are a typical quest for (for sorting and show). */
  stage: number;
  reward: number;
  renown: number;
  /** Days the trip takes there and back (what the travel bonus pays for). */
  days: number;
  /** Where it is: a quest site on the regional map (src/data/region.ts). */
  place: string;
  /** Last day it can be accepted. */
  expires: number;
  description: string;
  /** A promotion quest: completing it raises the party to the quest's rank. */
  promotion?: boolean;
  /** Enemy types it sends against the party (enemies.json ids, its group's leader first): the types in `mix`. */
  foes?: string[];
  /** How many enemies it sends (the sum of `mix`). */
  count: number;
  /** Its encounter group (enemies.json groups id). */
  group: string;
  /** The enemies it sends: how many of each type (the group's mix, scaled for its quest type). */
  mix: Record<string, number>;
  /** Collect Resources: the resource it asks for (questTypes.collect.resources in guild.json). */
  resource?: string;
  /** Bounty Hunt: the name of the band's ringleader, the strongest of its enemies (or of the outlaw, if there's only one). */
  target?: string;
  /** Bounty and Treasure Hunts pay no gold (`reward` 0): what the band is worth with everyone who can surrender taken prisoner, or all of the treasure. */
  worth?: number;
}

/** A custom recruit the guild is looking for (GameState.scouting). */
export interface Scouting {
  /** The adventurer as designed (level 1): they join the party once found. */
  character: Character;
  /** Renown paid for the search. */
  cost: number;
  /** The day they're found and join (or wait for room in the party). */
  readyDay: number;
}

/** What the party still owes the Estate Office on a residence. */
export interface ResidenceLoan {
  /** Gold left to pay, all of it (what the loan costs included). */
  owed: number;
  /** Paid each payday (the last one: what's left). */
  payment: number;
}

export interface NewsItem {
  day: number;
  text: string;
}

export interface GuildState {
  rivals: RivalParty[];
  pool: FreeAdventurer[];
  board: Quest[];
  news: NewsItem[];
}

/** Someone for sale (slave market) or held for judgement (prisoners). */
export interface Offer {
  character: Character;
  price: number;
  /** Slaves for sale: their Obedience (0-100), kept when bought. Prisoners have none: they count as 0. */
  obedience?: number;
  /** Their personality (1 = average; missing = 1): sets the relationship they start at as a slave (slaveRelationship). */
  greed?: number;
  /** Prisoners: their wanted level (1-5, enemies.json loot.wanted), which sets the bounty and whether they may be enslaved. */
  wanted?: number;
}

export interface MarketState {
  /** Slaves for sale. Their `price` is their value; the asking price is value x priceIndex. */
  slaves: Offer[];
  /** Supply and demand: multiplies every price at the market (1 = usual). */
  priceIndex: number;
}

export interface Progress {
  victories: number;
  defeats: number;
}

/** What the party carries on the road (see src/game/cargo.ts for the room it takes). */
export interface TravelPack {
  /** Supplies: one feeds a member for a night camped on the road. */
  supplies: number;
  /** Loot and gear picked up on the road: they go to the stash once the party is back in the city. */
  loot?: Item[];
}

/**
 * The party out on the regional map (src/data/region.ts): at a node, or partway along the road (or sea lane) from it to
 * a neighbouring node.
 */
export interface Travel {
  /** The node the party is at, or the one it is coming from. */
  at: string;
  /** The node it is heading to along the road from `at` (missing = at `at`). */
  to?: string;
  /** Hours travelled from `at` toward `to`. */
  along?: number;
  /** Who is travelling (character ids): the lineup when it set out, less anyone lost on the way. */
  members: string[];
  /** The carriage they took, as it was when they set out (work finished at the Workshop since waits for it in the city). */
  carriage?: Carriage;
  /** The quest's battle has been fought (won or lost): the party is heading home. */
  fought?: boolean;
  /** Set out without a quest: one accepted meanwhile waits until the party is back and sets out again. */
  roaming?: boolean;
  /** What sponsors owe for kills and prisoners on this journey (count of them), paid once the party is back (sponsors.ts). */
  sponsorOwed?: { id: string; gold: number; count: number }[];
  /** Hours travelled on roads and paths since the last roll for an encounter (see encounters.ts). */
  encounterHours?: { road: number; path: number };
  /** A group the party has met and not yet fought or passed by. */
  encounter?: TravelEncounter;
}

/** An enemy group met on the regional map (src/game/encounters.ts). */
export interface TravelEncounter {
  /** The place it was met near: on a path, the quest site it leads to (whose groups it came from); on a road, the nearest. */
  site: string;
  group: string;
  mix: Record<string, number>;
  /** It came looking for a fight (the party's expected score against it was below travel.encounters.engageBelow). */
  hostile: boolean;
  /** Met on a path into the wild (else on a road). */
  path?: boolean;
  /** It came looking for a fight and the party failed to get away: the only way on is to fight it, ambushed. */
  caught?: boolean;
}

export type GameSpeed = 'normal' | 'slow' | 'verySlow';
export type LayerDifficulty = 'normal' | 'hard' | 'veryHard';
export const GAME_SPEEDS = ['normal', 'slow', 'verySlow'] as const;
export const LAYER_DIFFICULTIES = ['normal', 'hard', 'veryHard'] as const;

/** A campaign's difficulty (src/game/campaign.ts): chosen when it starts, kept in its save. */
export interface CampaignSettings {
  /** Game Speed: XP and renown gained. */
  speed: GameSpeed;
  /** Strategy Layer: gold earned. */
  strategy: LayerDifficulty;
  /** Tactical Layer: enemy strength. */
  tactics: LayerDifficulty;
}

export interface GameState {
  progress: Progress;
  /** Difficulty, fixed for the campaign. */
  campaign: CampaignSettings;
  /** Day 1 is the first day in Arch City. */
  day: number;
  gold: number;
  partyName: string;
  renown: number;
  rank: Rank;
  /** The party's leader, the player's main character. If they die, the player names another (leader.ts). */
  mainId: string;
  /** Everyone in the party: main character, contract members and slaves. */
  party: Character[];
  /** Ids of the members who go on the next quest (at most MAX_PARTY_SIZE). */
  lineup: string[];
  guild: GuildState;
  market: MarketState;
  /**
   * Enemies taken prisoner on the last quest, waiting at the city gate: each must be registered (turned in for a bounty or
   * registered as the party's slave) before the party goes on. The party never keeps prisoners.
   */
  prisoners: Offer[];
  /** The party's stash: loot, gear to sell, and pieces made for the main character that they aren't wearing. */
  inventory: Item[];
  /** Items put up for sale at the Marketplace, top first (sold by members on Marketplace duty). */
  marketplace: Item[];
  /** Gear ordered from the Smithy, in queue order (the first few are being worked on). */
  smithyOrders: SmithyOrder[];
  /** The party's carriage (missing = none yet), and work ordered on it from the Workshop (src/game/workshop.ts). */
  carriage?: Carriage;
  workshopOrders: WorkshopOrder[];
  /** How the last quest went, shown at the city gate when the party gets back (cleared once seen). */
  questReport?: QuestReport;
  /** The quest the party has accepted and not yet completed (fought, and the party back in the city). */
  quest: Quest | null;
  /** Day the party last came back from a quest, and who went. */
  lastQuestDay: number;
  questMembers: string[];
  /** What each member does on days they aren't on a quest (by character id; 'auto', or missing: they pick each day, see scheduleOf and activityOf). */
  schedule: Record<string, 'auto' | 'recover' | 'training' | 'minorQuests' | 'dayOff' | 'marketplace'>;
  /** Food quality for each member the party feeds (by character id; missing = food.default in guild.json): 'none' is No Food. */
  food: Record<string, 'none' | 'poor' | 'common' | 'fine' | 'luxury'>;
  /** Where each housed member sleeps in the city (by character id; missing = their default, see defaultLodging): outside (No Lodging), the stables, an inn tier or an owned residence. */
  lodging: Record<string, 'outside' | 'stables' | 'standard' | 'highEnd' | 'luxury' | 'outer' | 'outer2' | 'middle' | 'inner'>;
  /** A church blessing on the next quest: +this % to every battle stat of everyone who goes (0 or missing = none). */
  blessing?: number;
  /** Day each member was last healed at a church (by character id): they can't be healed again for churches.healCooldownDays. */
  healedDay?: Record<string, number>;
  /** Day the party last bought a round of drinks (once, the day it's back from a quest). */
  drinksDay: number;
  /** First day of the current stretch below the rank's renown threshold (0 = not below). A full week drops a rank. */
  belowRankSince: number;
  /** City rings where the party owns a residence. */
  residences: ('outer' | 'outer2' | 'middle' | 'inner')[];
  /** Loans on residences bought with one (missing = none): see ResidenceLoan. */
  loans?: Partial<Record<'outer' | 'outer2' | 'middle' | 'inner', ResidenceLoan>>;
  /** The hour of the day (6 = dawn, when every day starts; 20 = dusk, when travel stops). Missing = dawn. */
  hour?: number;
  /** The party out on the regional map (missing = in the city). */
  travel?: Travel;
  /** What the party carries on the road (missing = nothing). See src/game/cargo.ts. */
  pack?: TravelPack;
  /** A custom recruit the guild is looking for (scouting.ts): who, the renown paid, and the day they're found. */
  scouting?: Scouting;
  /** Showmatches against rival parties (showmatch.ts): the day of the last one with each rival (by id), and the record. */
  showmatch?: { last: Record<string, number>; won: number; lost: number };
  /** The Hunter's Guild's special quests on offer to the party (huntersGuild.ts). */
  specialQuests: Quest[];
  /** This campaign's sponsors (sponsors.ts), rolled when it starts: who they are, and what they pay for. */
  sponsors: Sponsor[];
  /**
   * The party's sponsor (sponsors.ts): which one, the day they signed, the gold they've paid, and the contract's
   * current term: its pay (gold each time, after the campaign's cut) and the day it ends (it renews then, or lapses).
   */
  sponsor?: { id: string; since: number; paid: number; pay: number; termEnds: number };
  /** No new sponsor signs before this day (after a sponsorship ended). */
  sponsorFreeDay?: number;
  /** Messages for the player (newest last). */
  log: NewsItem[];
}

/**
 * What a sponsor pays for: every payday, each quest completed (of `types`, if listed), each kill of `ai` enemies,
 * each prisoner taken, each showmatch won.
 */
export const SPONSOR_PAYS = ['payday', 'quest', 'kill', 'capture', 'showmatch'] as const;
export type SponsorPays = (typeof SPONSOR_PAYS)[number];

/** A sponsor (sponsors.ts), rolled for each campaign from guild.json sponsors: who, from what renown, and what they pay for. */
export interface Sponsor {
  id: string;
  name: string;
  /** Who they are, under the name ("Shipping Magnate"). */
  title: string;
  /** They offer (and stay) from this renown. */
  minRenown: number;
  pays: SponsorPays;
  /** pays quest: only these quest types (missing: any quest). */
  types?: QuestType[];
  /** pays kill: enemies of this AI kind. */
  ai?: EnemyAi;
  /** Gold each time at the lowest renown (the contract's pay grows with the party's renown and rank). */
  gold: number;
}
