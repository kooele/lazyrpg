// The party's stash: loot, and gear nobody is wearing. Every piece of gear is made to fit one person, and only they can
// wear it (GearItem.for): gear from battles and chests fits nobody, so it's for selling. Those out on the road use what the
// party carries there (its cargo) instead of the stash.
import { gainFor, incomeFor } from './campaign';
import { GEAR_DEFS, QUALITIES } from '../data/content';
import { LOOT } from '../data/enemies';
import {
  GEAR_KINDS, ITEM_KINDS, STAT_KEYS, isGearItem,
  type Character, type GameState, type Gear, type GearItem, type GearKind, type Item, type LootItem, type StatKey,
} from '../data/types';
import { deriveStats, grantXp, newId, wear } from './character';
import { bothHands, gearName, offhandBlock, resaleValue } from './gear';
import { traitXp } from './traits';

/** A new stash item: a piece of gear, made to fit `owner` (a character id; without one, nobody in the party). */
export function makeItem(kind: GearKind, g: Gear, owner?: string): GearItem {
  return { id: newId('i'), kind, type: g.type, quality: g.quality, ...(owner ? { for: owner } : {}) };
}

/** The party member a piece of gear was made for: only they can wear it (undefined: it fits nobody in the party). */
export const madeFor = (state: GameState, item: Item): Character | undefined => (isGearItem(item) && item.for ? state.party.find((c) => c.id === item.for) : undefined);

/** A new loot item: a material, trophy, essence or valuable. */
export function makeLoot(kind: LootItem['kind'], name: string, value: number, source: string): LootItem {
  return { id: newId('i'), kind, name, value: Math.max(0, Math.round(value)), source };
}

/** "Fine Bow", "Wolf Pelt". */
export const itemName = (item: Item) => (isGearItem(item) ? gearName(item, item.kind) : item.name);

/** What the item sells for, in gold: loot as it dropped, gear at smithy.resale of what the Smithy asks for one (it doesn't fit the buyer). */
export const itemValue = (item: Item | Pick<GearItem, 'kind' | 'type' | 'quality'>) => ('value' in item ? item.value : resaleValue(item.kind, item));

/** The XP an item gives when used on a member: an essence's, loot.essenceXp for each gold it's worth (0 = it can't be used). */
export const itemXp = (item: Item) => (item.kind === 'essence' ? Math.round(item.value * LOOT.essenceXp) : 0);

/** Put a piece of equipment in the stash (made to fit `owner`: see makeItem). */
export function addItem(state: GameState, kind: GearKind, g: Gear, owner?: string): GearItem {
  const item = makeItem(kind, g, owner);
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

/** The items a member can use (or look through): the stash in the city, or what the party carries if they're out on the road with it. */
export const itemsFor = (state: GameState, c: Pick<Character, 'id'>): Item[] => (isAway(state, c) ? state.pack?.loot ?? [] : state.inventory);

/** Take items out of where the member's come from (see itemsFor). */
function useItems(state: GameState, c: Character, used: Item[]): void {
  const left = itemsFor(state, c).filter((i) => !used.includes(i));
  if (!isAway(state, c)) state.inventory = left;
  else state.pack = { supplies: state.pack?.supplies ?? 0, ...(left.length ? { loot: left } : {}) };
}

const QUALITY_ORDER = Object.keys(QUALITIES);
const TYPE_ORDER = Object.fromEntries(GEAR_KINDS.map((k) => [k, Object.keys(GEAR_DEFS[k])])) as Record<GearKind, string[]>;

/** Items in display order: weapons, off hands, armor (in equipment.json order, best quality first), then materials, trophies, essences and valuables (most valuable first). */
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

/** Identical items (same kind, name and value, made for the same person) as one stack: the first item and how many there are. */
export function stacks(items: Item[]): { item: Item; count: number; ids: string[] }[] {
  const out = new Map<string, { item: Item; count: number; ids: string[] }>();
  for (const i of items) {
    const key = stackKey(i);
    const s = out.get(key);
    if (s) {
      s.count += 1;
      s.ids.push(i.id);
    } else out.set(key, { item: i, count: 1, ids: [i.id] });
  }
  return [...out.values()];
}

/** What makes two items the same for a stack. */
export const stackKey = (i: Item) => `${i.kind}|${itemName(i)}|${itemValue(i)}|${(isGearItem(i) && i.for) || ''}`;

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
  const used = itemsFor(state, c).filter((i): i is LootItem => ids.has(i.id) && i.kind === 'essence');
  if (!used.length) return 'No essence to use.';
  const xp = traitXp(c, gainFor(state, used.reduce((t, i) => t + itemXp(i), 0)));
  const levels = grantXp(c, xp);
  useItems(state, c, used);
  state.log.push({ day: state.day, text: `${c.name} absorbed ${used.length > 1 ? `${used.length} essences` : `a${/^[AEIOU]/.test(used[0].name) ? 'n' : ''} ${used[0].name}`}: +${xp} XP${levels ? `, now level ${c.level}` : ''}.` });
  state.log = state.log.slice(-60);
  return { xp, levels };
}

/**
 * Put on another piece made for this member, from the stash; what comes off for it (see wear) goes back there, still theirs
 * to wear. Only in the city. Returns an error or null.
 */
export function equipItem(state: GameState, memberId: string, itemId: string): string | null {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  if (isAway(state, c)) return `${c.name} is out on the road, and the stash is in the city.`;
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return 'That item is no longer in the stash.';
  if (!isGearItem(item)) return `${item.name} can't be equipped.`;
  if (item.for !== c.id) return `The ${itemName(item)} doesn't fit ${c.name}: gear only fits the person it was made for.`;
  const full = item.kind === 'offhand' ? offhandBlock(c) : null;
  if (full) return full;
  state.inventory = state.inventory.filter((i) => i !== item);
  for (const p of wear(c, item.kind, item)) addItem(state, p.kind, p.gear, c.id);
  return null;
}

/**
 * Take the gear of someone who's gone for good (a slave sold or seized, a member who died): it goes to the stash (or, out on
 * the road, the party carries it home), and fits nobody else. Returns the items.
 */
export function takeGear(state: GameState, c: Character): GearItem[] {
  const out: GearItem[] = [];
  for (const kind of GEAR_KINDS) {
    const g = c[kind];
    if (g) out.push(makeItem(kind, g));
    c[kind] = null;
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

/** What equipping `item` would do to the member's stats (only the stats that change; none for an off hand they've no hand for). */
export function statChanges(c: Character, item: Pick<GearItem, 'kind' | 'type' | 'quality'>): StatChange[] {
  const before = deriveStats(c);
  if (item.kind === 'offhand' && bothHands(c)) return [];
  const worn = { ...c };
  wear(worn, item.kind, item);
  const after = deriveStats(worn);
  return STAT_KEYS.filter((k) => before[k] !== after[k]).map((key) => ({ key, before: before[key], after: after[key] }));
}
