// Showmatches (Adventurer Guild, Rankings: a rival party's details): a friendly fight against a rival party near the
// party on the leaderboard, for renown (guild.json showmatch). Pure logic (no Phaser).
import { GUILD, trainingXp } from '../data/guild';
import { RANKS, type Character, type GameState, type Rank, type RivalParty } from '../data/types';
import { gainFor } from './campaign';
import { cloneCharacter, grantXp } from './character';
import { battleInjuries, fightObedience, gloryMorale, lineupMembers, memberMoraleLoss, moraleDepartures, note, rankNews, tidyLineup } from './city';
import { takeReveals, traitXp } from './traits';
import { changeMorale, questMoraleLoss, type BattleCondition } from './condition';
import { changeRelationship } from './contracts';
import { leaderboard } from './guild';
import { averagePenalty, leaderOf, rivalLineup, takeToll } from './rivals';
import { sponsorShowmatchPay } from './sponsors';

const S = () => GUILD.showmatch;

export const rivalOf = (state: GameState, id: string): RivalParty | null => state.guild.rivals.find((p) => p.id === id) ?? null;

/** What a side bets on a showmatch: showmatch.betShare of its renown. The winner takes the loser's bet. */
export const showmatchBet = (renown: number) => Math.max(0, Math.round(renown * S().betShare));

/** Is a party of this rank high enough for showmatches (showmatch.minRank or higher)? */
export const showmatchRank = (rank: Rank) => RANKS.indexOf(rank) <= RANKS.indexOf(S().minRank);

/** How many places apart the party and a rival are on the leaderboard. */
export function placesApart(state: GameState, id: string): number {
  const board = leaderboard(state);
  const me = board.findIndex((e) => e.isPlayer);
  const them = board.findIndex((e) => e.id === id);
  return them < 0 ? Infinity : Math.abs(me - them);
}

/** Would this rival accept a showmatch at all (both parties of showmatch.minRank or higher, and near enough on the leaderboard)? */
export const wouldAccept = (state: GameState, id: string) => {
  const p = rivalOf(state, id);
  return !!p && showmatchRank(state.rank) && showmatchRank(p.rank) && placesApart(state, id) <= S().placesApart;
};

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
  const min = S().minRank;
  if (!showmatchRank(state.rank)) return { why: `Showmatches are for ${min}-rank parties and up: your party is ${state.rank} rank.`, short: `Requires ${min} Rank` };
  if (!showmatchRank(p.rank)) return { why: `${p.name} is ${p.rank} rank: showmatches are for ${min}-rank parties and up.`, short: `Rival Is ${p.rank} Rank` };
  if (!wouldAccept(state, id)) return { why: `${p.name} won't accept: only parties within ${S().placesApart} places of yours on the leaderboard do.`, short: 'Too Far Apart in the Rankings' };
  if (!p.members.length) return { why: `${p.name} has nobody to field.`, short: 'Nobody to Field' };
  if (state.travel) return { why: 'The party is out on the road.', short: 'Party Is on the Road' };
  if (state.lastQuestDay === state.day) return { why: 'Your party already went out today: challenge them tomorrow.', short: 'Already Went Out Today' };
  if (p.lastDay === state.day) return { why: `${p.name} went out on a quest today: challenge them tomorrow.`, short: 'They Went Out Today' };
  if (averagePenalty(p) > S().maxPenalty + 1e-9) return { why: `${p.name} is in no shape to fight: give them a few days to rest.`, short: 'They Need Rest' };
  const again = showmatchAgainDay(state, id);
  if (again > state.day) return { why: `You fought ${p.name} recently: they'll accept again on Day ${again}.`, short: `Accepts Again on Day ${again}` };
  if (lineupMembers(state).length === 0) return { why: 'No adventurers in the lineup. Pick who goes in Manage Party.', short: 'No Adventurers in the Lineup' };
  return null;
}

/** Why the party can't challenge this rival now (null if it can). */
export const showmatchBlock = (state: GameState, id: string): string | null => showmatchCheck(state, id)?.why ?? null;

/**
 * Who the rival fields: up to showmatch.fighters of its members, its best as they are now (rivalLineup), as copies:
 * what the battle does to them is settled afterwards (resolveShowmatch). Its leader leads them there too (Loyal).
 */
export function showmatchFighters(state: GameState, id: string): Character[] {
  const p = rivalOf(state, id);
  if (!p) return [];
  const lead = leaderOf(p);
  return rivalLineup(p, S().fighters).map((m) => ({ ...cloneCharacter(m.character), ...(m === lead ? { contract: { type: 'main' as const } } : {}) }));
}

/**
 * Settle a showmatch: the bets (each side bets showmatch.betShare of its renown; the winner takes the loser's),
 * injuries (showmatch.injuryShare of a quest's), Morale for the rounds fought, a day of training XP, and the day spent.
 * `won`: the rival's fighters were all beaten (killed, yielded or fled); anything else, retreating included, is a loss.
 * `foes`: how each of the rival's fighters came out of it, for their injuries and Morale. Returns the report lines.
 */
export function resolveShowmatch(state: GameState, id: string, won: boolean, conditions: BattleCondition[] = [], turns = 0, foes: BattleCondition[] = []): string[] {
  const p = rivalOf(state, id);
  if (!p) return [];
  const went = lineupMembers(state);
  const lines: string[] = [];
  if (won) {
    const bet = showmatchBet(p.renown);
    p.renown -= bet;
    const gained = gainFor(state, bet);
    state.renown += gained;
    lines.push(`Victory against ${p.name}. Renown +${gained}: you take their bet.`);
  } else {
    const bet = showmatchBet(state.renown);
    state.renown -= bet;
    p.renown += bet;
    lines.push(`Defeat against ${p.name}. Renown -${bet}: they take your bet.`);
  }
  const record = state.showmatch ??= { last: {}, won: 0, lost: 0 };
  record.last[id] = state.day;
  if (won) record.won += 1;
  else record.lost += 1;
  p.lastDay = state.day;
  p.last = `Day ${state.day}: ${won ? 'lost' : 'won'} a showmatch against ${state.partyName}`;
  state.guild.news.push({ day: state.day, text: `${won ? state.partyName : p.name} beat ${won ? p.name : state.partyName} in a showmatch.` });

  for (const f of foes) {
    const m = p.members.find((x) => x.character.id === f.id);
    if (m) takeToll(m, { lowestHp: f.lowestHp, fell: f.fell, rounds: turns, shortfall: won ? 1 : 0, injuryShare: S().injuryShare });
  }

  // Morale for the battle, then injuries (a share of a quest's).
  for (const c of went) changeMorale(c, -memberMoraleLoss(c, turns, won ? 0 : 1));
  const glory = gloryMorale(went, conditions);
  const wounds = battleInjuries(state, went, conditions, `in a showmatch against ${p.name}`, S().injuryShare);
  lines.push(...wounds.lines);
  const members = went.filter((c) => !wounds.dead.includes(c));
  if (won) for (const c of members) changeRelationship(c, S().relationship);
  // A day of training's XP.
  if (members.length) {
    const xp = members.map((c) => traitXp(c, gainFor(state, trainingXp(c.level))));
    lines.push(`XP: ${members.map((c, i) => `${c.name} +${xp[i]}`).join(', ')}.`);
    for (const [i, c] of members.entries()) {
      const levels = grantXp(c, xp[i]);
      if (levels > 0) lines.push(`${c.name} reached level ${c.level}! +${levels} skill point${levels > 1 ? 's' : ''}.`);
    }
    lines.push(`Morale -${questMoraleLoss(turns, won ? 0 : 1)} (${turns} round${turns === 1 ? '' : 's'} of battle${won ? '' : ', a loss'}): ${members.map((c) => `${c.name} ${Math.round(c.morale ?? 0)}`).join(', ')}.`);
  }
  lines.push(...glory, ...fightObedience(members));
  if (won) lines.push(...sponsorShowmatchPay(state));
  lines.push(...moraleDepartures(state));
  lines.push(...takeReveals());
  note(state, `${won ? 'Won' : 'Lost'} a showmatch against ${p.name}.`);
  // The day is spent like a quest's: those who fought skip their schedule, and can go for drinks.
  state.lastQuestDay = state.day;
  state.questMembers = members.map((c) => c.id).filter((cid) => state.party.some((c) => c.id === cid));
  tidyLineup(state);
  lines.push(...rankNews(state));
  return lines;
}
