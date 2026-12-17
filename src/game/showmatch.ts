// Showmatches (Adventurer Guild, Rankings: a rival party's details): a friendly fight against a rival party near the
// party on the leaderboard, for renown (guild.json showmatch). Pure logic (no Phaser).
import { GUILD, trainingXp } from '../data/guild';
import type { Character, GameState, RivalParty } from '../data/types';
import { gainFor } from './campaign';
import { cloneCharacter, grantXp } from './character';
import { battleInjuries, lineupMembers, moraleDepartures, note, questMoraleLoss, rankNews, tidyLineup } from './city';
import { changeMorale, type BattleCondition } from './condition';
import { changeRelationship } from './contracts';
import { leaderboard } from './guild';
import { sponsorShowmatchPay } from './sponsors';

const S = () => GUILD.showmatch;

export const rivalOf = (state: GameState, id: string): RivalParty | null => state.guild.rivals.find((p) => p.id === id) ?? null;

/** Renown it costs to challenge: showmatch.feeShare of the party's renown, at least showmatch.minFee. */
export const showmatchFee = (state: GameState) => Math.max(S().minFee, Math.ceil(state.renown * S().feeShare - 1e-9));

/** What the winner takes from the loser: showmatch.stakeShare of the loser's renown. */
export const showmatchStake = (loserRenown: number) => Math.max(0, Math.round(loserRenown * S().stakeShare));

/** How many places apart the party and a rival are on the leaderboard. */
export function placesApart(state: GameState, id: string): number {
  const board = leaderboard(state);
  const me = board.findIndex((e) => e.isPlayer);
  const them = board.findIndex((e) => e.id === id);
  return them < 0 ? Infinity : Math.abs(me - them);
}

/** Would this rival accept a showmatch at all (near enough on the leaderboard)? */
export const wouldAccept = (state: GameState, id: string) => placesApart(state, id) <= S().placesApart;

/** The day a rival will take another showmatch from the party (0 = any day). */
export const showmatchAgainDay = (state: GameState, id: string) => {
  const last = state.showmatch?.last[id];
  return last === undefined ? 0 : last + S().cooldownDays;
};

/**
 * Why the party can't challenge this rival now (null if it can): the reason as a sentence, and as a short status for
 * the button.
 */
export function showmatchCheck(state: GameState, id: string): { why: string; short: string } | null {
  const p = rivalOf(state, id);
  if (!p) return { why: 'That party is no longer at the guild.', short: 'Gone' };
  if (!wouldAccept(state, id)) return { why: `${p.name} won't accept: only parties within ${S().placesApart} places of yours on the leaderboard do.`, short: 'Too Far Apart in the Rankings' };
  if (!p.members.length) return { why: `${p.name} has nobody to field.`, short: 'Nobody to Field' };
  if (state.travel) return { why: 'The party is out on the road.', short: 'Party Is on the Road' };
  if (state.lastQuestDay === state.day) return { why: 'Your party already went out today: challenge them tomorrow.', short: 'Already Went Out Today' };
  if (p.lastDay === state.day) return { why: `${p.name} went out on a quest today: challenge them tomorrow.`, short: 'They Went Out Today' };
  const again = showmatchAgainDay(state, id);
  if (again > state.day) return { why: `You fought ${p.name} recently: they'll accept again on Day ${again}.`, short: `Accepts Again on Day ${again}` };
  if (lineupMembers(state).length === 0) return { why: 'No adventurers in the lineup. Pick who goes in Manage Party.', short: 'No Adventurers in the Lineup' };
  const fee = showmatchFee(state);
  if (state.renown < fee) return { why: `Not enough renown (${fee} needed, you have ${Math.floor(state.renown)}).`, short: `Needs ${fee} Renown` };
  return null;
}

/** Why the party can't challenge this rival now (null if it can). */
export const showmatchBlock = (state: GameState, id: string): string | null => showmatchCheck(state, id)?.why ?? null;

/**
 * Who the rival fields: up to showmatch.fighters of its members, the highest levels first, as fresh copies (full Health
 * and Morale, no contract) so nothing the battle does touches the rival's own.
 */
export function showmatchFighters(state: GameState, id: string): Character[] {
  const p = rivalOf(state, id);
  if (!p) return [];
  return [...p.members].sort((a, b) => b.character.level - a.character.level).slice(0, S().fighters).map((m) => {
    const c = cloneCharacter(m.character);
    delete c.contract;
    c.health = 100;
    c.morale = 100;
    return c;
  });
}

/**
 * Settle a showmatch: the fee, the stake (the winner takes showmatch.stakeShare of the loser's renown), injuries
 * (showmatch.injuryShare of a quest's), Morale for the rounds fought, a day of training XP, and the day spent. `won`:
 * the rival's fighters were all beaten (killed, yielded or fled); anything else, retreating included, is a loss.
 * Returns the report lines.
 */
export function resolveShowmatch(state: GameState, id: string, won: boolean, conditions: BattleCondition[] = [], turns = 0): string[] {
  const p = rivalOf(state, id);
  if (!p) return [];
  const went = lineupMembers(state);
  const lines: string[] = [];
  const fee = showmatchFee(state);
  state.renown = Math.max(0, state.renown - fee);
  lines.push(`${won ? 'Victory' : 'Defeat'} against ${p.name}. The challenge cost ${fee} renown.`);
  if (won) {
    const stake = showmatchStake(p.renown);
    p.renown -= stake;
    const gained = gainFor(state, stake);
    state.renown += gained;
    lines.push(`Renown +${gained} (taken from ${p.name}).`);
  } else {
    const stake = showmatchStake(state.renown);
    state.renown -= stake;
    p.renown += stake;
    lines.push(`Renown -${stake} (to ${p.name}).`);
  }
  const record = state.showmatch ??= { last: {}, won: 0, lost: 0 };
  record.last[id] = state.day;
  if (won) record.won += 1;
  else record.lost += 1;
  p.lastDay = state.day;
  p.last = `Day ${state.day}: ${won ? 'lost' : 'won'} a showmatch against ${state.partyName}`;
  state.guild.news.push({ day: state.day, text: `${won ? state.partyName : p.name} beat ${won ? p.name : state.partyName} in a showmatch.` });

  // Morale for the battle, then injuries (a share of a quest's).
  for (const c of went) changeMorale(c, -questMoraleLoss(turns, won ? 0 : 1));
  const wounds = battleInjuries(state, went, conditions, `in a showmatch against ${p.name}`, S().injuryShare);
  lines.push(...wounds.lines);
  const members = went.filter((c) => !wounds.dead.includes(c));
  if (won) for (const c of members) changeRelationship(c, GUILD.contract.relationshipPerQuest);
  // A day of training's XP.
  if (members.length) {
    const xp = members.map((c) => gainFor(state, trainingXp(c.level)));
    lines.push(`XP: ${members.map((c, i) => `${c.name} +${xp[i]}`).join(', ')}.`);
    for (const [i, c] of members.entries()) {
      const levels = grantXp(c, xp[i]);
      if (levels > 0) lines.push(`${c.name} reached level ${c.level}! +${levels} skill point${levels > 1 ? 's' : ''}.`);
    }
    lines.push(`Morale -${questMoraleLoss(turns, won ? 0 : 1)} (${turns} round${turns === 1 ? '' : 's'} of battle${won ? '' : ', a loss'}): ${members.map((c) => `${c.name} ${Math.round(c.morale ?? 0)}`).join(', ')}.`);
  }
  if (won) lines.push(...sponsorShowmatchPay(state));
  lines.push(...moraleDepartures(state));
  note(state, `${won ? 'Won' : 'Lost'} a showmatch against ${p.name}.`);
  // The day is spent like a quest's: those who fought skip their schedule, and can go for drinks.
  state.lastQuestDay = state.day;
  state.questMembers = members.map((c) => c.id).filter((cid) => state.party.some((c) => c.id === cid));
  tidyLineup(state);
  lines.push(...rankNews(state));
  return lines;
}
