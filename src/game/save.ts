// Save / load. Saves are pretty-printed JSON so players can read (and edit!) them.
import { ARMORS, MAX_PARTY_SIZE, NAME_MAX_LENGTH, PASSIVE_SKILLS, QUALITIES, SKILLS, TREE_SKILLS, WEAPONS, skillPointsForLevel, maxBodyRank, passiveSlotsForLevel } from '../data/content';
import { FOOD_TIERS, GUILD, SCHEDULES, type FoodTier, type Schedule } from '../data/guild';
import { ENEMIES, ENEMY_GROUPS, LOOT } from '../data/enemies';
import {
  ENEMY_AIS, GAME_SPEEDS, LAYER_DIFFICULTIES, QUEST_TYPES, SPONSOR_PAYS, FACE_COUNT, FACE_SHAPES, FACIAL_HAIR, HAIR_COLORS, HAIR_STYLES, GEAR_KINDS, ITEM_KINDS, RANKS, SPECIAL_QUEST_TYPES, SEXES, SKIN_TONES, STAT_KEYS, TALENT_GRADES, TRAIT_IDS, WORKSHOP_PARTS,
  type BodyInvestment, type Character, type Gear, type Item, type SmithyOrder, type Carriage, type WorkshopOrder, type StatKey, type Talents, type Contract, type GameState, type Look, type NewsItem, type Offer, type Quest, type QuestReport, type QuestType, type Rank, type Travel, type RivalMember, type RivalParty, type Scouting, type Sponsor,
} from '../data/types';
import gameVersion from '../../version.json';
import { bodyStats, makeRng, tidyTreeSkills } from './character';
import { CITY_NODE, edgeBetween, edgeHours, isRegionNode, regionNode, siteFromTitle } from '../data/region';
import { PLACES, pickEncounter } from './board';
import { tidyLineup } from './city';
import { rollSponsors } from './sponsors';
import { maxSupplies } from './cargo';
import { itemValue } from './inventory';
import { nextJob } from './workshop';

export const SAVE_FORMAT = 'lazyrpg-save';
/**
 * A save records the game version it was written by (version.json), and loads only in the same major version, its first two
 * numbers: 0.3.x saves in any 0.3 game, but 0.3 and 0.4 don't share saves, nor do 1.0 and 1.1. Nothing is converted from an earlier major version: a new major version starts a new game, so
 * its save format can drop old fields freely. Within one, a save may still meet changed game data (skills, enemy
 * types, level requirements...): those are tidied on load (see below), never rejected.
 */
export const GAME_VERSION: string = gameVersion.version;
/** The part of a version that must match for a save to load (its major version): "0.3" for 0.3.x.y, "1.1" for 1.1.x.y. */
export const versionLine = (v: string): string => v.split('.').slice(0, 2).join('.');
export const SLOT_COUNT = 3;
const SLOT_KEY_PREFIX = 'lazyrpg.save.slot';
export const PARTY_NAME_MAX_LENGTH = 28;

export interface SaveFile extends GameState {
  format: typeof SAVE_FORMAT;
  /** The game version that wrote it (version.json). */
  version: string;
  savedAt: string;
}

export type ParseResult = { ok: true; state: GameState; savedAt: string } | { ok: false; error: string };

export function serializeSave(state: GameState, now = new Date()): string {
  const file: SaveFile = { format: SAVE_FORMAT, version: GAME_VERSION, savedAt: now.toISOString(), ...state };
  return JSON.stringify(file, null, 2);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isInt(v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

function isNum(v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

/** Thrown by validators; the message names the exact field. */
class SaveError extends Error {}
const bad = (path: string, msg: string): never => {
  throw new SaveError(`${path} ${msg}`);
};
const int = (v: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER) => (isInt(v, min, max) ? v : bad(path, `must be a whole number from ${min}${max < Number.MAX_SAFE_INTEGER ? ` to ${max}` : ' up'}`));
const num = (v: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER) => (isNum(v, min, max) ? v : bad(path, `must be a number from ${min}${max < Number.MAX_SAFE_INTEGER ? ` to ${max}` : ' up'}`));
const str = (v: unknown, path: string, max = 200) => (typeof v === 'string' && v.trim() && v.length <= max ? v : bad(path, `must be a non-empty string of at most ${max} characters`));
const obj = (v: unknown, path: string) => (isObj(v) ? v : bad(path, 'must be an object'));
const arr = (v: unknown, path: string) => (Array.isArray(v) ? v : bad(path, 'must be an array'));
function oneOf<T extends string>(v: unknown, list: readonly T[], path: string): T {
  return (list as readonly unknown[]).includes(v) ? (v as T) : bad(path, `must be one of: ${list.join(', ')}`);
}

/** An equipped weapon or armor (null = none). */
function validateGear(raw: unknown, path: string, kind: 'weapon' | 'armor'): Gear | null {
  if (raw === undefined || raw === null) return null;
  const o = obj(raw, path);
  const defs = kind === 'weapon' ? WEAPONS : ARMORS;
  const types = Object.values(defs).filter((d) => !d.builtIn).map((d) => d.id);
  const qualities = Object.values(QUALITIES).filter((q) => !q.enemyOnly).map((q) => q.id);
  return { type: oneOf(o.type, types, `${path}.type`), quality: oneOf(o.quality, qualities, `${path}.quality`) };
}

/** Orders at the Smithy. */
function validateOrders(raw: unknown): SmithyOrder[] {
  return arr(raw, 'smithyOrders').map((r, i) => {
    const path = `smithyOrders[${i}]`;
    const o = obj(r, path);
    const kind = oneOf(o.kind, GEAR_KINDS, `${path}.kind`);
    const g = validateGear(o, path, kind)!;
    return {
      id: str(o.id, `${path}.id`, 40), kind, type: g.type, quality: g.quality,
      worked: int(o.worked, `${path}.worked`), paid: int(o.paid, `${path}.paid`), day: int(o.day, `${path}.day`),
      ...(o.for !== undefined ? { for: str(o.for, `${path}.for`, 40) } : {}),
      ...(o.owner !== undefined ? { owner: str(o.owner, `${path}.owner`, 40) } : {}),
      ...(o.rush !== undefined && o.rush !== 0 ? { rush: num(o.rush, `${path}.rush`) } : {}),
    };
  });
}

/** The party's carriage. Steps past the last one the Workshop now offers count as the last. */
function validateCarriage(raw: unknown, path: string): Carriage {
  const o = obj(raw, path);
  const step = (part: 'speed' | 'cargo') => Math.min(GUILD.workshop[part].length, int(o[part], `${path}.${part}`));
  return { speed: step('speed'), cargo: step('cargo') };
}

/** Orders at the Workshop (none in a save from before it opened). */
function validateWorkshopOrders(raw: unknown): WorkshopOrder[] {
  return arr(raw ?? [], 'workshopOrders').map((r, i) => {
    const path = `workshopOrders[${i}]`;
    const o = obj(r, path);
    return {
      id: str(o.id, `${path}.id`, 40), part: oneOf(o.part, WORKSHOP_PARTS, `${path}.part`),
      worked: int(o.worked, `${path}.worked`), paid: int(o.paid, `${path}.paid`), day: int(o.day, `${path}.day`),
      ...(o.rush !== undefined && o.rush !== 0 ? { rush: num(o.rush, `${path}.rush`) } : {}),
    };
  });
}

/** What the party carries. Supplies past what any party could carry are dropped; too much for this one is sorted out on the map. */
function validatePack(raw: unknown): GameState['pack'] {
  const o = obj(raw, 'pack');
  const supplies = Math.min(maxSupplies(), int(o.supplies ?? 0, 'pack.supplies', 0, 9999));
  const loot = o.loot === undefined ? [] : validateInventory(o.loot, 'pack.loot');
  return { supplies, ...(loot.length ? { loot } : {}) };
}

/** The party's stash (or the Marketplace sale list). */
function validateInventory(raw: unknown, field = 'inventory'): Item[] {
  const seen = new Set<string>();
  return arr(raw, field).map((r, i) => {
    const path = `${field}[${i}]`;
    const o = obj(r, path);
    const kind = oneOf(o.kind, ITEM_KINDS, `${path}.kind`);
    const id = str(o.id, `${path}.id`, 40);
    if (seen.has(id)) bad(`${path}.id`, `"${id}" is used twice`);
    seen.add(id);
    if (kind !== 'weapon' && kind !== 'armor') {
      return { id, kind, name: str(o.name, `${path}.name`, 80), value: int(o.value, `${path}.value`), source: typeof o.source === 'string' ? o.source : '' };
    }
    const g = validateGear(o, path, kind)!;
    return { id, kind, type: g.type, quality: g.quality, ...(o.for !== undefined ? { for: str(o.for, `${path}.for`, 40) } : {}) };
  });
}

function validateLook(raw: unknown, path: string): Look {
  const o = obj(raw, path);
  const sex = oneOf(o.sex, SEXES, `${path}.sex`);
  return {
    sex,
    skin: oneOf(o.skin, SKIN_TONES, `${path}.skin`),
    face: int(o.face, `${path}.face`, 1, FACE_COUNT),
    ...(o.faceShape === undefined ? {} : { faceShape: oneOf(o.faceShape, FACE_SHAPES, `${path}.faceShape`) }),
    hair: oneOf(o.hair, HAIR_STYLES[sex], `${path}.hair`),
    hairColor: oneOf(o.hairColor, HAIR_COLORS, `${path}.hairColor`),
    ...(o.facial === undefined || sex !== 'male' ? {} : { facial: oneOf(o.facial, FACIAL_HAIR, `${path}.facial`) }),
  };
}

function validateContract(raw: unknown, path: string): Contract {
  const o = obj(raw, path);
  const type = oneOf(o.type, ['main', 'contract', 'slave'] as const, `${path}.type`);
  if (type === 'main') return { type };
  if (type === 'slave') {
    return {
      type, price: int(o.price, `${path}.price`), origin: oneOf(o.origin, ['market', 'prisoner'] as const, `${path}.origin`),
      obedience: num(o.obedience, `${path}.obedience`, 0, 100),
      ...(o.greed !== undefined ? { greed: num(o.greed, `${path}.greed`, 0.1, 5) } : {}),
    };
  }
  const startDay = int(o.startDay, `${path}.startDay`, 0);
  return {
    type,
    basePay: int(o.basePay, `${path}.basePay`),
    lootPct: int(o.lootPct, `${path}.lootPct`, 0, 100),
    termWeeks: int(o.termWeeks, `${path}.termWeeks`, 1, 520),
    startDay,
    endDay: int(o.endDay, `${path}.endDay`, startDay),
    greed: num(o.greed, `${path}.greed`, 0.1, 5),
    ...(o.carriedWages ? { carriedWages: int(o.carriedWages, `${path}.carriedWages`) } : {}),
    ...(o.permanent === true ? { permanent: true as const } : {}),
  };
}

/** Talent grades per stat (optional: a missing stat is C). */
function validateTalents(raw: unknown, path: string): Talents {
  const o = obj(raw, path);
  const out: Talents = {};
  for (const [k, v] of Object.entries(o)) {
    if (!(STAT_KEYS as readonly string[]).includes(k)) bad(`${path}.${k}`, `is not a stat (allowed: ${STAT_KEYS.join(', ')})`);
    out[k as keyof Talents] = oneOf(v, TALENT_GRADES, `${path}.${k}`);
  }
  return out;
}

/** Skill points invested per stat (Body tab). */
function validateBody(raw: unknown, path: string): BodyInvestment {
  const o = obj(raw, path);
  const out: BodyInvestment = {};
  for (const [k, v] of Object.entries(o)) {
    if (!bodyStats().includes(k as StatKey)) bad(`${path}.${k}`, `can't be trained (allowed: ${bodyStats().join(', ')})`);
    const n = int(v, `${path}.${k}`);
    if (n > 0) out[k as StatKey] = n;
  }
  return out;
}

/** opts.member: a party member (has a contract). */
function validateCharacter(raw: unknown, path: string, opts: { member?: boolean } = {}): Character {
  const r = obj(raw, path);
  const { id, name, level, xp, skillIds, appearance } = r;
  if (typeof id !== 'string' || !id) bad(`${path}.id`, 'must be a non-empty string');
  if (typeof name !== 'string' || !name.trim()) bad(`${path}.name`, 'must be a non-empty string');
  if ((name as string).length > NAME_MAX_LENGTH) bad(`${path}.name`, `must be at most ${NAME_MAX_LENGTH} characters`);
  int(level, `${path}.level`, 1, 99);
  int(xp, `${path}.xp`, 0);
  const weapon = validateGear(r.weapon, `${path}.weapon`, 'weapon');
  const armor = validateGear(r.armor, `${path}.armor`, 'armor');
  const skills = arr(skillIds, `${path}.skillIds`);
  const passives: string[] = [];
  if (r.passiveIds !== undefined) {
    for (const s of arr(r.passiveIds, `${path}.passiveIds`)) {
      if (typeof s !== 'string' || !PASSIVE_SKILLS.includes(s)) bad(`${path}.passiveIds`, `contains "${String(s)}", which is not a passive skill (allowed: ${PASSIVE_SKILLS.join(', ')})`);
      if (passives.includes(s as string)) bad(`${path}.passiveIds`, 'contains duplicates');
      passives.push(s as string);
    }
  }
  // Passive slots per level can change between builds: extra passives are unlearned, refunding the point.
  passives.splice(passiveSlotsForLevel(level as number));
  for (const s of skills) {
    if (typeof s !== 'string' || !SKILLS[s]) bad(`${path}.skillIds`, `contains unknown skill "${String(s)}"`);
    if (!TREE_SKILLS.includes(s as string)) {
      bad(`${path}.skillIds:`, `"${s}" is a weapon skill, not a skill-tree skill (allowed: ${TREE_SKILLS.join(', ')})`);
    }
  }
  if (new Set(skills).size !== skills.length) bad(`${path}.skillIds`, 'contains duplicates');
  // Ranks above 1 of learned tree skills.
  const ranks: Record<string, number> = {};
  if (r.skillRanks !== undefined) {
    for (const [sid, v] of Object.entries(obj(r.skillRanks, `${path}.skillRanks`))) {
      if (!skills.includes(sid)) bad(`${path}.skillRanks.${sid}`, 'is a rank of a skill not in skillIds');
      ranks[sid] = int(v, `${path}.skillRanks.${sid}`, 1, 99);
    }
  }
  // Ranks a skill no longer has (ranks change between versions) are refunded.
  for (const sid of Object.keys(ranks)) ranks[sid] = Math.min(ranks[sid], SKILLS[sid].maxRank);
  // Skills that now need a higher level (level requirements change between versions) are unlearned, refunding the points.
  skills.splice(0, skills.length, ...skills.filter((s) => SKILLS[s as string].level <= (level as number)));
  const treeSpent = () => skills.reduce((n: number, s) => n + (ranks[s as string] ?? 1), 0);
  const points = skillPointsForLevel(level as number);
  const body = r.body === undefined ? undefined : validateBody(r.body, `${path}.body`);
  const bodySpent = Object.values(body ?? {}).reduce((a, n) => a + (n ?? 0), 0);
  const spent = treeSpent() + passives.length + bodySpent;
  // More than a level ever gave: not a save this game wrote.
  const uncapped = (level as number) + 1;
  if (spent > uncapped) bad(`${path}.skillIds`, `${treeSpent()} skill ranks + ${passives.length} passives + ${bodySpent} Body investments use ${spent} skill points, but level ${level} has ${points}`);
  // Over the skill point cap (if skill points per level change): Body investments go back first, last stat first, then
  // tree skills and passives, last learned first.
  let over = spent - points;
  for (const k of (Object.keys(body ?? {}) as StatKey[]).reverse()) {
    if (over <= 0) break;
    const back = Math.min(body![k]!, over);
    body![k]! -= back;
    if (!body![k]) delete body![k];
    over -= back;
  }
  // Tree skills give back their last ranks first, last learned first.
  while (over > 0 && skills.length) {
    const last = skills[skills.length - 1] as string;
    if ((ranks[last] ?? 1) > 1) ranks[last]--;
    else skills.pop();
    over--;
  }
  over = treeSpent() + passives.length + Object.values(body ?? {}).reduce((a, n) => a + (n ?? 0), 0) - points;
  if (over > 0) passives.splice(Math.max(0, passives.length - over));
  // Body ranks above the level's cap (if the cap changes) are refunded.
  for (const k of Object.keys(body ?? {}) as StatKey[]) body![k] = Math.min(body![k]!, maxBodyRank(level as number));
  const a = obj(appearance, `${path}.appearance`);
  if (typeof a.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(a.color)) bad(`${path}.appearance.color`, 'must be a hex color like "#3d7be0"');
  const look = validateLook(a.look, `${path}.appearance.look`);
  const out: Character = {
    id: id as string,
    name: (name as string).trim(),
    level: level as number,
    xp: xp as number,
    weapon,
    armor,
    skillIds: [...(skills as string[])],
    appearance: { color: (a.color as string).toLowerCase(), look },
  };
  const kept = Object.fromEntries(Object.entries(ranks).filter(([sid, n]) => skills.includes(sid) && n > 1));
  if (Object.keys(kept).length) out.skillRanks = kept;
  // Prerequisites and pick-one choices (they can change between versions): what breaks them is unlearned.
  tidyTreeSkills(out);
  if (body && Object.keys(body).length) out.body = body;
  if (passives.length) out.passiveIds = passives;
  if (r.wealth !== undefined) {
    const w = int(r.wealth, `${path}.wealth`, 0);
    if (w) out.wealth = w;
  }
  // A 0.4 save from before gear was made to fit: members keep the party's gear they wear. The piece of their own they had in
  // their pack is put back on if the slot is empty, and sold (as when a gift replaces it) if not.
  if (r.ownGear !== undefined) {
    const o = obj(r.ownGear, `${path}.ownGear`);
    for (const kind of GEAR_KINDS) {
      const g = validateGear(o[kind], `${path}.ownGear.${kind}`, kind);
      if (g && out[kind]) out.wealth = (out.wealth ?? 0) + itemValue(g);
      else if (g) out[kind] = g;
    }
  }
  if (r.skillBar !== undefined) {
    // Unknown skills just become empty slots (skills change between versions; the bar shouldn't break a save).
    const bar = arr(r.skillBar, `${path}.skillBar`);
    if (bar.length > 100) bad(`${path}.skillBar`, 'can have at most 100 slots');
    out.skillBar = bar.map((s) => (typeof s === 'string' && SKILLS[s] ? s : null));
  }
  // An unknown mode (modes change between versions) just falls back to the weapon's default.
  if (typeof r.weaponMode === 'string' && SKILLS[r.weaponMode]) out.weaponMode = r.weaponMode;
  if (r.talents !== undefined) out.talents = validateTalents(r.talents, `${path}.talents`);
  if (r.health !== undefined) out.health = num(r.health, `${path}.health`, 0, 100);
  if (r.morale !== undefined) out.morale = num(r.morale, `${path}.morale`, 0, 100);
  if (r.traits !== undefined) {
    // Saves from before the main character could die gave them a trait of their own: dropped.
    const traits = arr(r.traits, `${path}.traits`).filter((t) => t !== 'protagonist').map((t, i) => oneOf(t, TRAIT_IDS, `${path}.traits[${i}]`));
    if (traits.length) out.traits = [...new Set(traits)];
  }
  if (r.hiddenTraits !== undefined) {
    // Only traits the adventurer has can be hidden.
    const hidden = arr(r.hiddenTraits, `${path}.hiddenTraits`).map((t, i) => oneOf(t, TRAIT_IDS, `${path}.hiddenTraits[${i}]`))
      .filter((t) => out.traits?.includes(t));
    if (hidden.length) out.hiddenTraits = [...new Set(hidden)];
  }
  if (r.cityNights !== undefined) {
    const n = int(r.cityNights, `${path}.cityNights`, 0);
    if (n) out.cityNights = n;
  }
  if (opts.member) out.contract = validateContract(r.contract, `${path}.contract`);
  if (r.relationship !== undefined) out.relationship = num(r.relationship, `${path}.relationship`, 0, 100);
  if (r.drinkDay !== undefined) out.drinkDay = int(r.drinkDay, `${path}.drinkDay`, 0);
  return out;
}

/** A slave for sale or a prisoner. */
function validateOffer(raw: unknown, path: string): Offer {
  const o = obj(raw, path);
  return {
    character: validateCharacter(o.character, `${path}.character`),
    price: int(o.price, `${path}.price`),
    ...(o.obedience !== undefined ? { obedience: num(o.obedience, `${path}.obedience`, 0, 100) } : {}),
    ...(o.greed !== undefined ? { greed: num(o.greed, `${path}.greed`, 0.1, 5) } : {}),
    ...(o.wanted !== undefined ? { wanted: int(o.wanted, `${path}.wanted`, 1, LOOT.wanted.levels) } : {}),
  };
}

/** A quest site for a quest whose site is no longer on the map (sites change between versions): the site its title names, else the first site as many days away. */
function questSiteFor(title: string, days: number): string {
  const named = siteFromTitle(title);
  if (named) return named;
  const near = Math.min(...PLACES.map((p) => Math.abs(p.days - days)));
  return PLACES.find((p) => Math.abs(p.days - days) === near)!.id;
}

function validateTravel(raw: unknown, party: Character[]): Travel {
  const o = obj(raw, 'travel');
  if (typeof o.at !== 'string') bad('travel.at', 'must be a place on the regional map');
  // Places change between versions: a party at one no longer on the map is back at the city gate (off any road), and
  // one heading along a road that's gone stops where it is.
  const known = isRegionNode(o.at);
  const at = known ? o.at as string : CITY_NODE;
  const to = known && isRegionNode(o.to) && edgeBetween(at, o.to) ? o.to : undefined;
  // Roads change length between versions too: a party further along one than it now is long is at its end.
  const along = to === undefined ? undefined : Math.min(edgeHours(edgeBetween(at, to)!), num(o.along ?? 0, 'travel.along', 0, 1e6));
  const ids = new Set(party.map((c) => c.id));
  return {
    at,
    ...(to === undefined ? {} : { to, along }),
    ...(o.carriage === undefined ? {} : { carriage: validateCarriage(o.carriage, 'travel.carriage') }),
    members: arr(o.members, 'travel.members').filter((id): id is string => typeof id === 'string' && ids.has(id)),
    ...(o.fought === true ? { fought: true } : {}),
    ...(o.roaming === true ? { roaming: true } : {}),
    ...(o.sponsorOwed === undefined ? {} : {
      sponsorOwed: arr(o.sponsorOwed, 'travel.sponsorOwed').map((x, i) => {
        const p = `travel.sponsorOwed[${i}]`;
        const d = obj(x, p);
        return { id: str(d.id, `${p}.id`), gold: int(d.gold, `${p}.gold`), count: int(d.count, `${p}.count`) };
      }),
    }),
    ...validateEncounterState(o),
  };
}

/** A party's encounter clock and the group it has met (dropped if its group or types are no longer known). */
function validateEncounterState(o: Record<string, unknown>): Pick<Travel, 'encounterHours' | 'encounter'> {
  const out: Pick<Travel, 'encounterHours' | 'encounter'> = {};
  if (o.encounterHours && typeof o.encounterHours === 'object') {
    const h = o.encounterHours as Record<string, unknown>;
    out.encounterHours = { road: num(h.road ?? 0, 'travel.encounterHours.road', 0, 1e6), path: num(h.path ?? 0, 'travel.encounterHours.path', 0, 1e6) };
  }
  const e = o.encounter;
  if (e && typeof e === 'object') {
    const r = e as Record<string, unknown>;
    const mix = r.mix && typeof r.mix === 'object' ? Object.fromEntries(Object.entries(r.mix as Record<string, unknown>).filter(([t, n]) => ENEMIES[t] && Number.isInteger(n) && (n as number) > 0) as [string, number][]) : {};
    if (typeof r.group === 'string' && ENEMY_GROUPS[r.group] && Object.keys(mix).length && typeof r.site === 'string' && isRegionNode(r.site)) {
      out.encounter = { site: r.site, group: r.group, mix, hostile: r.hostile === true, ...(r.path === true ? { path: true } : {}), ...(r.caught === true ? { caught: true } : {}) };
    }
  }
  return out;
}

/**
 * A saved quest's enemies: its group and mix, and the foes and count that follow from them. A quest from before the
 * enemy rework (no mix, or types or a group no longer known) gets a group found at its place, at its rank's middle
 * skulls, picked the same way every time it loads.
 */
function questEnemies(o: Record<string, unknown>, path: string): Pick<Quest, 'group' | 'mix' | 'foes' | 'count'> {
  const raw = o.mix;
  const mix = typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([t, n]) => ENEMIES[t] && Number.isInteger(n) && (n as number) > 0) as [string, number][])
    : {};
  const known = Object.keys(mix).length > 0 && typeof o.group === 'string' && !!ENEMY_GROUPS[o.group];
  let group = known ? (o.group as string) : '';
  let m = mix;
  if (!known) {
    const rank = oneOf(o.rank, RANKS, `${path}.rank`);
    const [lo, hi] = GUILD.quests[rank].skulls;
    const type = oneOf(o.type, QUEST_TYPES, `${path}.type`);
    const place = typeof o.place === 'string' && isRegionNode(o.place) ? o.place : undefined;
    let seed = 0;
    for (const ch of String(o.id ?? path)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rng = makeRng(seed);
    const e = pickEncounter((lo + hi) / 2, GUILD.quests[rank].days, type, rng, place && PLACES.some((p) => p.id === place) ? place : undefined);
    group = e.group;
    m = e.mix;
  }
  return { group, mix: m, foes: Object.keys(m), count: Object.values(m).reduce((a, b) => a + b, 0) };
}

function validateQuest(raw: unknown, path: string): Quest {
  const o = obj(raw, path);
  const type = oneOf(o.type, QUEST_TYPES, `${path}.type`);
  // A Bounty or Treasure Hunt's worth, in place of gold (one posted while they still paid gold has none, and still does).
  const hunt = SPECIAL_QUEST_TYPES.includes(type) && o.worth !== undefined ? { worth: int(o.worth, `${path}.worth`) } : {};
  return {
    id: str(o.id, `${path}.id`),
    title: str(o.title, `${path}.title`),
    rank: oneOf(o.rank, RANKS, `${path}.rank`),
    stage: int(o.stage, `${path}.stage`, 1, 99),
    reward: int(o.reward, `${path}.reward`),
    renown: num(o.renown, `${path}.renown`),
    days: int(o.days, `${path}.days`, 0, 60),
    // Its quest site (one no longer on the map: the site its title names, else any site as far away).
    place: isRegionNode(o.place) && regionNode(o.place).kind === 'site' ? o.place : questSiteFor(str(o.title, `${path}.title`), int(o.days, `${path}.days`, 0, 60)),
    expires: int(o.expires, `${path}.expires`),
    description: typeof o.description === 'string' ? o.description : '',
    type,
    ...(o.promotion === true ? { promotion: true } : {}),
    ...questEnemies(o, path),
    // A resource no longer listed falls back to the first one (see resourceOf).
    ...(typeof o.resource === 'string' && GUILD.questTypes.collect.resources[o.resource] ? { resource: o.resource } : {}),
    // A Bounty Hunt's wanted target.
    ...(typeof o.target === 'string' && o.target ? { target: o.target.slice(0, 60) } : {}),
    ...hunt,
  };
}

/** The guild's search for a custom recruit (see scouting.ts): the adventurer (no contract yet), its cost and due day. */
function validateScouting(raw: unknown): Scouting {
  const o = obj(raw, 'scouting');
  const { contract: _k, ...character } = validateCharacter(o.character, 'scouting.character');
  return { character, cost: int(o.cost, 'scouting.cost'), readyDay: int(o.readyDay, 'scouting.readyDay') };
}

/** Showmatches fought: the last day against each rival, and the record. */
function validateShowmatch(raw: unknown): NonNullable<GameState['showmatch']> {
  const o = obj(raw, 'showmatch');
  const last: Record<string, number> = {};
  for (const [id, day] of Object.entries(isObj(o.last) ? o.last : {})) if (isInt(day, 0)) last[id] = day;
  return { last, won: int(o.won, 'showmatch.won'), lost: int(o.lost, 'showmatch.lost') };
}

/**
 * The campaign's sponsors. Saves from 0.4.0 have none (every game had the same ones then): they get their own, rolled
 * from the party's name and the day so the same save always gets the same.
 */
function validateSponsors(raw: unknown, partyName: string, day: number): Sponsor[] {
  if (raw === undefined) {
    let seed = day;
    for (const ch of partyName) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
    return rollSponsors(makeRng(seed >>> 0));
  }
  const ids = new Set<string>();
  return arr(raw, 'sponsors').map((x, i): Sponsor => {
    const p = `sponsors[${i}]`;
    const o = obj(x, p);
    const id = str(o.id, `${p}.id`);
    if (ids.has(id)) bad(`${p}.id`, `"${id}" is used twice`);
    ids.add(id);
    const pays = oneOf(o.pays, SPONSOR_PAYS, `${p}.pays`);
    const d: Sponsor = { id, name: str(o.name, `${p}.name`), title: str(o.title, `${p}.title`), minRenown: int(o.minRenown, `${p}.minRenown`), pays, gold: int(o.gold, `${p}.gold`, 1) };
    if (pays === 'quest' && o.types !== undefined) d.types = arr(o.types, `${p}.types`).map((t, k) => oneOf(t, QUEST_TYPES, `${p}.types[${k}]`));
    if (pays === 'kill') d.ai = oneOf(o.ai, ENEMY_AIS, `${p}.ai`);
    return d;
  });
}

/** The party's sponsor and its contract; one not among the campaign's sponsors, or with no contract terms, is dropped. */
function validateSponsor(raw: unknown, sponsors: readonly Sponsor[]): GameState['sponsor'] {
  const o = obj(raw, 'sponsor');
  const id = str(o.id, 'sponsor.id');
  if (!sponsors.some((d) => d.id === id) || o.pay === undefined || o.termEnds === undefined) return undefined;
  return {
    id, since: int(o.since, 'sponsor.since'), paid: int(o.paid, 'sponsor.paid'), pay: int(o.pay, 'sponsor.pay', 1),
    termEnds: int(o.termEnds, 'sponsor.termEnds', 1),
  };
}

/** The last quest's report, waiting at the city gate. Anything malformed is dropped (it's only a report). */
function validateQuestReport(raw: unknown): QuestReport | undefined {
  if (!isObj(raw)) return undefined;
  const n = (v: unknown, lo = -1e9, hi = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
  const rank = RANKS.includes(raw.rank as Rank) ? (raw.rank as Rank) : null;
  if (typeof raw.title !== 'string' || !rank) return undefined;
  return {
    title: raw.title,
    rank,
    type: QUEST_TYPES.includes(raw.type as QuestType) ? (raw.type as QuestType) : QUEST_TYPES[0],
    ending: raw.ending === 'victory' || raw.ending === 'left' ? raw.ending : 'defeat',
    completion: n(raw.completion, 0, 1),
    share: n(raw.share, 0, 1),
    success: raw.success === true,
    gold: n(raw.gold, 0),
    fullGold: n(raw.fullGold, 0),
    renown: n(raw.renown),
    fullRenown: n(raw.fullRenown, 0),
    lines: Array.isArray(raw.lines) ? raw.lines.filter((l): l is string => typeof l === 'string') : [],
    ...(raw.deaths === undefined ? {} : { deaths: n(raw.deaths, 0, 99) }),
    ...(raw.pending === true ? { pending: true } : {}),
    ...(isObj(raw.prize) ? { prize: { got: n(raw.prize.got, 0), full: n(raw.prize.full, 0) } } : {}),
  };
}

/** A rival party member: a full adventurer (a slave with their contract) and their greed. */
function validateRivalMember(raw: unknown, path: string): RivalMember {
  const mo = obj(raw, path);
  const character = validateCharacter(mo.character, `${path}.character`);
  const k = obj(mo.character, `${path}.character`).contract;
  if (k !== undefined) {
    const contract = validateContract(k, `${path}.character.contract`);
    if (contract.type !== 'slave') bad(`${path}.character.contract.type`, 'can only be "slave" in a rival party');
    character.contract = contract;
  }
  return { character, greed: num(mo.greed, `${path}.greed`, 0.1, 5) };
}

function validateRival(raw: unknown, path: string): RivalParty {
  const o = obj(raw, path);
  const members = arr(o.members, `${path}.members`).map((m, i) => validateRivalMember(m, `${path}.members[${i}]`));
  return {
    id: str(o.id, `${path}.id`),
    name: str(o.name, `${path}.name`, 60),
    renown: num(o.renown, `${path}.renown`),
    rank: oneOf(o.rank, RANKS, `${path}.rank`),
    ...(typeof o.belowSince === 'number' ? { belowSince: Math.max(0, Math.floor(o.belowSince)) } : {}),
    members,
    founded: int(o.founded, `${path}.founded`, -100000),
    wins: int(o.wins, `${path}.wins`),
    losses: int(o.losses, `${path}.losses`),
    lastDay: int(o.lastDay, `${path}.lastDay`),
    last: typeof o.last === 'string' ? o.last : '',
    ...(o.gold === undefined ? {} : { gold: num(o.gold, `${path}.gold`) }),
    ...(o.slavers === true ? { slavers: true as const } : {}),
    // Only a free member can lead; without one the party names another (rivals.ts leaderOf).
    ...(members.some((m) => m.character.id === o.leader && !m.character.contract) ? { leader: o.leader as string } : {}),
  };
}

const validateNews = (raw: unknown, path: string): NewsItem[] => arr(raw, path).map((n, i) => {
  const o = obj(n, `${path}[${i}]`);
  return { day: int(o.day, `${path}[${i}].day`), text: str(o.text, `${path}[${i}].text`, 500) };
});

function uniqueIds(chars: Character[], path: string): void {
  const seen = new Set<string>();
  chars.forEach((c, i) => {
    if (seen.has(c.id)) bad(`${path}[${i}].id`, `"${c.id}" is used twice`);
    seen.add(c.id);
  });
}

/** Members' daily activities. Unknown activities or members are dropped (they go back to Auto). */
function validateSchedule(raw: unknown, party: Character[]): GameState['schedule'] {
  const o = obj(raw, 'schedule');
  const out: GameState['schedule'] = {};
  for (const [id, a] of Object.entries(o)) {
    if (party.some((c) => c.id === id) && (SCHEDULES as readonly unknown[]).includes(a)) out[id] = a as Schedule;
  }
  return out;
}

/** Food quality per member (unknown members and tiers are dropped). */
function validateFood(raw: unknown, party: Character[]): GameState['food'] {
  const o = obj(raw, 'food');
  const out: GameState['food'] = {};
  for (const [id, t] of Object.entries(o)) {
    if (party.some((c) => c.id === id) && (FOOD_TIERS as readonly unknown[]).includes(t)) out[id] = t as FoodTier;
  }
  return out;
}

/** Day each member was last healed at a church (unknown members and non-numbers are dropped). */
function validateHealedDay(raw: unknown, party: Character[]): Record<string, number> {
  const o = obj(raw, 'healedDay');
  const out: Record<string, number> = {};
  for (const [id, d] of Object.entries(o)) if (party.some((c) => c.id === id) && Number.isInteger(d)) out[id] = d as number;
  return out;
}

const RINGS = ['outer', 'outer2', 'middle', 'inner'] as const;
const CITY_LODGINGS = ['outside', 'stables', 'standard', 'highEnd', 'luxury', ...RINGS] as const;

/** Lodging per member (unknown members and places are dropped; residences the party doesn't own fall back to outside later). */
function validateLodging(raw: unknown, party: Character[]): GameState['lodging'] {
  const o = obj(raw, 'lodging');
  const out: GameState['lodging'] = {};
  for (const [id, l] of Object.entries(o)) {
    if (party.some((c) => c.id === id) && (CITY_LODGINGS as readonly unknown[]).includes(l)) out[id] = l as GameState['lodging'][string];
  }
  return out;
}

/** Loans on the residences the party owns (one on a residence it doesn't is dropped). */
function validateLoans(raw: unknown, owned: GameState['residences']): NonNullable<GameState['loans']> {
  const o = obj(raw, 'loans');
  const out: NonNullable<GameState['loans']> = {};
  for (const r of owned) {
    if (o[r] === undefined) continue;
    const l = obj(o[r], `loans.${r}`);
    out[r] = { owed: int(l.owed, `loans.${r}.owed`, 1), payment: int(l.payment, `loans.${r}.payment`, 1) };
  }
  return out;
}

function validateState(raw: Record<string, unknown>): GameState {
  const progress = obj(raw.progress, 'progress');
  const party = arr(raw.party, 'party').map((c, i) => validateCharacter(c, `party[${i}]`, { member: true }));
  if (party.length === 0) bad('party', 'must have someone in it');
  if (party.length > GUILD.maxRoster) bad('party', `can have at most ${GUILD.maxRoster} members`);
  uniqueIds(party, 'party');
  const mainId = str(raw.mainId, 'mainId');
  // Nobody has the "main" contract while the party's leader is dead and the player hasn't named another (leader.ts).
  const mains = party.filter((c) => c.contract?.type === 'main');
  if (mains.length > 1) bad('party', 'can only have one member with contract type "main"');
  const main = party.find((c) => c.id === mainId);
  if (main ? main.contract?.type !== 'main' : mains.length > 0) bad('mainId', main ? 'must point at the member with contract type "main"' : `"${mainId}" is not in the party`);
  const lineup = arr(raw.lineup, 'lineup').map((id, i) => {
    if (typeof id !== 'string' || !party.some((c) => c.id === id)) bad(`lineup[${i}]`, `"${String(id)}" is not in the party`);
    return id as string;
  });
  if (lineup.length > MAX_PARTY_SIZE) bad('lineup', `can have at most ${MAX_PARTY_SIZE} members`);
  const guild = obj(raw.guild, 'guild');
  const market = obj(raw.market, 'market');
  const campaign = obj(raw.campaign, 'campaign');
  const sponsors = validateSponsors(raw.sponsors, str(raw.partyName, 'partyName', PARTY_NAME_MAX_LENGTH), int(raw.day, 'day', 1));
  const sponsor = raw.sponsor === undefined || raw.sponsor === null ? undefined : validateSponsor(raw.sponsor, sponsors);
  const residences = [...new Set(arr(raw.residences, 'residences').map((r, i) => oneOf(r, RINGS, `residences[${i}]`)))];
  const loans = raw.loans === undefined ? {} : validateLoans(raw.loans, residences);
  const state: GameState = {
    progress: { victories: int(progress.victories, 'progress.victories'), defeats: int(progress.defeats, 'progress.defeats') },
    campaign: {
      speed: oneOf(campaign.speed, GAME_SPEEDS, 'campaign.speed'),
      strategy: oneOf(campaign.strategy, LAYER_DIFFICULTIES, 'campaign.strategy'),
      tactics: oneOf(campaign.tactics, LAYER_DIFFICULTIES, 'campaign.tactics'),
    },
    day: int(raw.day, 'day', 1),
    gold: int(raw.gold, 'gold'),
    partyName: str(raw.partyName, 'partyName', PARTY_NAME_MAX_LENGTH),
    renown: num(raw.renown, 'renown'),
    rank: oneOf(raw.rank, RANKS, 'rank') as Rank,
    mainId,
    party,
    lineup,
    guild: {
      rivals: arr(guild.rivals, 'guild.rivals').map((p, i) => validateRival(p, `guild.rivals[${i}]`)),
      pool: arr(guild.pool, 'guild.pool').map((a, i) => {
        const o = obj(a, `guild.pool[${i}]`);
        return {
          character: validateCharacter(o.character, `guild.pool[${i}].character`),
          greed: num(o.greed, `guild.pool[${i}].greed`, 0.1, 5),
          patience: int(o.patience, `guild.pool[${i}].patience`, 0, 99),
          refusedUntil: int(o.refusedUntil, `guild.pool[${i}].refusedUntil`),
          ...(o.lyingLow === true ? { lyingLow: true as const } : {}),
        };
      }),
      board: arr(guild.board, 'guild.board').map((q, i) => validateQuest(q, `guild.board[${i}]`)),
      news: validateNews(guild.news, 'guild.news'),
    },
    market: {
      slaves: arr(market.slaves, 'market.slaves').map((o, i) => validateOffer(o, `market.slaves[${i}]`)),
      priceIndex: num(market.priceIndex, 'market.priceIndex', 0.01, 10),
    },
    prisoners: arr(raw.prisoners, 'prisoners').map((o, i) => validateOffer(o, `prisoners[${i}]`)),
    inventory: validateInventory(raw.inventory),
    marketplace: validateInventory(raw.marketplace, 'marketplace'),
    smithyOrders: validateOrders(raw.smithyOrders),
    ...(raw.carriage === undefined || raw.carriage === null ? {} : { carriage: validateCarriage(raw.carriage, 'carriage') }),
    workshopOrders: validateWorkshopOrders(raw.workshopOrders),
    quest: raw.quest === null || raw.quest === undefined ? null : validateQuest(raw.quest, 'quest'),
    lastQuestDay: int(raw.lastQuestDay, 'lastQuestDay'),
    questMembers: arr(raw.questMembers, 'questMembers').filter((id): id is string => typeof id === 'string'),
    schedule: validateSchedule(raw.schedule, party),
    food: validateFood(raw.food, party),
    lodging: validateLodging(raw.lodging, party),
    ...(raw.blessing === undefined ? {} : { blessing: num(raw.blessing, 'blessing', 0, 100) }),
    ...(raw.healedDay === undefined ? {} : { healedDay: validateHealedDay(raw.healedDay, party) }),
    drinksDay: int(raw.drinksDay, 'drinksDay'),
    belowRankSince: int(raw.belowRankSince, 'belowRankSince'),
    residences,
    ...(Object.keys(loans).length ? { loans } : {}),
    log: validateNews(raw.log, 'log'),
    ...(raw.hour === undefined ? {} : { hour: num(raw.hour, 'hour', 0, 48) }),
    ...(raw.travel === undefined || raw.travel === null ? {} : { travel: validateTravel(raw.travel, party) }),
    ...(raw.pack === undefined || raw.pack === null ? {} : { pack: validatePack(raw.pack) }),
    ...(validateQuestReport(raw.questReport) ? { questReport: validateQuestReport(raw.questReport) } : {}),
    ...(raw.scouting === undefined || raw.scouting === null ? {} : { scouting: validateScouting(raw.scouting) }),
    ...(raw.showmatch === undefined ? {} : { showmatch: validateShowmatch(raw.showmatch) }),
    specialQuests: arr(raw.specialQuests, 'specialQuests').map((q, i) => validateQuest(q, `specialQuests[${i}]`)),
    sponsors,
    ...(sponsor ? { sponsor } : {}),
    ...(raw.sponsorFreeDay === undefined ? {} : { sponsorFreeDay: int(raw.sponsorFreeDay, 'sponsorFreeDay') }),
  };
  // Work the Workshop no longer offers (or a second order on a part) is dropped, and the gold paid for it comes back.
  const orders = state.workshopOrders;
  state.workshopOrders = orders.filter((o, i) => nextJob(state, o.part) && orders.findIndex((x) => x.part === o.part) === i);
  state.gold += orders.filter((o) => !state.workshopOrders.includes(o)).reduce((n, o) => n + o.paid, 0);
  // A 0.4 save from before gear was made to fit: Smithy orders for nobody in particular are cancelled and refunded.
  const loose = state.smithyOrders.filter((o) => !o.owner && !o.for);
  state.smithyOrders = state.smithyOrders.filter((o) => !loose.includes(o));
  state.gold += loose.reduce((n, o) => n + o.paid, 0);
  state.renown += loose.reduce((n, o) => n + (o.rush ?? 0), 0);
  tidyLineup(state);
  return state;
}

/** Parse and validate save JSON. Errors point at the exact field so hand-edited saves are easy to fix. */
export function parseSave(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${(e as Error).message}` };
  }
  if (!isObj(raw)) return { ok: false, error: 'Save must be a JSON object' };
  if (raw.format !== SAVE_FORMAT) return { ok: false, error: `"format" must be "${SAVE_FORMAT}"` };
  // The version must be major.minor.patch.build (saves from before 0.3 had a whole number).
  if (typeof raw.version !== 'string' || !/^\d+\.\d+\.\d+\.\d+$/.test(raw.version)) {
    return { ok: false, error: `This save is from before version ${versionLine(GAME_VERSION)} of the game and can't be loaded: start a new game` };
  }
  if (versionLine(raw.version) !== versionLine(GAME_VERSION)) {
    return { ok: false, error: `This save is from version ${raw.version} of the game; saves only load in the same major version (${versionLine(GAME_VERSION)}): start a new game` };
  }
  try {
    const state = validateState(raw);
    return { ok: true, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '', state };
  } catch (e) {
    if (e instanceof SaveError) return { ok: false, error: e.message };
    throw e;
  }
}

// ---- Browser storage slots -------------------------------------------------

export interface SlotSummary {
  slot: number;
  empty: boolean;
  error?: string;
  savedAt?: string;
  day?: number;
  rank?: string;
  gold?: number;
  party?: string;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function writeSlot(slot: number, state: GameState): void {
  const s = storage();
  if (!s) throw new Error('Browser storage is unavailable. Use "Export file" instead.');
  s.setItem(`${SLOT_KEY_PREFIX}${slot}`, serializeSave(state));
}

export function readSlot(slot: number): ParseResult | null {
  const text = storage()?.getItem(`${SLOT_KEY_PREFIX}${slot}`);
  return text ? parseSave(text) : null;
}

export function slotSummary(slot: number): SlotSummary {
  const result = readSlot(slot);
  if (!result) return { slot, empty: true };
  if (!result.ok) return { slot, empty: false, error: result.error };
  return {
    slot,
    empty: false,
    savedAt: result.savedAt,
    day: result.state.day,
    rank: result.state.rank,
    gold: result.state.gold,
    party: `${result.state.partyName}: ${result.state.party.map((c) => `${c.name} Lv${c.level}`).join(', ')}`,
  };
}

// ---- File export / import (browser only) ----------------------------------

export function exportToFile(state: GameState): void {
  const blob = new Blob([serializeSave(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `l-rpg-save-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a file picker; resolves with the parse result, or null if the user cancelled. */
export function importFromFile(): Promise<ParseResult | null> {
  return new Promise((resolve) => {
    // Some browsers (notably Safari) only open pickers for inputs attached to the page.
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (result: ParseResult | null) => {
      input.remove();
      resolve(result);
    };
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      done(file ? parseSave(await file.text()) : null);
    });
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}
