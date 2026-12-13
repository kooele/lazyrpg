import { ARMORS, BASIC_SKILLS, DEFAULT_WEAPON, PALETTE, PASSIVE_SKILLS, QUALITIES, SKILLS, TREE_SKILLS, WEAPONS, xpToNext, skillPointsForLevel, maxBodyRank, passiveSlotsForLevel } from '../data/content';
import { ENEMIES } from '../data/enemies';
import { STAT_CONFIG } from '../data/stats';
import { BODY_MODELS, STAT_KEYS, type BodyModel, type BodyInvestment, type Character, type Gear, type Look, type StatKey, type Stats, type Talents, type UnitModel } from '../data/types';
import { applyGear, gear, weaponOf } from './gear';
import { lookFromModel } from './people';
import { talentGrowth, talentStats } from './talent';

export function newId(prefix = 'c'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Base stats + automatic level growth (no weapon). Each stat grows at growthPerLevel x its talent's growth rate. */
export function levelStats(level: number, talents?: Talents): Stats {
  const { base } = STAT_CONFIG;
  const out = {} as Stats;
  for (const k of STAT_KEYS) out[k] = base[k] + Math.round(talentGrowth({ talents }, k) * (level - 1));
  return out;
}

/** Stats of an enemy type at a level (before weapon multipliers). */
export function enemyLevelStats(type: string, level: number): Stats {
  const def = ENEMIES[type];
  const out = { ...def.stats };
  const steps = Math.max(0, level - def.levels[0]);
  // Growth can be fractional and compound (growthFactor, balance tuning): stats are whole numbers.
  for (const k of STAT_KEYS) out[k] = Math.round((out[k] + (def.growthPerLevel[k] ?? 0) * steps) * (def.growthFactor[k] ?? 1) ** steps);
  return out;
}

// ---- skill points and the Body tab ---------------------------------------------------------

/** Stats skill points can be invested in: the ones that grow with level. */
export const bodyStats = (): StatKey[] => talentStats();

/** What one Body investment adds to a stat: twice its base growth per level (talent doesn't change it). */
export const bodyGain = (k: StatKey) => STAT_CONFIG.growthPerLevel[k] * 2;

export const bodyPoints = (c: Pick<Character, 'body'>) => Object.values(c.body ?? {}).reduce((s: number, n) => s + (n ?? 0), 0);

/** Skill points spent: one per tree skill, one per passive, one per Body investment. */
export const pointsUsed = (c: Character) => c.skillIds.length + (c.passiveIds?.length ?? 0) + bodyPoints(c);
export const freePoints = (c: Character) => skillPoints(c) - pointsUsed(c);

/** Stat bonuses from Body investments. */
export function bodyBonus(body: BodyInvestment | undefined): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const [k, n] of Object.entries(body ?? {})) if (n) out[k as StatKey] = bodyGain(k as StatKey) * n;
  return out;
}

/**
 * Final stats: level stats + Body investments (or the enemy type's stats) + equipment base stats, then x the
 * equipment's modifiers (rounded). See applyGear.
 */
export function deriveStats(c: Character): Stats {
  const out = c.enemyType ? enemyLevelStats(c.enemyType, c.level) : levelStats(c.level, c.talents);
  if (!c.enemyType) for (const [k, v] of Object.entries(bodyBonus(c.body))) out[k as StatKey] += v ?? 0;
  // Enemies' gear is for show and loot: it decides how they attack (a bow's modes, a weapon's skills) and what they
  // drop, but their stats are their type's alone. Armor's Mana penalty, the price of its Defense, means nothing to
  // a unit that never runs short.
  if (!c.enemyType) applyGear(out, c, { spellblade: allSkills(c).includes('spellblade') });
  out.movement = Math.max(1, out.movement);
  out.health = Math.max(1, out.health);
  return out;
}

/** Pick a body model deterministically from an id (for enemies, and characters made without a look). */
export function modelFor(seed: string): BodyModel;
export function modelFor(seed: string, models?: readonly UnitModel[]): UnitModel;
export function modelFor(seed: string, models: readonly UnitModel[] = BODY_MODELS): UnitModel {
  const list = models.length ? models : BODY_MODELS;
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

/** Can the character learn this tree skill at its level? (Skills may need a minimum level.) */
export function isUnlocked(c: Character, skillId: string): boolean {
  return (SKILLS[skillId]?.level ?? 1) <= c.level;
}

/** Passive slots the unit has at its level (one at each of passives.levels: 7, 14, 21). */
export function passiveSlots(c: Pick<Character, 'level'>): number {
  return passiveSlotsForLevel(c.level);
}

/** The passives the unit has in effect: its picks, up to its slots. */
export function activePassives(c: Character): string[] {
  return (c.passiveIds ?? []).slice(0, passiveSlots(c));
}

/** Skill points the unit has at its level. */
export function skillPoints(c: Character): number {
  return skillPointsForLevel(c.level);
}

/**
 * Every skill the unit has. Adventurers: weapon skills, picked tree skills, passives, then the basic abilities (Dash, Overwatch).
 * Enemies: weapon skills (if any), the type's skills, weapon extras, then skills unlocked by level.
 * The first skill is always the basic attack.
 */
export function allSkills(c: Character): string[] {
  const weaponSkills = weaponOf(c)?.skills ?? [];
  if (c.enemyType) {
    const def = ENEMIES[c.enemyType];
    const byLevel = Object.entries(def.skillsByLevel).filter(([lvl]) => c.level >= Number(lvl)).flatMap(([, s]) => s);
    // 'basic': only the basic attack (and Switch Mode, so archers can pick their bow mode).
    const fromWeapon = def.weaponSkillUse === 'basic' ? weaponSkills.filter((id, i) => i === 0 || SKILLS[id].switchMode) : weaponSkills;
    // An enemy's skillIds are its loadout's extra skills (see makeEnemy).
    return [...new Set([...fromWeapon, ...def.skills, ...c.skillIds, ...byLevel])];
  }
  return [...weaponSkills, ...c.skillIds.slice(0, skillPoints(c)), ...activePassives(c), ...BASIC_SKILLS];
}

// ---- the battle skill bar ------------------------------------------------------------

/** Slots per skill-bar page (hotkeys 1-9, 0). */
export const BAR_PAGE = 10;

/** Skills that go on the battle skill bar: everything but passives (always in effect). */
const barSkills = (c: Character) => allSkills(c).filter((id) => SKILLS[id]?.target !== 'passive');

/** Default bar: basic attack, then the basic abilities (Overwatch, Dash), then everything else in order. */
export function defaultSkillBar(c: Character): string[] {
  const all = barSkills(c);
  const front = [all[0], ...BASIC_SKILLS.filter((s) => all.includes(s))];
  return [...front, ...all.filter((s) => !front.includes(s))];
}

/**
 * The unit's skill bar, padded to whole pages. Keeps the player's layout; skills the unit no longer
 * has leave an empty slot, and skills not on the bar yet are added after the last used slot.
 */
export function skillBarLayout(c: Character): (string | null)[] {
  const owned = new Set(barSkills(c));
  const seen = new Set<string>();
  // Another weapon's basic attack (a Longbow's on a Shortbow) keeps its slot for this weapon's.
  const basic = barSkills(c)[0];
  const isBasic = (id: string) => id === 'basic_attack' || !!SKILLS[id]?.modes;
  const bar = (c.skillBar ?? defaultSkillBar(c)).map((raw) => {
    const id = raw && !owned.has(raw) && isBasic(raw) && basic && isBasic(basic) && !(c.skillBar ?? []).includes(basic) ? basic : raw;
    if (!id || !owned.has(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  let last = bar.length - 1;
  while (last >= 0 && !bar[last]) last--;
  const out = bar.slice(0, last + 1);
  for (const id of barSkills(c)) if (!seen.has(id)) out.push(id);
  const pages = Math.max(1, Math.ceil(out.length / BAR_PAGE));
  while (out.length < pages * BAR_PAGE) out.push(null);
  return out;
}

/** Swap two bar slots (either may be empty, or past the last page: that adds a page). Saved on the character. */
export function swapBarSlots(c: Character, a: number, b: number): void {
  const bar = skillBarLayout(c);
  while (bar.length <= Math.max(a, b)) bar.push(null);
  [bar[a], bar[b]] = [bar[b], bar[a]];
  let last = bar.length - 1;
  while (last >= 0 && !bar[last]) last--;
  c.skillBar = bar.slice(0, last + 1);
}

/**
 * A new level-1 Adventurer, with a Crude weapon (`weaponType`, '' = none) and Crude Leather (`armorType`, '' = none).
 * Without talents every stat grows at 100% (grade C).
 */
export function createCharacter(name: string, color = PALETTE[0], weaponType = DEFAULT_WEAPON, look?: Look, talents?: Talents, armorType = 'leather'): Character {
  const id = newId();
  return {
    id,
    name,
    level: 1,
    xp: 0,
    weapon: weaponType ? gear(weaponType) : null,
    armor: armorType ? gear(armorType) : null,
    skillIds: [],
    appearance: { color, look: look ?? lookFromModel(modelFor(id)) },
    ...(talents ? { talents: { ...talents } } : {}),
  };
}

/** Add XP and apply any level ups (stat growth is automatic). Returns levels gained. */
export function grantXp(c: Character, amount: number): number {
  c.xp += amount;
  let gained = 0;
  while (c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level += 1;
    gained += 1;
  }
  return gained;
}

export function cloneCharacter(c: Character): Character {
  return JSON.parse(JSON.stringify(c)) as Character;
}

/** A weapon or armor that exists, at a quality the party can own; anything else is dropped (null). */
function validGear(g: Gear | null | undefined, kind: 'weapon' | 'armor'): Gear | null {
  const def = g && (kind === 'weapon' ? WEAPONS[g.type] : ARMORS[g.type]);
  return g && def && !def.builtIn && QUALITIES[g.quality] && !QUALITIES[g.quality].enemyOnly ? g : null;
}

/** Ensure gear/skills are legal for the character's level. */
export function sanitizeLoadout(c: Character): void {
  c.weapon = validGear(c.weapon, 'weapon');
  c.armor = validGear(c.armor, 'armor');
  c.skillIds = [...new Set(c.skillIds)].filter((s) => TREE_SKILLS.includes(s) && isUnlocked(c, s)).slice(0, skillPoints(c));
  // Passives: up to the level's slots, and the skill points tree skills leave.
  const passives = [...new Set(c.passiveIds ?? [])].filter((s) => PASSIVE_SKILLS.includes(s))
    .slice(0, Math.min(passiveSlots(c), skillPoints(c) - c.skillIds.length));
  if (passives.length) c.passiveIds = passives;
  else delete c.passiveIds;
  // Body investments above the level's rank cap are refunded.
  const cap = maxBodyRank(c.level);
  for (const k of Object.keys(c.body ?? {}) as StatKey[]) if (c.body![k]! > cap) c.body![k] = cap;
  // Over budget: give back Body investments, last stat first.
  const keys = bodyStats();
  for (let i = keys.length - 1; i >= 0 && freePoints(c) < 0; i--) {
    const k = keys[i];
    const n = c.body?.[k] ?? 0;
    if (!n || !c.body) continue;
    const back = Math.min(n, -freePoints(c));
    c.body[k] = n - back;
    if (!c.body[k]) delete c.body[k];
  }
}

/** Small deterministic RNG (mulberry32) so battles and tests can be seeded. */
export type Rng = () => number;
export function makeRng(seed: number): Rng {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
