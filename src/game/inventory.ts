// The party's stash and equipping: weapons, armor and loot nobody is using, and moving gear on and off members. Those out
// on the road use what the party carries there (its cargo) instead of the stash.
import { gainFor, incomeFor } from './campaign';
import { ARMORS, QUALITIES, WEAPONS } from '../data/content';
import { LOOT } from '../data/enemies';
import {
  GEAR_KINDS, ITEM_KINDS, STAT_KEYS, isGearItem,
  type Character, type GameState, type Gear, type GearItem, type GearKind, type Item, type LootItem, type StatKey,
} from '../data/types';
import { deriveStats, grantXp, newId } from './character';
import { gearName } from './gear';
import { traitXp } from './traits';

/** The character's slot for an item kind. */
export const slotOf = (kind: GearKind): 'weapon' | 'armor' => kind;

/** A new stash item. */
export function makeItem(kind: GearKind, g: Gear): GearItem {
  return { id: newId('i'), kind, type: g.type, quality: g.quality };
}

/** A new loot item: a material, trophy, essence or valuable. */
export function makeLoot(kind: LootItem['kind'], name: string, value: number, source: string): LootItem {
  return { id: newId('i'), kind, name, value: Math.max(0, Math.round(value)), source };
}

/** "Fine Longbow", "Wolf Pelt". */
export const itemName = (item: Item) => (isGearItem(item) ? gearName(item, item.kind) : item.name);

/** What the item is worth in gold: gear by its quality, loot as it dropped. */
export const itemValue = (item: Item | Pick<GearItem, 'quality'>) => ('value' in item ? item.value : (QUALITIES[item.quality]?.value ?? 0));

/** The XP an item gives when used on a member: an essence's, loot.essenceXp for each gold it's worth (0 = it can't be used). */
export const itemXp = (item: Item) => (item.kind === 'crystal' ? Math.round(item.value * LOOT.essenceXp) : 0);

/** Put a piece of equipment in the stash. */
export function addItem(state: GameState, kind: GearKind, g: Gear): GearItem {
  const item = makeItem(kind, g);
  state.inventory.push(item);
  return item;
}

/**
 * Items the party comes by: into the stash, or (`carried`, when they turn up on the road) in its cargo until it's back in
 * the city. They may not fit: see cargoOver in cargo.ts.
 */
export function gainItems(state: GameState, items: Item[], carried = !!state.travel): void {
  if (!carried) state.inventory.push(...items);
  else if (items.length) state.pack = { supplies: 0, ...state.pack, loot: [...(state.pack?.loot ?? []), ...items] };
}

/** Is the member out on the road with the party? */
export const isAway = (state: GameState, c: Pick<Character, 'id'>): boolean => !!state.travel?.members.includes(c.id);

/** The items a member can use: the stash in the city, or what the party carries if they're out on the road with it. */
export const itemsFor = (state: GameState, c: Pick<Character, 'id'>): Item[] => (isAway(state, c) ? state.pack?.loot ?? [] : state.inventory);

/** Take items out of where the member's come from (see itemsFor). */
function useItems(state: GameState, c: Character, used: Item[]): void {
  const left = itemsFor(state, c).filter((i) => !used.includes(i));
  if (!isAway(state, c)) state.inventory = left;
  else state.pack = { supplies: state.pack?.supplies ?? 0, ...(left.length ? { loot: left } : {}) };
}

const QUALITY_ORDER = Object.keys(QUALITIES);
const TYPE_ORDER = { weapon: Object.keys(WEAPONS), armor: Object.keys(ARMORS) };

/** Items in display order: weapons, armor (in equipment.json order, best quality first), then materials, trophies, essences and valuables (most valuable first). */
export function sortItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => {
    const byKind = ITEM_KINDS.indexOf(a.kind) - ITEM_KINDS.indexOf(b.kind);
    if (byKind) return byKind;
    if (isGearItem(a) && isGearItem(b)) {
      return TYPE_ORDER[a.kind].indexOf(a.type) - TYPE_ORDER[b.kind].indexOf(b.type) || QUALITY_ORDER.indexOf(b.quality) - QUALITY_ORDER.indexOf(a.quality);
    }
    return itemValue(b) - itemValue(a) || itemName(a).localeCompare(itemName(b));
  });
}

/** Identical items (same kind, name and value) as one stack: the first item and how many there are. */
export function stacks(items: Item[]): { item: Item; count: number; ids: string[] }[] {
  const out = new Map<string, { item: Item; count: number; ids: string[] }>();
  for (const i of items) {
    const key = `${i.kind}|${itemName(i)}|${itemValue(i)}`;
    const s = out.get(key);
    if (s) {
      s.count += 1;
      s.ids.push(i.id);
    } else out.set(key, { item: i, count: 1, ids: [i.id] });
  }
  return [...out.values()];
}

/** Trophies in the stash, waiting to be turned in at the city gate. */
export const trophies = (state: GameState) => state.inventory.filter((i): i is LootItem => i.kind === 'trophy');

/** Turn every trophy in at the city gate. Returns the gold received. */
export function turnInTrophies(state: GameState): number {
  const list = trophies(state);
  const gold = incomeFor(state, list.reduce((sum, t) => sum + t.value, 0));
  if (!list.length) return 0;
  state.inventory = state.inventory.filter((i) => i.kind !== 'trophy');
  state.gold += gold;
  state.log.push({ day: state.day, text: `Turned in ${list.length} troph${list.length > 1 ? 'ies' : 'y'} at the city gate for ${gold} gold.` });
  state.log = state.log.slice(-60);
  return gold;
}

/**
 * Use essences on a party member, from the stash or (on the road) what the party carries: they gain each one's XP (itemXp,
 * and any levels it brings), and the essences are used up. Returns what it gave, or an error message.
 */
export function useEssences(state: GameState, memberId: string, itemIds: string[]): { xp: number; levels: number } | string {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  const ids = new Set(itemIds);
  const used = itemsFor(state, c).filter((i): i is LootItem => ids.has(i.id) && i.kind === 'crystal');
  if (!used.length) return 'No essence to use.';
  const xp = traitXp(c, gainFor(state, used.reduce((t, i) => t + itemXp(i), 0)));
  const levels = grantXp(c, xp);
  useItems(state, c, used);
  state.log.push({ day: state.day, text: `${c.name} absorbed ${used.length > 1 ? `${used.length} essences` : `a${/^[AEIOU]/.test(used[0].name) ? 'n' : ''} ${used[0].name}`}: +${xp} XP${levels ? `, now level ${c.level}` : ''}.` });
  state.log = state.log.slice(-60);
  return { xp, levels };
}

/** Contract members own the gear they brought: taken off, it goes into their own pack (ownGear), not the stash. */
export const keepsOwnGear = (c: Character) => c.contract?.type === 'contract';

/** A member's own piece of a kind: what they wear if it isn't from the stash, or else the one in their pack. */
export function personalGear(c: Character, kind: GearKind): Gear | null {
  const worn = c[slotOf(kind)];
  if (worn && !worn.issued) return worn;
  return c.ownGear?.[kind] ?? null;
}

/** Take the piece in a slot off: the member's own (a contract member's) into their pack, anything else into the stash (or the cargo, on the road). */
function takeOff(state: GameState, c: Character, kind: GearKind): void {
  const g = c[slotOf(kind)];
  if (!g) return;
  if (!g.issued && keepsOwnGear(c) && !c.ownGear?.[kind]) c.ownGear = { ...c.ownGear, [kind]: { type: g.type, quality: g.quality } };
  else gainItems(state, [makeItem(kind, g)], isAway(state, c));
  c[slotOf(kind)] = null;
}

/** Equip an item (see itemsFor) on a party member; what they had in that slot goes back in its place (or into their own pack). Returns an error or null. */
export function equipItem(state: GameState, memberId: string, itemId: string): string | null {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  const item = itemsFor(state, c).find((i) => i.id === itemId);
  if (!item) return isAway(state, c) ? 'The party no longer carries that item.' : 'That item is no longer in the stash.';
  if (!isGearItem(item)) return `${item.name} can't be equipped.`;
  useItems(state, c, [item]);
  takeOff(state, c, item.kind);
  c[slotOf(item.kind)] = { type: item.type, quality: item.quality, issued: true };
  return null;
}

/** A contract member puts their own piece back on (from their pack); a stash piece in that slot goes back to the stash. */
export function equipOwn(state: GameState, memberId: string, kind: GearKind): string | null {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  const own = c.ownGear?.[kind];
  if (!own) return `${c.name} has no ${kind} of their own in their pack.`;
  takeOff(state, c, kind);
  c[slotOf(kind)] = { type: own.type, quality: own.quality };
  dropOwn(c, kind);
  return null;
}

function dropOwn(c: Character, kind: GearKind): void {
  if (!c.ownGear) return;
  delete c.ownGear[kind];
  if (!c.ownGear.weapon && !c.ownGear.armor) delete c.ownGear;
}

/** Take a member's weapon or armor off: into the stash (the cargo, on the road), or (a contract member's own) into their pack. Returns an error or null. */
export function unequip(state: GameState, memberId: string, kind: GearKind): string | null {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  if (!c[slotOf(kind)]) return `${c.name} has no ${kind} to take off.`;
  takeOff(state, c, kind);
  return null;
}

/**
 * A member is leaving the party: gear handed out from the stash goes back to it, and they put their own gear (ownGear)
 * back on. `all`: everything they carry goes to the stash, own gear too (slaves sold or seized, members who died).
 * Out on the road, the party carries it home instead. Returns the items returned.
 */
export function returnGear(state: GameState, c: Character, all = false): GearItem[] {
  const out: GearItem[] = [];
  for (const kind of GEAR_KINDS) {
    const g = c[slotOf(kind)];
    const own = c.ownGear?.[kind];
    if (g && (all || g.issued)) {
      out.push(makeItem(kind, g));
      c[slotOf(kind)] = null;
    }
    if (own) {
      if (all) out.push(makeItem(kind, own));
      else if (!c[slotOf(kind)]) c[slotOf(kind)] = { type: own.type, quality: own.quality };
      else continue;
      dropOwn(c, kind);
    }
  }
  gainItems(state, out, isAway(state, c));
  return out;
}

/** A stat the gear changes: its amount now and with the item equipped. */
export interface StatChange {
  key: StatKey;
  before: number;
  after: number;
}

/** What equipping `item` would do to the member's stats (only the stats that change). */
export function statChanges(c: Character, item: Pick<GearItem, 'kind' | 'type' | 'quality'>): StatChange[] {
  const before = deriveStats(c);
  const after = deriveStats({ ...c, [slotOf(item.kind)]: { type: item.type, quality: item.quality } });
  return STAT_KEYS.filter((k) => before[k] !== after[k]).map((key) => ({ key, before: before[key], after: after[key] }));
}
