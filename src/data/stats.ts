// Loads and validates the stat tuning file (stats.json). Validation runs at
// startup and in the tests, so a typo in the file fails loudly with a clear message.
import raw from './stats.json';
import { PEN_KEYS, STAT_KEYS, TALENT_GRADES, type Stats, type Talent, type StatKey } from './types';

export interface VisionRules {
  /** Off = the whole map is visible (no fog of war). */
  enabled: boolean;
}

export interface RangeRoundingRules {
  /** Ranges >= this use distance rounded to the nearest tile; smaller ranges are exact. */
  fromRange: number;
}

/** Movement points to enter a tile of each kind (every other open ground costs what grass does). */
export interface MovementCosts {
  grass: number;
  /** Roads and bridges: quicker than grass. */
  road: number;
  crops: number;
  undergrowth: number;
  /** Rubble, and the loose stones of a mountainside. */
  rubble: number;
  snowdrift: number;
  mud: number;
  /** Shallow water. */
  river: number;
}

/** What a grade of cover does (see cover in stats.json). */
export interface CoverRule {
  /** Damage reduction (0-1) from projectiles. */
  shots: number;
  /** ... and from anything struck straight across it. */
  blows: number;
  /** Extra Movement to climb over it. */
  cross: number;
}

export interface MapRules {
  width: number;
  height: number;
}

export interface TalentRules {
  /** The stats that have a talent, which Body points can train too. The rest grow the same for everyone. */
  stats: StatKey[];
  /** Growth multiplier per grade (1 = 100%). */
  growthRate: Record<Talent, number>;
  /** Relative weight of each grade when a stat's talent is rolled. */
  weight: Record<Talent, number>;
  /** Chance of each grade (0-1): its weight / the sum of the weights. */
  chance: Record<Talent, number>;
}

export interface StatConfig {
  base: Stats;
  growthPerLevel: Stats;
  talent: TalentRules;
  defenseScale: number;
  /** Injury: a unit loses movementLoss x (the share of its HP it's missing)^exponent of its Movement. */
  injury: { movementLoss: number; exponent: number };
  /** Cover between tiles: light (a fence) and heavy (a stone wall). */
  cover: Record<'light' | 'heavy', CoverRule>;
  /** Damage reduction (0-1) from projectiles for a unit standing in undergrowth or crops. */
  concealment: { undergrowth: number; crops: number };
  /** Fire: the rounds each kind of thing burns before it's gone. */
  burning: { /** The chance that it passes to each thing beside it that burns, each round. */ spread: number; undergrowth: number; crops: number; tree: number; bridge: number; wood: number };
  /** The stacks of fire or ice a tile needs to catch fire or freeze. */
  tileStacks: { needed: number };
  /** High ground: damage dealt to those below (and taken off theirs), Vision per level, extra Movement up and down a ledge. */
  highGround: { damage: number; vision: number; climb: number; drop: number };
  /** Spacing: what each unit next to another takes off its P.Atk and M.Atk, and the share of that a diagonal one takes. */
  spacing: { attackPenalty: number; diagonal: number };
  /** Circling: the share of its Movement an engaged unit can step around its opponent with (0 = it stays put). */
  circling: { movement: number };
  /** Collisions: the share of its max Health a thrown unit takes per tile left when it hits a unit, rock or wall. */
  collision: { maxHealth: number };
  /** XP to go from level L to L + 1: a x L^2 + b x L + c. */
  xpPerLevel: { a: number; b: number; c: number };
  map: MapRules;
  movementCosts: MovementCosts;
  /** Diagonal steps cost this many times the tile's Movement cost (1.414 ~ the square root of 2). */
  diagonalMoveCost: number;
  rangeRounding: RangeRoundingRules;
  vision: VisionRules;
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`stats.json: "${path}" must be an object`);
  return v as Record<string, unknown>;
}

function num(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`stats.json: "${path}" must be a number`);
  return v;
}

function readStats(v: unknown, path: string): Stats {
  const rec = obj(v, path);
  const out = {} as Stats;
  for (const k of STAT_KEYS) out[k] = num(rec[k], `${path}.${k}`);
  return out;
}

const DEFAULT_TALENT = {
  stats: ['health', 'mana', 'pAtk', 'mAtk'],
  growthRate: { S: 1.6, A: 1.4, B: 1.2, C: 1, D: 0.8, F: 0.6 },
  weight: { S: 5, A: 10, B: 20, C: 40, D: 20, F: 5 },
};

function readTalent(v: unknown): TalentRules {
  const t = obj(v ?? DEFAULT_TALENT, 'talent');
  const rate = obj(t.growthRate, 'talent.growthRate');
  const weight = obj(t.weight, 'talent.weight');
  const stats = (Array.isArray(t.stats) ? t.stats : DEFAULT_TALENT.stats) as StatKey[];
  for (const k of stats) if (!STAT_KEYS.includes(k)) throw new Error(`stats.json: "talent.stats" has an unknown stat "${k}"`);
  const out: TalentRules = { stats: STAT_KEYS.filter((k) => stats.includes(k)), growthRate: {} as Record<Talent, number>, weight: {} as Record<Talent, number>, chance: {} as Record<Talent, number> };
  for (const g of TALENT_GRADES) {
    out.growthRate[g] = num(rate[g], `talent.growthRate.${g}`);
    // A grade left out of weight never comes up.
    out.weight[g] = weight[g] === undefined ? 0 : num(weight[g], `talent.weight.${g}`);
    if (out.growthRate[g] < 0) throw new Error(`stats.json: "talent.growthRate.${g}" must not be negative`);
    if (out.weight[g] < 0) throw new Error(`stats.json: "talent.weight.${g}" must not be negative`);
  }
  const total = TALENT_GRADES.reduce((s, g) => s + out.weight[g], 0);
  if (!(total > 0)) throw new Error('stats.json: "talent.weight" needs at least one grade with a weight above 0');
  for (const g of TALENT_GRADES) out.chance[g] = out.weight[g] / total;
  return out;
}

export function parseStatConfig(data: unknown): StatConfig {
  const rec = obj(data, '(root)');
  const vision = obj(rec.vision ?? { enabled: false }, 'vision');
  const map = obj(rec.map ?? { width: 18, height: 18 }, 'map');
  const costs = obj(rec.movementCosts ?? { grass: 4 }, 'movementCosts');
  const cost = (k: string, fallback: number) => num(costs[k] ?? fallback, `movementCosts.${k}`);
  const rounding = obj(rec.rangeRounding ?? { fromRange: 2 }, 'rangeRounding');
  const cfg: StatConfig = {
    base: readStats(rec.base, 'base'),
    growthPerLevel: readStats(rec.growthPerLevel, 'growthPerLevel'),
    talent: readTalent(rec.talent),
    defenseScale: num(rec.defenseScale, 'defenseScale'),
    xpPerLevel: (() => {
      const x = obj(rec.xpPerLevel ?? { a: 5, b: 15, c: 60 }, 'xpPerLevel');
      return { a: num(x.a, 'xpPerLevel.a'), b: num(x.b, 'xpPerLevel.b'), c: num(x.c, 'xpPerLevel.c') };
    })(),
    injury: (() => {
      const i = obj(rec.injury ?? { movementLoss: 0 }, 'injury');
      return { movementLoss: num(i.movementLoss, 'injury.movementLoss'), exponent: num(i.exponent ?? 1, 'injury.exponent') };
    })(),
    cover: (() => {
      const c = obj(rec.cover ?? {}, 'cover');
      const grade = (id: string): CoverRule => {
        const g = obj(c[id] ?? { shots: 0, blows: 0, cross: 0 }, `cover.${id}`);
        return { shots: num(g.shots, `cover.${id}.shots`), blows: num(g.blows, `cover.${id}.blows`), cross: num(g.cross, `cover.${id}.cross`) };
      };
      return { light: grade('light'), heavy: grade('heavy') };
    })(),
    concealment: (() => {
      const c = obj(rec.concealment ?? {}, 'concealment');
      return { undergrowth: num(c.undergrowth ?? 0, 'concealment.undergrowth'), crops: num(c.crops ?? 0, 'concealment.crops') };
    })(),
    burning: (() => {
      const b = obj(rec.burning ?? {}, 'burning');
      const rounds = (k: string) => num(b[k] ?? 1, `burning.${k}`);
      return { spread: num(b.spread ?? 0.5, 'burning.spread'), undergrowth: rounds('undergrowth'), crops: rounds('crops'), tree: rounds('tree'), bridge: rounds('bridge'), wood: rounds('wood') };
    })(),
    tileStacks: { needed: num(obj(rec.tileStacks ?? {}, 'tileStacks').needed ?? 3, 'tileStacks.needed') },
    highGround: (() => {
      const h = obj(rec.highGround ?? {}, 'highGround');
      return { damage: num(h.damage ?? 0, 'highGround.damage'), vision: num(h.vision ?? 0, 'highGround.vision'), climb: num(h.climb ?? 0, 'highGround.climb'), drop: num(h.drop ?? 0, 'highGround.drop') };
    })(),
    spacing: (() => {
      const s = obj(rec.spacing ?? { attackPenalty: 0 }, 'spacing');
      return { attackPenalty: num(s.attackPenalty, 'spacing.attackPenalty'), diagonal: num(s.diagonal ?? 1, 'spacing.diagonal') };
    })(),
    map: { width: Math.round(num(map.width, 'map.width')), height: Math.round(num(map.height, 'map.height')) },
    circling: { movement: num(obj(rec.circling ?? { movement: 0 }, 'circling').movement, 'circling.movement') },
    collision: { maxHealth: num(obj(rec.collision ?? { maxHealth: 0 }, 'collision').maxHealth, 'collision.maxHealth') },
    movementCosts: {
      grass: num(costs.grass, 'movementCosts.grass'),
      road: cost('road', 3),
      crops: cost('crops', 5),
      undergrowth: cost('undergrowth', 6),
      rubble: cost('rubble', 6),
      snowdrift: cost('snowdrift', 6),
      mud: cost('mud', 8),
      river: cost('river', 8),
    },
    diagonalMoveCost: num(rec.diagonalMoveCost ?? 1.414, 'diagonalMoveCost'),
    rangeRounding: { fromRange: num(rounding.fromRange, 'rangeRounding.fromRange') },
    vision: { enabled: vision.enabled === true },
  };
  if (!(cfg.defenseScale > 0)) throw new Error('stats.json: "defenseScale" must be a positive number');
  for (const k of cfg.talent.stats) if (!(cfg.growthPerLevel[k] > 0)) throw new Error(`stats.json: "talent.stats" has "${k}", which doesn't grow with level`);
  if (cfg.base.health <= 0) throw new Error('stats.json: "base.health" must be positive');
  if (cfg.injury.movementLoss < 0 || cfg.injury.movementLoss > 1) throw new Error('stats.json: "injury.movementLoss" must be from 0 to 1');
  if (!(cfg.injury.exponent > 0)) throw new Error('stats.json: "injury.exponent" must be positive');
  for (const g of ['light', 'heavy'] as const) {
    for (const k of ['shots', 'blows'] as const) if (cfg.cover[g][k] < 0 || cfg.cover[g][k] > 1) throw new Error(`stats.json: "cover.${g}.${k}" must be from 0 to 1`);
    if (cfg.cover[g].cross < 0 || !Number.isInteger(cfg.cover[g].cross)) throw new Error(`stats.json: "cover.${g}.cross" must be a whole number, 0 or more`);
  }
  for (const k of ['undergrowth', 'crops'] as const) if (cfg.concealment[k] < 0 || cfg.concealment[k] > 1) throw new Error(`stats.json: "concealment.${k}" must be from 0 to 1`);
  const { spread, ...rounds } = cfg.burning;
  if (spread < 0 || spread > 1) throw new Error('stats.json: "burning.spread" must be a chance from 0 to 1');
  for (const [k, v] of Object.entries(rounds)) if (v < 1 || !Number.isInteger(v)) throw new Error(`stats.json: "burning.${k}" must be a whole number of rounds, 1 or more`);
  if (cfg.tileStacks.needed < 1 || !Number.isInteger(cfg.tileStacks.needed)) throw new Error('stats.json: "tileStacks.needed" must be a whole number, 1 or more');
  if (cfg.highGround.damage < 0 || cfg.highGround.damage > 1) throw new Error('stats.json: "highGround.damage" must be from 0 to 1');
  for (const k of ['vision', 'climb', 'drop'] as const) if (cfg.highGround[k] < 0 || !Number.isInteger(cfg.highGround[k])) throw new Error(`stats.json: "highGround.${k}" must be a whole number, 0 or more`);
  for (const [k, v] of Object.entries(cfg.movementCosts)) if (!(v > 0) || !Number.isInteger(v)) throw new Error(`stats.json: "movementCosts.${k}" must be a whole number above 0`);
  for (const k of ['attackPenalty', 'diagonal'] as const) if (cfg.spacing[k] < 0 || cfg.spacing[k] > 1) throw new Error(`stats.json: "spacing.${k}" must be from 0 to 1`);
  if (cfg.circling.movement < 0 || cfg.circling.movement > 1) throw new Error('stats.json: "circling.movement" must be from 0 to 1');
  if (cfg.collision.maxHealth < 0 || cfg.collision.maxHealth > 1) throw new Error('stats.json: "collision.maxHealth" must be from 0 to 1');
  if (cfg.base.movement < 1) throw new Error('stats.json: "base.movement" must be at least 1');
  if (cfg.diagonalMoveCost < 1) throw new Error('stats.json: "diagonalMoveCost" must be at least 1');
  if (cfg.map.width < 8 || cfg.map.height < 6) throw new Error('stats.json: "map" must be at least 8 x 6 tiles');
  return cfg;
}

export const STAT_CONFIG: StatConfig = parseStatConfig(raw);

/** Stats shown in the UI's stat lists: everything but Vision (until fog of war is enabled) and penetration (shown on its own lines). */
export function visibleStatKeys(cfg: StatConfig = STAT_CONFIG): (typeof STAT_KEYS)[number][] {
  return STAT_KEYS.filter((k) => {
    if (k === 'vision') return cfg.vision.enabled;
    if ((PEN_KEYS as readonly string[]).includes(k)) return false;
    return true;
  });
}
