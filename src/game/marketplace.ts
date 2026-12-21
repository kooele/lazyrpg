// The Marketplace (Outer City): the party's stall. Items put up for sale (moved out of the stash) are sold, top of the
// list first, by members on Marketplace duty: each sells up to schedule.marketplaceItemsPerDay a day, at full value.
import { incomeFor } from './campaign';
import { GUILD } from '../data/guild';
import { isGearItem, type Character, type GameState, type Item } from '../data/types';
import { itemName, itemValue } from './inventory';
import { revealAll, traitMult, traitsWith, traitValueOf } from './traits';

/** Can this item go up for sale? Everything but trophies (those are turned in at the city gate). */
/** Gear and materials sell; trophies go to the city gate and crystals are used. */
export const canSell = (item: Item) => item.kind !== 'trophy' && item.kind !== 'crystal';

/** Put the sale list in order of value: the most valuable items first (ties by name, so identical items stay together). */
export function sortSaleList(state: GameState): void {
  state.marketplace.sort((a, b) => itemValue(b) - itemValue(a) || itemName(a).localeCompare(itemName(b)) || a.kind.localeCompare(b.kind));
}

/** Put stash items up for sale; the sale list is then sorted by value (see sortSaleList). Returns an error or null. */
export function listItems(state: GameState, ids: string[]): string | null {
  const items = ids.map((id) => state.inventory.find((i) => i.id === id));
  if (items.some((i) => !i)) return 'That item is no longer in the stash.';
  if (items.some((i) => i!.kind === 'trophy')) return 'Trophies are turned in at the city gate, not sold.';
  if (items.some((i) => i!.kind === 'crystal')) return 'Crystals are used on members (Equipment), not sold.';
  state.inventory = state.inventory.filter((i) => !ids.includes(i.id));
  state.marketplace.push(...(items as Item[]));
  sortSaleList(state);
  return null;
}

/** Groups of stash items the Marketplace can list in one go: all materials, all Crude gear, or everything that can be sold. */
export type ListAllGroup = 'material' | 'crude' | 'all';
export function listAllIds(state: GameState, group: ListAllGroup): string[] {
  return state.inventory
    .filter((i) => canSell(i) && (group === 'all' || (group === 'material' ? i.kind === 'material' : isGearItem(i) && i.quality === 'crude')))
    .map((i) => i.id);
}

/** Take items off sale, back to the stash. */
export function unlistItems(state: GameState, ids: string[]): void {
  const back = state.marketplace.filter((i) => ids.includes(i.id));
  state.marketplace = state.marketplace.filter((i) => !ids.includes(i.id));
  state.inventory.push(...back);
}

/** The sale list as groups of identical items next to each other ("Wolf Pelt ×3"), top first. */
export function saleGroups(state: GameState): { item: Item; ids: string[] }[] {
  const out: { item: Item; ids: string[] }[] = [];
  const key = (i: Item) => `${i.kind}|${itemName(i)}|${itemValue(i)}`;
  for (const i of state.marketplace) {
    const last = out[out.length - 1];
    if (last && key(last.item) === key(i)) last.ids.push(i.id);
    else out.push({ item: i, ids: [i.id] });
  }
  return out;
}

/** Move a group up (-1) or down (+1) past its neighbouring group; to the top ('top') or the bottom ('bottom'). */
export function moveGroup(state: GameState, index: number, to: -1 | 1 | 'top' | 'bottom'): void {
  const groups = saleGroups(state);
  const g = groups[index];
  if (!g) return;
  groups.splice(index, 1);
  const at = to === 'top' ? 0 : to === 'bottom' ? groups.length : Math.max(0, Math.min(groups.length, index + to));
  groups.splice(at, 0, g);
  const byId = new Map(state.marketplace.map((i) => [i.id, i]));
  state.marketplace = groups.flatMap((x) => x.ids.map((id) => byId.get(id)!));
}

/** Members minding the stall today (Marketplace on their schedule, not away on a quest). */
export const sellersOf = (members: Character[], activity: (c: Character) => string) => members.filter((c) => activity(c) === 'marketplace');

/** Items a member on Marketplace duty sells a day: schedule.marketplaceItemsPerDay, or a Haggler's 3. */
export const itemsPerDay = (c: Pick<Character, 'traits'>) => traitValueOf(c, 'marketItems')?.value ?? GUILD.schedule.marketplaceItemsPerDay;

/** Items the stall sells a day with these sellers (see itemsPerDay). */
export const salesPerDay = (sellers: Pick<Character, 'traits'>[]) => sellers.reduce((n, c) => n + itemsPerDay(c), 0);

/**
 * What the sellers sell today: each in turn takes their share (itemsPerDay) from the top of the sale list, at the
 * items' value (a Haggler gets 10% more). `value` is before the campaign's Strategy Layer cut.
 */
export function stallSales(state: GameState, sellers: Character[]): { seller: Character; items: Item[]; value: number }[] {
  let at = 0;
  return sellers.map((c) => {
    const items = state.marketplace.slice(at, at + itemsPerDay(c));
    at += items.length;
    return { seller: c, items, value: Math.round(items.reduce((s, i) => s + itemValue(i), 0) * traitMult(c, 'marketPrice')) };
  });
}

/** A day at the stall: each seller sells their share (itemsPerDay) from the top of the list. Returns a message, or null. */
export function marketplaceDay(state: GameState, sellers: Character[]): string | null {
  if (!sellers.length) return null;
  const sales = stallSales(state, sellers);
  const sold = sales.flatMap((x) => x.items);
  if (!sold.length) return `Nothing on sale at the Marketplace: ${sellers.map((c) => c.name).join(', ')} minded an empty stall.`;
  // A Haggler who sold anything has shown what they're worth at the stall.
  for (const x of sales) if (x.items.length) revealAll(x.seller, traitsWith(x.seller, 'marketPrice'));
  state.marketplace.splice(0, sold.length);
  const gold = incomeFor(state, sales.reduce((s, x) => s + x.value, 0));
  state.gold += gold;
  const names = new Map<string, number>();
  for (const i of sold) names.set(itemName(i), (names.get(itemName(i)) ?? 0) + 1);
  return `Sold at the Marketplace for ${gold} gold: ${[...names].map(([name, k]) => `${name}${k > 1 ? ` ×${k}` : ''}`).join(', ')}.${state.marketplace.length ? '' : ' The stall is empty now.'}`;
}
