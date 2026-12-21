// Supplies for the road (guild.json travel): bought at the city gate before setting out and at the settlements' markets on
// the regional map, and carried as cargo (cargo.ts); each night camped, every member travelling eats one.
// Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import { CITY_NODE, REGION_NODES, regionNode } from '../data/region';
import type { Character, GameState } from '../data/types';
import { cargoCapacity, cargoUsed, packOf } from './cargo';
import { asKnown, revealAll, traitMult, traitValueOf, traitsWith } from './traits';

/** How many more supplies the party can carry. */
export const suppliesRoom = (state: GameState) => Math.max(0, Math.floor((cargoCapacity(state) - cargoUsed(state)) / GUILD.travel.cargo.supply));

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
  if (room <= 0) return `The party can't carry any more (${cargoUsed(state)}/${cargoCapacity(state)} cargo).`;
  const price = GUILD.travel.supplyPrice;
  const want = Math.min(n, room, Math.floor(state.gold / price));
  if (want <= 0) return `Not enough gold (${price} gold each).`;
  state.gold -= want * price;
  state.pack = { ...packOf(state), supplies: packOf(state).supplies + want };
  return null;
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
