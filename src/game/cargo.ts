// Cargo: what the party can carry on the road (guild.json travel.cargo). Supplies, trophies, materials and prisoners all
// take room in it; what doesn't fit after a battle is left behind. Trophies and materials go to the stash once the party
// is back in the city. Pure logic (no Phaser).
import { MAX_PARTY_SIZE } from '../data/content';
import { GUILD } from '../data/guild';
import { TRAITS } from '../data/traits';
import type { Character, GameState, Item, LootItem, TravelPack } from '../data/types';
import { itemName, stacks } from './inventory';
import { asKnown, traitMult } from './traits';
import { carriageAtHand, carriageBonus } from './workshop';

/** What the party carries (nothing if it hasn't packed yet). */
export const packOf = (state: GameState): TravelPack => state.pack ?? { supplies: 0 };

/** The trophies and materials the party is carrying home. */
export const carriedLoot = (state: GameState): LootItem[] => packOf(state).loot ?? [];

/** The cargo a stash item takes on the road: trophies and materials; crystals and gear take none. */
export const itemCargo = (i: Pick<Item, 'kind'>): number => (i.kind === 'trophy' || i.kind === 'material' ? GUILD.travel.cargo[i.kind] : 0);

/** Who carries the cargo: those on the road, or (in the city) the lineup. */
function carriers(state: GameState): Character[] {
  const ids = state.travel ? state.travel.members : state.lineup;
  return state.party.filter((c) => ids.includes(c.id));
}

/**
 * The cargo the party can carry: travel.cargo.perMember for each member going, twice that for a Strong Back (only once
 * the party knows about the trait: it shows the first time they set out), and the carriage's.
 */
export function cargoCapacity(state: GameState): number {
  const members = carriers(state).reduce((n, c) => n + GUILD.travel.cargo.perMember * traitMult(asKnown(c), 'cargo'), 0);
  return Math.round(members) + carriageBonus(carriageAtHand(state)).cargo;
}

/** The most supplies a party could ever carry: a full lineup of Strong Backs and the best carriage (for checking a save). */
export function maxSupplies(): number {
  const C = GUILD.travel.cargo;
  const strongest = Math.max(1, ...Object.values(TRAITS).map((t) => t.cargo ?? 1));
  const carriage = carriageBonus({ speed: 0, cargo: GUILD.workshop.cargo.length }).cargo;
  return Math.floor((MAX_PARTY_SIZE * C.perMember * strongest + carriage) / C.supply);
}

/** What the party carries, or could: how many supplies, which trophies and materials, and which prisoners (character ids). */
export interface Load {
  supplies: number;
  loot: LootItem[];
  prisoners: string[];
}

/** Everything the party has with it. Prisoners count on the road only (in the city they're at the gate). */
export const currentLoad = (state: GameState): Load => ({
  supplies: packOf(state).supplies,
  loot: carriedLoot(state),
  prisoners: state.travel ? state.prisoners.map((p) => p.character.id) : [],
});

/** The cargo a load takes. */
export function loadCargo(load: Load): number {
  const C = GUILD.travel.cargo;
  return load.supplies * C.supply + load.loot.reduce((n, i) => n + itemCargo(i), 0) + load.prisoners.length * C.prisoner;
}

/** The cargo taken by what the party has with it. */
export const cargoUsed = (state: GameState) => loadCargo(currentLoad(state));

/** How much more than it can carry the party has with it on the road (0 = it all fits): it can't travel on until that's left behind. */
export const cargoOver = (state: GameState) => (state.travel ? Math.max(0, cargoUsed(state) - cargoCapacity(state)) : 0);

/**
 * The load worth keeping when it doesn't all fit: the supplies the party will eat (`needed`), then trophies, materials
 * and prisoners, the most gold for the cargo first, then any other supplies.
 */
export function suggestLoad(state: GameState, needed: number): Load {
  const C = GUILD.travel.cargo;
  const all = currentLoad(state);
  let room = cargoCapacity(state);
  const out: Load = { supplies: 0, loot: [], prisoners: [] };
  const takeSupplies = (n: number) => {
    const take = Math.min(n, all.supplies - out.supplies, Math.floor(room / C.supply));
    out.supplies += take;
    room -= take * C.supply;
  };
  takeSupplies(needed);
  const spoils = [
    ...all.loot.map((item) => ({ worth: item.value / itemCargo(item), cargo: itemCargo(item), take: () => out.loot.push(item) })),
    ...state.prisoners.map((p) => ({ worth: p.price / C.prisoner, cargo: C.prisoner, take: () => out.prisoners.push(p.character.id) })),
  ].sort((a, b) => b.worth - a.worth);
  for (const s of spoils) {
    if (s.cargo > room) continue;
    s.take();
    room -= s.cargo;
  }
  takeSupplies(all.supplies);
  return out;
}

/** Carry on with `load` and leave the rest behind (noted in the log, and on the quest's report). Returns an error or null. */
export function keepLoad(state: GameState, load: Load): string | null {
  if (loadCargo(load) > cargoCapacity(state)) return `That's more than the party can carry (${loadCargo(load)}/${cargoCapacity(state)} cargo).`;
  const had = currentLoad(state);
  const supplies = Math.max(0, Math.min(had.supplies, load.supplies));
  const loot = had.loot.filter((i) => load.loot.some((x) => x.id === i.id));
  const freed = state.prisoners.filter((p) => !load.prisoners.includes(p.character.id));
  const left = [
    ...(supplies < had.supplies ? [`${had.supplies - supplies} suppl${had.supplies - supplies === 1 ? 'y' : 'ies'}`] : []),
    ...stacks(had.loot.filter((i) => !loot.includes(i))).map((s) => `${itemName(s.item)}${s.count > 1 ? ` ×${s.count}` : ''}`),
    ...freed.map((p) => `${p.character.name} (set free)`),
  ];
  if (!left.length) return null;
  state.pack = { supplies, ...(loot.length ? { loot } : {}) };
  state.prisoners = state.prisoners.filter((p) => !freed.includes(p));
  const line = `Left behind on the road: ${left.join(', ')}.`;
  state.log.push({ day: state.day, text: line });
  state.log = state.log.slice(-60);
  state.questReport?.lines.push(line);
  return null;
}

/** What a battle brought: on the road trophies and materials are carried (they may not fit: see cargoOver), the rest goes to the stash. */
export function takeSpoils(state: GameState, items: Item[]): void {
  const carried = state.travel ? items.filter((i): i is LootItem => itemCargo(i) > 0) : [];
  if (carried.length) state.pack = { ...packOf(state), loot: [...carriedLoot(state), ...carried] };
  state.inventory.push(...items.filter((i) => !(carried as Item[]).includes(i)));
}

/** Back in the city: what the party carried goes to the stash (supplies stay packed). */
export function unloadCargo(state: GameState): void {
  const loot = carriedLoot(state);
  if (!loot.length) return;
  state.inventory.push(...loot);
  state.pack = { supplies: packOf(state).supplies };
}
