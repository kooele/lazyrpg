// Supplies and the travel pack: what the party carries on the road (guild.json travel). Bought at the city gate before
// setting out and at the settlements' markets on the regional map; each night camped, every member travelling eats one.
// Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import { CITY_NODE, REGION_NODES, regionNode, tripDays } from '../data/region';
import type { Character, GameState, TravelPack } from '../data/types';

/** The party's travel pack (empty if it has none yet). */
export const packOf = (state: GameState): TravelPack => state.pack ?? { supplies: 0 };

/** The bulk the pack's contents take up. */
export const packBulk = (state: GameState) => packOf(state).supplies * GUILD.travel.supplyBulk;

/** How many more supplies fit in the pack. */
export const suppliesRoom = (state: GameState) => Math.max(0, Math.floor((GUILD.travel.packBulk - packBulk(state)) / GUILD.travel.supplyBulk));

/** A settlement on the regional map with an inn and a market (a town, or Crossroad's fortress). */
export const isSettlement = (id: string) => ['town', 'fort'].includes(regionNode(id).kind);

/** The settlements on the map. */
export const SETTLEMENTS = REGION_NODES.filter((n) => n.kind === 'town' || n.kind === 'fort').map((n) => n.id);

/** Why the party can't buy supplies here and now (null if it can): in the city, or at a settlement on the map. */
export function marketBlock(state: GameState): string | null {
  const t = state.travel;
  if (t && (t.to !== undefined || (t.at !== CITY_NODE && !isSettlement(t.at)))) return 'Supplies are sold in the city and at the settlements on the map.';
  return null;
}

/** Buy `n` supplies (as many as fit and the party can pay for, if fewer). Returns an error, or null. */
export function buySupplies(state: GameState, n: number): string | null {
  const block = marketBlock(state);
  if (block) return block;
  const room = suppliesRoom(state);
  if (room <= 0) return `The pack is full (${GUILD.travel.packBulk} bulk).`;
  const price = GUILD.travel.supplyPrice;
  const want = Math.min(n, room, Math.floor(state.gold / price));
  if (want <= 0) return `Not enough gold (${price} gold each).`;
  state.gold -= want * price;
  state.pack = { ...packOf(state), supplies: packOf(state).supplies + want };
  return null;
}

/**
 * Nights the accepted quest's round trip takes at the usual pace (its days less one), and the supplies the lineup
 * eats on it: what to buy before setting out.
 */
export function tripSupplies(state: GameState, members: Pick<Character, 'id'>[]): { nights: number; needed: number } {
  const q = state.quest;
  const nights = q ? Math.max(0, tripDays(q.place) - 1) : 0;
  return { nights, needed: nights * members.length };
}

/**
 * A night camped: each traveller eats one supply while there are any. Returns who ate and who went hungry (in the
 * travellers' order).
 */
export function eatSupplies(state: GameState, travellers: Character[]): { fed: Character[]; hungry: Character[] } {
  let left = packOf(state).supplies;
  const fed: Character[] = [];
  const hungry: Character[] = [];
  for (const c of travellers) {
    if (left > 0) {
      left--;
      fed.push(c);
    } else hungry.push(c);
  }
  if (state.pack || left !== packOf(state).supplies) state.pack = { ...packOf(state), supplies: left };
  return { fed, hungry };
}
