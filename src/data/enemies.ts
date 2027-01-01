// Loads and validates enemies.json: enemy types (fixed stats and skills), their encounter groups, and where the groups
// are found on the regional map.
import raw from './enemies.json';
import { ARMORS, OFFHANDS, QUALITIES, SKILLS, UNIT_TAG_NAMES, WEAPONS } from './content';
import { QUEST_SITES } from './region';
import { BODY_MODELS, ENEMY_AIS, ENEMY_MODELS, MONSTER_KINDS, LOOT_KINDS, QUEST_TYPES, STAT_KEYS, isKg, type DropDef, type EnemyAbility, type EnemyAi, type EnemyDef, type EnemyGroup, type EnemyLoadout, type MonsterKind, type QualityId, type Stats, type UnitModel } from './types';

export interface EncounterRules {
  maxEnemies: number;
}

/**
 * How groups are posted (enemies.json posting): a group with an elite (a human of a higher level than eliteAbove) at
 * eliteWeight of its location weight outside Bounty Hunts, at eliteBountyWeight in them.
 */
export interface PostingRules {
  eliteAbove: string;
  eliteWeight: number;
  eliteBountyWeight: number;
}

/** What enemies drop (enemies.json "loot"). */
export interface LootRules {
  /** XP an essence gives when used on a member, for each gold it's worth. */
  essenceXp: number;
  /**
   * A human enemy's weapon and armor: each rolled at tiersBelow quality tiers below the average of an adventurer of its
   * level (gear.ts humanGearQuality), of quality `worst` (one the party can't own) when that's below the lowest tier. A chance under minChance of a tier above
   * the lowest one doesn't count, so nobody has a rare piece worth more than the quest.
   */
  humanGear: { tiersBelow: number; minChance: number; worst: QualityId };
  /**
   * A prisoner's bounty at wanted level 1: factor x strength^exponent in gold, rounded up, at least min (strength: one of
   * the type on its own, board.ts typeStrength).
   */
  bounty: { exponent: number; factor: number; min: number };
  /**
   * A prisoner's wanted level, 1 to `levels`: its bounty is its type's (see bounty) x wanted^exponent.
   * Each level is less likely than the one below by the same factor, set so that the average bounty is meanBounty x the
   * one at level 1. Only prisoners of wanted level slaveFrom and up may be registered as slaves at the city gate.
   */
  wanted: {
    levels: number; exponent: number; meanBounty: number; slaveFrom: number;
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
const KINDS: readonly MonsterKind[] = MONSTER_KINDS;

/** A tag enemy types can carry ("evil"): skills can do more against it (Smite). */
export interface UnitTagDef {
  id: string;
  name: string;
  description: string;
}

export interface ParsedEnemies {
  enemies: Record<string, EnemyDef>;
  encounter: EncounterRules;
  loot: LootRules;
  unitTags: Record<string, UnitTagDef>;
  /** The unit type worth is counted in (a Renegade). */
  unit: string;
  posting: PostingRules;
  categories: Record<string, string>;
  groups: Record<string, EnemyGroup>;
  /** Each quest site's groups, with weights. */
  locations: Record<string, Record<string, number>>;
  /** The groups met on the regional map's roads, with weights. */
  roads: Record<string, number>;
}

export function parseEnemies(data: unknown): ParsedEnemies {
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
    essenceXp: (() => {
      const x = num(L.essenceXp, 'loot.essenceXp');
      return x > 0 ? x : fail('loot.essenceXp', 'must be positive');
    })(),
    humanGear: (() => {
      const g = obj(L.humanGear, 'loot.humanGear');
      const worst = str(g.worst, 'loot.humanGear.worst') as QualityId;
      if (!QUALITIES[worst]?.enemyOnly) fail('loot.humanGear.worst', `"${worst}" must be a quality only enemies use (equipment.json enemyOnly)`);
      return { tiersBelow: num(g.tiersBelow, 'loot.humanGear.tiersBelow'), minChance: num(g.minChance, 'loot.humanGear.minChance'), worst };
    })(),
    bounty: (() => {
      const b = obj(L.bounty, 'loot.bounty');
      return { exponent: num(b.exponent, 'loot.bounty.exponent'), factor: num(b.factor, 'loot.bounty.factor'), min: num(b.min, 'loot.bounty.min') };
    })(),
    wanted: (() => {
      const w = obj(L.wanted ?? {}, 'loot.wanted');
      const levels = num(w.levels ?? 5, 'loot.wanted.levels');
      if (!Number.isInteger(levels) || levels < 1) fail('loot.wanted.levels', 'must be a whole number, at least 1');
      const exponent = num(w.exponent ?? 1.5, 'loot.wanted.exponent');
      const meanBounty = num(w.meanBounty ?? 2.5, 'loot.wanted.meanBounty');
      if (levels > 1 && !(meanBounty > 1 && meanBounty < levels ** exponent)) fail('loot.wanted.meanBounty', `must be between 1 and ${levels}^exponent`);
      const slaveFrom = num(w.slaveFrom ?? 3, 'loot.wanted.slaveFrom');
      const chances = levels > 1 ? wantedChances(levels, exponent, meanBounty) : [1];
      return { levels, exponent, meanBounty, slaveFrom, chances };
    })(),
  };
  const enemies: Record<string, EnemyDef> = {};
  const items = new Map<string, DropDef>();
  for (const [id, rawDef] of Object.entries(obj(root.enemies, 'enemies'))) {
    if (id.startsWith('_')) continue;
    const p = `enemies.${id}`;
    const d = obj(rawDef, p);
    const st = obj(d.stats, `${p}.stats`);
    const stats = {} as Stats;
    for (const k of STAT_KEYS) stats[k] = num(st[k] ?? 0, `${p}.stats.${k}`);
    if (stats.health <= 0) fail(`${p}.stats.health`, 'must be positive');
    const shape: Partial<Stats> | undefined = d.shape === undefined ? undefined : Object.fromEntries(Object.entries(obj(d.shape, `${p}.shape`)).map(([k, v]) => {
      if (!(STAT_KEYS as readonly string[]).includes(k)) fail(`${p}.shape.${k}`, 'is not a stat');
      return [k, num(v, `${p}.shape.${k}`)];
    }));
    const art = obj(d.art, `${p}.art`);
    const kind = str(art.kind, `${p}.art.kind`) as MonsterKind;
    if (!KINDS.includes(kind)) fail(`${p}.art.kind`, `must be one of: ${KINDS.join(', ')}`);
    const allModels: readonly string[] = [...BODY_MODELS, ...ENEMY_MODELS];
    const models = art.models === undefined ? undefined : list(art.models, `${p}.art.models`).map((m, i) => {
      const id = str(m, `${p}.art.models[${i}]`);
      return allModels.includes(id) ? (id as UnitModel) : fail(`${p}.art.models[${i}]`, `must be one of: ${allModels.join(', ')}`);
    });
    const scale = art.scale === undefined ? undefined : num(art.scale, `${p}.art.scale`);
    if (scale !== undefined && scale <= 0) fail(`${p}.art.scale`, 'must be positive');
    const loadouts = list(d.loadouts, `${p}.loadouts`).map((l, i): EnemyLoadout => {
      const lp = `${p}.loadouts[${i}]`;
      const o = obj(l, lp);
      const weapon = str(o.weapon, `${lp}.weapon`);
      if (!WEAPONS[weapon] || WEAPONS[weapon].builtIn) fail(`${lp}.weapon`, `"${weapon}" is not a weapon in equipment.json`);
      const offhand = o.offhand === undefined ? undefined : str(o.offhand, `${lp}.offhand`);
      if (offhand !== undefined && (!OFFHANDS[offhand] || WEAPONS[weapon].hands === 2)) fail(`${lp}.offhand`, OFFHANDS[offhand] ? `goes with a one-handed weapon, and "${weapon}" takes both hands` : `"${offhand}" is not an off hand in equipment.json`);
      const armor = o.armor === undefined ? undefined : str(o.armor, `${lp}.armor`);
      if (armor !== undefined && (!ARMORS[armor] || ARMORS[armor].builtIn)) fail(`${lp}.armor`, `"${armor}" is not an armor in equipment.json (leave it out for no armor)`);
      const weight = o.weight === undefined ? 1 : num(o.weight, `${lp}.weight`);
      if (weight <= 0) fail(`${lp}.weight`, 'must be positive');
      return { name: str(o.name, `${lp}.name`), weapon, ...(offhand ? { offhand } : {}), ...(armor ? { armor } : {}), skills: skillList(o.skills, `${lp}.skills`), weight };
    });
    const gearQuality = d.gearQuality === undefined ? 'crude' : str(d.gearQuality, `${p}.gearQuality`);
    if (!QUALITIES[gearQuality]) fail(`${p}.gearQuality`, `"${gearQuality}" is not a quality in equipment.json`);
    if (d.gearQuality !== undefined && d.adventurer !== undefined) fail(`${p}.gearQuality`, 'is for other types: a human\'s gear is rolled (loot.humanGear)');
    const skills = skillList(d.skills, `${p}.skills`);
    if (skills.length === 0 && loadouts.length === 0) fail(`${p}.skills`, 'needs at least one skill (or a loadout)');
    const ai = (ENEMY_AIS as readonly unknown[]).includes(d.ai) ? (d.ai as EnemyAi) : fail(`${p}.ai`, `must be one of: ${ENEMY_AIS.join(', ')}`);
    const level = num(d.level, `${p}.level`);
    if (level < 1) fail(`${p}.level`, 'must be at least 1');
    const adv = d.adventurer === undefined ? undefined : (() => {
      const a = obj(d.adventurer, `${p}.adventurer`);
      const quality = str(a.quality, `${p}.adventurer.quality`) as QualityId;
      if (!QUALITIES[quality]) fail(`${p}.adventurer.quality`, `"${quality}" is not a quality`);
      return { build: str(a.build, `${p}.adventurer.build`), weapon: str(a.weapon, `${p}.adventurer.weapon`), ...(a.offhand === undefined ? {} : { offhand: str(a.offhand, `${p}.adventurer.offhand`) }), armor: a.armor === null ? null : str(a.armor, `${p}.adventurer.armor`), quality };
    })();
    const abilities = list(d.abilities, `${p}.abilities`).map((x, i): EnemyAbility => {
      const ap = `${p}.abilities[${i}]`;
      const o = obj(x, ap);
      const skill = o.skill === undefined ? undefined : str(o.skill, `${ap}.skill`);
      if (skill && !SKILLS[skill]) fail(`${ap}.skill`, `"${skill}" is not defined in skills.json`);
      return { name: str(o.name, `${ap}.name`), does: str(o.does, `${ap}.does`), ...(skill ? { skill } : {}), ...(o.new === true ? { new: true } : {}), ...(typeof o.mechanic === 'string' ? { mechanic: o.mechanic } : {}) };
    });
    enemies[id] = {
      id,
      name: str(d.name, `${p}.name`),
      category: str(d.category, `${p}.category`),
      level,
      ...(d.worth !== undefined ? { worth: num(d.worth, `${p}.worth`) } : {}),
      ...(shape ? { shape } : {}),
      ...(adv ? { adventurer: adv } : {}),
      ...(typeof d.size === 'string' ? { size: d.size } : {}),
      power: num(d.power ?? 1, `${p}.power`),
      ...(d.powerEstimate !== undefined ? { powerEstimate: num(d.powerEstimate, `${p}.powerEstimate`) } : {}),
      ai,
      ...(d.lair !== undefined ? { lair: str(d.lair, `${p}.lair`) } : {}),
      ...(d.threat !== undefined ? {
        threat: Object.fromEntries(Object.entries(obj(d.threat, `${p}.threat`)).map(([q, v]) => {
          if (!(QUEST_TYPES as readonly string[]).includes(q)) fail(`${p}.threat.${q}`, 'is not a quest type');
          return [q, num(v, `${p}.threat.${q}`)];
        })),
      } : {}),
      art: { kind, color: typeof art.color === 'string' ? art.color : undefined, models, ...(scale ? { scale } : {}) },
      stats,
      skills,
      loadouts,
      gearQuality,
      tags: list(d.tags, `${p}.tags`).map((t, i) => {
        const tag = str(t, `${p}.tags[${i}]`);
        return unitTags[tag] ? tag : fail(`${p}.tags[${i}]`, `"${tag}" is not defined in "unitTags"`);
      }),
      drops: (() => {
        // Only those with a weapon to leave may have nothing else.
        if (d.drops === undefined && loadouts.length) return [];
        if (!Array.isArray(d.drops) || !d.drops.length) fail(`${p}.drops`, 'must list at least one item');
        return (d.drops as unknown[]).map((v, i): DropDef => {
          const at = `${p}.drops[${i}]`;
          const x = obj(v, at);
          const whole = (k: string, n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : fail(`${at}.${k}`, 'must be a whole number, at least 1'));
          const drop: DropDef = {
            name: str(x.name, `${at}.name`),
            kind: LOOT_KINDS.find((k) => k === x.kind) ?? fail(`${at}.kind`, `must be one of ${LOOT_KINDS.join(', ')}`),
            count: whole('count', x.count ?? 1),
            kg: isKg(x.kg) ? x.kg : fail(`${at}.kg`, 'must be a weight in tenths of a kg, at least 0.1'),
            value: whole('value', x.value),
          };
          // An item is the same whoever leaves it (a Lesser Mana Core).
          const same = items.get(drop.name);
          if (same && (same.kind !== drop.kind || same.kg !== drop.kg || same.value !== drop.value)) fail(at, `isn't the same as the other "${drop.name}" (kind, kg and value)`);
          items.set(drop.name, drop);
          return drop;
        });
      })(),
      weaponSkillUse: d.weaponSkillUse === undefined ? 'all'
        : d.weaponSkillUse === 'basic' || d.weaponSkillUse === 'all' ? d.weaponSkillUse
          : fail(`${p}.weaponSkillUse`, 'must be "basic" or "all"'),
      abilities,
    };
  }
  if (Object.keys(enemies).length === 0) fail('enemies', 'must define at least one enemy type');
  const unit = str(root.unit, 'unit');
  if (!enemies[unit]?.adventurer) fail('unit', `"${unit}" must be a human type (written as an adventurer)`);
  const po = obj(root.posting, 'posting');
  const posting: PostingRules = {
    eliteAbove: str(po.eliteAbove, 'posting.eliteAbove'),
    eliteWeight: num(po.eliteWeight, 'posting.eliteWeight'),
    eliteBountyWeight: num(po.eliteBountyWeight, 'posting.eliteBountyWeight'),
  };
  if (!enemies[posting.eliteAbove]?.adventurer) fail('posting.eliteAbove', `"${posting.eliteAbove}" must be a human type`);
  const categories = Object.fromEntries(Object.entries(obj(root.categories, 'categories')).map(([k, v]) => [k, str(v, `categories.${k}`)]));
  for (const e of Object.values(enemies)) if (!categories[e.category]) fail(`enemies.${e.id}.category`, `"${e.category}" is not in "categories"`);
  const groups: Record<string, EnemyGroup> = {};
  for (const [id, rawGroup] of Object.entries(obj(root.groups, 'groups'))) {
    const p = `groups.${id}`;
    const g = obj(rawGroup, p);
    const members = list(g.members, `${p}.members`).map((m, i) => {
      const mp = `${p}.members[${i}]`;
      if (!Array.isArray(m) || m.length !== 3) fail(mp, 'must be [type, smallest, largest]');
      const [type, min, max] = m as unknown[];
      if (typeof type !== 'string' || !enemies[type]) fail(`${mp}[0]`, `"${String(type)}" is not an enemy type`);
      const lo = num(min, `${mp}[1]`), hi = num(max, `${mp}[2]`);
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi < lo || hi < 1) fail(mp, 'needs whole counts with 0 <= smallest <= largest, largest at least 1');
      return { type: type as string, min: lo, max: hi };
    });
    if (!members.length) fail(`${p}.members`, 'must list at least one member');
    if (members.reduce((t, m) => t + m.max, 0) > encounter.maxEnemies) fail(`${p}.members`, `its largest mix is more than encounter.maxEnemies (${encounter.maxEnemies})`);
    groups[id] = { id, name: str(g.name, `${p}.name`), members };
  }
  const weights = (w: unknown, path: string): Record<string, number> => Object.fromEntries(Object.entries(obj(w, path)).filter(([gid]) => !gid.startsWith('_')).map(([gid, v]) => {
    if (!groups[gid]) fail(`${path}.${gid}`, 'is not a group');
    const x = num(v, `${path}.${gid}`);
    if (x <= 0) fail(`${path}.${gid}`, 'must be positive');
    return [gid, x];
  }));
  const sites = new Set(QUEST_SITES.map((n) => n.id));
  const locations: Record<string, Record<string, number>> = {};
  for (const [site, w] of Object.entries(obj(root.locations, 'locations'))) {
    if (site.startsWith('_')) continue;
    if (!sites.has(site)) fail(`locations.${site}`, 'is not a quest site of the regional map (src/data/region.ts)');
    locations[site] = weights(w, `locations.${site}`);
  }
  for (const site of sites) if (!locations[site] || !Object.keys(locations[site]).length) fail(`locations.${site}`, 'must list the groups found there');
  const roads = weights(root.roads, 'roads');
  if (!Object.keys(roads).length) fail('roads', 'must list the groups met on the roads');
  for (const gid of Object.keys(groups)) if (!roads[gid] && !Object.values(locations).some((w) => w[gid])) fail(`groups.${gid}`, 'is found at no location, nor on the roads');
  // What a type's skills bring onto the field (Spawn Brood, Raise Dead, Split) must be enemy types too.
  for (const e of Object.values(enemies)) {
    for (const id of [...e.skills, ...e.loadouts.flatMap((l) => l.skills)]) {
      const sk = SKILLS[id];
      const brings = sk?.summon?.type ?? sk?.onDeathSpawn?.type;
      if (brings && !enemies[brings]) fail(`enemies.${e.id}.skills`, `${id} brings in "${brings}", which is not an enemy type`);
    }
  }
  return { enemies, encounter, loot, unitTags, unit, posting, categories, groups, locations, roads };
}

const parsed = parseEnemies(raw);
export const ENEMIES = parsed.enemies;
export const ENCOUNTER = parsed.encounter;
export const LOOT = parsed.loot;
export const UNIT_TAGS = parsed.unitTags;
export const ENEMY_GROUPS = parsed.groups;
export const LOCATION_GROUPS = parsed.locations;
/** The groups met on the regional map's roads, with weights (quest sites have their own: LOCATION_GROUPS). */
export const ROAD_GROUPS = parsed.roads;
export const POSTING = parsed.posting;
export const ENEMY_CATEGORIES = parsed.categories;
/** The unit type worth is counted in (a level-8 Renegade). */
export const WORTH_UNIT = parsed.unit;

/** Elite types: humans of a higher level than posting.eliteAbove. Groups with one are mostly for Bounty Hunts. */
export const ELITE_TYPES: ReadonlySet<string> = new Set(Object.values(ENEMIES).filter((e) => e.adventurer && e.level > ENEMIES[POSTING.eliteAbove].level).map((e) => e.id));

for (const t of Object.values(UNIT_TAGS)) UNIT_TAG_NAMES[t.id] = t.name;

/** The strongest type of a mix: the highest level, the first of them (a Bounty Hunt's ringleader is one of these). */
export function leaderOf(mix: Record<string, number>): string | undefined {
  const types = Object.keys(mix).filter((t) => mix[t] > 0 && ENEMIES[t]);
  return types.length ? types.reduce((a, b) => (ENEMIES[b].level > ENEMIES[a].level ? b : a)) : undefined;
}

/**
 * What an Assault's hideout is called, by its main foe (the first in the mix): by the type's own name for it ("Eyrie",
 * "Lair"), else by kind (beasts keep a den, the dead a crypt, everyone else a hideout).
 */
export function lairOf(mix: Record<string, number>): string {
  const main = ENEMIES[Object.keys(mix)[0]];
  return main?.lair ?? (main?.ai === 'beast' ? 'Den' : main?.ai === 'evil' ? 'Crypt' : 'Hideout');
}
