// Gear made for the party's people. The Smithy makes every piece to fit one person, and it's theirs once it's handed over:
// they put it on at once. For anyone but the main character that's a gift (guild.json gift): it raises their relationship
// with the party, they sell the piece it replaces, and it's what they save up to upgrade from then on. Pure logic (no Phaser).
import { QUALITIES } from '../data/content';
import { GUILD } from '../data/guild';
import type { Character, Gear, GameState, GearKind } from '../data/types';
import { shiftRelationship } from './contracts';
import { displaced, skillShift, wear, type WornPiece } from './character';
import { gearName, gearPrice, resaleValue } from './gear';
import { addItem } from './inventory';
import { asKnown } from './traits';
import { earn, hasWealth, upgradeOf, type Upgrade } from './wealth';

/** The relationship a gift of this price is worth, before traits (gift.goldPerRelationship). */
export function giftRelationship(price: number, upgrade: boolean): number {
  const per = GUILD.gift.goldPerRelationship;
  return price / (upgrade ? per.upgrade : per.other);
}

/** Is a piece of this quality better than the one of `kind` that `c` has (or do they have none)? */
export function isUpgrade(c: Character, kind: GearKind, quality: string): boolean {
  const old = c[kind];
  return (QUALITIES[quality]?.value ?? 0) > (old ? QUALITIES[old.quality]?.value ?? 0 : 0);
}

/** The relationship a piece would raise `c`'s by now, as far as the party knows (known traits, the 100 limit). */
export const expectedGift = (c: Character, kind: GearKind, type: string, quality: string) =>
  shiftRelationship({ ...asKnown(c) }, giftRelationship(gearPrice(kind, type, quality), isUpgrade(c, kind, quality)), true);

/** A gift's relationship as shown: "25", "0.4". */
export const giftPoints = (n: number) => String(Number(n.toFixed(1)));

/** Is a piece made for `c` a gift (they keep it if they leave)? For everyone but the main character. */
export const isGift = (c: Character) => hasWealth(c);

/** Pieces in words: "Crude Sword", "Crude Sword and Fine Shield" ('' for none). */
export const piecesText = (pieces: WornPiece[]) => pieces.map((p) => gearName(p.gear, p.kind)).join(' and ');

/**
 * What `c` would sell if given a piece, and for how much (null if nothing comes off, or for the main character): the one of
 * its kind they have, and their off hand for a weapon that takes both hands.
 */
export function giftTrade(c: Character, kind: GearKind, type: string): { name: string; gold: number } | null {
  const off = displaced(c, kind, type);
  return off.length && isGift(c) ? { name: piecesText(off), gold: off.reduce((n, p) => n + resaleValue(p.kind, p.gear), 0) } : null;
}

/** What handing over a piece did, for the screen and its message. */
export interface HandOver {
  /** The piece. */
  given: string;
  /** The relationship it raised (after traits and the 100 limit). */
  relationship: number;
  /** What they took off for it, sold, and the gold it got them. */
  sold: { name: string; gold: number } | null;
  /** What the main character took off for it, now in the stash (still made for them). */
  kept: string | null;
  /** What another weapon did to their skills (see skillShift). */
  skills: string[];
  /** The upgrade of it they'll save up for (null if it can't go higher, or for the main character). */
  next: Upgrade | null;
}

/** Hand `c` a piece made for them: they wear it. What comes off for it is sold by them, or (the main character's) goes to the stash. */
export function handOver(state: GameState, c: Character, kind: GearKind, g: Gear): HandOver {
  const trade = giftTrade(c, kind, g.type);
  const by = giftRelationship(gearPrice(kind, g.type, g.quality), isUpgrade(c, kind, g.quality));
  const before = { ...c };
  const off = wear(c, kind, g);
  const skills = skillShift(before, c);
  const given = gearName(g, kind);
  if (!isGift(c)) {
    for (const p of off) addItem(state, p.kind, p.gear, c.id);
    return { given, relationship: 0, sold: null, kept: piecesText(off) || null, skills, next: null };
  }
  if (trade) earn(c, trade.gold);
  return { given, relationship: shiftRelationship(c, by, true), sold: trade, kept: null, skills, next: upgradeOf(c, kind) };
}

/** What a hand-over did, in words: "Bryn: relationship +5. They sold their old Crude Spear (10 gold)." ('' if nothing to tell). */
export function handOverText(c: Character, r: HandOver): string {
  return [
    Number(giftPoints(r.relationship)) ? `${c.name}'s relationship +${giftPoints(r.relationship)}.` : '',
    r.sold ? `They sold their old ${r.sold.name} (${r.sold.gold} gold).` : '',
    r.kept ? `The ${r.kept} it replaces ${r.kept.includes(' and ') ? 'are' : 'is'} in the stash.` : '',
    ...r.skills.map((s) => `${s}.`),
  ].filter(Boolean).join(' ');
}
