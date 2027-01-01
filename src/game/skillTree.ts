import { OFFHANDS, SKILLS, WEAPONS, WEAPON_SKILLS } from '../data/content';
import type { Character } from '../data/types';
import { choiceTaken, dependentsAbove, fitsWeapon, freePoints, learnedUpgrade, rankOf, setRank, unmetNeeds } from './character';

/**
 * Learning and unlearning skill-tree skills (the Skills page's boards). Each rank costs a skill point. A skill needs its
 * level, the weapon that teaches it (the Weapon tab's), its prerequisites (an upgrade needs the skill it replaces, at any
 * rank) and no learned skill from its pick-one choice. Unlearning keeps the tree legal: a skill can't drop below a rank a
 * learned skill needs.
 */

/** Why the character can't learn `id` (or its next rank) now, or null if they can. */
export function learnBlock(c: Character, id: string): string | null {
  const s = SKILLS[id];
  const rank = rankOf(c, id);
  if (rank >= s.maxRank) return s.maxRank > 1 ? `${s.name} is at its max rank.` : `${s.name} is already learned.`;
  if (!fitsWeapon(c, id)) return `${s.name} needs a ${WEAPON_SKILLS[id].map((w) => WEAPONS[w].name).join(' or ')}.`;
  if (s.level > c.level) return `${s.name} unlocks at level ${s.level}.`;
  if (offhandMissing(c, id)) return `${s.name} needs a ${OFFHANDS[s.needsOffhand!].name} in the other hand.`;
  if (!rank) {
    const rival = choiceTaken(c, id);
    if (rival) return `${s.name} is a choice with ${SKILLS[rival].name}: unlearn ${SKILLS[rival].name} first.`;
    const needs = Object.entries(unmetNeeds(c, id));
    if (needs.length) return `${s.name} needs ${needs.map(([o, r]) => needText(o, r)).join(' and ')}.`;
  }
  if (freePoints(c) <= 0) return 'No skill points left. Unlearn a skill or a Body point first.';
  return null;
}

/** Is the off hand `id` takes (Shield Slam: a shield) missing? */
export const offhandMissing = (c: Character, id: string): boolean => !!SKILLS[id].needsOffhand && c.offhand?.type !== SKILLS[id].needsOffhand;

/** Learn `id`, or its next rank. Returns false (and changes nothing) if learnBlock says no. */
export function learnSkill(c: Character, id: string): boolean {
  if (learnBlock(c, id)) return false;
  const rank = rankOf(c, id);
  if (!rank) c.skillIds = [...c.skillIds, id];
  else setRank(c, id, rank + 1);
  return true;
}

/** Why the character can't unlearn a rank of `id` now, or null if they can. */
export function unlearnBlock(c: Character, id: string): string | null {
  const s = SKILLS[id];
  const rank = rankOf(c, id);
  if (!rank) return `${s.name} isn't learned.`;
  const deps = dependentsAbove(c, id, rank - 1);
  if (deps.length) return `${deps.map((d) => SKILLS[d].name).join(' and ')} ${deps.length > 1 ? 'need' : 'needs'} ${s.name}${rank > 1 ? ` at rank ${rank}` : ''}: unlearn ${deps.length > 1 ? 'them' : 'it'} first.`;
  return null;
}

/** Unlearn one rank of `id` (the last rank unlearns it). Returns false (and changes nothing) if unlearnBlock says no. */
export function unlearnSkill(c: Character, id: string): boolean {
  if (unlearnBlock(c, id)) return false;
  const rank = rankOf(c, id);
  if (rank > 1) setRank(c, id, rank - 1);
  else c.skillIds = c.skillIds.filter((s) => s !== id);
  return true;
}

/** "Charge" (any rank), "Double Strike Rank 2" or "Double Strike at Max Rank". */
export function needText(id: string, rank: number): string {
  const s = SKILLS[id];
  return rank <= 1 ? s.name : rank >= s.maxRank ? `${s.name} at max rank` : `${s.name} at rank ${rank}`;
}

/** A tree skill's state on the board. */
export type NodeState =
  | 'levelLocked' // its level row isn't reached
  | 'skillLocked' // a prerequisite isn't met, or the off hand it takes is missing
  | 'notChosen' // another skill of its pick-one choice is learned
  | 'ready' // can be learned (with a point to spend) or not yet (no points), nothing else in the way
  | 'learned' // some ranks owned, more to go
  | 'maxed' // every rank owned
  | 'replaced'; // learned, and replaced by its learned upgrade

export function nodeState(c: Character, id: string): NodeState {
  const s = SKILLS[id];
  const rank = rankOf(c, id);
  if (rank) return learnedUpgrade(c, id) ? 'replaced' : rank >= s.maxRank ? 'maxed' : 'learned';
  if (s.level > c.level) return 'levelLocked';
  if (choiceTaken(c, id)) return 'notChosen';
  if (Object.keys(unmetNeeds(c, id)).length || offhandMissing(c, id)) return 'skillLocked';
  return 'ready';
}
