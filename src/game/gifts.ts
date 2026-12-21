// Gear made for the party's people. The Smithy makes every piece to fit one person, and it's theirs once it's handed over:
// they put it on at once. For anyone but the main character that's a gift (guild.json gift): it raises their relationship
// with the party, they sell the piece it replaces, and it's what they save up to upgrade from then on. Pure logic (no Phaser).
import { GIFT_QUALITIES, GUILD, type GiftQuality } from '../data/guild';
import type { Character, Gear, GameState, GearKind } from '../data/types';
import { shiftRelationship } from './contracts';
import { gearName } from './gear';
import { addItem, itemValue, slotOf } from './inventory';
import { earn, hasWealth, upgradeOf, type Upgrade } from './wealth';

/** The relationship a gift of this quality is worth, before traits (gift.relationship; 0 for Crude gear). */
export function giftRelationship(quality: string): number {
  return (GIFT_QUALITIES as readonly string[]).includes(quality) ? GUILD.gift.relationship[quality as GiftQuality] : 0;
}

/** Is a piece made for `c` a gift (they keep it if they leave)? For everyone but the main character. */
export const isGift = (c: Character) => hasWealth(c);

/** What `c` would sell the piece of `kind` they have for, if given another (null if they have none, or for the main character). */
export function giftTrade(c: Character, kind: GearKind): { piece: Gear; gold: number } | null {
  const piece = c[slotOf(kind)];
  return piece && isGift(c) ? { piece, gold: Math.round(itemValue(piece) * GUILD.gift.sellShare) } : null;
}

/** What handing over a piece did, for the screen and its message. */
export interface HandOver {
  /** The piece. */
  given: string;
  /** The relationship it raised (after traits and the 100 limit). */
  relationship: number;
  /** The piece it replaced, sold, and the gold it got them. */
  sold: { name: string; gold: number } | null;
  /** The main character's piece it replaced, now in the stash (still made for them). */
  kept: string | null;
  /** The upgrade of it they'll save up for (null if it can't go higher, or for the main character). */
  next: Upgrade | null;
}

/** Hand `c` a piece made for them: they wear it. The piece it replaces is sold by them, or (the main character's) goes to the stash. */
export function handOver(state: GameState, c: Character, kind: GearKind, g: Gear): HandOver {
  const slot = slotOf(kind);
  const old = c[slot];
  const trade = giftTrade(c, kind);
  c[slot] = { type: g.type, quality: g.quality };
  const given = gearName(g, kind);
  if (!isGift(c)) {
    if (old) addItem(state, kind, old, c.id);
    return { given, relationship: 0, sold: null, kept: old ? gearName(old, kind) : null, next: null };
  }
  if (trade) earn(c, trade.gold);
  const by = giftRelationship(g.quality);
  return {
    given, relationship: by ? shiftRelationship(c, by, true) : 0,
    sold: trade ? { name: gearName(trade.piece, kind), gold: trade.gold } : null, kept: null, next: upgradeOf(c, kind),
  };
}

/** What a hand-over did, in words: "Bryn: relationship +5. They sold their old Crude Spear (10 gold)." ('' if nothing to tell). */
export function handOverText(c: Character, r: HandOver): string {
  return [
    r.relationship ? `${c.name}'s relationship +${r.relationship}.` : '',
    r.sold ? `They sold their old ${r.sold.name} (${r.sold.gold} gold).` : '',
    r.kept ? `The ${r.kept} it replaces is in the stash.` : '',
  ].filter(Boolean).join(' ');
}
