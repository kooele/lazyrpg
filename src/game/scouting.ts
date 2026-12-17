// Custom recruits: the Adventurer Guild finds a level-1 adventurer made to the party's design, for renown
// (guild.json scouting). Every talent starts at scouting.startGrade (D); the nth step up of all of them together costs
// n^2 renown; each good trait picked costs scouting.traitRenown by its rarity. The search takes the renown spent /
// renownPerDay days. Pure logic (no Phaser).
import { MAX_PARTY_SIZE } from '../data/content';
import { GUILD } from '../data/guild';
import { MAX_TRAITS, TRAITS } from '../data/traits';
import { TALENT_GRADES, type Character, type GameState, type Talent, type Talents } from '../data/types';
import type { Rng } from './character';
import { partyMemberContract, rosterFull, setRelationship } from './contracts';
import { talentOf, talentStats } from './talent';
import { pickedTraits, traitsClash } from './traits';
import { startingWealth } from './wealth';

/** The lowest grade a custom recruit's talent can have (scouting.startGrade): every talent starts there. */
export const scoutFloor = (): Talent => GUILD.scouting.startGrade;

/** A custom recruit's starting talents: every growing stat at scouting.startGrade. */
export function startingTalents(): Talents {
  const out: Talents = {};
  for (const k of talentStats()) out[k] = scoutFloor();
  return out;
}

/** Steps up from scouting.startGrade, over all of the adventurer's talents (SSSDDD from D: 12). */
export function scoutSteps(c: Pick<Character, 'talents'>): number {
  const base = TALENT_GRADES.indexOf(scoutFloor());
  return talentStats().reduce((n, k) => n + Math.max(0, TALENT_GRADES.indexOf(talentOf(c, k)) - base), 0);
}

/** Renown for `steps` steps up: the nth step costs n^2, so 1, 4, 9... in all 1 + 4 + ... + steps^2 (12 steps: 650; 24: 4900). */
export const stepsCost = (steps: number) => (steps * (steps + 1) * (2 * steps + 1)) / 6;

/** Renown for the traits picked: scouting.traitRenown by rarity for each good one (mixed and bad traits are free). */
export const traitsCost = (c: Pick<Character, 'traits'>) => pickedTraits(c.traits ?? [])
  .reduce((n, t) => n + (TRAITS[t].kind === 'good' ? GUILD.scouting.traitRenown[TRAITS[t].rarity!] : 0), 0);

/** Renown the guild asks to find this adventurer: talent steps (see stepsCost) and good traits (traitsCost). */
export const scoutCost = (c: Pick<Character, 'talents' | 'traits'>) => stepsCost(scoutSteps(c)) + traitsCost(c);

/** What the next step up would cost on its own: (steps + 1)^2. */
export const nextStepCost = (c: Pick<Character, 'talents'>) => (scoutSteps(c) + 1) ** 2;

/** Days the search takes: the renown spent / scouting.renownPerDay, rounded up, at least 1. */
export const scoutDays = (cost: number) => Math.max(1, Math.ceil(cost / GUILD.scouting.renownPerDay - 1e-9));

/** Why the party can't commission a search for this adventurer now (null if it can). */
export function commissionBlock(state: GameState, c: Pick<Character, 'talents' | 'traits'>): string | null {
  if (state.scouting) return `The guild is already looking for ${state.scouting.character.name}.`;
  const floor = TALENT_GRADES.indexOf(scoutFloor());
  if (talentStats().some((k) => TALENT_GRADES.indexOf(talentOf(c, k)) < floor)) return `No talent can be below ${scoutFloor()}.`;
  const traits = c.traits ?? [];
  if (pickedTraits(traits).length !== traits.length) return 'One of the traits can\'t be picked.';
  if (traits.length > MAX_TRAITS) return `At most ${MAX_TRAITS} traits.`;
  if (traits.some((a, i) => traits.some((b, j) => j > i && (a === b || traitsClash(a, b))))) return 'Two of the traits don\'t go together.';
  const cost = scoutCost(c);
  if (state.renown < cost) return `Not enough renown (${cost} needed, you have ${Math.floor(state.renown)}).`;
  return null;
}

/**
 * Have the guild look for this adventurer (as designed in the character creator): pay the renown now; they're found
 * after scoutDays and join then (scoutingDay). They come at level 1, with no XP. Returns an error or null.
 */
export function commissionRecruit(state: GameState, c: Character): string | null {
  const err = commissionBlock(state, c);
  if (err) return err;
  const cost = scoutCost(c);
  // Traits picked for them are known from the start (nothing hidden).
  const { contract: _k, hiddenTraits: _h, ...character } = c;
  state.renown -= cost;
  state.scouting = { character: { ...character, level: 1, xp: 0 }, cost, readyDay: state.day + scoutDays(cost) };
  state.log.push({ day: state.day, text: `The guild is looking for ${c.name} for you (${cost} renown): expected on Day ${state.scouting.readyDay}.` });
  state.log = state.log.slice(-60);
  return null;
}

/**
 * The search's day (as a new day begins): once it's due, the recruit joins the party as a Party Member (scouting.greed
 * and .relationship, starting wealth for level 1), and goes into the lineup if there's a place (and the party isn't out
 * on the road: the lineup waits for it to come back). With the party full,
 * they wait (said once, on the day they're found) and join the first day there's room. Returns messages.
 */
export function scoutingDay(state: GameState, rng: Rng): string[] {
  const s = state.scouting;
  if (!s || state.day < s.readyDay) return [];
  if (rosterFull(state)) {
    return state.day === s.readyDay ? [`The guild found ${s.character.name}, but your party is full (${GUILD.maxRoster}): they'll wait at the guild until there's room.`] : [];
  }
  const S = GUILD.scouting;
  const c: Character = { ...s.character, contract: partyMemberContract(s.character, state.day, S.greed), wealth: startingWealth(1, rng) };
  setRelationship(c, S.relationship);
  state.party.push(c);
  if (!state.travel && state.lineup.length < MAX_PARTY_SIZE) state.lineup.push(c.id);
  delete state.scouting;
  return [`The guild found ${c.name}: they joined the party as a Party Member.`];
}
