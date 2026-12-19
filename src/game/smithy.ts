// The Smithy (Outer City): Crude and Common gear on the spot, better gear to order. Orders are paid up front and worked on a
// few at a time (equipment.json smithy.workers); each takes its quality's days of work, then goes to the stash.
import { ARMORS, QUALITIES, SMITHY, WEAPONS } from '../data/content';
import type { GameState, GearKind, SmithyOrder } from '../data/types';
import { newId } from './character';
import { gear, gearName } from './gear';
import { addItem } from './inventory';
import { upgradeOwn } from './wealth';

/**
 * Qualities the Smithy takes orders for, cheapest first, with their price and days of work, and the rush order for it
 * (equipment.json smithy.rush: fewer days for renown on top of the price), if it takes one.
 */
export function orderOptions(): { quality: string; price: number; days: number; rush?: { days: number; renown: number } }[] {
  return Object.entries(SMITHY.orderDays)
    .map(([quality, days]) => ({ quality, price: QUALITIES[quality].value, days, ...(SMITHY.rush[quality] ? { rush: SMITHY.rush[quality] } : {}) }))
    .sort((a, b) => a.price - b.price);
}

/** Qualities the Smithy sells on the spot (smithy.buyQualities), cheapest first, with their price. */
export function buyOptions(): { quality: string; price: number }[] {
  return SMITHY.buyQualities.map((quality) => ({ quality, price: QUALITIES[quality].value })).sort((a, b) => a.price - b.price);
}

/** The price of a piece bought on the spot at `quality` (its quality's value). */
export const buyPrice = (quality: string) => QUALITIES[quality]?.value ?? 0;

/** The best quality sold on the spot (for showing a piece's stats in the catalog). */
export const bestBuyQuality = () => buyOptions().at(-1)!.quality;

const known = (kind: GearKind, type: string) => {
  const def = kind === 'weapon' ? WEAPONS[type] : ARMORS[type];
  return !!def && !def.builtIn;
};

/** Buy a piece on the spot at one of the Smithy's buy qualities (Crude, Common): it goes straight to the stash. Returns an error or null. */
export function buyGear(state: GameState, kind: GearKind, type: string, quality: string): string | null {
  if (!known(kind, type)) return 'The Smithy doesn\'t make that.';
  if (!SMITHY.buyQualities.includes(quality)) return `The Smithy doesn't sell ${QUALITIES[quality]?.name ?? quality} gear on the spot.`;
  const price = buyPrice(quality);
  if (state.gold < price) return `Not enough gold (${price} needed).`;
  state.gold -= price;
  const item = addItem(state, kind, gear(type, quality));
  state.log.push({ day: state.day, text: `Bought a ${gearName(item, kind)} at the Smithy for ${price} gold.` });
  state.log = state.log.slice(-60);
  return null;
}

/**
 * Order a piece at a better quality (gold paid now). A rush order (`rush`) also costs the quality's rush renown, takes its
 * rush days of work and goes ahead of every order but earlier rush orders. Returns an error or null.
 */
export function orderGear(state: GameState, kind: GearKind, type: string, quality: string, rush = false): string | null {
  if (!known(kind, type)) return 'The Smithy doesn\'t make that.';
  const opt = orderOptions().find((o) => o.quality === quality);
  if (!opt) return `The Smithy doesn't take orders for ${QUALITIES[quality]?.name ?? quality} gear.`;
  if (rush && !opt.rush) return `The Smithy doesn't rush ${QUALITIES[quality].name} gear.`;
  if (state.gold < opt.price) return `Not enough gold (${opt.price} needed).`;
  if (rush && state.renown < opt.rush!.renown) return `Not enough renown (${opt.rush!.renown} needed).`;
  state.gold -= opt.price;
  const order: SmithyOrder = { id: newId('o'), kind, type, quality, worked: 0, paid: opt.price, day: state.day };
  if (rush) {
    state.renown -= opt.rush!.renown;
    order.rush = opt.rush!.renown;
    state.smithyOrders.splice(rushOrders(state), 0, order);
  } else state.smithyOrders.push(order);
  return null;
}

/** How many orders at the front of the queue are rush orders (a new rush order goes in after them). */
const rushOrders = (state: GameState) => {
  const i = state.smithyOrders.findIndex((o) => !o.rush);
  return i < 0 ? state.smithyOrders.length : i;
};

/** Why an order can't be rushed now (null if it can): the party's own, not yet rushed, of a quality the Smithy rushes, with the renown for it. */
export function rushBlock(state: GameState, id: string): string | null {
  const o = state.smithyOrders.find((x) => x.id === id);
  if (!o) return 'No such order.';
  if (o.owner) return 'That order was paid for by a party member with their own money.';
  if (o.rush) return 'That order is already rushed.';
  const r = SMITHY.rush[o.quality];
  if (!r) return `The Smithy doesn't rush ${QUALITIES[o.quality]?.name ?? o.quality} gear.`;
  if (state.renown < r.renown) return `Not enough renown (${r.renown} needed).`;
  return null;
}

/**
 * Rush an order already in the queue: pay its quality's rush renown; it then needs only the rush days of work in all
 * (counting what's done) and goes ahead of every order but earlier rush orders. Returns an error or null.
 */
export function rushOrder(state: GameState, id: string): string | null {
  const err = rushBlock(state, id);
  if (err) return err;
  const o = state.smithyOrders.find((x) => x.id === id)!;
  const r = SMITHY.rush[o.quality];
  state.renown -= r.renown;
  o.rush = r.renown;
  state.smithyOrders = state.smithyOrders.filter((x) => x !== o);
  state.smithyOrders.splice(rushOrders(state), 0, o);
  return null;
}

/** Days of work an order needs in all: its quality's orderDays, or its rush days for a rush order. */
export const orderDays = (o: Pick<SmithyOrder, 'quality' | 'rush'>) =>
  (o.rush && SMITHY.rush[o.quality] ? SMITHY.rush[o.quality].days : SMITHY.orderDays[o.quality]) ?? 1;

/** Is the Smithy working on this order (it's among the first `workers` in the queue)? */
export const inProgress = (state: GameState, o: SmithyOrder) => state.smithyOrders.indexOf(o) < SMITHY.workers;

/** Cancel an order the Smithy hasn't started (full refund: the gold, and a rush order's renown). Returns an error or null. */
export function cancelOrder(state: GameState, id: string): string | null {
  const o = state.smithyOrders.find((x) => x.id === id);
  if (!o) return 'No such order.';
  if (o.owner) return 'That order was paid for by a party member with their own money.';
  if (o.worked > 0) return 'The Smithy has already started on it.';
  state.smithyOrders = state.smithyOrders.filter((x) => x !== o);
  state.gold += o.paid;
  state.renown += o.rush ?? 0;
  return null;
}

/**
 * Days until each order is ready (by id), counting the queue: the first `workers` orders are worked on every day,
 * and each one that's done frees a place for the next.
 */
export function orderEtas(state: GameState): Record<string, number> {
  const left = state.smithyOrders.map((o) => ({ id: o.id, days: orderDays(o) - o.worked }));
  const out: Record<string, number> = {};
  for (let day = 1; left.length && day < 10000; day++) {
    for (const o of left.slice(0, SMITHY.workers)) o.days -= 1;
    for (const o of left.filter((x) => x.days <= 0)) {
      out[o.id] = day;
      left.splice(left.indexOf(o), 1);
    }
  }
  return out;
}

/**
 * A day of work at the Smithy (run at the start of each day): finished orders go to the stash, or a member's own
 * upgrade to them (in the party or back in the guild hall). Returns messages.
 */
export function smithyDay(state: GameState): string[] {
  const out: string[] = [];
  for (const o of state.smithyOrders.slice(0, SMITHY.workers)) o.worked += 1;
  for (const o of state.smithyOrders.filter((x) => x.worked >= orderDays(x))) {
    state.smithyOrders = state.smithyOrders.filter((x) => x !== o);
    if (o.owner) {
      const c = state.party.find((m) => m.id === o.owner) ?? state.guild.pool.find((a) => a.character.id === o.owner)?.character;
      if (!c) continue; // They've left the guild: the Smithy keeps it.
      upgradeOwn(c, o.kind, o.type, o.quality);
      if (state.party.includes(c)) out.push(`The Smithy finished ${c.name}'s ${gearName(o, o.kind)}.`);
      continue;
    }
    addItem(state, o.kind, gear(o.type, o.quality));
    out.push(`The Smithy finished your ${gearName(o, o.kind)} (now in the stash).`);
  }
  return out;
}
