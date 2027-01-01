// Game content loaded from the editable JSON files in this folder:
//   skills.json  – skills, tags, status effects, skill trees
//   equipment.json – weapons, off hands and armor (base stats, stat modifiers, granted skills) and quality tiers
// Everything is validated on load; a mistake fails with a message naming the field.
import skillsRaw from './skills.json';
import equipmentRaw from './equipment.json';
import { STAT_CONFIG } from './stats';
import {
  AP_COSTS, STAT_KEYS, STAT_INFO, isKg,
  type ApCost,
  type ConeDef, type DamagePart, type LosRule, type SkillDef, type SkillTab, type SkillTarget, type SkillTreeDef, type WeaponTreeDef,
  ELEMENTS,
  type ArmorDef, type GearDef, type GearKind, type OffhandDef, type QualityDef, type Stats, type StatusDef, type TagDef, type WeaponDef, type ZoneDef,
} from './types';

/** Chance per level that a piece of gear is at least Common, at least Fine, and Masterwork. */
export interface GearChances {
  common: number;
  fine: number;
  masterwork: number;
}

export interface GameContent {
  weapons: Record<string, WeaponDef>;
  offhands: Record<string, OffhandDef>;
  /** A one-handed weapon's and an off hand's shares of what a two-handed weapon of their quality is worth. */
  pairSplit: { main: number; off: number };
  armors: Record<string, ArmorDef>;
  qualities: Record<string, QualityDef>;
  /** Guild hall adventurers' gear: chance per level that a piece is at least Common / at least Fine / Masterwork (one roll per piece; gear.ts). */
  adventurerGear: { chancePerLevel: GearChances };
  /**
   * The Smithy. buyQualities: the qualities sold on the spot; orderDays: days of work per quality made to order; workers:
   * how many orders it works on at once; rush: a rush order per orderable quality (its days of work instead, for this
   * much renown on top of the price).
   */
  smithy: { buyQualities: string[]; orderDays: Record<string, number>; workers: number; /** What gear sells for, as a share of its price here. */ resale: number; rush: Record<string, { days: number; renown: number }> };
  skills: Record<string, SkillDef>;
  tags: Record<string, TagDef>;
  statuses: Record<string, StatusDef>;
  /** Ground left burning or frozen, by id: what statuses and storms leave behind, and wildfire. */
  grounds: Record<string, ZoneDef>;
  skillTabs: { id: SkillTab; name: string }[];
  skillTrees: SkillTreeDef[];
  /** The weapons' own trees, by weapon id (a weapon without one teaches nothing). */
  weaponTrees: Record<string, WeaponTreeDef>;
  /** Passive skills (the Passives tab) and the levels a passive slot opens at. */
  passives: { skills: string[]; levels: number[] };
  /** Abilities every Adventurer has (Dash, Overwatch). */
  basicSkills: string[];
}

/** Tags that change how a skill behaves (the rest are descriptive). */
export const BEHAVIOR_TAGS = ['engage', 'disengage', 'movement', 'leap', 'weapon', 'free'] as const;

// ---- validation helpers ---------------------------------------------------------

class ContentError extends Error {}
const fail = (file: string, path: string, msg: string): never => {
  throw new ContentError(`${file}: "${path}" ${msg}`);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function reader(file: string) {
  const obj = (v: unknown, path: string) => (isObj(v) ? v : fail(file, path, 'must be an object'));
  const str = (v: unknown, path: string) => (typeof v === 'string' && v.length > 0 ? v : fail(file, path, 'must be a non-empty string'));
  const num = (v: unknown, path: string) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(file, path, 'must be a number'));
  const optNum = (v: unknown, path: string) => (v === undefined ? undefined : num(v, path));
  const bool = (v: unknown, path: string) => (v === undefined ? false : typeof v === 'boolean' ? v : fail(file, path, 'must be true or false'));
  const oneOf = <T extends string>(v: unknown, path: string, allowed: readonly T[]): T =>
    (allowed as readonly unknown[]).includes(v) ? (v as T) : fail(file, path, `must be one of: ${allowed.join(', ')}`);
  const arr = (v: unknown, path: string) => (Array.isArray(v) ? v : fail(file, path, 'must be a list'));
  const stats = (v: unknown, path: string): Partial<Stats> => {
    const o = obj(v, path);
    const out: Partial<Stats> = {};
    for (const [k, val] of Object.entries(o)) {
      if (k.startsWith('_')) continue;
      if (!(STAT_KEYS as readonly string[]).includes(k)) fail(file, `${path}.${k}`, `is not a stat (use: ${STAT_KEYS.join(', ')})`);
      out[k as keyof Stats] = num(val, `${path}.${k}`);
    }
    return out;
  };
  return { obj, str, num, optNum, bool, oneOf, arr, stats };
}

const entries = (o: Record<string, unknown>) => Object.entries(o).filter(([k]) => !k.startsWith('_'));

// ---- parsing ---------------------------------------------------------------------------

/** skills.json fields that only skill-tree skills have (they can't change between ranks). */
const TREE_FIELDS = ['requires', 'upgradeOf', 'choice', 'inherits', 'inheritBonus'] as const;

/** Fields an upgrade can't take from the skill it replaces (they say what the skill is, not what it does). */
const NOT_INHERITED = ['id', 'name', 'description', 'level', 'maxRank', 'higherRanks', 'modes', ...TREE_FIELDS];

/** Sets the fields `upgrade` inherits (its `inherits` list) from `orig`, the skill it replaces at the rank to use. */
export function inheritFrom(upgrade: SkillDef, orig: SkillDef): SkillDef {
  const u = upgrade as unknown as Record<string, unknown>;
  for (const f of upgrade.inherits ?? []) u[f] = (orig as unknown as Record<string, unknown>)[f];
  for (const [f, add] of Object.entries(upgrade.inheritBonus ?? {})) u[f] = (u[f] as number) + add;
  return upgrade;
}

/** The rank `req` asks of skill `id` ('max' = all its ranks). */
export function requiredRank(skills: Record<string, SkillDef>, id: string, req: number | 'max'): number {
  return req === 'max' ? skills[id].maxRank : req;
}

/** Everything a tree skill needs first: its `requires`, plus the skill it upgrades at any rank (rank 1) unless `requires` names it. */
export function prerequisites(skills: Record<string, SkillDef>, s: SkillDef): Record<string, number> {
  const out: Record<string, number> = {};
  if (s.upgradeOf) out[s.upgradeOf] = 1; // any rank of the skill it replaces
  for (const [id, req] of Object.entries(s.requires ?? {})) out[id] = requiredRank(skills, id, req);
  return out;
}

/** Checks requires, upgradeOf and choice once every skill and tree is read. `ranked`: the weapon trees' skills, which can only have ranks. */
function checkTreeLinks(skills: Record<string, SkillDef>, trees: SkillTreeDef[], ranked: ReadonlySet<string>): void {
  const treeOf: Record<string, string> = {};
  for (const t of trees) for (const id of t.skills) {
    if (treeOf[id]) fail('skills.json', `skillTrees.${t.id}.skills`, `"${id}" is already in the tree "${treeOf[id]}" (a skill is in one tree)`);
    treeOf[id] = t.id;
  }
  const choices: Record<string, string[]> = {};
  const upgrades: Record<string, string[]> = {};
  for (const s of Object.values(skills)) {
    const p = `skills.${s.id}`;
    if (!treeOf[s.id]) {
      for (const f of TREE_FIELDS) if (s[f] !== undefined) fail('skills.json', `${p}.${f}`, 'goes with skill-tree skills (list the skill in "skillTrees")');
      if (s.higherRanks && !ranked.has(s.id)) fail('skills.json', `${p}.ranks`, 'goes with skill-tree skills (list the skill in "skillTrees" or "weaponTrees")');
      continue;
    }
    for (const [id, req] of Object.entries(s.requires ?? {})) {
      if (!skills[id]) fail('skills.json', `${p}.requires.${id}`, `"${id}" is not defined in "skills"`);
      if (!treeOf[id]) fail('skills.json', `${p}.requires.${id}`, `"${id}" is not a skill-tree skill`);
      if (id === s.id) fail('skills.json', `${p}.requires.${id}`, "a skill can't require itself");
      if (req !== 'max' && req > skills[id].maxRank) fail('skills.json', `${p}.requires.${id}`, `asks for rank ${req}, but "${id}" has ${skills[id].maxRank}`);
    }
    if (s.upgradeOf !== undefined) {
      const o = skills[s.upgradeOf];
      if (!o) fail('skills.json', `${p}.upgradeOf`, `"${s.upgradeOf}" is not defined in "skills"`);
      if (s.upgradeOf === s.id) fail('skills.json', `${p}.upgradeOf`, "a skill can't upgrade itself");
      if (treeOf[s.upgradeOf] !== treeOf[s.id]) fail('skills.json', `${p}.upgradeOf`, `"${s.upgradeOf}" must be in the same tree ("${treeOf[s.id]}")`);
      (upgrades[s.upgradeOf] ??= []).push(s.id);
    }
    if (s.choice !== undefined) (choices[s.choice] ??= []).push(s.id);
    if (s.inherits) {
      if (!s.upgradeOf) fail('skills.json', `${p}.inherits`, 'goes with "upgradeOf" (it takes fields from the skill it upgrades)');
      s.inherits.forEach((f, i) => {
        if (NOT_INHERITED.includes(f)) fail('skills.json', `${p}.inherits[${i}]`, `"${f}" can't be inherited`);
        if ((skills[s.upgradeOf!] as unknown as Record<string, unknown>)[f] === undefined) fail('skills.json', `${p}.inherits[${i}]`, `"${s.upgradeOf}" has no "${f}" to inherit`);
      });
    }
    for (const f of Object.keys(s.inheritBonus ?? {})) {
      if (!s.inherits?.includes(f)) fail('skills.json', `${p}.inheritBonus.${f}`, `adds to an inherited number: list "${f}" in "inherits"`);
      if (typeof (skills[s.upgradeOf!] as unknown as Record<string, unknown>)[f] !== 'number') fail('skills.json', `${p}.inheritBonus.${f}`, `"${s.upgradeOf}"'s "${f}" isn't a number`);
    }
  }
  for (const [name, ids] of Object.entries(choices)) {
    if (ids.length < 2) fail('skills.json', `skills.${ids[0]}.choice`, `"${name}" needs at least two skills (it is a pick-one choice)`);
    for (const id of ids) for (const other of Object.keys(prerequisites(skills, skills[id]))) {
      if (ids.includes(other)) fail('skills.json', `skills.${id}.requires`, `needs "${other}", which is in the same choice ("${name}") and so can never be learned with it`);
    }
  }
  for (const [orig, ids] of Object.entries(upgrades)) {
    if (ids.length > 1 && (!skills[ids[0]].choice || ids.some((id) => skills[id].choice !== skills[ids[0]].choice))) {
      fail('skills.json', `skills.${ids[1]}.upgradeOf`, `"${orig}" has several upgrades (${ids.join(', ')}): give them the same "choice" so only one can be learned`);
    }
  }
  // No loops: a skill can't (through other skills) need itself.
  const state: Record<string, 'visiting' | 'done'> = {};
  const visit = (id: string, path: string[]): void => {
    if (state[id] === 'done') return;
    if (state[id] === 'visiting') fail('skills.json', `skills.${id}.requires`, `loops back to itself (${[...path, id].join(' → ')})`);
    state[id] = 'visiting';
    for (const dep of Object.keys(prerequisites(skills, skills[id]))) visit(dep, [...path, id]);
    state[id] = 'done';
  };
  for (const id of Object.keys(treeOf)) visit(id, []);
}

export function parseContent(skillsData: unknown, equipmentData: unknown): GameContent {
  const S = reader('skills.json');
  const root = S.obj(skillsData, '(root)');

  const tags: Record<string, TagDef> = {};
  for (const [id, raw] of entries(S.obj(root.tags, 'tags'))) {
    const t = S.obj(raw, `tags.${id}`);
    tags[id] = { id, name: S.str(t.name, `tags.${id}.name`), description: S.str(t.description, `tags.${id}.description`) };
  }
  for (const t of BEHAVIOR_TAGS) if (!tags[t]) fail('skills.json', `tags.${t}`, 'is required (the game uses it)');

  const part = (h: unknown, path: string): DamagePart => {
    const o = S.obj(h, path);
    return {
      pAtk: S.optNum(o.pAtk, `${path}.pAtk`),
      mAtk: S.optNum(o.mAtk, `${path}.mAtk`),
      def: S.optNum(o.def, `${path}.def`),
      missingHp: S.optNum(o.missingHp, `${path}.missingHp`),
      flatMagical: S.optNum(o.flatMagical, `${path}.flatMagical`),
      ignoreDefense: S.bool(o.ignoreDefense, `${path}.ignoreDefense`) || undefined,
    };
  };
  const statuses: Record<string, StatusDef> = {};
  // Lists of statuses are checked once every status is read (a status can apply another, e.g. Burning Ground's Burn).
  const statusList = (v: unknown, path: string) => S.arr(v, path).map((a, i) => {
    const o = S.obj(a, `${path}[${i}]`);
    const status = S.str(o.status, `${path}[${i}].status`);
    if (!statuses[status]) fail('skills.json', `${path}[${i}].status`, `"${status}" is not defined in "statuses"`);
    // Decaying statuses (Burn, Chilled) last by stacks, not turns.
    const turns = statuses[status].decay && o.turns === undefined ? 0 : S.num(o.turns, `${path}[${i}].turns`);
    const ifStatus = o.ifStatus === undefined ? undefined : S.str(o.ifStatus, `${path}[${i}].ifStatus`);
    if (ifStatus && !statuses[ifStatus]) fail('skills.json', `${path}[${i}].ifStatus`, `"${ifStatus}" is not defined in "statuses"`);
    const strength = S.optNum(o.strength, `${path}[${i}].strength`);
    return { status, turns, stacks: S.optNum(o.stacks, `${path}[${i}].stacks`), ...(ifStatus ? { ifStatus } : {}), ...(strength ? { strength } : {}) };
  });
  const shiftList = (v: unknown, path: string) => S.arr(v, path).map((a, i) => {
    const o = S.obj(a, `${path}[${i}]`);
    const status = S.str(o.status, `${path}[${i}].status`);
    if (!statuses[status]) fail('skills.json', `${path}[${i}].status`, `"${status}" is not defined in "statuses"`);
    return { status, stacks: S.num(o.stacks, `${path}[${i}].stacks`) };
  });
  const grounds: Record<string, ZoneDef> = {};
  /** One of "grounds", by id. */
  const ground = (v: unknown, path: string): ZoneDef => {
    const id = S.str(v, path);
    return grounds[id] ?? fail('skills.json', path, `"${id}" is not defined in "grounds"`);
  };
  const zoneDef = (v: unknown, path: string): ZoneDef => {
    const o = S.obj(v, path);
    return {
      name: o.name === undefined ? undefined : S.str(o.name, `${path}.name`),
      element: o.element === undefined ? undefined : S.oneOf(o.element, `${path}.element`, ELEMENTS),
      radius: S.num(o.radius, `${path}.radius`),
      turns: S.num(o.turns, `${path}.turns`),
      hit: o.hit === undefined ? undefined : part(o.hit, `${path}.hit`),
      applyStatus: o.applyStatus === undefined ? [] : statusList(o.applyStatus, `${path}.applyStatus`),
      shiftStatus: o.shiftStatus === undefined ? undefined : shiftList(o.shiftStatus, `${path}.shiftStatus`),
      endTurnHits: S.num(o.endTurnHits ?? 1, `${path}.endTurnHits`),
      castHits: S.optNum(o.castHits, `${path}.castHits`),
      leaves: o.leaves === undefined ? undefined : ground(o.leaves, `${path}.leaves`),
      affects: S.oneOf(o.affects ?? 'any', `${path}.affects`, ['any', 'enemy'] as const),
      statPct: o.statPct === undefined ? undefined : S.stats(o.statPct, `${path}.statPct`),
      delayed: S.bool(o.delayed, `${path}.delayed`) || undefined,
      hitPerMana: S.optNum(o.hitPerMana, `${path}.hitPerMana`),
      edgeDamage: S.optNum(o.edgeDamage, `${path}.edgeDamage`),
      hidden: S.bool(o.hidden, `${path}.hidden`) || undefined,
      once: S.bool(o.once, `${path}.once`) || undefined,
    };
  };
  const statusZones: [string, unknown][] = [];
  const statusOnHit: [string, unknown][] = [];
  for (const [id, raw] of entries(S.obj(root.statuses, 'statuses'))) {
    const p = `statuses.${id}`;
    const st = S.obj(raw, p);
    statuses[id] = {
      id,
      name: S.str(st.name, `${p}.name`),
      description: S.str(st.description, `${p}.description`),
      debuff: S.bool(st.debuff, `${p}.debuff`),
      stacking: S.bool(st.stacking, `${p}.stacking`),
      tick: S.oneOf(st.tick ?? 'start', `${p}.tick`, ['start', 'end'] as const),
      damagePctMaxHpPerStack: S.optNum(st.damagePctMaxHpPerStack, `${p}.damagePctMaxHpPerStack`),
      statMods: st.statMods === undefined ? undefined : S.stats(st.statMods, `${p}.statMods`),
      statPct: st.statPct === undefined ? undefined : S.stats(st.statPct, `${p}.statPct`),
      stealth: S.bool(st.stealth, `${p}.stealth`) || undefined,
      maxStacks: S.optNum(st.maxStacks, `${p}.maxStacks`),
      overflow: st.overflow === undefined ? undefined : (() => {
        const o = S.obj(st.overflow, `${p}.overflow`);
        return { status: S.str(o.status, `${p}.overflow.status`), turns: S.num(o.turns, `${p}.overflow.turns`) };
      })(),
      overflowGuard: st.overflowGuard === undefined ? undefined : { turns: S.num(S.obj(st.overflowGuard, `${p}.overflowGuard`).turns, `${p}.overflowGuard.turns`) },
      separate: S.bool(st.separate, `${p}.separate`) || undefined,
      frozen: S.bool(st.frozen, `${p}.frozen`) || undefined,
      decay: S.bool(st.decay, `${p}.decay`) || undefined,
      mitigated: S.bool(st.mitigated, `${p}.mitigated`) || undefined,
      instantDamagePctMaxHp: S.optNum(st.instantDamagePctMaxHp, `${p}.instantDamagePctMaxHp`),
      toggle: S.bool(st.toggle, `${p}.toggle`) || undefined,
      manaPerTurn: S.optNum(st.manaPerTurn, `${p}.manaPerTurn`),
      hpPctPerTurn: S.optNum(st.hpPctPerTurn, `${p}.hpPctPerTurn`),
      bonusMove: S.bool(st.bonusMove, `${p}.bonusMove`) || undefined,
      bonusMoveShare: S.optNum(st.bonusMoveShare, `${p}.bonusMoveShare`),
      refundIfUnused: S.bool(st.refundIfUnused, `${p}.refundIfUnused`) || undefined,
      manaPerHit: S.optNum(st.manaPerHit, `${p}.manaPerHit`),
      weaponOnHit: st.weaponOnHit === undefined ? undefined : (() => {
        const o = S.obj(st.weaponOnHit, `${p}.weaponOnHit`);
        return { pAtk: S.optNum(o.pAtk, `${p}.weaponOnHit.pAtk`), mAtk: S.optNum(o.mAtk, `${p}.weaponOnHit.mAtk`) };
      })(),
      enchantment: S.bool(st.enchantment, `${p}.enchantment`) || undefined,
      unresisted: S.bool(st.unresisted, `${p}.unresisted`) || undefined,
      reveals: S.bool(st.reveals, `${p}.reveals`) || undefined,
      debuffImmune: S.bool(st.debuffImmune, `${p}.debuffImmune`) || undefined,
      taunt: S.bool(st.taunt, `${p}.taunt`) || undefined,
      dormant: S.bool(st.dormant, `${p}.dormant`) || undefined,
      apLoss: S.optNum(st.apLoss, `${p}.apLoss`),
      failChance: S.optNum(st.failChance, `${p}.failChance`),
      quickCast: S.bool(st.quickCast, `${p}.quickCast`) || undefined,
      thisTurnOnly: S.bool(st.thisTurnOnly, `${p}.thisTurnOnly`) || undefined,
      freeBasicAttacks: S.bool(st.freeBasicAttacks, `${p}.freeBasicAttacks`) || undefined,
      nextWeaponAttackPct: S.optNum(st.nextWeaponAttackPct, `${p}.nextWeaponAttackPct`),
      nextAttackPen: S.optNum(st.nextAttackPen, `${p}.nextAttackPen`),
      nextTurn: S.bool(st.nextTurn, `${p}.nextTurn`) || undefined,
      nextResistPen: S.optNum(st.nextResistPen, `${p}.nextResistPen`),
      nextSupportShare: S.optNum(st.nextSupportShare, `${p}.nextSupportShare`),
      nextSpellAgain: S.bool(st.nextSpellAgain, `${p}.nextSpellAgain`) || undefined,
      untilUsed: S.bool(st.untilUsed, `${p}.untilUsed`) || undefined,
      nextShotRange: S.optNum(st.nextShotRange, `${p}.nextShotRange`),
      basicDash: st.basicDash === undefined ? undefined : (() => {
        const o = S.obj(st.basicDash, `${p}.basicDash`);
        return { weapon: S.str(o.weapon, `${p}.basicDash.weapon`), tiles: S.num(o.tiles, `${p}.basicDash.tiles`) };
      })(),
      parry: st.parry === undefined ? undefined : (() => {
        const o = S.obj(st.parry, `${p}.parry`);
        return { damage: S.num(o.damage, `${p}.parry.damage`), counter: S.num(o.counter, `${p}.parry.counter`) };
      })(),
      freeAttackFalloff: S.optNum(st.freeAttackFalloff, `${p}.freeAttackFalloff`),
      ownTurnOnly: S.bool(st.ownTurnOnly, `${p}.ownTurnOnly`) || undefined,
      casterScaled: st.casterScaled === undefined ? undefined : (() => {
        const o = S.obj(st.casterScaled, `${p}.casterScaled`);
        return { stat: S.oneOf(o.stat, `${p}.casterScaled.stat`, STAT_KEYS), pAtk: S.optNum(o.pAtk, `${p}.casterScaled.pAtk`), mAtk: S.optNum(o.mAtk, `${p}.casterScaled.mAtk`) };
      })(),
    };
    if (st.zone !== undefined) statusZones.push([id, st.zone]);
    if (st.weaponOnHitStatus !== undefined) statusOnHit.push([id, st.weaponOnHitStatus]);
  }
  for (const [id, z] of entries(S.obj(root.grounds ?? {}, 'grounds'))) grounds[id] = zoneDef(z, `grounds.${id}`);
  for (const [id, z] of statusZones) statuses[id].zone = ground(z, `statuses.${id}.zone`);
  for (const [id, l] of statusOnHit) statuses[id].weaponOnHitStatus = statusList(l, `statuses.${id}.weaponOnHitStatus`);
  for (const st of Object.values(statuses)) {
    if (st.overflow && !statuses[st.overflow.status]) fail('skills.json', `statuses.${st.id}.overflow.status`, `"${st.overflow.status}" is not defined in "statuses"`);
  }

  const TARGETS: readonly SkillTarget[] = ['unit', 'self', 'line', 'cone', 'emptyTile', 'move', 'ground', 'passive'];
  const LOS: readonly LosRule[] = ['sight', 'fire'];
  const shieldDef = (v: unknown, path: string): NonNullable<SkillDef['shield']> => {
    const o = S.obj(v, path);
    const shield = { maxHpPct: S.optNum(o.maxHpPct, `${path}.maxHpPct`), missingHpPct: S.optNum(o.missingHpPct, `${path}.missingHpPct`), mAtk: S.optNum(o.mAtk, `${path}.mAtk`), turns: S.num(o.turns, `${path}.turns`) };
    if (!shield.maxHpPct && !shield.missingHpPct && !shield.mAtk) fail('skills.json', path, 'needs maxHpPct, missingHpPct and/or mAtk');
    return shield;
  };
  const skills: Record<string, SkillDef> = {};
  // Skills with modes (the bow's basic attack) are filled in from their modes once every skill is read.
  const moded: [string, Record<string, unknown>][] = [];
  for (const [id, raw] of entries(S.obj(root.skills, 'skills'))) {
    const p = `skills.${id}`;
    const r = S.obj(raw, p);
    if (r.modes !== undefined) {
      moded.push([id, r]);
      continue;
    }
    for (const f of TREE_FIELDS) if (r[f] !== undefined && r.target === 'passive') fail('skills.json', `${p}.${f}`, "doesn't go with passives (only skill-tree skills)");
    const skill = parseSkill(id, r, p);
    if (r.ranks !== undefined) {
      // Each rank lists only what changes; it is applied over the rank before and read like a whole skill.
      let prev = r;
      skill.higherRanks = S.arr(r.ranks, `${p}.ranks`).map((patch, i) => {
        const rp = `${p}.ranks[${i}]`;
        const o = S.obj(patch, rp);
        for (const f of ['ranks', 'level', 'modes', ...TREE_FIELDS]) if (o[f] !== undefined) fail('skills.json', `${rp}.${f}`, "can't change between ranks");
        if (!entries(o).length) fail('skills.json', rp, 'changes nothing (list what rank ' + (i + 2) + ' changes)');
        prev = { ...prev, ...Object.fromEntries(entries(o)) };
        return { ...parseSkill(id, prev, rp), maxRank: 1 + (r.ranks as unknown[]).length };
      });
      skill.maxRank = 1 + skill.higherRanks.length;
    }
    skill.requires = r.requires === undefined ? undefined : Object.fromEntries(entries(S.obj(r.requires, `${p}.requires`)).map(([sid, v]) => {
      if (v !== 'max' && (typeof v !== 'number' || !Number.isInteger(v) || v < 1)) fail('skills.json', `${p}.requires.${sid}`, 'must be a rank (a whole number of 1 or more) or "max"');
      return [sid, v as number | 'max'];
    }));
    skill.upgradeOf = r.upgradeOf === undefined ? undefined : S.str(r.upgradeOf, `${p}.upgradeOf`);
    skill.choice = r.choice === undefined ? undefined : S.str(r.choice, `${p}.choice`);
    skill.inherits = r.inherits === undefined ? undefined : S.arr(r.inherits, `${p}.inherits`).map((f, i) => S.str(f, `${p}.inherits[${i}]`));
    skill.inheritBonus = r.inheritBonus === undefined ? undefined : Object.fromEntries(entries(S.obj(r.inheritBonus, `${p}.inheritBonus`)).map(([f, v]) => [f, S.num(v, `${p}.inheritBonus.${f}`)]));
    if (skill.higherRanks) for (const h of skill.higherRanks) Object.assign(h, { requires: skill.requires, upgradeOf: skill.upgradeOf, choice: skill.choice, inherits: skill.inherits, inheritBonus: skill.inheritBonus });
    skills[id] = skill;
  }

  function parseSkill(id: string, r: Record<string, unknown>, p: string): SkillDef {
    const skillTags = S.arr(r.tags ?? [], `${p}.tags`).map((t, i) => {
      const tag = S.str(t, `${p}.tags[${i}]`);
      return tags[tag] ? tag : fail('skills.json', `${p}.tags[${i}]`, `"${tag}" is not defined in "tags"`);
    });
    const hits = r.hits === undefined ? undefined : S.arr(r.hits, `${p}.hits`).map((h, i) => part(h, `${p}.hits[${i}]`));
    let cone: ConeDef | undefined;
    if (r.cone !== undefined) {
      const c = S.obj(r.cone, `${p}.cone`);
      cone = {
        angle: S.num(c.angle, `${p}.cone.angle`),
        radius: S.optNum(c.radius, `${p}.cone.radius`),
        interrupt: S.bool(c.interrupt, `${p}.cone.interrupt`),
        los: c.los === undefined ? undefined : S.oneOf(c.los, `${p}.cone.los`, LOS),
        attack: S.bool(c.attack, `${p}.cone.attack`) || undefined,
        around: S.bool(c.around, `${p}.cone.around`) || undefined,
        perTile: S.optNum(c.perTile, `${p}.cone.perTile`),
      };
    }
    const skill: SkillDef = {
      id,
      name: S.str(r.name, `${p}.name`),
      description: S.str(r.description, `${p}.description`),
      tags: skillTags,
      target: S.oneOf(r.target, `${p}.target`, TARGETS),
      affects: S.oneOf(r.affects, `${p}.affects`, ['enemy', 'ally', 'any'] as const),
      range: S.num(r.range, `${p}.range`),
      minRange: S.num(r.minRange ?? 0, `${p}.minRange`),
      rangeScale: S.optNum(r.rangeScale, `${p}.rangeScale`),
      los: r.los === undefined ? undefined : S.oneOf(r.los, `${p}.los`, LOS),
      cooldown: S.num(r.cooldown ?? 0, `${p}.cooldown`),
      uses: S.optNum(r.uses, `${p}.uses`),
      ap: (AP_COSTS as readonly unknown[]).includes(r.ap ?? (skillTags.includes('free') ? 0 : 2))
        ? (r.ap ?? (skillTags.includes('free') ? 0 : 2)) as ApCost
        : fail('skills.json', `${p}.ap`, 'must be 0, 1, 2 or 3'),
      mana: S.num(r.mana ?? 0, `${p}.mana`),
      allMana: S.bool(r.allMana, `${p}.allMana`) || undefined,
      hits,
      heal: r.heal === undefined ? undefined : (() => {
        const o = S.obj(r.heal, `${p}.heal`);
        return { mAtk: S.num(o.mAtk ?? 0, `${p}.heal.mAtk`), missingHp: S.optNum(o.missingHp, `${p}.heal.missingHp`), maxHpPct: S.optNum(o.maxHpPct, `${p}.heal.maxHpPct`) };
      })(),
      shield: r.shield === undefined ? undefined : shieldDef(r.shield, `${p}.shield`),
      applyStatus: r.applyStatus === undefined ? undefined : statusList(r.applyStatus, `${p}.applyStatus`),
      knockback: S.optNum(r.knockback, `${p}.knockback`),
      cleanse: S.bool(r.cleanse, `${p}.cleanse`) || undefined,
      aoeRadius: S.optNum(r.aoeRadius, `${p}.aoeRadius`),
      cone,
      zone: r.zone === undefined ? undefined : zoneDef(r.zone, `${p}.zone`),
      teleport: S.bool(r.teleport, `${p}.teleport`) || undefined,
      charge: S.bool(r.charge, `${p}.charge`) || undefined,
      level: S.num(r.level ?? 1, `${p}.level`),
      maxRank: 1,
      basicAttack: S.optNum(r.basicAttack, `${p}.basicAttack`),
      basicAttackDamage: r.basicAttackDamage === undefined ? undefined : S.arr(r.basicAttackDamage, `${p}.basicAttackDamage`).map((v, i) => S.num(v, `${p}.basicAttackDamage[${i}]`)),
      missingHpBonus: r.missingHpBonus === undefined ? undefined : (() => {
        const o = S.obj(r.missingHpBonus, `${p}.missingHpBonus`);
        const bonus = { max: S.num(o.max, `${p}.missingHpBonus.max`), atHealth: S.num(o.atHealth, `${p}.missingHpBonus.atHealth`) };
        if (bonus.max < 1) fail('skills.json', `${p}.missingHpBonus.max`, 'must be 1 or more');
        if (bonus.atHealth < 0 || bonus.atHealth >= 1) fail('skills.json', `${p}.missingHpBonus.atHealth`, 'must be from 0 up to (not including) 1');
        return bonus;
      })(),
      engageWithin: S.optNum(r.engageWithin, `${p}.engageWithin`),
      selfStatus: r.selfStatus === undefined ? undefined : statusList(r.selfStatus, `${p}.selfStatus`),
      recoilIfSurvives: r.recoilIfSurvives === undefined ? undefined : part(r.recoilIfSurvives, `${p}.recoilIfSurvives`),
      modeName: r.modeName === undefined ? undefined : S.str(r.modeName, `${p}.modeName`),
      weaponRange: S.optNum(r.weaponRange, `${p}.weaponRange`),
      switchMode: S.bool(r.switchMode, `${p}.switchMode`) || undefined,
      toggleStatus: r.toggleStatus === undefined ? undefined : (() => {
        const st = S.str(r.toggleStatus, `${p}.toggleStatus`);
        if (!statuses[st]?.toggle) fail('skills.json', `${p}.toggleStatus`, `"${st}" must be a status with "toggle": true`);
        return st;
      })(),
      shape: r.shape === undefined ? undefined : S.oneOf(r.shape, `${p}.shape`, ['cross'] as const),
      bonusVsTag: r.bonusVsTag === undefined ? undefined : (() => {
        const o = S.obj(r.bonusVsTag, `${p}.bonusVsTag`);
        return { tag: S.str(o.tag, `${p}.bonusVsTag.tag`), mult: S.num(o.mult, `${p}.bonusVsTag.mult`) };
      })(),
      shiftStatus: r.shiftStatus === undefined ? undefined : shiftList(r.shiftStatus, `${p}.shiftStatus`),
      spreadFire: S.optNum(r.spreadFire, `${p}.spreadFire`),
      push: S.optNum(r.push, `${p}.push`),
      followUp: r.followUp === undefined ? undefined : (Number.isInteger(r.followUp) && (r.followUp as number) >= 1 ? r.followUp as number : fail('skills.json', `${p}.followUp`, 'must be how many more targets to charge (1 or more)')),
      backstab: S.bool(r.backstab, `${p}.backstab`) || undefined,
      pPenPct: S.optNum(r.pPenPct, `${p}.pPenPct`),
      pierce: S.optNum(r.pierce, `${p}.pierce`),
      weaponRangeBonus: S.optNum(r.weaponRangeBonus, `${p}.weaponRangeBonus`),
      cooldownAfterOff: S.bool(r.cooldownAfterOff, `${p}.cooldownAfterOff`) || undefined,
      loaded: S.bool(r.loaded, `${p}.loaded`) || undefined,
      maxRange: S.optNum(r.maxRange, `${p}.maxRange`),
      lineLength: S.optNum(r.lineLength, `${p}.lineLength`),
      dash: S.optNum(r.dash, `${p}.dash`),
      dashDamage: S.optNum(r.dashDamage, `${p}.dashDamage`),
      countsAsBasic: S.bool(r.countsAsBasic, `${p}.countsAsBasic`) || undefined,
      throwsOffhand: S.bool(r.throwsOffhand, `${p}.throwsOffhand`) || undefined,
      restoreMana: S.optNum(r.restoreMana, `${p}.restoreMana`),
      loads: r.loads === undefined ? undefined : S.str(r.loads, `${p}.loads`),
      selfStatusPerUnitHit: r.selfStatusPerUnitHit === undefined ? undefined : statusList([r.selfStatusPerUnitHit], `${p}.selfStatusPerUnitHit`)[0],
      stealthVision: S.optNum(r.stealthVision, `${p}.stealthVision`),
      stealthMovement: S.optNum(r.stealthMovement, `${p}.stealthMovement`),
      stealEngagement: S.bool(r.stealEngagement, `${p}.stealEngagement`) || undefined,
      bounce: r.bounce === undefined ? undefined : (() => {
        const o = S.obj(r.bounce, `${p}.bounce`);
        const b = { range: S.num(o.range, `${p}.bounce.range`), falloff: S.num(o.falloff, `${p}.bounce.falloff`) };
        if (b.falloff <= 0 || b.falloff > 1) fail('skills.json', `${p}.bounce.falloff`, 'must be more than 0 and at most 1 (the bounces must run out)');
        return b;
      })(),
      manaRegenMissing: S.optNum(r.manaRegenMissing, `${p}.manaRegenMissing`),
      onKillStatus: r.onKillStatus === undefined ? undefined : statusList(r.onKillStatus, `${p}.onKillStatus`),
      onKillHealPct: S.optNum(r.onKillHealPct, `${p}.onKillHealPct`),
      manaCostPct: S.optNum(r.manaCostPct, `${p}.manaCostPct`),
      statPct: r.statPct === undefined ? undefined : S.stats(r.statPct, `${p}.statPct`),
      injuryRatio: S.optNum(r.injuryRatio, `${p}.injuryRatio`),
      defensePerMissingHp: S.optNum(r.defensePerMissingHp, `${p}.defensePerMissingHp`),
      roomToSwing: S.bool(r.roomToSwing, `${p}.roomToSwing`) || undefined,
      stepAttack: S.optNum(r.stepAttack, `${p}.stepAttack`),
      duelBonus: S.optNum(r.duelBonus, `${p}.duelBonus`),
      rhythm: r.rhythm === undefined ? undefined : (() => {
        const o = S.obj(r.rhythm, `${p}.rhythm`);
        return { step: S.num(o.step, `${p}.rhythm.step`), max: S.num(o.max, `${p}.rhythm.max`) };
      })(),
      step: S.bool(r.step, `${p}.step`) || undefined,
      moveManaPct: S.optNum(r.moveManaPct, `${p}.moveManaPct`),
      setsOff: r.setsOff === undefined ? undefined : S.arr(r.setsOff, `${p}.setsOff`).map((x, i) => {
        const st = S.str(x, `${p}.setsOff[${i}]`);
        return statuses[st]?.overflow ? st : fail('skills.json', `${p}.setsOff[${i}]`, `"${st}" is not a status with an "overflow"`);
      }),
      shotsKeepMove: S.bool(r.shotsKeepMove, `${p}.shotsKeepMove`) || undefined,
      steadyRange: S.optNum(r.steadyRange, `${p}.steadyRange`),
      attackStatus: r.attackStatus === undefined ? undefined : (() => {
        const o = S.obj(r.attackStatus, `${p}.attackStatus`);
        return { skill: S.str(o.skill, `${p}.attackStatus.skill`), turns: S.num(o.turns, `${p}.attackStatus.turns`), ownTurns: S.num(o.ownTurns, `${p}.attackStatus.ownTurns`) };
      })(),
      allyDamage: S.optNum(r.allyDamage, `${p}.allyDamage`),
      block: S.optNum(r.block, `${p}.block`),
      opportunityPin: r.opportunityPin === undefined ? undefined : statusList([r.opportunityPin], `${p}.opportunityPin`)[0],
      rerollStatus: S.bool(r.rerollStatus, `${p}.rerollStatus`) || undefined,
      allySpellStatus: r.allySpellStatus === undefined ? undefined : statusList([r.allySpellStatus], `${p}.allySpellStatus`)[0],
      allySpellShield: r.allySpellShield === undefined ? undefined : shieldDef(r.allySpellShield, `${p}.allySpellShield`),
      stabilize: S.bool(r.stabilize, `${p}.stabilize`) || undefined,
      lifeSteal: S.optNum(r.lifeSteal, `${p}.lifeSteal`),
      pull: S.optNum(r.pull, `${p}.pull`),
      extraTargets: r.extraTargets === undefined ? undefined : (() => {
        const o = S.obj(r.extraTargets, `${p}.extraTargets`);
        return {
          count: S.num(o.count, `${p}.extraTargets.count`),
          range: S.optNum(o.range, `${p}.extraTargets.range`),
          hits: o.hits === undefined ? undefined : S.arr(o.hits, `${p}.extraTargets.hits`).map((h, i) => part(h, `${p}.extraTargets.hits[${i}]`)),
        };
      })(),
      pierceLine: S.bool(r.pierceLine, `${p}.pierceLine`) || undefined,
      summon: r.summon === undefined ? undefined : (() => {
        const o = S.obj(r.summon, `${p}.summon`);
        return {
          type: S.str(o.type, `${p}.summon.type`),
          count: S.num(o.count, `${p}.summon.count`),
          from: S.oneOf(o.from, `${p}.summon.from`, ['adjacent', 'corpses'] as const),
          radius: S.optNum(o.radius, `${p}.summon.radius`),
          healthPct: S.optNum(o.healthPct, `${p}.summon.healthPct`),
          label: S.str(o.label, `${p}.summon.label`),
          ground: S.optNum(o.ground, `${p}.summon.ground`),
        };
      })(),
      blockedBy: r.blockedBy === undefined ? undefined : S.arr(r.blockedBy, `${p}.blockedBy`).map((x, i) => {
        const st = S.str(x, `${p}.blockedBy[${i}]`);
        return statuses[st] ? st : fail('skills.json', `${p}.blockedBy[${i}]`, `"${st}" is not defined in "statuses"`);
      }),
      startStealth: S.bool(r.startStealth, `${p}.startStealth`) || undefined,
      startStatus: r.startStatus === undefined ? undefined : (() => {
        const st = S.str(r.startStatus, `${p}.startStatus`);
        return statuses[st] ? st : fail('skills.json', `${p}.startStatus`, `"${st}" is not defined in "statuses"`);
      })(),
      stealthStrikeBonus: S.optNum(r.stealthStrikeBonus, `${p}.stealthStrikeBonus`),
      flankBonus: S.optNum(r.flankBonus, `${p}.flankBonus`),
      projectileResist: S.optNum(r.projectileResist, `${p}.projectileResist`),
      physicalResist: S.optNum(r.physicalResist, `${p}.physicalResist`),
      regenPct: S.optNum(r.regenPct, `${p}.regenPct`),
      regenBlockedBy: r.regenBlockedBy === undefined ? undefined : S.str(r.regenBlockedBy, `${p}.regenBlockedBy`),
      surviveLethal: S.bool(r.surviveLethal, `${p}.surviveLethal`) || undefined,
      debuffImmune: S.bool(r.debuffImmune, `${p}.debuffImmune`) || undefined,
      fanatic: S.bool(r.fanatic, `${p}.fanatic`) || undefined,
      turnStatus: r.turnStatus === undefined ? undefined : (() => {
        const o = S.obj(r.turnStatus, `${p}.turnStatus`);
        const st = S.str(o.status, `${p}.turnStatus.status`);
        if (!statuses[st]) fail('skills.json', `${p}.turnStatus.status`, `"${st}" is not defined in "statuses"`);
        return { status: st, turns: S.num(o.turns, `${p}.turnStatus.turns`), every: S.optNum(o.every, `${p}.turnStatus.every`) };
      })(),
      terrainCosts: r.terrainCosts === undefined ? undefined : Object.fromEntries(entries(S.obj(r.terrainCosts, `${p}.terrainCosts`)).map(([t, v]) => [t, S.num(v, `${p}.terrainCosts.${t}`)])),
      lightFooted: r.lightFooted === undefined ? undefined : r.lightFooted === true,
      passThrough: r.passThrough === undefined ? undefined : S.oneOf(r.passThrough, `${p}.passThrough`, ['units', 'all'] as const),
      onDeathSpawn: r.onDeathSpawn === undefined ? undefined : (() => {
        const o = S.obj(r.onDeathSpawn, `${p}.onDeathSpawn`);
        return { type: o.type === undefined ? undefined : S.str(o.type, `${p}.onDeathSpawn.type`), count: S.num(o.count, `${p}.onDeathSpawn.count`), healthPct: S.num(o.healthPct, `${p}.onDeathSpawn.healthPct`), name: o.name === undefined ? undefined : S.str(o.name, `${p}.onDeathSpawn.name`) };
      })(),
      aura: r.aura === undefined ? undefined : (() => {
        const o = S.obj(r.aura, `${p}.aura`);
        const st = S.str(o.status, `${p}.aura.status`);
        if (!statuses[st]) fail('skills.json', `${p}.aura.status`, `"${st}" is not defined in "statuses"`);
        return { status: st, turns: S.num(o.turns, `${p}.aura.turns`), radius: S.num(o.radius, `${p}.aura.radius`) };
      })(),
    };
    const passiveOnly = ['stealthVision', 'stealthMovement', 'manaRegenMissing', 'onKillStatus', 'onKillHealPct', 'manaCostPct', 'statPct', 'injuryRatio', 'defensePerMissingHp', 'block', 'roomToSwing', 'attackStatus', 'allyDamage', 'moveManaPct', 'stepAttack', 'duelBonus', 'rhythm', 'shotsKeepMove', 'steadyRange',
      'opportunityPin', 'rerollStatus', 'allySpellStatus', 'allySpellShield', 'startStealth', 'startStatus', 'stealthStrikeBonus', 'flankBonus', 'projectileResist', 'physicalResist', 'regenPct', 'surviveLethal', 'debuffImmune', 'fanatic', 'turnStatus', 'terrainCosts', 'lightFooted', 'passThrough', 'onDeathSpawn', 'aura'] as const;
    for (const f of passiveOnly) if (skill[f] !== undefined && skill.target !== 'passive') fail('skills.json', `${p}.${f}`, 'goes with target "passive"');
    if (skill.basicAttack !== undefined && (skill.basicAttack < 1 || !Number.isInteger(skill.basicAttack))) fail('skills.json', `${p}.basicAttack`, 'must be a whole number of 1 or more');
    if (skill.basicAttackDamage && skill.basicAttackDamage.length !== skill.basicAttack) fail('skills.json', `${p}.basicAttackDamage`, 'needs one multiplier per basic attack (and "basicAttack")');
    if (skill.basicAttackDamage?.some((m) => m < 0)) fail('skills.json', `${p}.basicAttackDamage`, 'must not be negative');
    if (skill.engageWithin !== undefined && (skillTags as string[]).includes('engage')) fail('skills.json', `${p}.engageWithin`, "can't be combined with the \"engage\" tag (that always engages)");
    if (skill.basicAttack !== undefined && skill.hits) fail('skills.json', `${p}.basicAttack`, "can't be combined with \"hits\"");
    if (skill.level < 1 || !Number.isInteger(skill.level)) fail('skills.json', `${p}.level`, 'must be a whole number of 1 or more');
    if (skill.target === 'cone' && !skill.cone) fail('skills.json', `${p}.cone`, 'is required when target is "cone"');
    if (skill.zone && skill.target !== 'ground') fail('skills.json', `${p}.zone`, 'goes with target "ground"');
    if (skill.target === 'ground' && !skill.zone && !skill.shape && !skill.aoeRadius) fail('skills.json', `${p}.zone`, 'is required for target "ground" (or a "shape" or "aoeRadius" to hit)');
    if (skill.pierceLine && skill.target !== 'line') fail('skills.json', `${p}.pierceLine`, 'goes with target "line"');
    if (skill.lineLength !== undefined && skill.target !== 'line') fail('skills.json', `${p}.lineLength`, 'goes with target "line"');
    if (skill.dashDamage !== undefined && skill.dash === undefined) fail('skills.json', `${p}.dashDamage`, 'needs "dash"');
    if (skill.dash !== undefined && !skill.charge) fail('skills.json', `${p}.dash`, 'needs "charge"');
    if (skill.cone?.attack && !skill.hits && !skill.basicAttack && !skill.applyStatus) fail('skills.json', `${p}.cone.attack`, 'needs "hits" or "applyStatus" (what the cone does)');
    if (skill.step && skill.target !== 'emptyTile') fail('skills.json', `${p}.step`, 'goes with target "emptyTile"');
    if (skill.extraTargets && skill.target !== 'unit') fail('skills.json', `${p}.extraTargets`, 'goes with target "unit"');
    if (skill.followUp && !skill.charge) fail('skills.json', `${p}.followUp`, 'needs "charge" (the follow-up is a second charge)');
    if ((skillTags.includes('movement') || skillTags.includes('leap')) && skill.rangeScale === undefined && !(Array.isArray(r.inherits) && r.inherits.includes('rangeScale'))) fail('skills.json', `${p}.rangeScale`, 'is required for "movement" and "leap" skills');
    if (skillTags.includes('movement') && skillTags.includes('leap')) fail('skills.json', `${p}.tags`, 'a skill is either "movement" or "leap", not both');
    if (skill.uses !== undefined && (skill.uses < 1 || !Number.isInteger(skill.uses))) fail('skills.json', `${p}.uses`, 'must be a whole number of 1 or more (uses per battle)');
    if (skill.cooldownAfterOff && !skill.toggleStatus) fail('skills.json', `${p}.cooldownAfterOff`, 'goes with "toggleStatus"');
    if (skill.selfStatusPerUnitHit && !statuses[skill.selfStatusPerUnitHit.status].stacking) fail('skills.json', `${p}.selfStatusPerUnitHit`, 'needs a stacking status (a stack per unit hit)');
    if (skill.zone?.hitPerMana && !skill.zone.hit) fail('skills.json', `${p}.zone.hitPerMana`, 'goes with "hit"');
    if (skill.zone?.edgeDamage !== undefined && !skill.zone.hit) fail('skills.json', `${p}.zone.edgeDamage`, 'goes with "hit"');
    if (skill.stealEngagement && !(skillTags as string[]).includes('engage')) fail('skills.json', `${p}.stealEngagement`, 'goes with the "engage" tag');
    if (skill.bounce && (skill.target !== 'unit' || !skill.hits)) fail('skills.json', `${p}.bounce`, 'goes with target "unit" and "hits"');
    if (skill.stabilize && (skill.target !== 'unit' || skill.affects !== 'ally')) fail('skills.json', `${p}.stabilize`, 'goes with target "unit" and affects "ally"');
    if (skill.zone?.delayed && !skill.zone.hit) fail('skills.json', `${p}.zone.hit`, 'is required for a delayed zone (its strike)');
    return skill;
  }

  for (const [id, r] of moded) {
    const p = `skills.${id}`;
    const modes = S.arr(r.modes, `${p}.modes`).map((m, i) => {
      const mid = S.str(m, `${p}.modes[${i}]`);
      if (!skills[mid]) fail('skills.json', `${p}.modes[${i}]`, `"${mid}" is not defined in "skills" (modes can't have modes)`);
      return mid;
    });
    if (modes.length < 2) fail('skills.json', `${p}.modes`, 'needs at least two modes');
    const first = skills[modes[0]];
    skills[id] = {
      ...first,
      id,
      name: S.str(r.name, `${p}.name`),
      description: S.str(r.description, `${p}.description`),
      modeName: undefined,
      level: 1,
      modes,
    };
  }

  const skillTabs = S.arr(root.skillTabs, 'skillTabs').map((t, i) => {
    const o = S.obj(t, `skillTabs[${i}]`);
    return { id: S.str(o.id, `skillTabs[${i}].id`), name: S.str(o.name, `skillTabs[${i}].name`) };
  });
  const tabIds = skillTabs.map((t) => t.id);
  const skillTrees = S.arr(root.skillTrees, 'skillTrees').map((t, i): SkillTreeDef => {
    const p = `skillTrees[${i}]`;
    const o = S.obj(t, p);
    return {
      id: S.str(o.id, `${p}.id`),
      name: S.str(o.name, `${p}.name`),
      tab: S.oneOf(o.tab, `${p}.tab`, tabIds),
      skills: S.arr(o.skills, `${p}.skills`).map((sid, j) => {
        const id = S.str(sid, `${p}.skills[${j}]`);
        return skills[id] ? id : fail('skills.json', `${p}.skills[${j}]`, `"${id}" is not defined in "skills"`);
      }),
    };
  });

  const pr = S.obj(root.passives, 'passives');
  const passives = {
    levels: S.arr(pr.levels, 'passives.levels').map((v, i) => S.num(v, `passives.levels[${i}]`)),
    skills: S.arr(pr.skills, 'passives.skills').map((sid, i) => {
      const id = S.str(sid, `passives.skills[${i}]`);
      if (!skills[id]) fail('skills.json', `passives.skills[${i}]`, `"${id}" is not defined in "skills"`);
      if (skills[id].target !== 'passive') fail('skills.json', `passives.skills[${i}]`, `"${id}" needs target "passive"`);
      return id;
    }),
  };
  for (const t of skillTrees) {
    t.skills.forEach((id, j) => {
      if (skills[id].target === 'passive') fail('skills.json', `skillTrees.${t.id}.skills[${j}]`, `"${id}" is a passive: list it under "passives" instead`);
    });
  }
  const weaponTrees: Record<string, WeaponTreeDef> = {};
  for (const [weapon, raw] of entries(S.obj(root.weaponTrees ?? {}, 'weaponTrees'))) {
    const p = `weaponTrees.${weapon}`;
    const o = S.obj(raw, p);
    const list = (v: unknown, lp: string, from: (id: string) => boolean, msg: string) => S.arr(v, lp).map((sid, i) => {
      const id = S.str(sid, `${lp}[${i}]`);
      return from(id) ? id : fail('skills.json', `${lp}[${i}]`, `"${id}" ${msg}`);
    });
    // (A passive in a weapon's tree is a mastery: it takes no slot, and isn't on the Passives tab.)
    const own = list(o.skills, `${p}.skills`, (id) => !!skills[id] && !passives.skills.includes(id) && (skills[id].target !== 'passive' || skills[id].tags.includes('mastery')), 'must be defined in "skills", and a passive only with the "mastery" tag (and not under "passives")');
    const inClass = own.find((id) => skillTrees.some((t) => t.skills.includes(id)));
    if (inClass) fail('skills.json', `${p}.skills`, `"${inClass}" is already in "skillTrees"`);
    const choices = S.arr(o.choices ?? [], `${p}.choices`).map((g, i) => list(g, `${p}.choices[${i}]`, (id) => own.includes(id), "is not in this weapon's skills"));
    choices.forEach((g, i) => {
      if (g.length < 2) fail('skills.json', `${p}.choices[${i}]`, 'needs at least two skills (it is a pick-one choice)');
      if (g.some((id) => choices.some((other) => other !== g && other.includes(id)))) fail('skills.json', `${p}.choices[${i}]`, 'has a skill that is in another choice too');
    });
    weaponTrees[weapon] = { weapon, skills: own, choices };
  }
  checkTreeLinks(skills, skillTrees, new Set(Object.values(weaponTrees).flatMap((t) => t.skills)));
  for (const s of Object.values(skills)) if (s.loads && !skills[s.loads]?.loaded) fail('skills.json', `skills.${s.id}.loads`, 'must be a skill with "loaded"');
  for (const s of Object.values(skills)) if (s.attackStatus && !skills[s.attackStatus.skill]?.applyStatus) fail('skills.json', `skills.${s.id}.attackStatus.skill`, 'must be a skill with "applyStatus"');
  // Upgrades that use fields of the skill they replace (Blitz: Charge's range and damage). The game has no ranks yet,
  // so they take the original's rank 1; inheritFrom gives any other rank.
  for (const s of Object.values(skills)) if (s.inherits) for (const d of [s, ...(s.higherRanks ?? [])]) inheritFrom(d, skills[s.upgradeOf!]);

  const basicSkills = S.arr(root.basicSkills ?? [], 'basicSkills').map((sid, i) => {
    const id = S.str(sid, `basicSkills[${i}]`);
    return skills[id] ? id : fail('skills.json', `basicSkills[${i}]`, `"${id}" is not defined in "skills"`);
  });

  const F = 'equipment.json';
  const W = reader(F);
  const eroot = W.obj(equipmentData, '(root)');
  const qualities: Record<string, QualityDef> = {};
  for (const [id, raw] of entries(W.obj(eroot.qualities, 'qualities'))) {
    const p = `qualities.${id}`;
    const o = W.obj(raw, p);
    qualities[id] = {
      id,
      name: W.str(o.name, `${p}.name`),
      baseMultiplier: W.num(o.baseMultiplier, `${p}.baseMultiplier`),
      value: W.num(o.value, `${p}.value`),
      enemyOnly: W.bool(o.enemyOnly, `${p}.enemyOnly`),
    };
  }
  for (const q of ['crude', 'common']) if (!qualities[q]) fail(F, `qualities.${q}`, 'is required (the game uses it)');
  const sm = W.obj(eroot.smithy ?? {}, 'smithy');
  const orderDays: Record<string, number> = {};
  for (const [q, d] of entries(W.obj(sm.orderDays ?? {}, 'smithy.orderDays'))) {
    if (!qualities[q] || qualities[q].enemyOnly) fail(F, `smithy.orderDays.${q}`, 'must be a quality the party can own');
    orderDays[q] = W.num(d, `smithy.orderDays.${q}`);
  }
  // buyQualities (an older file's single buyQuality still works): each must be a quality the party can own.
  const buyRaw = sm.buyQualities ?? [sm.buyQuality ?? 'common'];
  if (!Array.isArray(buyRaw) || buyRaw.length === 0) fail(F, 'smithy.buyQualities', 'must be a non-empty list of qualities');
  const buyQualities = (buyRaw as unknown[]).map((q, i) => {
    const id = W.oneOf(q, `smithy.buyQualities[${i}]`, Object.keys(qualities));
    if (qualities[id].enemyOnly) fail(F, `smithy.buyQualities[${i}]`, 'must be a quality the party can own');
    return id;
  });
  // Rush orders: for each orderable quality, fewer days of work for some renown on top of the price.
  const rush: Record<string, { days: number; renown: number }> = {};
  for (const [q, r] of entries(W.obj(sm.rush ?? {}, 'smithy.rush'))) {
    if (orderDays[q] === undefined) fail(F, `smithy.rush.${q}`, 'must be a quality listed in smithy.orderDays');
    const o = W.obj(r, `smithy.rush.${q}`);
    const days = Math.max(1, Math.round(W.num(o.days, `smithy.rush.${q}.days`)));
    if (days >= orderDays[q]) fail(F, `smithy.rush.${q}.days`, `must be fewer than the ${orderDays[q]} days of a usual order`);
    rush[q] = { days, renown: W.num(o.renown, `smithy.rush.${q}.renown`) };
  }
  const smithy = {
    buyQualities,
    orderDays,
    workers: Math.max(1, Math.round(W.num(sm.workers ?? 3, 'smithy.workers'))),
    resale: Math.max(0, Math.min(1, W.num(sm.resale, 'smithy.resale'))),
    rush,
  };
  const chances = (o: unknown, p: string): GearChances => {
    const c = W.obj(o ?? {}, p);
    return { common: W.num(c.common ?? 0, `${p}.common`), fine: W.num(c.fine ?? 0, `${p}.fine`), masterwork: W.num(c.masterwork ?? 0, `${p}.masterwork`) };
  };
  const adventurerGear = { chancePerLevel: chances(W.obj(eroot.adventurerGear ?? {}, 'adventurerGear').chancePerLevel, 'adventurerGear.chancePerLevel') };
  const gearStats = (o: Record<string, unknown>, p: string) => ({
    base: W.stats(o.base ?? {}, `${p}.base`),
    modifiers: W.stats(o.modifiers ?? {}, `${p}.modifiers`),
  });
  // Unarmed and No Armor are no items: they weigh nothing.
  const carried = (o: Record<string, unknown>, p: string) => {
    const builtIn = W.bool(o.builtIn, `${p}.builtIn`);
    return { builtIn, kg: builtIn ? 0 : isKg(o.kg) ? o.kg : fail(F, `${p}.kg`, 'must be a weight in tenths of a kg, at least 0.1') };
  };
  const gearSkills = (o: Record<string, unknown>, p: string) => W.arr(o.skills, `${p}.skills`).map((sid, j) => {
    const sk = W.str(sid, `${p}.skills[${j}]`);
    return skills[sk] ? sk : fail(F, `${p}.skills[${j}]`, `"${sk}" is not defined in skills.json`);
  });
  const weapons: Record<string, WeaponDef> = {};
  for (const [id, raw] of entries(W.obj(eroot.weapons, 'weapons'))) {
    const p = `weapons.${id}`;
    const o = W.obj(raw, p);
    const ws = gearSkills(o, p);
    if (ws.length === 0) fail(F, `${p}.skills`, 'needs at least one skill (the first is the basic attack)');
    weapons[id] = {
      id,
      name: W.str(o.name, `${p}.name`),
      hands: o.hands === 1 || o.hands === 2 ? o.hands : fail(F, `${p}.hands`, 'must be 1 or 2'),
      art: W.str(o.art ?? id, `${p}.art`),
      description: W.str(o.description, `${p}.description`),
      ...gearStats(o, p),
      skills: ws,
      range: W.num(o.range, `${p}.range`),
      ...carried(o, p),
    };
  }
  const offhands: Record<string, OffhandDef> = {};
  for (const [id, raw] of entries(W.obj(eroot.offhands, 'offhands'))) {
    const p = `offhands.${id}`;
    const o = W.obj(raw, p);
    const name = W.str(o.name, `${p}.name`);
    offhands[id] = {
      id, name,
      pairName: W.str(o.pairName ?? name, `${p}.pairName`),
      description: W.str(o.description, `${p}.description`),
      ...gearStats(o, p),
      skills: gearSkills(o, p),
      ...carried(o, p),
      builtIn: false,
    };
  }
  const split = W.obj(eroot.pairSplit, 'pairSplit');
  const pairSplit = { main: W.num(split.main, 'pairSplit.main'), off: W.num(split.off, 'pairSplit.off') };
  const armors: Record<string, ArmorDef> = {};
  for (const [id, raw] of entries(W.obj(eroot.armors, 'armors'))) {
    const p = `armors.${id}`;
    const o = W.obj(raw, p);
    armors[id] = {
      id,
      name: W.str(o.name, `${p}.name`),
      description: W.str(o.description, `${p}.description`),
      outfit: W.str(o.outfit, `${p}.outfit`),
      ...gearStats(o, p),
      ...carried(o, p),
    };
  }
  const builtIns = (list: { builtIn: boolean }[], what: string) => {
    if (list.filter((x) => x.builtIn).length !== 1) fail(F, what, 'needs exactly one "builtIn" entry (what a unit has with nothing equipped)');
  };
  builtIns(Object.values(weapons), 'weapons');
  builtIns(Object.values(armors), 'armors');
  if (!Object.values(weapons).some((w) => !w.builtIn)) fail(F, 'weapons', 'must define at least one weapon');
  // The weapon trees, now that the equipment is read.
  for (const id of Object.keys(weaponTrees)) if (!weapons[id] || weapons[id].builtIn) fail('skills.json', `weaponTrees.${id}`, `"${id}" is not a weapon in equipment.json`);
  for (const s of Object.values(skills)) {
    const free = [...Object.values(weapons), ...Object.values(offhands)].find((w) => w.skills.includes(s.id));
    if (free && Object.values(weaponTrees).some((t) => t.skills.includes(s.id))) fail('equipment.json', `${free.id}.skills`, `"${s.id}" is learned in a weapon tree, so nothing gives it for free`);
  }
  return { weapons, offhands, pairSplit, armors, qualities, adventurerGear, smithy, skills, tags, statuses, grounds, skillTabs, skillTrees, weaponTrees, passives, basicSkills };
}

export const CONTENT: GameContent = parseContent(skillsRaw, equipmentRaw);
export const WEAPONS = CONTENT.weapons;
export const OFFHANDS = CONTENT.offhands;
export const ARMORS = CONTENT.armors;
/** The definitions of each kind of equipment, by type id. */
export const GEAR_DEFS: Record<GearKind, Record<string, GearDef>> = { weapon: WEAPONS, offhand: OFFHANDS, armor: ARMORS };
export const QUALITIES = CONTENT.qualities;
export const PAIR_SPLIT = CONTENT.pairSplit;
export const ADVENTURER_GEAR = CONTENT.adventurerGear;
export const SMITHY = CONTENT.smithy;
export const SKILLS = CONTENT.skills;
export const TAGS = CONTENT.tags;
export const STATUSES = CONTENT.statuses;
/** What fire burning things on the map does to whoever is in it ("grounds" in skills.json). */
export const WILDFIRE: ZoneDef = CONTENT.grounds.wildfire ?? { name: 'Wildfire', element: 'fire', radius: 0, turns: 1, applyStatus: [], endTurnHits: 0 };
export const SKILL_TABS = CONTENT.skillTabs;
export const SKILL_TREES = CONTENT.skillTrees;
/** What each weapon teaches, by weapon id. A weapon without a tree (the Staff) teaches nothing. */
export const WEAPON_TREES: Record<string, WeaponTreeDef | undefined> = CONTENT.weaponTrees;
export const BASIC_SKILLS = CONTENT.basicSkills;
/** What a unit without a weapon fights with (Unarmed) and wears without armor (No Armor). */
export const UNARMED = Object.values(WEAPONS).find((w) => w.builtIn)!.id;
export const NO_ARMOR = Object.values(ARMORS).find((a) => a.builtIn)!.id;
/** Weapons and armor that exist as items (everything but Unarmed and No Armor). */
export const WEAPON_TYPES = Object.values(WEAPONS).filter((w) => !w.builtIn).map((w) => w.id);
/** Off hands (in equipment.json order). */
export const OFFHAND_TYPES = Object.keys(OFFHANDS);
export const ARMOR_TYPES = Object.values(ARMORS).filter((a) => !a.builtIn).map((a) => a.id);
/** The weapon a new Adventurer is offered first. */
export const DEFAULT_WEAPON = WEAPON_TYPES[0];

/** Every skill that can be picked from a tree. */
export const TREE_SKILLS: string[] = [...new Set([...SKILL_TREES, ...Object.values(CONTENT.weaponTrees)].flatMap((t) => t.skills))];
/** The ones only a weapon teaches, with the weapons that do. */
export const WEAPON_SKILLS: Record<string, string[]> = {};
for (const t of Object.values(CONTENT.weaponTrees)) for (const id of t.skills) (WEAPON_SKILLS[id] ??= []).push(t.weapon);
/** Every passive skill (the Passives tab). */
export const PASSIVE_SKILLS: string[] = CONTENT.passives.skills;
/** Levels a passive slot opens at (5, 10, 15, 20). */
export const PASSIVE_LEVELS: number[] = CONTENT.passives.levels;
/** Passive slots open at a level. */
export const passiveSlotsForLevel = (level: number) => PASSIVE_LEVELS.filter((l) => level >= l).length;

export const hasTag = (s: SkillDef, tag: string) => s.tags.includes(tag);
/**
 * Does the skill take its reach (range, min range, line rules) from the weapon? 'weapon' skills that swing the basic
 * attack (Double Strike, Circle Swing) or watch with it (Overwatch) do; 'weapon' strikes with their own range and hits
 * (Charge, Backstab) only count as weapon attacks for enchantments.
 */
export const usesWeaponReach = (s: SkillDef) => hasTag(s, 'weapon') && (s.basicAttack !== undefined || s.target === 'cone');

/**
 * A weapon skill as a unit uses it: a moded basic attack becomes its current mode
 * (`mode` = index, wraps around), and `weaponRange` skills get their range from the weapon.
 */
export function resolveWeaponSkill(s: SkillDef, weapon: WeaponDef | undefined, mode = 0): SkillDef {
  let out = s;
  if (out.modes) out = CONTENT.skills[out.modes[((mode % out.modes.length) + out.modes.length) % out.modes.length]];
  if (out.weaponRange !== undefined && weapon) out = { ...out, range: out.weaponRange * weapon.range };
  return out;
}

/**
 * The tag of the mode a skill always uses a bow in, whichever is selected: Melee for a Melee Weapon skill (Circle Swing,
 * Backstab, Charge), Direct for one that shoots straight with it (Piercing Shot).
 */
export const forcedMode = (s: SkillDef): string | undefined =>
  (!hasTag(s, 'weapon') ? undefined : hasTag(s, 'melee') ? 'melee' : hasTag(s, 'projectile') && s.basicAttack !== undefined ? 'projectile' : undefined);

/** The weapon mode skill with `tag` (e.g. Circle Swing's 'melee'), if the basic attack has modes. */
export function modeWithTag(basic: SkillDef, tag: string): SkillDef | undefined {
  const id = basic.modes?.find((m) => hasTag(CONTENT.skills[m], tag));
  return id ? CONTENT.skills[id] : undefined;
}

/** "Free", "1 AP", "2 AP" or "3 AP". */
export const apLabel = (s: SkillDef) => (s.ap === 0 ? 'Free' : `${s.ap} AP`);
/** Helpful skills (heals, cleanses, shields, buffs) are drawn green; attacks red. */
export const isSupport = (s: SkillDef) =>
  s.affects === 'ally' || !!(s.heal || s.cleanse || s.shield) || (s.applyStatus ?? []).some((a) => !STATUSES[a.status]?.debuff);

// ---- descriptions generated from the data (always match the numbers) ---------------

const pct = (v: number) => `${Math.round(v * 100)}%`;

const tiles = (n: number) => `${n} tile${n === 1 ? '' : 's'}`;
const turns = (n: number) => `${n} turn${n === 1 ? '' : 's'}`;

/** One hit's damage: "100% P.Atk + 15% of target's missing HP". */
function damageText(h: DamagePart): string {
  return [
    h.pAtk ? `${pct(h.pAtk)} ${STAT_INFO.pAtk.short}` : '',
    h.mAtk ? `${pct(h.mAtk)} ${STAT_INFO.mAtk.short}` : '',
    h.def ? `${pct(h.def)} ${STAT_INFO.defense.short}` : '',
    h.missingHp ? `${pct(h.missingHp)} of target's missing HP` : '',
    h.flatMagical ? `${Math.round(h.flatMagical)} Magical` : '',
  ].filter(Boolean).join(' + ') + (h.ignoreDefense ? ' (ignores Armor)' : '');
}

/**
 * An applied status: "a stack of Burn" / "2 stacks of Burn" for decaying ones (they lose a stack a turn),
 * "Blinded (1 turn)" for the rest.
 */
function statusText(a: { status: string; turns: number; stacks?: number; ifStatus?: string }): string {
  const st = STATUSES[a.status];
  if (st.decay) {
    const n = a.stacks ?? 1;
    return n === 1 ? `a stack of ${st.name}` : `${n} stacks of ${st.name}${st.debuff ? ' (each resisted separately)' : ''}`;
  }
  return `${st.name}${a.stacks && a.stacks > 1 ? ` x${a.stacks}` : ''} (${strengthText(a)}${turns(a.turns)}${a.ifStatus ? `, only with ${STATUSES[a.ifStatus].name}` : ''})`;
}

/** What a status stronger or weaker than listed does: "-30% Armor, " (Sunder), "-2 AP, " (Concussive Slam); '' for the rest. */
export function strengthText(a: { status: string; strength?: number }): string {
  const { statPct, apLoss } = STATUSES[a.status];
  if (!a.strength || a.strength === 1) return '';
  const stats = Object.entries(statPct ?? {}).map(([k, v]) => `${(v ?? 0) > 0 ? '+' : ''}${pct((v ?? 0) * a.strength!)} ${STAT_INFO[k as keyof Stats].short}`);
  return [...stats, ...(apLoss ? [`-${apLoss * a.strength} AP`] : [])].map((t) => `${t}, `).join('');
}

/** "+1 stack of Chilled if Chilled" / "-1 stack of Burn if burning". */
function shiftText(sh: { status: string; stacks: number }): string {
  const name = STATUSES[sh.status].name;
  const n = Math.abs(sh.stacks);
  return `${sh.stacks > 0 ? '+' : '-'}${n} stack${n === 1 ? '' : 's'} of ${name} if it has ${name}`;
}

/** A zone's numbers: "3x3 zone for 3 turns. Each tile entered: 50% M.Atk, a stack of Burn. Ending a turn inside: 2 hits". */
export function zoneText(z: ZoneDef): string {
  const side = 2 * Math.floor(z.radius) + 1;
  if (z.delayed) {
    const where = side === 1 ? 'the tile' : z.edgeDamage !== undefined ? `every tile within ${tiles(z.radius)}` : `a ${side}x${side} area`;
    const dmg = [z.hit ? damageText(z.hit) : '', z.hitPerMana ? `${pct(z.hitPerMana)} of the mana spent (Magical)` : ''].filter(Boolean).join(' + ');
    const statuses = z.applyStatus.length ? `, ${z.applyStatus.map(statusText).join(', ')}` : '';
    const falloff = z.edgeDamage !== undefined ? `, falling off to ${pct(z.edgeDamage)} at the edge` : '';
    return `Strikes ${where} at the start of your next turn: ${dmg}${statuses}${z.affects === 'enemy' ? ' to an enemy standing there' : ' to anyone standing there'}${falloff}`;
  }
  const hit = [z.hit ? damageText(z.hit) : '', ...z.applyStatus.map(statusText), ...(z.shiftStatus ?? []).map(shiftText)].filter(Boolean).join(', ');
  const who = z.affects === 'enemy' ? ' (enemies only)' : '';
  const inside = z.statPct ? `. Inside: ${Object.entries(z.statPct).map(([k, v]) => `${(v ?? 0) > 0 ? '+' : ''}${pct(v ?? 0)} ${STAT_INFO[k as keyof Stats].short}`).join(', ')}` : '';
  const end = z.endTurnHits ? `. Ending a turn inside: ${z.hit ? `${z.endTurnHits} hit${z.endTurnHits === 1 ? '' : 's'}` : z.endTurnHits === 1 ? 'the same' : `${z.endTurnHits}x the same`}` : '';
  const after = z.leaves ? `. Leaves ${z.leaves.name} for ${turns(z.leaves.turns)}: ${z.leaves.applyStatus.map(statusText).join(', ')} per tile entered, ${z.leaves.endTurnHits}x that for ending a turn there` : '';
  const cast = z.castHits ? `. When cast: ${z.castHits} hit${z.castHits === 1 ? '' : 's'} on anyone inside` : '';
  return `${side}x${side} zone for ${turns(z.turns)}${who}${inside}${cast}. Each tile entered: ${hit}${end}${after}`;
}

/** Display names of unit tags (enemies.json "unitTags"), filled in by enemies.ts. */
export const UNIT_TAG_NAMES: Record<string, string> = {};

export function skillEffect(s: SkillDef): string {
  if (s.modes) return s.description;
  if (s.target === 'passive') return `${hasTag(s, 'mastery') ? 'Mastery' : 'Passive'}: ${s.description}`;
  if (s.zone) return zoneText(s.zone);
  const parts: string[] = [];
  if (s.shape === 'cross') parts.push('5-tile cross');
  if (s.target === 'ground' && s.aoeRadius) parts.push(`Every unit within ${tiles(s.aoeRadius)} of the tile${s.affects === 'any' ? ' (allies too)' : ''}`);
  if (s.cone?.attack) parts.push((s.cone.radius ?? s.range) < 2 ? `The 3 tiles in front of you${s.affects === 'any' ? ' (allies too)' : ''}` : `A ${s.cone.angle}° cone ${tiles(s.cone.radius ?? s.range)} long`);
  if (s.pierceLine) parts.push(`${s.lineLength ? `The ${s.lineLength} tiles in front of you` : 'Every unit on the line'}${s.affects === 'any' ? ' (allies too)' : ''}`);
  if (s.hits?.length) parts.push(s.hits.map(damageText).join(', then ') + (s.target === 'emptyTile' && s.aoeRadius ? ` to every unit within ${tiles(s.aoeRadius)} of where you land${s.affects === 'any' ? ' (allies too)' : ''}` : ''));
  if (s.dashDamage) parts.push(`+${pct(s.dashDamage)} P.Atk for each tile dashed`);
  if (s.lifeSteal) parts.push(`Heals you for ${pct(s.lifeSteal)} of the damage`);
  if (s.bonusVsTag) parts.push(`x${s.bonusVsTag.mult} vs ${UNIT_TAG_NAMES[s.bonusVsTag.tag] ?? s.bonusVsTag.tag}`);
  if (s.pPenPct) parts.push(`+${s.pPenPct}% P.Pen`);
  if (s.pierce) parts.push(`${pct(s.pierce)} basic attack damage to the unit behind the target`);
  if (s.basicAttack) {
    const dmg = s.basicAttackDamage;
    if (dmg && dmg.some((m) => m !== 1)) parts.push(`Basic attack${s.basicAttack > 1 ? ` x${s.basicAttack}` : ''} (${dmg.length > 1 && dmg.every((m) => m === dmg[0]) ? `${pct(dmg[0])} damage each` : `${dmg.map(pct).join(', then ')} damage`})`);
    else parts.push(s.basicAttack > 1 ? `Basic attack x${s.basicAttack}` : 'Basic attack');
  }
  if (s.extraTargets) parts.push(`Also ${s.extraTargets.hits ? s.extraTargets.hits.map(damageText).join(', then ') : 'hits'} ${s.extraTargets.count === 1 ? 'one more enemy' : `up to ${s.extraTargets.count} more enemies`} ${s.extraTargets.range === undefined ? 'in range' : `within ${tiles(s.extraTargets.range)}`}`);
  if (s.missingHpBonus) parts.push(`x1 to x${s.missingHpBonus.max} damage by the target's missing Health (x${s.missingHpBonus.max} at ${pct(s.missingHpBonus.atHealth)} Health or less)`);
  if (s.heal) parts.push(`Heal ${[s.heal.mAtk ? `${pct(s.heal.mAtk)} ${STAT_INFO.mAtk.short}` : '', s.heal.missingHp ? `${pct(s.heal.missingHp)} of target's missing HP` : '', s.heal.maxHpPct ? `${pct(s.heal.maxHpPct)} of max HP` : ''].filter(Boolean).join(' + ')}`);
  if (s.shield) {
    const sh = s.shield;
    const amount = [sh.maxHpPct ? `${pct(sh.maxHpPct)} of max HP` : '', sh.missingHpPct ? `${pct(sh.missingHpPct)} of missing HP` : '', sh.mAtk ? `${pct(sh.mAtk)} ${STAT_INFO.mAtk.short}` : ''].filter(Boolean).join(' + ');
    parts.push(`Shield ${amount} (${turns(sh.turns)})`);
  }
  for (const a of s.applyStatus ?? []) {
    const st = STATUSES[a.status];
    if (st.bonusMove) continue; // described below
    const sc = st.casterScaled;
    if (sc) {
      const from = [sc.pAtk ? `${pct(sc.pAtk)} ${STAT_INFO.pAtk.short}` : '', sc.mAtk ? `${pct(sc.mAtk)} ${STAT_INFO.mAtk.short}` : ''].filter(Boolean).join(' + ');
      parts.push(`${STAT_INFO[sc.stat].name} +${from} (${turns(a.turns)})`);
    } else parts.push(statusText(a));
  }
  for (const a of s.selfStatus ?? []) {
    const { nextWeaponAttackPct: next, nextAttackPen: pen, nextResistPen: curse, nextSupportShare: share, nextSpellAgain: again, nextShotRange: further, name } = STATUSES[a.status];
    parts.push(next ? `Your next weapon attack this turn: +${pct(next)} damage`
      : pen ? `Your next attack this turn: ignores ${pen}% of the target's Armor${curse ? ' and Resist' : ''}${further ? `, and a shot reaches ${tiles(further)} further` : ''}`
        : share ? `Your next heal or shield this turn: ${pct(share)} of it also goes to the friend nearest its target`
          : again ? 'Your next spell strikes again at the start of your next turn, for free' : `You: ${name} (${turns(a.turns)})`);
  }
  if (s.selfStatusPerUnitHit) {
    const st = STATUSES[s.selfStatusPerUnitHit.status];
    const gives = st.statPct ? Object.entries(st.statPct).map(([k, v]) => `${(v ?? 0) > 0 ? '+' : ''}${pct(v ?? 0)} ${STAT_INFO[k as keyof Stats].short}`).join(', ') : st.name;
    parts.push(`You: ${gives} per unit hit (${st.name}, ${turns(s.selfStatusPerUnitHit.turns)})`);
  }
  if (s.recoilIfSurvives) {
    const r = s.recoilIfSurvives;
    parts.push(`${[r.pAtk ? `${pct(r.pAtk)} P.Atk` : '', r.mAtk ? `${pct(r.mAtk)} M.Atk` : ''].filter(Boolean).join(' + ')} recoil if the target survives`);
  }
  for (const sh of s.shiftStatus ?? []) parts.push(shiftText(sh));
  if (s.spreadFire) parts.push(`Fire tiles hit spread ${tiles(s.spreadFire)} (same duration)`);
  if (s.knockback) parts.push(`Knockback ${tiles(s.knockback)}`);
  if (s.pull) parts.push(`Pulls the target ${tiles(s.pull)} toward you`);
  if (s.summon) parts.push(`${s.summon.count} ${s.summon.label} ${s.summon.from === 'corpses' ? `rise where the fallen lie within ${tiles(s.summon.radius ?? 5)}${s.summon.ground ? ` (with no bodies near, ${s.summon.ground} from the earth beside you)` : ''}` : 'appear next to you'}`);
  if (s.blockedBy?.length) parts.push(`Not while it has ${s.blockedBy.map((b) => STATUSES[b].name).join(' or ')}`);
  if (s.cone && !s.cone.attack && s.knockback) parts.unshift(`Watches a ${s.cone.angle}° arc: the first enemy to move into it takes your basic attack${s.cone.perTile ? ` (+${pct(s.cone.perTile)} for each tile it has moved)` : ''}${s.cone.interrupt ? ', is stopped' : ''} and`);
  if (s.push) parts.push(`Push ${tiles(s.push)} in a direction you pick`);
  if (s.followUp) parts.push(`Then break away for free and charge ${s.followUp === 1 ? 'another enemy' : `${s.followUp} more enemies, one after another,`} within ${s.rangeScale !== undefined ? 'the same range' : tiles(s.range)} for the same`);
  if (s.backstab) parts.push('Only on an engaged enemy, from one of the 3 tiles behind it');
  if (s.bounce) parts.push(`Bounces to the nearest other enemy within ${tiles(s.bounce.range)}, ${pct(s.bounce.falloff)} less damage each bounce (${bounceScales(s.bounce.falloff).map(pct).join(', ')})`);
  if (s.stealEngagement) parts.push("Steals the target's engagement with someone else");
  if (s.engageWithin) parts.push(s.engageWithin <= 1.5 ? 'Engages an adjacent target' : `Engages a target within ${tiles(s.engageWithin)}`);
  if (s.step) parts.push('Disengage for free and step up to 1 tile');
  if (s.setsOff) parts.push(`Every enemy on the map: ${s.setsOff.map((id) => `${STATUSES[id].name} turns into ${STATUSES[STATUSES[id].overflow!.status].name}`).join(', ')} (no Resist roll)`);
  if (s.cleanse) parts.push('Removes all debuffs');
  if (s.stabilize) parts.push('Stops the bleeding of an ally who fell next to you: they stay down, but they live');
  if (s.toggleStatus) {
    const st = STATUSES[s.toggleStatus];
    const onHit = [st.weaponOnHit ? `+${damageText(st.weaponOnHit)}` : '', ...(st.weaponOnHitStatus ?? []).map(statusText)].filter(Boolean).join(' and ');
    const hit = onHit ? `Weapon attacks ${onHit} per hit${st.manaPerHit ? ` (${st.manaPerHit} mana each)` : ''}`
      : st.quickCast ? 'your next spell of 2 or 3 AP costs 1 AP'
        : st.statPct ? Object.entries(st.statPct).map(([k, v]) => `${(v ?? 0) > 0 ? '+' : ''}${pct(v ?? 0)} ${STAT_INFO[k as keyof Stats].short}`).join(', ') : st.name;
    if (st.thisTurnOnly) {
      parts.push(`Toggle: ${hit}; use again to cancel for a refund of its mana and cooldown (also refunded if the turn ends unused)`);
      return parts.join(', ');
    }
    const upkeep = [st.manaPerTurn ? `${st.manaPerTurn} mana` : '', st.hpPctPerTurn ? `${pct(st.hpPctPerTurn)} of max HP` : ''].filter(Boolean).join(' and ');
    parts.push(`Toggle: ${hit}${upkeep ? `; ${upkeep} a turn while on${st.hpPctPerTurn ? ' (paid on switching on too)' : ''}` : ''}`);
    if (s.cooldownAfterOff) parts.push('Cooldown starts when it switches off');
  }
  if (s.loaded) parts.push('Starts each battle loaded; empty after a shot');
  if (s.loads) parts.push(`Readies ${SKILLS[s.loads].name} again`);
  if (s.countsAsBasic) parts.push('Counts as a basic attack');
  if (s.maxRange) parts.push(`At most ${tiles(s.maxRange)} away`);
  if (s.throwsOffhand) parts.push('Once a battle; your off hand has no skills after it');
  if (s.restoreMana) parts.push(`${pct(s.restoreMana)} of your max mana back`);
  if (s.applyStatus?.some((a) => STATUSES[a.status].bonusMove)) parts.push('The next time you use a skill of 2 AP or more this turn, or your last AP: a free move (walk, or a Movement, Leap or Teleport skill); refunded if the turn ends without it');
  if (s.teleport) parts.push(s.charge ? 'Teleport next to the target' : 'Teleport');
  else if (hasTag(s, 'leap')) parts.push(s.charge ? 'Leap next to the target' : 'Leap to the tile');
  else if (s.charge) parts.push(s.dash ? `Dash up to ${tiles(s.dash)} to the target` : 'Dash next to the target');
  return parts.length ? parts.join(', ') : s.description;
}

/** Damage share of each bounce (Arcane Flux, falloff 0.2: 0.8, 0.6, 0.4, 0.2): the full hit less `falloff` per bounce, while above 0. */
export function bounceScales(falloff: number): number[] {
  const out: number[] = [];
  for (let n = 1; 1 - falloff * n > 1e-9; n++) out.push(Math.round((1 - falloff * n) * 1000) / 1000);
  return out;
}

/** One row of a skill's info: "Label: value". */
export interface SkillStat { label: string; value: string }

/**
 * A skill's info rows, always in this order: Effect, Tags, AP, Mana, Cooldown.
 * Mana and Cooldown are left out when they are 0. (The targeting grid is drawn separately.)
 */
export function skillStats(s: SkillDef): SkillStat[] {
  const rows: SkillStat[] = [{ label: 'Effect', value: skillEffect(s) }];
  const tags = tagNames(s);
  if (tags.length) rows.push({ label: 'Tags', value: tags.join(', ') });
  // A moded skill (the bow's Basic Attack) costs what its modes cost.
  const c = s.modes ? SKILLS[s.modes[0]] : s;
  if (c.target === 'passive') return rows;
  rows.push({ label: 'AP', value: apLabel(c) });
  if (c.allMana) rows.push({ label: 'Mana', value: `All (min ${c.mana})` });
  else if (c.mana) rows.push({ label: 'Mana', value: String(c.mana) });
  if (c.cooldown > 0) rows.push({ label: 'Cooldown', value: `${c.cooldown} Turn${c.cooldown === 1 ? '' : 's'}` });
  if (c.uses) rows.push({ label: 'Uses', value: `${c.uses} per Battle` });
  return rows;
}

/** `skillStats` as text, one "Label: value" row per line. */
export function skillStatText(s: SkillDef): string {
  return skillStats(s).map((r) => `${r.label}: ${r.value}`).join('\n');
}

/** Display names of a skill's tags. */
export function tagNames(s: SkillDef): string[] {
  return s.tags.map((t) => TAGS[t]?.name ?? t);
}

export const PALETTE = ['#3d7be0', '#36b37e', '#e0b44c', '#9b59d0', '#e07b3d', '#2bb5c4', '#e05a9b', '#c9ced8'];
export const ENEMY_COLOR = '#c0392b';

export const MAX_PARTY_SIZE = 5;
/** XP to go from `level` to the next: stats.json xpPerLevel, a x L^2 + b x L + c (120 at level 1, 3600 at level 25). */
export const xpToNext = (level: number) => {
  const { a, b, c } = STAT_CONFIG.xpPerLevel;
  const L = Math.max(1, level);
  return Math.max(1, Math.round(a * L * L + b * L + c));
};
export const NAME_MAX_LENGTH = 16;

/** The last level that gives a skill point; levels past it still raise stats. */
export const SKILL_POINT_MAX_LEVEL = 25;

/**
 * Skill points: 2 at level 1 and 1 more every level up to SKILL_POINT_MAX_LEVEL (26 in all). Each one learns a tree
 * skill or passive, or buys a Body investment.
 */
export function skillPointsForLevel(level: number): number {
  return Math.min(level, SKILL_POINT_MAX_LEVEL) + 1;
}

/** Most skill points one stat can take in the Body tab: level / 3, rounded up. */
export function maxBodyRank(level: number): number {
  return Math.ceil(level / 3);
}
