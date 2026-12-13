// Loads and validates enemies.json (enemy types, their level ranges, stats and skills).
import raw from './enemies.json';
import { ARMORS, QUALITIES, SKILLS, UNIT_TAG_NAMES, WEAPONS } from './content';
import { BODY_MODELS, ENEMY_AIS, ENEMY_MODELS, STAT_KEYS, type EnemyAi, type EnemyDef, type EnemyLoadout, type MonsterKind, type Stats, type UnitModel } from './types';

export interface EncounterRules {
  maxEnemies: number;
}

/**
 * Enemy penetration (P.Pen% and M.Pen%) by level and size (enemies.json "penetration"): from 0 at fromLevel up to
 * top% at toLevel, in a straight line, times min(1, threat / fullThreat), so small, weak types get less. The balance
 * tools (tools/balance/rebalance.sim.ts) write it into each type's stats; it isn't tuned per type.
 */
export interface PenetrationRule {
  top: number;
  fromLevel: number;
  toLevel: number;
  fullThreat: number;
}

/** What enemies drop (enemies.json "loot"). */
export interface LootRules {
  /**
   * What an enemy is worth, by its AI type. The base is (strength per enemy)^exponent / divisor (strength per enemy:
   * the type's usual group at the enemy's level, board.ts typeStrengthPerUnit). A trophy (tribal) is trophyFactor x
   * the base gold, rounded up; a material (wildlife) materialFactor x that trophy + materialBonus (it takes a trip to
   * the marketplace to sell), rounded up; a crystal (evil) gives crystalTrophies x that trophy in XP. Humans drop
   * nothing: they pay as prisoners (see wanted).
   */
  value: {
    exponent: number; divisor: number; trophyFactor: number; materialFactor: number; materialBonus: number;
    crystalTrophies: number;
  };
  /**
   * A prisoner's wanted level, 1 to `levels`: its bounty is the trophy its type and level would be x wanted^exponent.
   * Each level is less likely than the one below by the same factor, set so that the average bounty is meanTrophies
   * trophies. Only prisoners of wanted level slaveFrom and up may be registered as slaves at the city gate.
   */
  wanted: {
    levels: number; exponent: number; meanTrophies: number; slaveFrom: number;
    /** Worked out: the chance of each wanted level, 1 first. */
    chances: number[];
  };
}

/**
 * The chances of wanted levels 1..levels, each `r` times the one below, with r chosen so that the average of
 * level^exponent is `mean` (needs 1 < mean < levels^exponent).
 */
export function wantedChances(levels: number, exponent: number, mean: number): number[] {
  const avg = (r: number) => {
    let w = 0, sum = 0;
    for (let l = 1; l <= levels; l++) { w += r ** (l - 1); sum += r ** (l - 1) * l ** exponent; }
    return sum / w;
  };
  let lo = 1e-9, hi = 1e9;
  for (let i = 0; i < 200; i++) { const mid = Math.sqrt(lo * hi); if (avg(mid) < mean) lo = mid; else hi = mid; }
  const r = Math.sqrt(lo * hi);
  const w = Array.from({ length: levels }, (_, i) => r ** i);
  const total = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / total);
}

/** What each AI type drops: wildlife a material, tribal a trophy, evil a crystal; humans nothing. */
export const DROP_OF: Record<EnemyAi, 'material' | 'trophy' | 'crystal' | null> = { beast: 'material', tribal: 'trophy', evil: 'crystal', human: null };

const fail = (path: string, msg: string): never => {
  throw new Error(`enemies.json: "${path}" ${msg}`);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown, p: string) => (isObj(v) ? v : fail(p, 'must be an object'));
const num = (v: unknown, p: string) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(p, 'must be a number'));
const str = (v: unknown, p: string) => (typeof v === 'string' && v ? v : fail(p, 'must be a non-empty string'));
const list = (v: unknown, p: string) => (v === undefined ? [] : Array.isArray(v) ? v : fail(p, 'must be a list'));
const skillList = (v: unknown, p: string) => list(v, p).map((x, i) => {
  const id = str(x, `${p}[${i}]`);
  return SKILLS[id] ? id : fail(`${p}[${i}]`, `"${id}" is not defined in skills.json`);
});
const KINDS: MonsterKind[] = ['rat', 'slime', 'wolf', 'spider', 'bear', 'troll', 'wraith', 'wyvern', 'demon', 'human'];

/** A tag enemy types can carry ("evil"): skills can do more against it (Smite). */
export interface UnitTagDef {
  id: string;
  name: string;
  description: string;
}

export function parseEnemies(data: unknown): { enemies: Record<string, EnemyDef>; encounter: EncounterRules; loot: LootRules; unitTags: Record<string, UnitTagDef>; penetration: PenetrationRule } {
  const root = obj(data, '(root)');
  const unitTags: Record<string, UnitTagDef> = {};
  for (const [id, t] of Object.entries(obj(root.unitTags ?? {}, 'unitTags'))) {
    if (id.startsWith('_')) continue;
    const o = obj(t, `unitTags.${id}`);
    unitTags[id] = { id, name: str(o.name, `unitTags.${id}.name`), description: str(o.description, `unitTags.${id}.description`) };
  }
  const enc = obj(root.encounter ?? {}, 'encounter');
  const encounter: EncounterRules = {
    maxEnemies: num(enc.maxEnemies ?? 8, 'encounter.maxEnemies'),
  };
  const L = obj(root.loot ?? {}, 'loot');
  const loot: LootRules = {
    value: (() => {
      const v = obj(L.value ?? {}, 'loot.value');
      return {
        exponent: num(v.exponent ?? 0.8, 'loot.value.exponent'),
        divisor: num(v.divisor ?? 3, 'loot.value.divisor'),
        trophyFactor: num(v.trophyFactor ?? 2, 'loot.value.trophyFactor'),
        materialFactor: num(v.materialFactor ?? 1.2, 'loot.value.materialFactor'),
        materialBonus: num(v.materialBonus ?? 2, 'loot.value.materialBonus'),
        crystalTrophies: num(v.crystalTrophies ?? 1, 'loot.value.crystalTrophies'),
      };
    })(),
    wanted: (() => {
      const w = obj(L.wanted ?? {}, 'loot.wanted');
      const levels = num(w.levels ?? 5, 'loot.wanted.levels');
      if (!Number.isInteger(levels) || levels < 1) fail('loot.wanted.levels', 'must be a whole number, at least 1');
      const exponent = num(w.exponent ?? 1.5, 'loot.wanted.exponent');
      const meanTrophies = num(w.meanTrophies ?? 2.5, 'loot.wanted.meanTrophies');
      if (levels > 1 && !(meanTrophies > 1 && meanTrophies < levels ** exponent)) fail('loot.wanted.meanTrophies', `must be between 1 and ${levels}^exponent`);
      const slaveFrom = num(w.slaveFrom ?? 3, 'loot.wanted.slaveFrom');
      const chances = levels > 1 ? wantedChances(levels, exponent, meanTrophies) : [1];
      return { levels, exponent, meanTrophies, slaveFrom, chances };
    })(),
  };
  const enemies: Record<string, EnemyDef> = {};
  for (const [id, rawDef] of Object.entries(obj(root.enemies, 'enemies'))) {
    if (id.startsWith('_')) continue;
    const p = `enemies.${id}`;
    const d = obj(rawDef, p);
    const levels = list(d.levels, `${p}.levels`).map((v, i) => num(v, `${p}.levels[${i}]`));
    if (levels.length !== 2 || levels[0] < 1 || levels[1] < levels[0]) fail(`${p}.levels`, 'must be [lowest, highest] with 1 <= lowest <= highest');
    const st = obj(d.stats, `${p}.stats`);
    const stats = {} as Stats;
    for (const k of STAT_KEYS) stats[k] = num(st[k] ?? 0, `${p}.stats.${k}`);
    if (stats.health <= 0) fail(`${p}.stats.health`, 'must be positive');
    const growth: Partial<Stats> = {};
    for (const [k, v] of Object.entries(obj(d.growthPerLevel ?? {}, `${p}.growthPerLevel`))) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) fail(`${p}.growthPerLevel.${k}`, 'is not a stat');
      growth[k as keyof Stats] = num(v, `${p}.growthPerLevel.${k}`);
    }
    const factor: Partial<Stats> = {};
    for (const [k, v] of Object.entries(obj(d.growthFactor ?? {}, `${p}.growthFactor`))) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) fail(`${p}.growthFactor.${k}`, 'is not a stat');
      factor[k as keyof Stats] = num(v, `${p}.growthFactor.${k}`);
      if (factor[k as keyof Stats]! <= 0) fail(`${p}.growthFactor.${k}`, 'must be positive');
    }
    const art = obj(d.art, `${p}.art`);
    const kind = str(art.kind, `${p}.art.kind`) as MonsterKind;
    if (!KINDS.includes(kind)) fail(`${p}.art.kind`, `must be one of: ${KINDS.join(', ')}`);
    const allModels: readonly string[] = [...BODY_MODELS, ...ENEMY_MODELS];
    const models = art.models === undefined ? undefined : list(art.models, `${p}.art.models`).map((m, i) => {
      const id = str(m, `${p}.art.models[${i}]`);
      return allModels.includes(id) ? (id as UnitModel) : fail(`${p}.art.models[${i}]`, `must be one of: ${allModels.join(', ')}`);
    });
    const loadouts = list(d.loadouts, `${p}.loadouts`).map((l, i): EnemyLoadout => {
      const lp = `${p}.loadouts[${i}]`;
      const o = obj(l, lp);
      const weapon = str(o.weapon, `${lp}.weapon`);
      if (!WEAPONS[weapon] || WEAPONS[weapon].builtIn) fail(`${lp}.weapon`, `"${weapon}" is not a weapon in equipment.json`);
      const armor = o.armor === undefined ? undefined : str(o.armor, `${lp}.armor`);
      if (armor !== undefined && (!ARMORS[armor] || ARMORS[armor].builtIn)) fail(`${lp}.armor`, `"${armor}" is not an armor in equipment.json (leave it out for no armor)`);
      const weight = o.weight === undefined ? 1 : num(o.weight, `${lp}.weight`);
      if (weight <= 0) fail(`${lp}.weight`, 'must be positive');
      return { name: str(o.name, `${lp}.name`), weapon, ...(armor ? { armor } : {}), skills: skillList(o.skills, `${lp}.skills`), weight };
    });
    const gearQuality = d.gearQuality === undefined ? 'crude' : str(d.gearQuality, `${p}.gearQuality`);
    if (!QUALITIES[gearQuality]) fail(`${p}.gearQuality`, `"${gearQuality}" is not a quality in equipment.json`);
    const skills = skillList(d.skills, `${p}.skills`);
    if (skills.length === 0 && loadouts.length === 0) fail(`${p}.skills`, 'needs at least one skill (or a loadout)');
    const byLevel: Record<number, string[]> = {};
    for (const [lvl, v] of Object.entries(obj(d.skillsByLevel ?? {}, `${p}.skillsByLevel`))) byLevel[Number(lvl)] = skillList(v, `${p}.skillsByLevel.${lvl}`);
    const ai = (ENEMY_AIS as readonly unknown[]).includes(d.ai) ? (d.ai as EnemyAi) : fail(`${p}.ai`, `must be one of: ${ENEMY_AIS.join(', ')}`);
    enemies[id] = {
      id,
      name: str(d.name, `${p}.name`),
      levels: [levels[0], levels[1]],
      threat: num(d.threat ?? 1, `${p}.threat`),
      power: num(d.power ?? 1, `${p}.power`),
      group: num(d.group ?? 4, `${p}.group`),
      groupGrowth: num(d.groupGrowth ?? 1, `${p}.groupGrowth`),
      questTitle: typeof d.questTitle === 'string' && d.questTitle ? d.questTitle : `${str(d.name, `${p}.name`)} Sighting`,
      ai,
      art: { kind, color: typeof art.color === 'string' ? art.color : undefined, models },
      stats,
      growthPerLevel: growth,
      growthFactor: factor,
      skills,
      skillsByLevel: byLevel,
      loadouts,
      gearQuality,
      tags: list(d.tags, `${p}.tags`).map((t, i) => {
        const tag = str(t, `${p}.tags[${i}]`);
        return unitTags[tag] ? tag : fail(`${p}.tags[${i}]`, `"${tag}" is not defined in "unitTags"`);
      }),
      ...(d.drops !== undefined ? { drops: (() => {
        const o = obj(d.drops, `${p}.drops`);
        const want = DROP_OF[ai];
        for (const k of Object.keys(o)) if (k !== want) fail(`${p}.drops.${k}`, want ? `isn't dropped by ${ai} enemies (they drop a ${want})` : `isn't dropped: ${ai} enemies drop nothing`);
        if (!want) return {};
        const name = str(o[want], `${p}.drops.${want}`);
        if (name.includes('{weapon}') && loadouts.length === 0) fail(`${p}.drops.${want}`, 'uses {weapon}, but the type has no loadouts');
        return { [want]: name };
      })() } : {}),
      weaponSkillUse: d.weaponSkillUse === undefined ? 'all'
        : d.weaponSkillUse === 'basic' || d.weaponSkillUse === 'all' ? d.weaponSkillUse
          : fail(`${p}.weaponSkillUse`, 'must be "basic" or "all"'),
    };
  }
  if (Object.keys(enemies).length === 0) fail('enemies', 'must define at least one enemy type');
  for (const e of Object.values(enemies)) if (DROP_OF[e.ai] && !e.drops?.[DROP_OF[e.ai]!]) fail(`enemies.${e.id}.drops`, `is required ({ "${DROP_OF[e.ai]}": name } for ${e.ai} enemies)`);
  const pen = obj(root.penetration ?? { top: 40, fromLevel: 1, toLevel: 25, fullThreat: 1.3 }, 'penetration');
  const penetration: PenetrationRule = {
    top: num(pen.top, 'penetration.top'),
    fromLevel: num(pen.fromLevel, 'penetration.fromLevel'),
    toLevel: num(pen.toLevel, 'penetration.toLevel'),
    fullThreat: num(pen.fullThreat, 'penetration.fullThreat'),
  };
  if (penetration.toLevel <= penetration.fromLevel) fail('penetration.toLevel', 'must be above fromLevel');
  return { enemies, encounter, loot, unitTags, penetration };
}

const parsed = parseEnemies(raw);
export const ENEMIES = parsed.enemies;
export const ENCOUNTER = parsed.encounter;
export const LOOT = parsed.loot;
export const UNIT_TAGS = parsed.unitTags;
export const PENETRATION = parsed.penetration;

/** How much of the full penetration a type gets for its size: min(1, threat / fullThreat). */
const penSize = (def: Pick<EnemyDef, 'threat'>) => Math.min(1, def.threat / PENETRATION.fullThreat);
/** Penetration % a level for a type (both P.Pen% and M.Pen%), to 2 decimals. */
export const penGrowth = (def: Pick<EnemyDef, 'threat'>) =>
  Math.round((PENETRATION.top / (PENETRATION.toLevel - PENETRATION.fromLevel)) * penSize(def) * 100) / 100;
/** A type's penetration % at a level by the rule (the value at its lowest level is rounded to a whole percent). */
export const penFor = (def: Pick<EnemyDef, 'threat'>, level: number) =>
  Math.max(0, Math.round((PENETRATION.top * (level - PENETRATION.fromLevel)) / (PENETRATION.toLevel - PENETRATION.fromLevel) * penSize(def)));

/** A type's usual group at a level (threat points): its group, x groupGrowth a level above its lowest (within its range). */
export function usualGroup(type: string, level: number): number {
  const d = ENEMIES[type];
  const steps = Math.max(0, Math.min(level, d.levels[1]) - d.levels[0]);
  return d.group * d.groupGrowth ** steps;
}
for (const t of Object.values(UNIT_TAGS)) UNIT_TAG_NAMES[t.id] = t.name;
