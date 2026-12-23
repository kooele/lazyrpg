// Slaves for sale: what they cost, and how one goes on the market. The market's days and the player's own purchases are
// in city.ts; rival parties buy from it too (rivals.ts). Pure logic (no Phaser).
import type { Character, GameState, Offer } from '../data/types';
import { isSlave, slavePrice } from './contracts';

/** Prices at the slave market: to 5 gold, at least 5. */
export const marketRound = (v: number) => Math.max(5, Math.round(v / 5) * 5);

/** A slave's Obedience on the market (an offer without one, as hand-edited into a save: 50). */
export const offerObedience = (o: Offer) => o.obedience ?? 50;

/**
 * Asking price of a slave for sale: its price at its Obedience (slavePrice) x the market's price index. Worked out
 * from the slave itself, not the offer's stored price, so it always matches the value shown once they're bought.
 */
export const askingPrice = (state: GameState, o: Offer) => marketRound(slavePrice(o.character, offerObedience(o)) * state.market.priceIndex);

/** A party's slave going on the market, keeping their Obedience and personality. */
export function toOffer(c: Character): Offer {
  const obedience = isSlave(c) ? Math.round(c.contract.obedience) : 50;
  const greed = isSlave(c) ? c.contract.greed : undefined;
  const { contract: _k, ...character } = c;
  return { character, price: marketRound(slavePrice(character, obedience)), obedience, ...(greed === undefined ? {} : { greed }) };
}
