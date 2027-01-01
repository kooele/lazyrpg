import { BASIC_SKILLS, DEFAULT_WEAPON, GEAR_DEFS, PALETTE, PASSIVE_SKILLS, QUALITIES, SKILLS, TREE_SKILLS, WEAPONS, WEAPON_SKILLS, WEAPON_TREES, xpToNext, skillPointsForLevel, maxBodyRank, passiveSlotsForLevel, inheritFrom, prerequisites } from '../data/content';
import { ENEMIES } from '../data/enemies';
import { STAT_CONFIG } from '../data/stats';
import { BODY_MODELS, GEAR_KINDS, STAT_KEYS, type BodyModel, type BodyInvestment, type Character, type Gear, type GearKind, type SkillDef, type Look, type StatKey, type Stats, type Talents, type UnitModel } from '../data/types';
import { applyGear, bothHands, gear, gearSkills, offhandOf } from './gear';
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

/** Stats of an enemy type: its own, fixed (no levels, no growth; its gear never changes them). */
export function enemyStats(type: string): Stats {
  return { ...ENEMIES[type].stats };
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
  const out = c.enemyType ? enemyStats(c.enemyType) : levelStats(c.level, c.talents);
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

/** The skills `id` is a pick-one choice with, for someone with this weapon (each weapon's tree has its own choices). */
export function choiceWith(c: Pick<Character, 'weapon'>, id: string): string[] {
  const ch = SKILLS[id]?.choice;
  const group = ch ? TREE_SKILLS.filter((o) => SKILLS[o].choice === ch) : WEAPON_TREES[c.weapon?.type ?? '']?.choices.find((g) => g.includes(id)) ?? [];
  return group.filter((o) => o !== id);
}

/** The learned skill sharing a pick-one choice with `id`, if any. */
export const choiceTaken = (c: Pick<Character, 'skillIds' | 'weapon'>, id: string): string | undefined => choiceWith(c, id).find((o) => c.skillIds.includes(o));

/** Does the character's weapon let them learn this tree skill? (The Mage and Warrior trees' go with any.) */
export const fitsWeapon = (c: Pick<Character, 'weapon'>, id: string): boolean => !WEAPON_SKILLS[id] || WEAPON_SKILLS[id].includes(c.weapon?.type ?? '');

/** Prerequisites of `id` the character doesn't meet yet: skill id → rank needed. */
export function unmetNeeds(c: Pick<Character, 'skillIds' | 'skillRanks'>, id: string): Record<string, number> {
  return Object.fromEntries(Object.entries(prerequisites(SKILLS, SKILLS[id])).filter(([o, r]) => rankOf(c, o) < r));
}

/**
 * Keep the tree skills legal: known tree skills the level has unlocked and the weapon teaches, ranks within their max,
 * prerequisites met (the skills they need at the rank they need) and one skill per pick-one choice (the first learned). Skills that
 * break a rule are unlearned, refunding their points, and so is anything that needed them.
 */
export function tidyTreeSkills(c: Character): void {
  const kept: string[] = [];
  for (const id of new Set(c.skillIds)) {
    if (!TREE_SKILLS.includes(id) || !isUnlocked(c, id) || !fitsWeapon(c, id) || choiceTaken({ skillIds: kept, weapon: c.weapon }, id)) continue;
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

/** Passive slots the unit has at its level (one at each of passives.levels: 5, 10, 15, 20). */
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
 * Every skill the unit has. Adventurers: weapon and off-hand skills, picked tree skills, passives, then the basic abilities (Dash, Overwatch, Stabilize).
 * Enemies: weapon skills (if any), the type's skills, then the loadout's skills.
 * The first skill is always the basic attack.
 */
export function allSkills(c: Character): string[] {
  const weaponSkills = gearSkills(c);
  if (c.enemyType) {
    const def = ENEMIES[c.enemyType];
    // 'basic': only the basic attack (and Switch Mode, so archers can pick their bow mode).
    const fromWeapon = def.weaponSkillUse === 'basic' ? weaponSkills.filter((id, i) => i === 0 || SKILLS[id].switchMode) : weaponSkills;
    // An enemy's skillIds are its loadout's extra skills (see makeEnemy).
    return [...new Set([...fromWeapon, ...def.skills, ...c.skillIds])];
  }
  // A skill with a learned upgrade gives way to it (its points stay spent); one that needs an off hand waits for it (Shield Slam).
  const off = offhandOf(c)?.id;
  const usable = (id: string) => !learnedUpgrade(c, id) && (!SKILLS[id]?.needsOffhand || SKILLS[id].needsOffhand === off);
  return [...weaponSkills, ...c.skillIds.filter(usable), ...activePassives(c), ...BASIC_SKILLS];
}

// ---- the battle skill bar ------------------------------------------------------------

/** Slots per skill-bar page (hotkeys 1-9, 0). */
export const BAR_PAGE = 10;

/** Skills that go on the battle skill bar: everything but passives (always in effect) and Stabilize (it has a button of its own). */
const barSkills = (c: Character) => allSkills(c).filter((id) => SKILLS[id]?.target !== 'passive' && !SKILLS[id]?.stabilize);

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
  // Another weapon's basic attack (a Bow's has modes) keeps its slot for this weapon's.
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
 * A new level-1 Adventurer, with a Crude weapon (`weaponType`, '' = none), Crude Leather (`armorType`, '' = none) and
 * nothing in the other hand unless given (`offhandType`).
 * Without talents every stat grows at 100% (grade C).
 */
export function createCharacter(name: string, color = PALETTE[0], weaponType = DEFAULT_WEAPON, look?: Look, talents?: Talents, armorType = 'leather', offhandType = ''): Character {
  const id = newId();
  return {
    id,
    name,
    level: 1,
    xp: 0,
    weapon: weaponType ? gear(weaponType) : null,
    offhand: offhandType ? gear(offhandType) : null,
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

/** A piece of gear that exists, at a quality the party can own; anything else is dropped (null). */
function validGear(g: Gear | null | undefined, kind: GearKind): Gear | null {
  const def = g && GEAR_DEFS[kind][g.type];
  return g && def && !def.builtIn && QUALITIES[g.quality] && !QUALITIES[g.quality].enemyOnly ? g : null;
}

/** A piece that came off, and the slot it was in. */
export interface WornPiece {
  kind: GearKind;
  gear: Gear;
}

/** What `c` has to take off to put on a piece: the one in its slot, and the off hand for a weapon that takes both hands. */
export function displaced(c: Character, kind: GearKind, type: string): WornPiece[] {
  const slots: GearKind[] = kind === 'weapon' && WEAPONS[type]?.hands === 2 ? ['weapon', 'offhand'] : [kind];
  return slots.flatMap((k) => (c[k] ? [{ kind: k, gear: c[k] }] : []));
}

/**
 * Put a piece on (every change of gear goes through here or takeOff). Returns what came off for it (see displaced). Another
 * weapon brings its own skill tree (see retree).
 */
export function wear(c: Character, kind: GearKind, g: Gear): WornPiece[] {
  if (kind === 'offhand' && bothHands(c)) throw new Error(`${c.name}'s hands are full`);
  const was = c.weapon?.type;
  const off = displaced(c, kind, g.type);
  for (const p of off) c[p.kind] = null;
  c[kind] = { type: g.type, quality: g.quality };
  retree(c, was);
  return off;
}

/** Take a piece off, leaving the slot empty. Returns it (null if there was nothing). */
export function takeOff(c: Character, kind: GearKind): Gear | null {
  const g = c[kind] ?? null;
  c[kind] = null;
  if (kind === 'weapon') retree(c, g?.type);
  return g;
}

/**
 * After a change of weapon (from `was`): what only the old one teaches is unlearned, giving its points back, and what was
 * learned with the new one the last time it was in hand is learned again, as far as there are points for it. A skill both
 * teach stays. What goes is remembered for the next time (weaponSkills).
 */
function retree(c: Character, was: string | undefined): void {
  const now = c.weapon?.type;
  if (now === was) return;
  const memory = { ...(c.weaponSkills ?? {}) };
  const had = c.skillIds.filter((id) => WEAPON_TREES[was ?? '']?.skills.includes(id)).map((id) => [id, rankOf(c, id)] as const);
  if (was && had.length) memory[was] = Object.fromEntries(had);
  tidyTreeSkills(c);
  for (const [id, rank] of Object.entries(memory[now ?? ''] ?? {})) {
    if (!isUnlocked(c, id) || !fitsWeapon(c, id) || choiceTaken(c, id)) continue;
    for (let r = rankOf(c, id) + 1; r <= Math.min(rank, SKILLS[id].maxRank) && freePoints(c) > 0; r++) {
      if (r === 1) c.skillIds = [...c.skillIds, id];
      else setRank(c, id, r);
    }
  }
  if (now) delete memory[now];
  if (Object.keys(memory).length) c.weaponSkills = memory;
  else delete c.weaponSkills;
}

/**
 * What a change of weapon did to someone's skills, in words: "Unlearned: Double Strike, Execute (3 skill points back)",
 * "Learned again: Backstab". Nothing for no change.
 */
export function skillShift(before: Pick<Character, 'skillIds' | 'skillRanks'>, after: Pick<Character, 'skillIds' | 'skillRanks'>): string[] {
  const change = (a: typeof before, b: typeof before) => a.skillIds.filter((id) => rankOf(a, id) > rankOf(b, id));
  const names = (ids: string[]) => ids.map((id) => SKILLS[id].name).join(', ');
  const lost = change(before, after);
  const back = change(after, before);
  const points = lost.reduce((n, id) => n + rankOf(before, id) - rankOf(after, id), 0);
  return [
    ...(lost.length ? [`Unlearned: ${names(lost)} (${points} skill point${points === 1 ? '' : 's'} back)`] : []),
    ...(back.length ? [`Learned again: ${names(back)}`] : []),
  ];
}

/** Ensure gear/skills are legal for the character's level. */
export function sanitizeLoadout(c: Character): void {
  for (const kind of GEAR_KINDS) c[kind] = validGear(c[kind], kind);
  if (bothHands(c)) c.offhand = null;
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
