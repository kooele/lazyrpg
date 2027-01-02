// The Smithy (Outer City): Crude and Common gear on the spot, better gear to order. Every piece is made to fit one party
// member and is theirs (gifts.ts). Orders are paid up front and worked on a few at a time (equipment.json smithy.workers);
// each takes its quality's days of work, then waits for whoever it's for to be in the city.
import { GEAR_DEFS, QUALITIES, SMITHY, WEAPONS } from '../data/content';
import type { Character, GameState, GearKind, SmithyOrder } from '../data/types';
import { newId } from './character';
import { gear, gearName, gearPrice, gearShare, offhandBlock } from './gear';
import { handOver, handOverText, isGift, type HandOver } from './gifts';
import { addItem, isAway } from './inventory';
import { pendingUpgrade, upgradeOwn } from './wealth';

/**
 * Qualities the Smithy takes orders for, cheapest first, with their price and days of work, and the rush order for it
 * (equipment.json smithy.rush: fewer days for renown on top of the price), if it takes one. `share`: the piece's share of
 * its quality's value (see gearShare), which the renown goes by too.
 */
export function orderOptions(share = 1): { quality: string; price: number; days: number; rush?: { days: number; renown: number } }[] {
  return Object.entries(SMITHY.orderDays)
    .map(([quality, days]) => ({
      quality, price: Math.round(QUALITIES[quality].value * share), days,
      ...(SMITHY.rush[quality] ? { rush: { days: SMITHY.rush[quality].days, renown: rushRenown(quality, share) } } : {}),
    }))
    .sort((a, b) => a.price - b.price);
}

/** The renown a rush order costs for a piece of this quality and share of its value. */
const rushRenown = (quality: string, share: number) => Math.round(SMITHY.rush[quality].renown * share);

/** The renown it costs to rush an order already in the queue. */
export const rushCost = (o: Pick<SmithyOrder, 'kind' | 'type' | 'quality'>) => (SMITHY.rush[o.quality] ? rushRenown(o.quality, gearShare(o.kind, o.type)) : 0);

/** Qualities the Smithy sells on the spot (smithy.buyQualities), cheapest first, with their price (for a piece with this share of its quality's value). */
export function buyOptions(share = 1): { quality: string; price: number }[] {
  return SMITHY.buyQualities.map((quality) => ({ quality, price: Math.round(QUALITIES[quality].value * share) })).sort((a, b) => a.price - b.price);
}

/** The best quality sold on the spot (for showing a piece's stats in the catalog). */
export const bestBuyQuality = () => buyOptions().at(-1)!.quality;

const known = (kind: GearKind, type: string) => {
  const def = GEAR_DEFS[kind][type];
  return !!def && !def.builtIn;
};

/** Kinds of gear in a sentence. */
const KIND_WORDS: Record<GearKind, { name: string; one: string }> = {
  weapon: { name: 'weapon', one: 'a weapon' }, offhand: { name: 'off hand', one: 'an off hand' }, armor: { name: 'armor', one: 'armor' },
};

/**
 * Why the Smithy can't make a piece for `c` now (null if it can). On the spot (not `order`) it has to be fitted to them
 * there; one order of a kind at a time each (the main character can have several made: they keep them all). An off hand
 * needs a free hand beside the weapon they have (an order: beside the one on order for them, if any), and a member whose off
 * hand is on order can't be given a weapon that takes both hands.
 */
export function fitBlock(state: GameState, c: Character, kind: GearKind, type: string, order: boolean): string | null {
  if (!state.party.includes(c)) return `${c.name} isn't in the party.`;
  const coming = order ? state.smithyOrders.filter((o) => o.for === c.id && o.kind === 'weapon').at(-1) : undefined;
  const full = kind === 'offhand' ? offhandBlock({ weapon: coming ?? c.weapon }) : null;
  if (full) return full;
  if (isGift(c) && kind === 'weapon' && WEAPONS[type]?.hands === 2 && state.smithyOrders.some((o) => (o.for ?? o.owner) === c.id && o.kind === 'offhand')) {
    return `The ${WEAPONS[type].name} takes both hands, and ${c.name} has an off hand on order.`;
  }
  if (pendingUpgrade(state, c)?.kind === kind) return `${c.name} is having their own ${KIND_WORDS[kind].name} made here with their own money: wait until it's done.`;
  if (!order && isAway(state, c)) return `${c.name} is out on the road: gear bought on the spot is fitted here. Orders can be made for them.`;
  if (order && isGift(c) && state.smithyOrders.some((o) => o.for === c.id && o.kind === kind)) return `${c.name} already has ${KIND_WORDS[kind].one} on order.`;
  return null;
}

/**
 * Buy `memberId` a piece on the spot at one of the Smithy's buy qualities (Crude, Common), made to fit them: they wear it at
 * once (see handOver). Returns what that did, or an error.
 */
export function buyGear(state: GameState, memberId: string, kind: GearKind, type: string, quality: string): HandOver | string {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  if (!known(kind, type)) return 'The Smithy doesn\'t make that.';
  if (!SMITHY.buyQualities.includes(quality)) return `The Smithy doesn't sell ${QUALITIES[quality]?.name ?? quality} gear on the spot.`;
  const block = fitBlock(state, c, kind, type, false);
  if (block) return block;
  const price = gearPrice(kind, type, quality);
  if (state.gold < price) return `Not enough gold (${price} needed).`;
  state.gold -= price;
  const r = handOver(state, c, kind, gear(type, quality));
  state.log.push({ day: state.day, text: `Bought ${isGift(c) ? c.name : 'yourself'} a ${r.given} at the Smithy for ${price} gold. ${handOverText(c, r)}`.trim() });
  state.log = state.log.slice(-60);
  return r;
}

/**
 * Order `memberId` a piece at a better quality (gold paid now), made to fit them. A rush order (`rush`) also costs the
 * quality's rush renown, takes its rush days of work and goes ahead of every order but earlier rush orders. Returns an error
 * or null.
 */
export function orderGear(state: GameState, memberId: string, kind: GearKind, type: string, quality: string, rush = false): string | null {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  if (!known(kind, type)) return 'The Smithy doesn\'t make that.';
  const opt = orderOptions(gearShare(kind, type)).find((o) => o.quality === quality);
  if (!opt) return `The Smithy doesn't take orders for ${QUALITIES[quality]?.name ?? quality} gear.`;
  if (rush && !opt.rush) return `The Smithy doesn't rush ${QUALITIES[quality].name} gear.`;
  const block = fitBlock(state, c, kind, type, true);
  if (block) return block;
  if (state.gold < opt.price) return `Not enough gold (${opt.price} needed).`;
  if (rush && state.renown < opt.rush!.renown) return `Not enough renown (${opt.rush!.renown} needed).`;
  state.gold -= opt.price;
  const order: SmithyOrder = { id: newId('o'), kind, type, quality, worked: 0, paid: opt.price, day: state.day, for: c.id };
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
  if (isReady(o)) return 'That order is finished.';
  const r = SMITHY.rush[o.quality];
  if (!r) return `The Smithy doesn't rush ${QUALITIES[o.quality]?.name ?? o.quality} gear.`;
  if (state.renown < rushCost(o)) return `Not enough renown (${rushCost(o)} needed).`;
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
  const renown = rushCost(o);
  state.renown -= renown;
  o.rush = renown;
  state.smithyOrders = state.smithyOrders.filter((x) => x !== o);
  state.smithyOrders.splice(rushOrders(state), 0, o);
  return null;
}

/** Days of work an order needs in all: its quality's orderDays, or its rush days for a rush order. */
export const orderDays = (o: Pick<SmithyOrder, 'quality' | 'rush'>) =>
  (o.rush && SMITHY.rush[o.quality] ? SMITHY.rush[o.quality].days : SMITHY.orderDays[o.quality]) ?? 1;

/** Is this order finished? It then waits for whoever it's for to be back in the city, and takes up no worker. */
export const isReady = (o: SmithyOrder) => o.worked >= orderDays(o);

/** The orders still to be finished, in queue order: the first `workers` are being worked on. */
export const openOrders = (state: GameState) => state.smithyOrders.filter((o) => !isReady(o));

/** Is the Smithy working on this order (it's among the first `workers` of those not finished)? */
export const inProgress = (state: GameState, o: SmithyOrder) => openOrders(state).slice(0, SMITHY.workers).includes(o);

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
 * and each one that's done frees a place for the next (0: it's finished).
 */
export function orderEtas(state: GameState): Record<string, number> {
  const left = openOrders(state).map((o) => ({ id: o.id, days: orderDays(o) - o.worked }));
  const out: Record<string, number> = Object.fromEntries(state.smithyOrders.filter(isReady).map((o) => [o.id, 0]));
  for (let day = 1; left.length && day < 10000; day++) {
    for (const o of left.slice(0, SMITHY.workers)) o.days -= 1;
    for (const o of left.filter((x) => x.days <= 0)) {
      out[o.id] = day;
      left.splice(left.indexOf(o), 1);
    }
  }
  return out;
}

/** The name of whoever an order is for (the party's, or a member's own), in the party or back in the guild hall. */
export function orderFor(state: GameState, o: SmithyOrder): string {
  const id = o.owner ?? o.for;
  return state.party.find((m) => m.id === id)?.name ?? state.guild.pool.find((a) => a.character.id === id)?.character.name ?? 'Someone Gone';
}

/**
 * Hand over the finished orders whose owner is in the city: they wear them (see handOver). One for someone out on the road
 * waits here, and so does an off hand until they have a hand for it (the main character's goes to the stash); what the party ordered for someone who has since left goes to the stash, to sell. Returns messages.
 */
export function collectGear(state: GameState): string[] {
  const out: string[] = [];
  for (const o of state.smithyOrders.filter(isReady)) {
    const c = state.party.find((m) => m.id === (o.owner ?? o.for));
    if (c && isAway(state, c)) continue;
    const full = c && o.kind === 'offhand' ? offhandBlock(c) : null;
    if (c && full && isGift(c)) continue;
    state.smithyOrders = state.smithyOrders.filter((x) => x !== o);
    const name = gearName(o, o.kind);
    if (o.owner) {
      const theirs = c ?? state.guild.pool.find((a) => a.character.id === o.owner)?.character;
      if (!theirs) continue; // They've left the guild: the Smithy keeps it.
      upgradeOwn(theirs, o.kind, o.type, o.quality);
      if (c) out.push(`The Smithy finished ${c.name}'s ${name}.`);
    } else if (c && full) {
      addItem(state, o.kind, gear(o.type, o.quality), c.id);
      out.push(`The Smithy finished your ${name}. ${full} It's in the stash.`);
    } else if (c) {
      const text = handOverText(c, handOver(state, c, o.kind, gear(o.type, o.quality)));
      out.push(`The Smithy finished ${isGift(c) ? `${c.name}'s` : 'your'} ${name}.${text ? ` ${text}` : ''}`);
    } else {
      addItem(state, o.kind, gear(o.type, o.quality));
      out.push(`The Smithy finished a ${name} for someone no longer in the party. It fits nobody else: it's in the stash, to sell.`);
    }
  }
  return out;
}

/** A day of work at the Smithy (run at the start of each day), and the finished orders handed over (collectGear). Returns messages. */
export function smithyDay(state: GameState): string[] {
  for (const o of openOrders(state).slice(0, SMITHY.workers)) o.worked += 1;
  return collectGear(state);
}
