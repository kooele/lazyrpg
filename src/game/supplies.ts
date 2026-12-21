// Supplies and the travel pack: what the party carries on the road (guild.json travel). Bought at the city gate before
// setting out and at the settlements' markets on the regional map; each night camped, every member travelling eats one.
// Pure logic (no Phaser).
import { MAX_PARTY_SIZE } from '../data/content';
import { GUILD } from '../data/guild';
import { CITY_NODE, REGION_NODES, regionNode, tripDays } from '../data/region';
import { TRAITS } from '../data/traits';
import type { Character, GameState, TravelPack } from '../data/types';
import { asKnown, revealAll, traitMult, traitValueOf, traitsWith } from './traits';

/** The party's travel pack (empty if it has none yet). */
export const packOf = (state: GameState): TravelPack => state.pack ?? { supplies: 0 };

/** The bulk the pack's contents take up. */
export const packBulk = (state: GameState) => packOf(state).supplies * GUILD.travel.supplyBulk;

/** The most a Strong Back can make the pack hold (for checking a save). */
export const MAX_PACK_MULT = Math.max(1, ...Object.values(TRAITS).map((t) => t.packBulk ?? 1));

/** The most supplies a pack could ever hold: a full lineup of Strong Backs (for checking a save). */
export const maxPackSupplies = () => Math.floor((MAX_PARTY_SIZE * GUILD.travel.packBulkPerMember * MAX_PACK_MULT) / GUILD.travel.supplyBulk);

/** Who carries the pack: those on the road, or (in the city) the lineup. */
function packCarriers(state: GameState): Character[] {
  const ids = state.travel ? state.travel.members : state.lineup;
  return state.party.filter((c) => ids.includes(c.id));
}

/**
 * The bulk the travel pack holds: travel.packBulkPerMember for each member carrying it, twice that for a Strong Back
 * (only once the party knows about the trait: it shows the first time they set out). Members leaving on the road
 * don't make the pack drop what it holds; it just takes no more.
 */
export function packCapacity(state: GameState): number {
  return Math.round(packCarriers(state).reduce((n, c) => n + GUILD.travel.packBulkPerMember * traitMult(asKnown(c), 'packBulk'), 0));
}

/** How many more supplies fit in the pack. */
export const suppliesRoom = (state: GameState) => Math.max(0, Math.floor((packCapacity(state) - packBulk(state)) / GUILD.travel.supplyBulk));

/** The supplies a member eats a night camped: one (a Glutton two). */
export const supplyNeed = (c: Character) => Math.max(1, Math.round(traitMult(c, 'foodCost')));

/**
 * The supplies `members` eat a night camped, as far as the party knows their traits: a supply each (two for a
 * Glutton), less what Foragers find.
 */
export function nightlySupplies(members: Character[]): number {
  const known = members.map(asKnown);
  const found = known.reduce((n, c) => n + (traitValueOf(c, 'forage')?.value ?? 0), 0);
  return Math.max(0, known.reduce((n, c) => n + supplyNeed(c), 0) - found);
}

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
  if (room <= 0) return `The pack is full (${packCapacity(state)} bulk).`;
  const price = GUILD.travel.supplyPrice;
  const want = Math.min(n, room, Math.floor(state.gold / price));
  if (want <= 0) return `Not enough gold (${price} gold each).`;
  state.gold -= want * price;
  state.pack = { ...packOf(state), supplies: packOf(state).supplies + want };
  return null;
}

/**
 * Nights the accepted quest's round trip takes at the usual pace (its days less one), the supplies the lineup eats a
 * night (nightlySupplies) and on the whole trip: what to buy before setting out.
 */
export function tripSupplies(state: GameState, members: Character[]): { nights: number; perNight: number; needed: number } {
  const q = state.quest;
  const nights = q ? Math.max(0, tripDays(q.place) - 1) : 0;
  const perNight = nightlySupplies(members);
  return { nights, perNight, needed: nights * perNight };
}

/**
 * A night camped: each traveller eats a supply (a Glutton two) while there are any; what Foragers find feeds the first
 * of them instead. One who can't get all they need goes hungry (eating what's left). Returns who ate, who went hungry
 * (in the travellers' order) and the supplies foraging saved.
 */
export function eatSupplies(state: GameState, travellers: Character[]): { fed: Character[]; hungry: Character[]; foraged: number } {
  let left = packOf(state).supplies;
  const foragers = travellers.filter((c) => traitValueOf(c, 'forage'));
  let found = foragers.reduce((n, c) => n + traitValueOf(c, 'forage')!.value, 0);
  let foraged = 0;
  const fed: Character[] = [];
  const hungry: Character[] = [];
  for (const c of travellers) {
    let need = supplyNeed(c);
    // A Glutton's appetite shows the first night camped.
    if (need > 1) revealAll(c, traitsWith(c, 'foodCost'));
    const wild = Math.min(found, need);
    found -= wild;
    foraged += wild;
    need -= wild;
    if (need <= left) {
      left -= need;
      fed.push(c);
    } else {
      left = 0;
      hungry.push(c);
    }
  }
  if (foraged) for (const c of foragers) revealAll(c, traitsWith(c, 'forage'));
  if (state.pack || left !== packOf(state).supplies) state.pack = { ...packOf(state), supplies: left };
  return { fed, hungry, foraged };
}
