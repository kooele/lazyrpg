// Gifts of gear (guild.json gift): the party gives a member a weapon or armor for keeps, from the stash or the stash
// piece they're wearing. It becomes their own piece of that kind, so it's what they save up to upgrade from then on;
// they sell the own piece it replaces, and their relationship with the party rises. Pure logic (no Phaser).
import { GIFT_QUALITIES, GUILD, type GiftQuality } from '../data/guild';
import { QUALITIES } from '../data/content';
import { isGearItem, type Character, type Gear, type GameState, type GearKind } from '../data/types';
import { shiftRelationship } from './contracts';
import { gearName } from './gear';
import { addItem, isAway, itemValue, itemsFor, personalGear, slotOf } from './inventory';
import { earn, pendingUpgrade, upgradeOf, type Upgrade } from './wealth';
import { note } from './city';

/** Gear of this quality can be given: Common or better (gift.relationship), not Crude or enemy-made. */
export const giftable = (quality: string): quality is GiftQuality => (GIFT_QUALITIES as readonly string[]).includes(quality);

/** The relationship a gift of this quality is worth, before traits (gift.relationship; 0 for gear that can't be given). */
export function giftRelationship(quality: string): number {
  return giftable(quality) ? GUILD.gift.relationship[quality] : 0;
}

/** Why the party can't give `c` a gift of a `kind` of `quality` now (null if it can). */
export function giftBlock(state: GameState, c: Character, kind: GearKind, quality: string): string | null {
  if (c.contract?.type === 'main') return 'Your own character keeps what the party has: gifts are for the others.';
  if (!giftable(quality)) return `${QUALITIES[quality]?.name ?? 'That'} gear makes no gift: give Common or better.`;
  if (!state.party.includes(c)) return `${c.name} isn't in the party.`;
  if (isAway(state, c)) return `${c.name} is out on the road: gifts wait until they're back in the city.`;
  if (c.giftDay === state.day) return `${c.name} already had a gift today.`;
  if (pendingUpgrade(state, c)?.kind === kind) return `${c.name} is waiting on a Smithy order for their own ${kind}: give it once it's done.`;
  return null;
}

/** What a gift does, for the screen and its message. */
export interface GiftResult {
  /** The piece given. */
  given: string;
  /** The relationship it raised (after traits and the 100 limit). */
  relationship: number;
  /** Their old own piece of that kind, sold, and the gold it got them. */
  sold: { name: string; gold: number } | null;
  /** The upgrade of the gift they'll save up for (null if it can't go higher). */
  next: Upgrade | null;
  /** The log line. */
  line: string;
}

/** What they'd sell for their old own piece of `kind` if given a gift of it (null if they have none). */
export function giftTrade(c: Character, kind: GearKind): { piece: Gear; gold: number } | null {
  const piece = personalGear(c, kind);
  return piece ? { piece, gold: Math.round(itemValue(piece) * GUILD.gift.sellShare) } : null;
}

/** Make `g` the member's own piece of `kind`, worn: the old own piece is sold, a stash piece they wore goes back. */
function makeTheirs(state: GameState, c: Character, kind: GearKind, g: Gear): GiftResult['sold'] {
  const slot = slotOf(kind);
  const trade = giftTrade(c, kind);
  if (trade) {
    earn(c, trade.gold);
    if (c[slot] && !c[slot]!.issued) c[slot] = null;
    else if (c.ownGear?.[kind]) {
      delete c.ownGear[kind];
      if (!c.ownGear.weapon && !c.ownGear.armor) delete c.ownGear;
    }
  }
  const worn = c[slot];
  if (worn?.issued) addItem(state, kind, { type: worn.type, quality: worn.quality });
  c[slot] = { type: g.type, quality: g.quality };
  return trade ? { name: gearName(trade.piece, kind), gold: trade.gold } : null;
}

function finish(state: GameState, c: Character, kind: GearKind, g: Gear, sold: GiftResult['sold']): GiftResult {
  c.giftDay = state.day;
  const relationship = shiftRelationship(c, giftRelationship(g.quality), true);
  const given = gearName(g, kind);
  const line = note(state, `Gave ${c.name} a ${given} for keeps: relationship +${relationship}.${sold ? ` They sold their old ${sold.name} (${sold.gold} gold).` : ''}`);
  return { given, relationship, sold, next: upgradeOf(c, kind), line };
}

/** Give `memberId` the stash item `itemId` (a weapon or armor) for keeps. Returns the result, or an error. */
export function giftItem(state: GameState, memberId: string, itemId: string): GiftResult | string {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  const item = itemsFor(state, c).find((i) => i.id === itemId);
  if (!item) return 'That item is no longer in the stash.';
  if (!isGearItem(item)) return `${item.name} isn't gear.`;
  const block = giftBlock(state, c, item.kind, item.quality);
  if (block) return block;
  state.inventory = state.inventory.filter((i) => i !== item);
  const g = { type: item.type, quality: item.quality };
  return finish(state, c, item.kind, g, makeTheirs(state, c, item.kind, g));
}

/** Give `memberId` the stash piece of `kind` they're wearing, for keeps. Returns the result, or an error. */
export function giftWorn(state: GameState, memberId: string, kind: GearKind): GiftResult | string {
  const c = state.party.find((m) => m.id === memberId);
  if (!c) return 'No such party member.';
  const worn = c[slotOf(kind)];
  if (!worn?.issued) return `${c.name} isn't wearing a ${kind} of the party's.`;
  const block = giftBlock(state, c, kind, worn.quality);
  if (block) return block;
  const g = { type: worn.type, quality: worn.quality };
  c[slotOf(kind)] = null;
  return finish(state, c, kind, g, makeTheirs(state, c, kind, g));
}
