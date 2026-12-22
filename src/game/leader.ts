// The party's leader (the main character) can die like anyone else. The player then names another member to lead from then on;
// with nobody left, the game is over. Pure logic (no Phaser).
import type { Character, GameState } from '../data/types';
import { note } from './city';
import { isSlave } from './contracts';
import { wealthOf } from './wealth';

/** The party's leader is dead: nothing goes on until the player names another (or, with nobody left, the game is over). */
export const needsLeader = (state: GameState) => !state.party.some((c) => c.id === state.mainId);

/** Nobody is left in the party. */
export const isGameOver = (state: GameState) => state.party.length === 0;

/** What naming `c` the leader changes for them, as sentences. */
export function leaderTerms(c: Character): string {
  return isSlave(c) ? 'They go free, with no price or tax.' : "Their contract ends: no more wages or loot cut. Their savings join the party's gold.";
}

/**
 * Name `id` the party's leader, in the dead one's place: the player's main character from now on. Their contract ends
 * (a slave goes free), the party's gold and theirs become one, and nothing about them stays hidden. Anyone in the party
 * can lead, at home or on the road. Returns an error, or null.
 */
export function nameLeader(state: GameState, id: string): string | null {
  if (!needsLeader(state)) return 'The party has a leader.';
  const c = state.party.find((m) => m.id === id);
  if (!c) return 'No such party member.';
  const freed = isSlave(c);
  const savings = Math.round(wealthOf(c));
  state.mainId = c.id;
  state.gold += savings;
  c.contract = { type: 'main' };
  delete c.wealth;
  delete c.relationship;
  delete c.hiddenTraits;
  // Gear they were having made with their own money is the party's order now.
  for (const o of state.smithyOrders) {
    if (o.owner !== c.id) continue;
    delete o.owner;
    o.for = c.id;
  }
  note(state, `${c.name} now leads ${state.partyName}${freed ? ', a slave no more' : ''}.${savings ? ` Their savings join the party's gold: ${savings}.` : ''}`);
  return null;
}
