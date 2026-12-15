import { ARMORS, BASIC_SKILLS, DEFAULT_WEAPON, PALETTE, PASSIVE_SKILLS, QUALITIES, SKILLS, TREE_SKILLS, WEAPONS, xpToNext, skillPointsForLevel, maxBodyRank, passiveSlotsForLevel, inheritFrom, prerequisites } from '../data/content';
import { ENEMIES } from '../data/enemies';
import { STAT_CONFIG } from '../data/stats';
import { BODY_MODELS, STAT_KEYS, type BodyModel, type BodyInvestment, type Character, type Gear, type SkillDef, type Look, type StatKey, type Stats, type Talents, type UnitModel } from '../data/types';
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

/** Skill points spent: one per rank of each tree skill, one per passive, one per Body investment. */
export const pointsUsed = (c: Character) => treePoints(c) + (c.passiveIds?.length ?? 0) + bodyPoints(c);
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

// ---- skill-tree ranks and upgrades --------------------------------------------------------

/** The rank the character has of a tree skill: 0 if not learned, else 1 up to its max rank (skillRanks holds ranks above 1). */
export function rankOf(c: Pick<Character, 'skillIds' | 'skillRanks'>, id: string): number {
  if (!c.skillIds.includes(id)) return 0;
  return Math.max(1, Math.min(SKILLS[id]?.maxRank ?? 1, c.skillRanks?.[id] ?? 1));
}

/** Skill points in tree skills: one per rank. */
export const treePoints = (c: Pick<Character, 'skillIds' | 'skillRanks'>) => c.skillIds.reduce((n, id) => n + rankOf(c, id), 0);

/** Set a learned tree skill's rank (1 drops the entry; skillRanks only holds ranks above 1). */
export function setRank(c: Character, id: string, rank: number): void {
  const ranks = { ...(c.skillRanks ?? {}) };
  if (rank > 1) ranks[id] = rank;
  else delete ranks[id];
  if (Object.keys(ranks).length) c.skillRanks = ranks;
  else delete c.skillRanks;
}

/** Tree skills that upgrade `id` (Blitz and Heroic Leap upgrade Charge), in tree order. */
const UPGRADES: Record<string, string[]> = {};
for (const id of TREE_SKILLS) {
  const of = SKILLS[id].upgradeOf;
  if (of) (UPGRADES[of] ??= []).push(id);
}
export const upgradesOf = (id: string): string[] => UPGRADES[id] ?? [];

/** The upgrade of `id` the character has learned, if any: it replaces `id` on the skill bar and in battle. */
export const learnedUpgrade = (c: Pick<Character, 'skillIds'>, id: string): string | undefined => upgradesOf(id).find((u) => c.skillIds.includes(u));

/** A skill at a rank (rank 1 = the skill as listed; above it, its higherRanks). */
export function skillAtRank(id: string, rank: number): SkillDef {
  const s = SKILLS[id];
  return rank > 1 ? (s.higherRanks?.[Math.min(rank, s.maxRank) - 2] ?? s) : s;
}

/** rankedSkill results, so each rank (and each rank of an upgrade's original) is one object (battle caches by object). */
const RANKED = new Map<string, SkillDef>();

/**
 * A skill as this character has it: at their rank of it, and an upgrade with what it inherits (Blitz: Charge's range
 * and damage) taken from their rank of the skill it replaces. Anything not a tree skill they've learned: as listed.
 */
export function rankedSkill(c: Pick<Character, 'skillIds' | 'skillRanks'>, id: string): SkillDef {
  const s = SKILLS[id];
  if (!s || !c.skillRanks) return s;
  const rank = Math.max(1, rankOf(c, id));
  const origRank = s.inherits && s.upgradeOf ? Math.max(1, rankOf(c, s.upgradeOf)) : 1;
  if (rank === 1 && origRank === 1) return s;
  const key = `${id}:${rank}:${origRank}`;
  let out = RANKED.get(key);
  if (!out) {
    out = skillAtRank(id, rank);
    if (origRank > 1) out = inheritFrom({ ...out }, skillAtRank(s.upgradeOf!, origRank));
    RANKED.set(key, out);
  }
  return out;
}

/** Tree skills that need `id` at a rank above `rank` (and that the character has learned). */
export function dependentsAbove(c: Pick<Character, 'skillIds'>, id: string, rank: number): string[] {
  return c.skillIds.filter((o) => (prerequisites(SKILLS, SKILLS[o])[id] ?? 0) > rank);
}

/** The learned skill sharing a pick-one choice with `id`, if any. */
export function choiceTaken(c: Pick<Character, 'skillIds'>, id: string): string | undefined {
  const ch = SKILLS[id]?.choice;
  return ch ? c.skillIds.find((o) => o !== id && SKILLS[o]?.choice === ch) : undefined;
}

/** Prerequisites of `id` the character doesn't meet yet: skill id → rank needed. */
export function unmetNeeds(c: Pick<Character, 'skillIds' | 'skillRanks'>, id: string): Record<string, number> {
  return Object.fromEntries(Object.entries(prerequisites(SKILLS, SKILLS[id])).filter(([o, r]) => rankOf(c, o) < r));
}

/**
 * Keep the tree skills legal: known tree skills the level has unlocked, ranks within their max, prerequisites met
 * (the skills they need at the rank they need) and one skill per pick-one choice (the first learned). Skills that
 * break a rule are unlearned, refunding their points, and so is anything that needed them.
 */
export function tidyTreeSkills(c: Character): void {
  const kept: string[] = [];
  for (const id of new Set(c.skillIds)) {
    if (!TREE_SKILLS.includes(id) || !isUnlocked(c, id) || choiceTaken({ skillIds: kept }, id)) continue;
    kept.push(id);
  }
  c.skillIds = kept;
  const ranks = Object.fromEntries(Object.entries(c.skillRanks ?? {}).filter(([id, r]) => kept.includes(id) && Number.isInteger(r) && r > 1)
    .map(([id, r]) => [id, Math.min(r, SKILLS[id].maxRank)]).filter(([, r]) => (r as number) > 1));
  if (Object.keys(ranks).length) c.skillRanks = ranks;
  else delete c.skillRanks;
  // Drop skills whose prerequisites aren't met, until nothing changes (a dropped skill may be another's prerequisite).
  for (let changed = true; changed;) {
    changed = false;
    for (const id of c.skillIds) {
      if (Object.keys(unmetNeeds(c, id)).length) {
        c.skillIds = c.skillIds.filter((s) => s !== id);
        setRank(c, id, 1);
        changed = true;
        break;
      }
    }
  }
}

/**
 * Give back tree-skill points until they use at most `points`: the last learned skill loses a rank at a time, and goes
 * once it has none (anything needing what it gave up goes too).
 */
export function trimTreePoints(c: Character, points: number): void {
  while (treePoints(c) > Math.max(0, points) && c.skillIds.length) {
    const id = c.skillIds[c.skillIds.length - 1];
    const r = rankOf(c, id);
    if (r > 1) setRank(c, id, r - 1);
    else {
      c.skillIds = c.skillIds.slice(0, -1);
      setRank(c, id, 1);
    }
    tidyTreeSkills(c);
  }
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
  // A skill with a learned upgrade gives way to it (its points stay spent).
  return [...weaponSkills, ...c.skillIds.filter((id) => !learnedUpgrade(c, id)), ...activePassives(c), ...BASIC_SKILLS];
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
  const saved = c.skillBar ?? [];
  // An upgrade takes the slot of the skill it replaces, and the original gets the slot back when it's unlearned.
  const heir = (raw: string) => {
    const up = learnedUpgrade(c, raw);
    if (up && owned.has(up) && !saved.includes(up)) return up;
    const orig = SKILLS[raw]?.upgradeOf;
    if (orig && owned.has(orig) && !saved.includes(orig)) return orig;
    return raw;
  };
  const bar = (c.skillBar ?? defaultSkillBar(c)).map((raw) => {
    const id = raw && !owned.has(raw) && isBasic(raw) && basic && isBasic(basic) && !saved.includes(basic) ? basic : raw && !owned.has(raw) ? heir(raw) : raw;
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
  tidyTreeSkills(c);
  trimTreePoints(c, skillPoints(c));
  // Passives: up to the level's slots, and the skill points tree skills leave.
  const passives = [...new Set(c.passiveIds ?? [])].filter((s) => PASSIVE_SKILLS.includes(s))
    .slice(0, Math.min(passiveSlots(c), skillPoints(c) - treePoints(c)));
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
