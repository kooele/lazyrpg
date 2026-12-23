// Loads and validates the stat tuning file (stats.json). Validation runs at
// startup and in the tests, so a typo in the file fails loudly with a clear message.
import raw from './stats.json';
import { PEN_KEYS, STAT_KEYS, TALENT_GRADES, type Stats, type Talent } from './types';

export interface VisionRules {
  /** Off = the whole map is visible (no fog of war). */
  enabled: boolean;
}

export interface RangeRoundingRules {
  /** Ranges >= this use distance rounded to the nearest tile; smaller ranges are exact. */
  fromRange: number;
}

export interface MovementCosts {
  grass: number;
  forest: number;
  river: number;
  /** A fence or palisade (Defense's village). */
  barricade: number;
  /** A dirt road (Defense's village): quicker than grass. */
  road: number;
}

export interface MapRules {
  width: number;
  height: number;
}

export interface TalentRules {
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
  /** Damage reduction (0-1) from projectiles for a unit in forest. */
  /** Injury: a unit loses movementLoss x (the share of its HP it's missing)^exponent of its Movement. */
  injury: { movementLoss: number; exponent: number };
  forestProjectileReduction: number;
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
  growthRate: { S: 1.6, A: 1.4, B: 1.2, C: 1, D: 0.8, F: 0.6 },
  weight: { S: 5, A: 10, B: 20, C: 40, D: 20, F: 5 },
};

function readTalent(v: unknown): TalentRules {
  const t = obj(v ?? DEFAULT_TALENT, 'talent');
  const rate = obj(t.growthRate, 'talent.growthRate');
  const weight = obj(t.weight, 'talent.weight');
  const out: TalentRules = { growthRate: {} as Record<Talent, number>, weight: {} as Record<Talent, number>, chance: {} as Record<Talent, number> };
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
  const costs = obj(rec.movementCosts ?? { grass: 4, forest: 6, river: 8 }, 'movementCosts');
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
    forestProjectileReduction: num(rec.forestProjectileReduction ?? 0, 'forestProjectileReduction'),
    spacing: (() => {
      const s = obj(rec.spacing ?? { attackPenalty: 0 }, 'spacing');
      return { attackPenalty: num(s.attackPenalty, 'spacing.attackPenalty'), diagonal: num(s.diagonal ?? 1, 'spacing.diagonal') };
    })(),
    map: { width: Math.round(num(map.width, 'map.width')), height: Math.round(num(map.height, 'map.height')) },
    circling: { movement: num(obj(rec.circling ?? { movement: 0 }, 'circling').movement, 'circling.movement') },
    collision: { maxHealth: num(obj(rec.collision ?? { maxHealth: 0 }, 'collision').maxHealth, 'collision.maxHealth') },
    movementCosts: {
      grass: num(costs.grass, 'movementCosts.grass'),
      forest: num(costs.forest, 'movementCosts.forest'),
      river: num(costs.river, 'movementCosts.river'),
      barricade: num(costs.barricade ?? 12, 'movementCosts.barricade'),
      road: num(costs.road ?? 3, 'movementCosts.road'),
    },
    diagonalMoveCost: num(rec.diagonalMoveCost ?? 1.414, 'diagonalMoveCost'),
    rangeRounding: { fromRange: num(rounding.fromRange, 'rangeRounding.fromRange') },
    vision: { enabled: vision.enabled === true },
  };
  if (!(cfg.defenseScale > 0)) throw new Error('stats.json: "defenseScale" must be a positive number');
  if (cfg.base.health <= 0) throw new Error('stats.json: "base.health" must be positive');
  if (cfg.injury.movementLoss < 0 || cfg.injury.movementLoss > 1) throw new Error('stats.json: "injury.movementLoss" must be from 0 to 1');
  if (!(cfg.injury.exponent > 0)) throw new Error('stats.json: "injury.exponent" must be positive');
  if (cfg.forestProjectileReduction < 0 || cfg.forestProjectileReduction > 1) throw new Error('stats.json: "forestProjectileReduction" must be from 0 to 1');
  for (const k of ['attackPenalty', 'diagonal'] as const) if (cfg.spacing[k] < 0 || cfg.spacing[k] > 1) throw new Error(`stats.json: "spacing.${k}" must be from 0 to 1`);
  if (cfg.circling.movement < 0 || cfg.circling.movement > 1) throw new Error('stats.json: "circling.movement" must be from 0 to 1');
  if (cfg.collision.maxHealth < 0 || cfg.collision.maxHealth > 1) throw new Error('stats.json: "collision.maxHealth" must be from 0 to 1');
  if (cfg.base.movement < 1) throw new Error('stats.json: "base.movement" must be at least 1');
  if (!(cfg.movementCosts.grass > 0)) throw new Error('stats.json: "movementCosts.grass" must be positive');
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
