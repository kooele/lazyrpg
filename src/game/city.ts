// Arch City: the calendar, the quest board, food, upkeep and pay, the slave market and prisoners.
// Pure logic (no Phaser): scenes call these and show the messages they return.
import { MAX_PARTY_SIZE } from '../data/content';
import { BATTLE_HOURS, DAWN } from '../data/region';
import { GUILD, isResidence, oddJobsGold, trainingXp, type CityLodging, type FoodTier, type InnTier, type Ring } from '../data/guild';
import { RANKS, SPECIAL_QUEST_TYPES, type CampaignSettings, type Character, type ContractTerms, type GameState, type Item, type Offer, type Quest, type ResidenceLoan } from '../data/types';
import { ENEMY_GROUPS, LOOT } from '../data/enemies';
import { dangerRating, makeQuest, postQuests, questBlock, questFought } from './board';
import { OBJECTIVES, failShortfall, payoutShare } from './objective';
import { grantXp, type Rng } from './character';
import {
  isBonded, relationshipOf, setRelationship, slaveRelationship, canFight, isPartyMember, joinParty, partyMemberContract, partyMemberRequirement, partyMemberTerms, rosterFull, talentPriceFactor, willJoinForGood, registrationFee, slaveTax, changeRelationship, isContractMember, isHoused, isSlave, leaveParty, releaseTotal, proratedWages, paydayWages, wagesBetween, lastPayday, type MemberContract, slaveContract, slavePrice, marketObedience, marketSlaveLevel, obedienceAfterDay, shiftRelationship,
} from './contracts';
import {
  ACTIVITY_INFO, FOOD_EXPECT_TEXT, QUALITY_TEXT, activityOf, campCook, campMorale, changeHealth, changeMorale, defaultLodging, isWork, obedientEnoughToWork, expectedQuality, foodMorale, foodOf, healthLoss, healthOf, injuryRatio, innMorale,
  lodgingMorale, lodgingName, lodgingOf, moraleOf,
  type BattleCondition,
} from './condition';
import { createGuild, nextRank, promotionReady, rankThreshold, renownLoss, simulateGuildDay, updateRanks } from './guild';
import { gainItems, itemName, itemValue, itemXp, stacks, takeGear } from './inventory';
import { battleLoot, bounty, enslavable, huntWanted, rollWanted } from './loot';
import { smithyDay } from './smithy';
import { workshopDay } from './workshop';
import { earn, wealthDay } from './wealth';
import { marketplaceDay, stallSales } from './marketplace';
import { revealAll, revealIfMatters, revealTrait, scaleByTraits, takeReveals, traitMult, traitValueOf, traitXp, traitsWith } from './traits';
import { TRAITS } from '../data/traits';
import { forgetSkills, randInt, randomAdventurer, rollGreed } from './people';
import { DEFAULT_CAMPAIGN, gainFor, incomeFor } from './campaign';
import { currentSponsor, paydaySponsorGold, rollSponsors, sponsorBattlePay, sponsorPayday, sponsorQuestPay, sponsorRenewal } from './sponsors';
import { scoutingDay } from './scouting';
import { huntersGuildDay, startingOffers } from './huntersGuild';
import { cargoOver, cargoText, packOf } from './cargo';
import { eatSupplies, nightlySupplies } from './supplies';
import { encounterWhere } from './travel';

// ---- a new campaign -----------------------------------------------------------------------------

export function newCampaign(main: Character, partyName: string, rng: Rng, campaign: CampaignSettings = DEFAULT_CAMPAIGN): GameState {
  main.contract = { type: 'main' };
  const state: GameState = {
    progress: { victories: 0, defeats: 0 },
    campaign: { ...campaign },
    day: 1,
    gold: GUILD.startingGold,
    partyName,
    renown: GUILD.startingRenown,
    rank: 'D',
    mainId: main.id,
    party: [main],
    lineup: [main.id],
    guild: createGuild(rng),
    market: { slaves: [], priceIndex: 1 },
    prisoners: [],
    inventory: [],
    smithyOrders: [],
    workshopOrders: [],
    marketplace: [],
    quest: null,
    lastQuestDay: 0,
    questMembers: [],
    schedule: {},
    food: {},
    lodging: {},
    drinksDay: 0,
    belowRankSince: 0,
    residences: [],
    log: [],
    specialQuests: [],
    sponsors: [],
  };
  updateRanks(state);
  restockMarket(state, rng);
  refillBoard(state, rng, true);
  // The Hunter's Guild starts with a few special quests on offer.
  state.specialQuests = startingOffers(state.day, rng);
  // The campaign's own sponsors: names, titles and terms rolled afresh.
  state.sponsors = rollSponsors(rng);
  note(state, `Welcome to ${GUILD.city}. ${partyName} is registered at the Adventurer Guild as a ${state.rank}-rank party.`);
  return state;
}

/**
 * Hidden traits that just showed themselves (takeReveals), written to the log: for the toast after something the
 * player did in a scene (a round of drinks, a donation, essences used).
 */
export function noteReveals(state: GameState): string[] {
  return takeReveals().map((t) => note(state, t));
}

export function note(state: GameState, text: string): string {
  state.log.push({ day: state.day, text });
  state.log = state.log.slice(-60);
  return text;
}

export const mainCharacter = (state: GameState) => state.party.find((c) => c.id === state.mainId)!;

// ---- lineup -------------------------------------------------------------------------------------------

/**
 * Members going on the next quest, in lineup order (the five slots in Manage Party: who deploys first in battle).
 * Anyone can be benched, the main character too: the others can go on quests without them.
 */
export function lineupMembers(state: GameState): Character[] {
  const byId = new Map(state.party.map((c) => [c.id, c]));
  return state.lineup.map((id) => byId.get(id)).filter((c): c is Character => !!c && canFight(state, c)).slice(0, MAX_PARTY_SIZE);
}

/** Put a member in or out of the lineup (joining at the end). Returns an error message if it can't be done. */
export function toggleLineup(state: GameState, id: string): string | null {
  if (state.travel) return ON_THE_ROAD;
  if (state.lineup.includes(id)) {
    state.lineup = state.lineup.filter((x) => x !== id);
    return null;
  }
  const c = state.party.find((m) => m.id === id);
  if (!c) return 'Not in the party.';
  if (!canFight(state, c)) return `${c.name}'s contract has run out. Renew it first.`;
  if (lineupMembers(state).length >= MAX_PARTY_SIZE) return `At most ${MAX_PARTY_SIZE} members can go on a quest.`;
  state.lineup.push(id);
  tidyLineup(state);
  return null;
}

/**
 * Drop a member into lineup slot `slot` (0-based). A member already in the lineup moves there (swapping with whoever
 * held it); a benched one takes the slot, and whoever held it goes to the bench. An empty slot past the end just
 * appends. Returns an error message if it can't be done.
 */
export function setLineupSlot(state: GameState, id: string, slot: number): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c) return 'Not in the party.';
  if (state.travel) return ON_THE_ROAD;
  if (!canFight(state, c)) return `${c.name}'s contract has run out. Renew it first.`;
  tidyLineup(state);
  const line = state.lineup;
  const at = Math.max(0, Math.min(MAX_PARTY_SIZE - 1, slot));
  const from = line.indexOf(id);
  if (from >= 0) {
    // Move within the lineup: swap with the slot's holder, or move to the end if the slot is empty.
    if (at < line.length) [line[from], line[at]] = [line[at], line[from]];
    else line.push(...line.splice(from, 1));
  } else if (at < line.length) line[at] = id;
  else line.push(id);
  return null;
}

/** Bench a member: take them out of the lineup. */
export function benchMember(state: GameState, id: string): string | null {
  if (state.travel) return ON_THE_ROAD;
  state.lineup = state.lineup.filter((x) => x !== id);
  return null;
}

/**
 * Why the party can't hire or buy anyone right now (null if it can): taking someone on needs the party's leader (the
 * main character) in the city, not out on the road.
 */
export function leaderAwayBlock(state: GameState): string | null {
  if (!state.travel?.members.includes(state.mainId)) return null;
  return `${mainCharacter(state).name} is out on the road: taking anyone on waits until they're back in ${GUILD.city}.`;
}

/** Why the lineup can't change while the party is out on the regional map. */
export const ON_THE_ROAD = 'The party is out on the road: the lineup stays as it is until it\'s back in the city.';

/** Move a party member to position `to` in the party list (the roster order; the lineup keeps its own order). */
export function moveMember(state: GameState, id: string, to: number): void {
  const from = state.party.findIndex((c) => c.id === id);
  if (from < 0) return;
  const [c] = state.party.splice(from, 1);
  state.party.splice(Math.max(0, Math.min(state.party.length, to)), 0, c);
}

/** Drop lineup entries for members who left or can't fight (lapsed contracts), keeping the lineup's order. */
export function tidyLineup(state: GameState): void {
  state.lineup = lineupMembers(state).map((c) => c.id);
}

/** Renown a party loses when a member quits on it: ranks.quitRenownPerLevel x their level. */
export const quitRenown = (c: Pick<Character, 'level'>) => GUILD.ranks.quitRenownPerLevel * c.level;

/** A member quits the party (unpaid wages, Morale 0): no payout, but the party loses renown (quitRenown). */
function quit(state: GameState, c: Character): number {
  const lost = Math.min(state.renown, quitRenown(c));
  state.renown -= lost;
  leaveParty(state, c, isContractMember(c) || isSlave(c) ? c.contract.greed : 1);
  return lost;
}

/**
 * Release a contract member, paying their wages since payday and, before their term ends, the buyout
 * (releaseTotal). Returns an error message, or null.
 */
export function releaseContractMember(state: GameState, id: string): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isContractMember(c)) return 'Only contract members can be released.';
  if (c.contract.permanent) return `${c.name} is a Party Member: fire them instead.`;
  const cost = releaseTotal(c, state.day, state.rank);
  if (state.gold < cost) return `Not enough gold to release ${c.name} (${cost} needed).`;
  state.gold -= cost;
  earn(c, cost);
  leaveParty(state, c, c.contract.greed);
  note(state, cost ? `Released ${c.name} from their contract: paid ${cost} gold.` : `${c.name} was released and went back to the guild hall.`);
  return null;
}

// ---- Party Members ----------------------------------------------------------------------------------

/** Why this contract member won't become a Party Member now (null if they will). */
export function promoteBlock(state: GameState, id: string): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isContractMember(c)) return 'Only contract members can become Party Members.';
  if (c.contract.permanent) return `${c.name} is already a Party Member.`;
  const need = partyMemberRequirement(c.level, c.contract.greed, state.renown);
  if (need > 100) return `${c.name} won't join for good yet: your party needs more renown.`;
  if (relationshipOf(c) < need) return `${c.name} needs a relationship of ${Math.ceil(need)} to join for good (now ${Math.round(relationshipOf(c))}).`;
  return null;
}

/**
 * A contract member becomes a Party Member: permanent, on Party Member terms. Their contract ends with no buyout; the
 * wages they've earned under it since payday carry over to the next payday (as on renewal). Returns an error or null.
 */
export function promoteToPartyMember(state: GameState, id: string): string | null {
  const err = promoteBlock(state, id);
  if (err) return err;
  const c = state.party.find((m) => m.id === id)! as Character & { contract: MemberContract };
  const owed = proratedWages(c, state.day);
  const k = partyMemberContract(c, state.day, c.contract.greed);
  c.contract = { ...k, ...(owed ? { carriedWages: owed } : {}) };
  note(state, `${c.name} is now a Party Member, for good.`);
  return null;
}

/** Why this guild hall adventurer won't join as a Party Member now (null if they will). */
export function recruitBlock(state: GameState, id: string): string | null {
  const a = state.guild.pool.find((p) => p.character.id === id);
  if (!a) return 'They are no longer in the guild hall.';
  const away = leaderAwayBlock(state);
  if (away) return away;
  if (rosterFull(state)) return `Your party is full (${GUILD.maxRoster}).`;
  const rel = relationshipOf(a.character);
  const need = partyMemberRequirement(a.character.level, a.greed, state.renown);
  if (!willJoinForGood(a.character.level, a.greed, rel, state.renown)) {
    return need > 100 ? `${a.character.name} won't join for good yet: your party needs more renown.` : `${a.character.name} needs a relationship of ${Math.ceil(need)} to join for good (now ${Math.round(rel)}).`;
  }
  return null;
}

/** Recruit a guild hall adventurer with a high enough relationship straight in as a Party Member. Returns an error or null. */
export function recruitPartyMember(state: GameState, id: string): string | null {
  const err = recruitBlock(state, id);
  if (err) return err;
  const a = state.guild.pool.find((p) => p.character.id === id)!;
  const c = joinParty(state, a, partyMemberContract(a.character, state.day, a.greed));
  toggleLineup(state, c.id);
  note(state, `${c.name} joined the party as a Party Member, for good.`);
  return null;
}

// ---- drinks at the guild ------------------------------------------------------------------------------

/** An adventurer at the guild: in the guild hall or a member of a rival party. */
export function guildAdventurer(state: GameState, id: string): Character | null {
  return state.guild.pool.find((a) => a.character.id === id)?.character
    ?? state.guild.rivals.flatMap((p) => p.members).find((m) => m.character.id === id)?.character ?? null;
}

/** Someone the party can buy a drink: an adventurer at the guild, or a contract member or slave of its own. */
const drinkTarget = (state: GameState, id: string): Character | null =>
  guildAdventurer(state, id) ?? state.party.find((c) => c.id === id && isBonded(c)) ?? null;

/**
 * Why the party can't buy this adventurer a drink now (null if it can): someone at the guild or a contract member or
 * slave of its own who isn't out on the road; once a day each, and guildDrink.price gold.
 */
export function guildDrinkBlock(state: GameState, id: string): string | null {
  if (id === state.mainId) return 'Your own character has no relationship with the party to raise.';
  const c = drinkTarget(state, id);
  if (!c) return 'They are no longer at the guild.';
  if (state.travel?.members.includes(c.id)) return `${c.name} is out on the road.`;
  if (c.drinkDay === state.day) return `You already bought ${c.name} a drink today.`;
  if (state.gold < GUILD.guildDrink.price) return `Not enough gold (${GUILD.guildDrink.price} needed).`;
  return null;
}

/**
 * Buy an adventurer at the guild, or a contract member or slave of the party's, a drink: guildDrink.price gold for
 * guildDrink.relationship relationship (once a day). Returns an error or null.
 */
export function buyGuildDrink(state: GameState, id: string): string | null {
  const err = guildDrinkBlock(state, id);
  if (err) return err;
  const c = drinkTarget(state, id)!;
  state.gold -= GUILD.guildDrink.price;
  shiftRelationship(c, GUILD.guildDrink.relationship);
  c.drinkDay = state.day;
  return null;
}

/** The renown firing a Party Member costs: fireRenownShare of the party's current renown. */
export const fireRenown = (state: GameState) => state.renown * GUILD.partyMember.fireRenownShare;

/**
 * Fire a Party Member: pay the wages they've earned since payday, lose fireRenownShare of
 * the party's renown, and their relationship is cut by fireRelationshipShare. They go back to the guild hall with it.
 * Returns an error or null.
 */
export function firePartyMember(state: GameState, id: string): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isPartyMember(c)) return 'Only Party Members can be fired.';
  const cost = proratedWages(c, state.day);
  if (state.gold < cost) return `Not enough gold to pay ${c.name}'s wages (${cost} needed).`;
  state.gold -= cost;
  earn(c, cost);
  const lost = fireRenown(state);
  state.renown -= lost;
  setRelationship(c, relationshipOf(c) * GUILD.partyMember.fireRelationshipShare);
  leaveParty(state, c, c.contract.greed);
  note(state, `Fired ${c.name}${cost ? `, paying ${cost} gold in wages` : ''}. Renown -${Math.round(lost)}.`);
  return null;
}

/** Keep Party Members on the least pay and cut anyone at their level would take (they level up; it follows). */
function adjustPartyMemberPay(state: GameState): string[] {
  const out: string[] = [];
  for (const c of state.party.filter(isPartyMember)) {
    const t = partyMemberTerms(c.level, talentPriceFactor(c));
    if (t.basePay !== c.contract.basePay || t.lootPct !== c.contract.lootPct) {
      out.push(`${c.name}'s pay is now ${t.basePay} gold a week and ${t.lootPct}% of rewards.`);
      Object.assign(c.contract, t);
    }
  }
  return out;
}

/** Why the party can't set out right now, on its quest or without one (null if it can). */
export function departBlock(state: GameState): string | null {
  if (state.travel) return 'The party is already out on the road.';
  if (lineupMembers(state).length === 0) return 'No adventurers in the lineup. Pick who goes in Manage Party.';
  return null;
}

// ---- quests --------------------------------------------------------------------------------------------

export { makeQuest, questBlock, questFought } from './board';

/**
 * The day's postings on the shared board (see board.ts), plus the player's promotion quest once they have the
 * renown for the next rank (until they pass it). Promotion quests first, then by rank and level.
 */
export function refillBoard(state: GameState, rng: Rng, fill = false): void {
  const g = state.guild;
  const up = nextRank(state.rank);
  g.board = g.board.filter((q) => !q.promotion || q.rank === up);
  postQuests(state, rng, fill ? Infinity : undefined);
  if (up && promotionReady(state.rank, state.renown) && !g.board.some((q) => q.promotion) && !state.quest?.promotion) {
    g.board.unshift(makeQuest(up, state.day, rng, true));
  }
  g.board.sort((a, b) => Number(!!b.promotion) - Number(!!a.promotion) || RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank) || a.stage - b.stage);
}

/** Quests at the party's rank or below, and the next rank's promotion quest once the party has the renown for it. */
export const canTakeQuest = (state: GameState, q: Quest) => (q.promotion
  ? q.rank === nextRank(state.rank) && promotionReady(state.rank, state.renown)
  : RANKS.indexOf(q.rank) >= RANKS.indexOf(state.rank));

export function acceptQuest(state: GameState, questId: string): string | null {
  const q = state.guild.board.find((x) => x.id === questId);
  if (!q) return 'That quest is no longer on the board.';
  const block = questBlock(state);
  if (block) return block;
  if (!canTakeQuest(state, q)) {
    return q.promotion ? `The ${q.rank}-rank promotion quest needs ${rankThreshold(q.rank)} renown.` : `Your party must be ${q.rank} rank or higher for this quest.`;
  }
  state.guild.board = state.guild.board.filter((x) => x !== q);
  state.quest = q;
  return null;
}

/** A quest's XP pool from its danger D in skulls (dangerRating, from 0.5; S rank goes past 10): xp.pool a x D^2 + b x D + c (165 at half a skull, 640 at ten). */
export function questXpPool(q: Pick<Quest, 'mix'> & { type?: Quest['type'] }): number {
  const { a, b, c } = GUILD.xp.pool;
  const d = dangerRating(q);
  return Math.round(a * d * d + b * d + c);
}

/**
 * XP each member who comes back from a quest gets: a day of training's worth at their level (trainingXp) for each day
 * of the journey, plus the quest's XP pool (questXpPool) over the square root of their number, times `defeated`
 * (the share of the enemies killed or captured: 1 for a won quest). Same order as `members`.
 */
export function questXpShares(q: Pick<Quest, 'mix'> & { type?: Quest['type']; days?: number }, members: Pick<Character, 'level'>[], defeated = 1): number[] {
  if (members.length === 0) return [];
  const share = (questXpPool(q) * Math.max(0, Math.min(1, defeated))) / Math.sqrt(members.length);
  const days = Math.max(1, q.days ?? 1);
  return members.map((c) => Math.round(trainingXp(c.level) * days + share));
}

/** Grant quest XP to the members who came back (see questXpShares), with `defeated` the payout share, and report it. */
function questXpLines(state: GameState, q: Quest, members: Character[], defeated: number): string[] {
  const xp = questXpShares(q, members, defeated).map((n, i) => traitXp(members[i], gainFor(state, n)));
  const out = [`XP${defeated < 1 ? ` (${Math.round(defeated * 100)}% of the quest's share)` : ''}: ${members.map((c, i) => `${c.name} +${xp[i]}`).join(', ')}.`];
  for (const [i, c] of members.entries()) {
    const levels = grantXp(c, xp[i]);
    if (levels > 0) out.push(`${c.name} reached level ${c.level}! +${levels} skill point${levels > 1 ? 's' : ''}.`);
  }
  return out;
}

/**
 * Who takes a share of a reward: contract members with a loot cut. It goes to their personal wealth.
 */
export function rewardShares(members: Character[], reward: number): { id: string; name: string; amount: number }[] {
  const out: { id: string; name: string; amount: number }[] = [];
  const cut = (pct: number) => Math.round((reward * pct) / 100);
  for (const c of members) {
    const k = c.contract;
    const amount = k?.type === 'contract' ? cut(k.lootPct) : 0;
    if (amount > 0) out.push({ id: c.id, name: c.name, amount });
  }
  return out;
}

/** How the enemies fared in a quest's battle: those killed (they drop loot) and how many there were in all. */
export interface FoeTally {
  killed: Character[];
  total: number;
}

/**
 * Relationship a failed quest costs each contract member and slave who went: contract.relationshipFailedQuest, plus up
 * to relationshipFailedQuestShortfall more by the shortfall (rounded): 1 to 3.
 */
export const failedQuestRelationship = (shortfall: number) =>
  GUILD.contract.relationshipFailedQuest + Math.round(Math.max(0, Math.min(1, shortfall)) * GUILD.contract.relationshipFailedQuestShortfall);

/**
 * Morale each member who went loses for a quest (before injuries): moralePerTurn per round of the battle, and
 * moraleFailedQuest more for a failed quest, scaled by how far it fell short (see failShortfall: 1 = nothing done).
 */
export const questMoraleLoss = (turns: number, shortfall = 0, roundShare = 1) =>
  Math.max(0, turns) * GUILD.condition.moralePerTurn * roundShare + Math.round(Math.max(0, Math.min(1, shortfall)) * GUILD.condition.moraleFailedQuest);

/** Morale `c` loses for a quest's battle (questMoraleLoss): a Veteran's rounds cost half (and that reveals it). */
export function memberMoraleLoss(c: Character, turns: number, shortfall = 0): number {
  return questMoraleLoss(turns, shortfall, turns > 0 ? scaleByTraits(c, 'roundMorale', 1) : 1);
}

/**
 * Glory Hound: Morale for the enemies a member killed in a battle, or a loss for killing none. Only for members whose
 * kills were counted (`kills` in their BattleCondition). Returns the report lines.
 */
export function gloryMorale(went: Character[], conditions: BattleCondition[]): string[] {
  const out: string[] = [];
  for (const c of went) {
    const t = traitValueOf(c, 'killMorale');
    const kills = conditions.find((x) => x.id === c.id)?.kills;
    if (!t || kills === undefined) continue;
    const d = kills > 0 ? t.value * kills : TRAITS[t.id].noKillMorale ?? 0;
    if (!d) continue;
    const moved = moraleChange(c, d);
    revealTrait(c, t.id);
    out.push(`${c.name} ${kills > 0 ? `revels in ${kills} kill${kills === 1 ? '' : 's'}` : 'sulks without a kill'}: Morale ${moved >= 0 ? '+' : ''}${moved}.`);
  }
  return out;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** How a report line about someone who died ends. */
export const DIED = 'They did not survive.';

/**
 * What a battle cost the members who went: each loses Health for how low they fell (healthLoss, times `injuryShare`:
 * half in a showmatch) and for bleeding out, and Morale with it. Health 0 kills, and so does a fate that spares nobody
 * (BattleCondition.fate: bled out, or left behind); the dead leave the party (their gear goes to the stash) and everyone
 * left loses Morale over it. The leader can die too: the player then names another (leader.ts). `occasion`
 * ends the death note ("on \"Quest Title\""). Returns the dead and the report lines.
 */
export function battleInjuries(
  state: GameState, went: Character[], conditions: BattleCondition[], occasion: string, injuryShare = 1,
): { dead: Character[]; lines: string[] } {
  const C = GUILD.condition;
  const lines: string[] = [];
  const dead: Character[] = [];
  for (const c of went) {
    const r = conditions.find((x) => x.id === c.id);
    if (!r) continue;
    const fatal = r.fate && r.fate !== 'gotAway';
    const loss = fatal ? healthOf(c) : Math.round(healthLoss(r.lowestHp, r.fell, injuryRatio(c)) * injuryShare) + (r.bled ?? 0);
    if (r.fate === 'gotAway') lines.push(`${c.name} was left behind, stabilized, and made it away.`);
    if (loss <= 0) continue;
    revealAll(c, traitsWith(c, 'injury'));
    changeHealth(c, -loss);
    if (healthOf(c) <= 0) {
      dead.push(c);
      continue;
    }
    changeMorale(c, -loss * C.moralePerHealthLost);
    lines.push(`${c.name} is injured: Health ${healthOf(c)}/100 (-${loss}).`);
  }
  for (const c of dead) {
    const back = takeGear(state, c);
    const gear = `${c.name}'s ${back.map(itemName).join(' and ')}`;
    if (back.length) lines.push(state.travel ? `The party carries ${gear} home.` : `${gear} went to the stash.`);
    state.party = state.party.filter((m) => m !== c);
    state.lineup = state.lineup.filter((id) => id !== c.id);
    delete state.schedule[c.id];
    delete state.food[c.id];
    delete state.lodging[c.id];
    const fate = conditions.find((x) => x.id === c.id)?.fate;
    lines.push(`${fate === 'bledOut' ? `${c.name} bled out on the field.` : fate === 'leftBleeding' ? `${c.name} was left bleeding on the field.`
      : fate === 'leftBehind' ? `${c.name} was left behind, stabilized, but never made it away.` : `${c.name}'s wounds were fatal (Health 0).`} ${DIED}`);
    note(state, `${c.name} died ${occasion}.`);
  }
  if (dead.length) for (const c of state.party) changeMorale(c, -C.moraleMemberDied * dead.length);
  return { dead, lines };
}

/**
 * What a won battle brings home: enemies who surrendered (only humans do) become prisoners, to be registered at the
 * city gate, and every foe killed or captured leaves its gear and its type's drops (see enemyLoot in loot.ts).
 * Nothing from a lost battle: the battlefield can only be looted once the enemy is driven off. In a Bounty Hunt
 * (`hunt`) prisoners' wanted levels are set (huntWanted), and its target keeps their name.
 */
function battleSpoils(state: GameState, outcome: 'victory' | 'left' | 'defeat', rng: Rng, surrendered: Character[], killed: Character[], hunt?: Quest): string[] {
  const lines: string[] = [];
  const isTarget = (c: Character) => !!hunt?.target && c.name === hunt.target;
  if (outcome === 'victory') {
    for (const foe of surrendered) {
      // Their gear is loot (below): a prisoner comes with nothing.
      // An enemy's skills are its own (skills.json _enemies): as a prisoner it has none, every skill point to spend.
      const p = randomAdventurer(foe.level, rng, { avoidNames: new Set(state.party.map((m) => m.name)), unarmed: true, unskilled: true });
      if (isTarget(foe)) p.name = foe.name;
      const wanted = hunt ? huntWanted(isTarget(foe)) : rollWanted(rng);
      state.prisoners.push({ character: p, price: bounty(foe.enemyType ?? '', wanted), greed: rollGreed(rng), wanted });
      lines.push(`${p.name} (Lv ${p.level}, ${isTarget(foe) ? 'the target' : foe.name}, wanted level ${wanted}) surrendered and was taken prisoner. Register them at the city gate.`);
    }
  }
  // Loot (only once the enemy is driven off: the battlefield can't be looted before): what every foe leaves,
  // killed or captured, whether or not the quest needed them. Trophies are turned in at the city gate, the rest sells at
  // the marketplace; essences can be used on a member for XP instead. Their gear fits nobody in the party.
  const loot = battleLoot(killed, surrendered, outcome === 'victory' ? 'victory' : 'defeat');
  if (loot.length) {
    gainItems(state, loot);
    const list = (kind: (k: Item['kind']) => boolean) => stacks(loot.filter((i) => kind(i.kind))).map((x) => `${itemName(x.item)}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ');
    const sum = (k: Item['kind']) => loot.filter((i) => i.kind === k).reduce((t, i) => t + itemValue(i), 0);
    const materials = list((k) => k === 'material');
    const trophyList = list((k) => k === 'trophy');
    const essences = list((k) => k === 'crystal');
    const gear = list((k) => k === 'weapon' || k === 'armor');
    const valuables = list((k) => k === 'junk');
    if (trophyList) lines.push(`Trophies: ${trophyList}. Turn them in at the city gate (${sum('trophy')} gold).`);
    if (materials) lines.push(`Materials: ${materials} (to sell at the Marketplace: ${sum('material')} gold).`);
    if (essences) lines.push(`Essences: ${essences} (to use on members in Equipment for ${loot.reduce((t, i) => t + itemXp(i), 0)} XP in all, or sell for ${sum('crystal')} gold).`);
    if (valuables) lines.push(`Valuables: ${valuables} (to sell at the Marketplace: ${sum('junk')} gold).`);
    if (gear) lines.push(`Gear: ${gear} (fits nobody in the party; to sell at the Marketplace: ${sum('weapon') + sum('armor')} gold).`);
  }
  return lines;
}

/** A line for the report when the party can't carry everything it has after a battle (the map asks what to leave behind). */
const overloaded = (state: GameState): string[] => (cargoOver(state)
  ? [`That's more than the party can carry (${cargoText(state)}): something has to be left behind.`]
  : []);

/**
 * Settle the accepted quest's battle: injuries and deaths (from `conditions`, one per member who fought), Morale, XP,
 * loot and prisoners. The quest isn't completed yet: that, its reward and its renown wait until the party is back in the
 * city (completeQuest), and until then it stays the party's quest. (With no journey under way it's completed at once.)
 * Returns report lines, and leaves the report for the city gate (GameState.questReport).
 *
 * `outcome` is how the battle ended: 'victory' (no enemy left on the map), 'left' (the party got out) or 'defeat' (it
 * fell). `completion` (0-1) is the objective's score (objective.ts); missing, it's the share of `foes` killed or
 * captured, or 1 for a victory / 0 otherwise when there's no tally. The quest pays that share of its reward (see
 * payoutShare) and fails below questTypes.failBelow, with every failure penalty scaled by the shortfall. Loot and
 * prisoners (enemies who `surrendered`) come only with a victory. `turns` is how many rounds were fought (from first
 * contact): each costs Morale.
 */
export function resolveQuest(
  state: GameState, outcome: 'victory' | 'left' | 'defeat', rng: Rng, conditions: BattleCondition[] = [], surrendered: Character[] = [],
  foes?: FoeTally, turns = 0, completion?: number,
): string[] {
  const q = state.quest;
  if (!q || questFought(state)) return [];
  const went = lineupMembers(state);
  const lines: string[] = [];
  const type = q.type;
  completion = Math.max(0, Math.min(1, completion
    ?? (foes && foes.total > 0 ? (foes.killed.length + surrendered.length) / foes.total : outcome === 'victory' ? 1 : 0)));
  const share = payoutShare(type, completion);
  const shortfall = failShortfall(share);
  const success = shortfall === 0;
  const fullAt = OBJECTIVES[type].fullAt;
  // A hunt pays no gold of its own (Quest.worth).
  const prizeOnly = q.worth !== undefined;
  lines.push(`${OBJECTIVES[type].name}: ${pct(completion)} done${completion < fullAt ? ` (${pct(fullAt)} ${prizeOnly ? 'completes it' : 'pays in full'})` : ''}${prizeOnly ? '. ' : ', '}${prizeOnly ? '' : `so ${pct(share)} of the reward. `}${success ? 'Enough to complete the quest.' : prizeOnly ? 'Quest failed.' : `Quest failed (below ${pct(GUILD.questTypes.failBelow)} of the reward).`}`);

  // Morale for the battle, then injuries and deaths (Health 0).
  for (const c of went) changeMorale(c, -memberMoraleLoss(c, turns, shortfall));
  const glory = gloryMorale(went, conditions);
  const wounds = battleInjuries(state, went, conditions, `on "${q.title}"`);
  const dead = wounds.dead;
  lines.push(...wounds.lines);
  const members = went.filter((c) => !dead.includes(c));
  if (outcome === 'defeat' && !success) lines.push('The party limps home to recover.');
  // XP: a day of training's worth, and the quest's pool times the share earned.
  if (members.length) lines.push(...questXpLines(state, q, members, share));
  const before = state.prisoners.length;
  lines.push(...battleSpoils(state, outcome, rng, surrendered, foes?.killed ?? [], type === 'bounty' ? q : undefined));
  const caught = state.prisoners.slice(before);
  // What the quest's own job brought back beyond what it needed (Collect Resources: extra items, sold as materials).
  // Treasure Hunt: what the chests held, and the prize.
  const haul = OBJECTIVES[type].haul?.(q, completion, outcome, rng) ?? [];
  // What a hunt's prisoners, or its treasure, are worth, of all they could be.
  const prize = q.worth === undefined ? undefined : {
    got: incomeFor(state, type === 'bounty' ? caught.reduce((n, p) => n + p.price, 0) : haul.reduce((n, i) => n + itemValue(i), 0)),
    full: incomeFor(state, q.worth),
  };
  if (haul.length) {
    gainItems(state, haul);
    const list = (xs: Item[]) => stacks(xs).map((x) => `${itemName(x.item)}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ');
    const relics = haul.filter((i) => i.kind === 'crystal');
    const goods = haul.filter((i) => !relics.includes(i));
    if (goods.length) lines.push(`${type === 'treasure' ? 'Found' : 'Extras kept'}: ${list(goods)}, ${type === 'treasure' ? 'valuables' : 'materials'} worth ${goods.reduce((sum, i) => sum + itemValue(i), 0)} gold (to sell at the Marketplace).`);
    for (const i of relics) lines.push(`The relic: ${itemName(i)} (an essence: ${itemXp(i)} XP for a member in Equipment, or ${itemValue(i)} gold at the Marketplace).`);
  }
  lines.push(...sponsorBattlePay(state, foes?.killed ?? [], outcome === 'victory' ? surrendered.length : 0));
  if (members.length) lines.push(`Morale -${questMoraleLoss(turns, shortfall)} (${turns} round${turns === 1 ? '' : 's'} of battle${shortfall > 0 ? ', a failed quest' : ''}): ${members.map((c) => `${c.name} ${Math.round(c.morale ?? 0)}`).join(', ')}.`);
  lines.push(...glory, ...fightObedience(members));
  lines.push(...moraleDepartures(state));
  lines.push(...overloaded(state));
  lines.push(...takeReveals());
  // A church blessing lasts one quest's battle.
  if (state.blessing) {
    lines.push(`The church's blessing (+${state.blessing}% all stats) has faded.`);
    delete state.blessing;
  }
  // What it will pay once the party is back: its share of the gold whether or not it passed; renown only if it did, and
  // never for a special quest (Hunter's Guild), less what a failure and every death cost. Each Highborn who went adds to
  // the renown. What the campaign's Game Speed and Strategy Layer let the party gain from it.
  const fullGold = incomeFor(state, q.reward);
  const renownMult = went.reduce((m, c) => m * traitMult(c, 'renown'), 1);
  const fullRenown = SPECIAL_QUEST_TYPES.includes(type) ? 0 : gainFor(state, q.renown * renownMult);
  const gainedRenown = success ? Math.round(fullRenown * share) : 0;
  state.questReport = {
    title: q.title, rank: q.rank, type, ending: outcome, completion, share, success,
    gold: Math.round(fullGold * share), fullGold, renown: gainedRenown - renownLoss(q.renown, shortfall, dead.length), fullRenown, lines,
    deaths: dead.length, pending: true, ...(prize ? { prize } : {}),
  };
  const ids = members.map((c) => c.id).filter((id) => state.party.some((c) => c.id === id));
  tidyLineup(state);
  if (state.travel) {
    // Out on the regional map: the battle takes a couple of hours, then the party heads home (see travel.ts).
    state.travel.fought = true;
    state.travel.members = state.travel.members.filter((id) => ids.includes(id));
    state.hour = (state.hour ?? DAWN) + BATTLE_HOURS;
    lines.push(`The battle took ${BATTLE_HOURS} hours. Head back to ${GUILD.city} on the regional map.`);
    note(state, `Fought for "${q.title}" (${pct(completion)} done).`);
  } else {
    state.lastQuestDay = state.day;
    state.questMembers = ids;
    completeQuest(state, state.party.filter((c) => ids.includes(c.id)));
  }
  return lines;
}

/**
 * Complete the quest fought, with the party back in the city (`back`: who made it): its gold and loot cuts, renown,
 * promotion, relationships and the sponsor's pay. If nobody made it back, it fails and pays nothing. Returns report
 * lines, added to the quest's report too.
 */
export function completeQuest(state: GameState, back: Character[]): string[] {
  const q = state.quest;
  const r = state.questReport;
  if (!q || !r?.pending) return [];
  delete r.pending;
  state.quest = null;
  const lines: string[] = [];
  if (!back.length) {
    lines.push('Nobody came back to report on the quest: it failed, and pays nothing.');
    Object.assign(r, { share: 0, success: false, gold: 0, ...(r.prize ? { prize: { ...r.prize, got: 0 } } : {}) });
  }
  const { share, success, gold, type } = r;
  const deaths = r.deaths ?? 0;
  const shortfall = failShortfall(share);
  // Renown: lost for a failed quest (scaled by the shortfall) and for every death.
  const lostRenown = renownLoss(q.renown, shortfall, deaths);
  if (lostRenown > 0) {
    state.renown = Math.max(0, state.renown - lostRenown);
    const why = [shortfall > 0 ? 'a failed quest' : '', deaths ? `${deaths} death${deaths > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
    lines.push(`Renown -${Math.round(lostRenown)} (${why}).`);
  }
  if (gold > 0) {
    const shares = rewardShares(back, gold);
    const paid = shares.reduce((sum, x) => sum + x.amount, 0);
    for (const x of shares) earn(back.find((m) => m.id === x.id)!, x.amount);
    state.gold += gold - paid;
    lines.push(`Reward: ${gold}${gold < r.fullGold ? ` of ${r.fullGold}` : ''} gold${paid ? ` (${shares.map((x) => `${x.name} takes ${x.amount}`).join(', ')}; you keep ${gold - paid})` : ''}.`);
  } else if (!r.prize) lines.push('No reward.');
  const gainedRenown = success ? Math.round(r.fullRenown * share) : 0;
  r.renown = gainedRenown - lostRenown;
  if (success) {
    state.progress.victories += 1;
    state.renown += gainedRenown;
    if (!SPECIAL_QUEST_TYPES.includes(type)) {
      lines.push(`Renown +${gainedRenown}${gainedRenown < r.fullRenown ? ` of ${r.fullRenown}` : ''}.`);
      for (const c of back.filter((x) => traitValueOf(x, 'renown'))) revealAll(c, traitsWith(c, 'renown'));
    }
    if (q.promotion && q.rank === nextRank(state.rank)) {
      if (share >= 1) {
        state.rank = q.rank;
        state.belowRankSince = 0;
        lines.push(note(state, `Your party passed the promotion quest and is now ${q.rank} rank!`));
      } else lines.push(`The guild wanted the job done in full (${pct(OBJECTIVES[type].fullAt)}): no promotion this time.`);
    }
    for (const c of back) changeRelationship(c, GUILD.contract.relationshipPerQuest);
  } else {
    state.progress.defeats += 1;
    const rel = failedQuestRelationship(shortfall);
    for (const c of back) changeRelationship(c, -rel);
  }
  if (success) lines.push(...sponsorQuestPay(state, type));
  lines.push(...takeReveals());
  note(state, success ? `Completed "${q.title}" (${SPECIAL_QUEST_TYPES.includes(type) ? '' : `${q.rank} rank, `}${pct(r.completion)} done): ${r.prize ? `${type === 'bounty' ? 'prisoners' : 'treasure'} worth ${r.prize.got} gold` : `${gold} gold reward`}.` : `Failed "${q.title}" (${SPECIAL_QUEST_TYPES.includes(type) ? '' : `${q.rank} rank, `}${pct(r.completion)} done).`);
  lines.push(...rankNews(state));
  r.lines.push(...lines);
  return lines;
}

/**
 * A fight with a group met on the regional map (src/game/encounters.ts): the travellers' Morale for the battle and its
 * outcome, their injuries and deaths, XP (travel.encounters.xpShare of the XP pool a quest against the group would
 * give, times the share of it defeated), and from a win its prisoners and loot. No gold, no renown; the sponsor pays
 * for kills and prisoners as on a quest, once the party is back. The quest the party is on carries on. The battle takes BATTLE_HOURS.
 */
export function resolveEncounter(
  state: GameState, outcome: 'victory' | 'left' | 'defeat', rng: Rng, conditions: BattleCondition[] = [], surrendered: Character[] = [],
  foes?: FoeTally, turns = 0,
): string[] {
  const t = state.travel;
  const e = t?.encounter;
  if (!t || !e) return [];
  const went = state.party.filter((c) => t.members.includes(c.id));
  const lines: string[] = [];
  const defeated = outcome === 'victory' ? 1 : foes && foes.total > 0 ? Math.min(1, (foes.killed.length + surrendered.length) / foes.total) : 0;
  const name = ENEMY_GROUPS[e.group]?.name ?? 'band of enemies';
  lines.push(outcome === 'victory' ? `The party beat the ${name}.` : outcome === 'left' ? `The party broke away from the ${name}.` : `The ${name} got the better of the party.`);
  const shortfall = 1 - defeated;
  for (const c of went) changeMorale(c, -memberMoraleLoss(c, turns, shortfall));
  const glory = gloryMorale(went, conditions);
  const wounds = battleInjuries(state, went, conditions, `fighting the ${name} on the road`);
  lines.push(...wounds.lines);
  const members = went.filter((c) => !wounds.dead.includes(c));
  if (members.length) {
    const pool = questXpPool({ mix: e.mix }) * GUILD.travel.encounters.xpShare * defeated / Math.sqrt(members.length);
    const xp = members.map((c) => traitXp(c, gainFor(state, Math.round(pool))));
    if (xp.some((n) => n > 0)) {
      lines.push(`XP${defeated < 1 ? ` (${Math.round(defeated * 100)}% of the enemies defeated)` : ''}: ${members.map((c, i) => `${c.name} +${xp[i]}`).join(', ')}.`);
      for (const [i, c] of members.entries()) {
        const levels = grantXp(c, xp[i]);
        if (levels > 0) lines.push(`${c.name} reached level ${c.level}! +${levels} skill point${levels > 1 ? 's' : ''}.`);
      }
    }
  }
  lines.push(...battleSpoils(state, outcome, rng, surrendered, foes?.killed ?? []));
  lines.push(...sponsorBattlePay(state, foes?.killed ?? [], outcome === 'victory' ? surrendered.length : 0));
  if (members.length) lines.push(`Morale -${questMoraleLoss(turns, shortfall)} (${turns} round${turns === 1 ? '' : 's'} of battle${shortfall > 0 ? `, ${outcome === 'victory' ? 'a win' : 'not a win'}` : ''}): ${members.map((c) => `${c.name} ${Math.round(c.morale ?? 0)}`).join(', ')}.`);
  lines.push(...glory, ...fightObedience(members), ...takeReveals());
  lines.push(...moraleDepartures(state));
  lines.push(...overloaded(state));
  note(state, `${outcome === 'victory' ? 'Beat' : outcome === 'left' ? 'Broke away from' : 'Lost a fight against'} the ${name} ${encounterWhere(e)}.`);
  const ids = members.map((c) => c.id).filter((id) => state.party.some((c) => c.id === id));
  t.members = t.members.filter((id) => ids.includes(id));
  delete t.encounter;
  tidyLineup(state);
  state.hour = (state.hour ?? DAWN) + BATTLE_HOURS;
  lines.push(`The fight took ${BATTLE_HOURS} hours.`);
  return lines;
}

/**
 * What a battle costs the slaves among those who fought it (and came through): slave.obediencePerFight Obedience each.
 * Returns the report line, if any.
 */
export function fightObedience(fought: Character[]): string[] {
  const S = GUILD.slave;
  const slaves = fought.filter(isSlave).filter((c) => c.contract.obedience > 0);
  if (!slaves.length || S.obediencePerFight <= 0) return [];
  const now = slaves.map((c) => {
    const could = obedientEnoughToWork(c);
    c.contract.obedience = Math.max(0, c.contract.obedience - S.obediencePerFight);
    return `${c.name} ${Math.floor(c.contract.obedience)}${could && !obedientEnoughToWork(c) ? ' (too unruly for Odd Jobs or the Marketplace)' : ''}`;
  });
  return [`Obedience -${S.obediencePerFight} for fighting: ${now.join(', ')}.`];
}

/** Does this member spend the day working (Odd Jobs, the Marketplace stall)? `away`: the members out on the road. */
export const worksToday = (state: GameState, c: Character, away: string[] = state.travel?.members ?? []) =>
  isWork(activityOf(state, c)) && scheduledMembers(state, away).includes(c);

/**
 * Slaves' Obedience at the end of the day: a day's work (the `worked` ids) wears it down, then it moves a share of the
 * way toward their relationship (obedienceAfterDay). Returns messages for big moves, and when a slave becomes (un)fit
 * to work.
 */
export function obedienceDrift(state: GameState, worked: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  const work = GUILD.slave.workObedience;
  for (const c of state.party) {
    if (!isSlave(c)) continue;
    const k = c.contract;
    const before = k.obedience;
    k.obedience = obedienceAfterDay(before, relationshipOf(c), worked.has(c.id));
    if (before >= work !== k.obedience >= work) {
      out.push(note(state, k.obedience >= work
        ? `${c.name}'s Obedience rose to ${Math.floor(k.obedience)}: obedient enough for Odd Jobs and the Marketplace again.`
        : `${c.name}'s Obedience fell to ${Math.floor(k.obedience)}: too unruly for Odd Jobs or the Marketplace (needs ${work}).`));
    } else if (Math.floor(before / 10) !== Math.floor(k.obedience / 10)) {
      // Otherwise only mention it when it crosses a multiple of 10, to keep the log readable.
      out.push(note(state, `${c.name}'s Obedience ${k.obedience > before ? 'rose' : 'fell'} to ${Math.floor(k.obedience)}.`));
    }
  }
  return out;
}

/** Glutton: a day they eat (the party's food in the city, supplies or an inn on the road) does them good: Health. */
function goodMeal(c: Character): void {
  const t = traitValueOf(c, 'mealHealth');
  if (!t) return;
  changeHealth(c, t.value);
  revealTrait(c, t.id);
}

/** Change a member's Morale and return by how much it actually moved (after traits and the 0-100 limits). */
function moraleChange(c: Character, delta: number): number {
  if (!delta) return 0;
  const was = moraleOf(c);
  changeMorale(c, delta);
  return moraleOf(c) - was;
}

/** Members at 0 Morale leave the party (never the main character). Returns the messages. */
export function moraleDepartures(state: GameState): string[] {
  const out: string[] = [];
  for (const c of state.party.filter((m) => m.id !== state.mainId && moraleOf(m) <= 0)) {
    const lost = quit(state, c);
    out.push(note(state, `${c.name} has had enough (Morale 0) and left the party.${lost ? ` Renown -${Math.round(lost)}.` : ''}`));
  }
  return out;
}

/** At the end of the day, contract members whose relationship has fallen to 0 quit, costing renown. */
export function relationshipDepartures(state: GameState): string[] {
  const out: string[] = [];
  for (const c of state.party.filter((m) => isContractMember(m) && relationshipOf(m) <= 0)) {
    const lost = quit(state, c);
    out.push(note(state, `${c.name} has had enough of the party (relationship 0) and quit.${lost ? ` Renown -${Math.round(lost)}.` : ''}`));
  }
  return out;
}

/** Update the leaderboard ranks; returns the player's promotion or demotion message, if any. */
export function rankNews(state: GameState): string[] {
  const ranks = updateRanks(state);
  for (const t of ranks.news) state.guild.news.push({ day: state.day, text: t });
  if (!ranks.player) return [];
  const up = RANKS.indexOf(ranks.player.to) < RANKS.indexOf(ranks.player.from);
  return [note(state, up ? `Your party has been promoted to ${ranks.player.to} rank!` : `Your party has slipped to ${ranks.player.to} rank.`)];
}

// ---- the calendar ------------------------------------------------------------------------------------

/** People the party feeds and houses each day. */
export function boarders(state: GameState): Character[] {
  return state.party.filter((c) => c.contract?.type === 'main' || c.contract?.type === 'slave' || isContractMember(c));
}

/** A night's lodging for one member at `where`: an inn's price, free in a residence or outside, stablesPerPerson in the stables. */
export function lodgingPrice(where: CityLodging): number {
  if (where === 'outside') return 0;
  if (where === 'stables') return GUILD.lodging.stablesPerPerson;
  return isResidence(where) ? 0 : GUILD.inns[where].pricePerPerson;
}

/**
 * Housed members who spend the night in the city (where they lodge, set in Manage Party). On a 'city' night that's
 * all of them. On a 'road' night (a multi-day quest) it's those not out on the quest (`away`); with no `away` list
 * the whole party is on the road.
 */
export function cityBoarders(state: GameState, night: 'road' | 'city' = 'road', away?: string[]): Character[] {
  if (night === 'road' && !away) return [];
  const out = new Set(night === 'road' ? away : []);
  return boarders(state).filter((c) => !out.has(c.id));
}

/**
 * Lodging for one night: each housed member in the city pays for where they lodge (Manage Party); nights on the
 * road (quests) are free (food is still paid). See cityBoarders.
 */
export function lodgingCost(state: GameState, night: 'road' | 'city' = 'road', away?: string[]): number {
  return cityBoarders(state, night, away).reduce((s, c) => s + lodgingPrice(lodgingOf(state, c)), 0);
}

/** A day's food for one member at their quality (a Glutton's costs double). */
export const memberFoodCost = (state: GameState, c: Character) => Math.round(GUILD.food[foodOf(state, c)].pricePerPerson * traitMult(c, 'foodCost'));

/**
 * A day's food for everyone the party feeds, each at their own quality: those out on the road (`away` on a road night)
 * eat their supplies, or at an inn (innCost).
 */
export function foodCost(state: GameState, night: 'road' | 'city' = 'city', away?: string[]): number {
  const out = new Set(night === 'road' ? away ?? [] : []);
  return boarders(state).filter((c) => !out.has(c.id)).reduce((s, c) => s + memberFoodCost(state, c), 0);
}

/** The members out on the road tonight (`away` on a road night), in the party's order. */
const onTheRoad = (state: GameState, night: 'road' | 'city', away?: string[]) =>
  night === 'road' && away ? state.party.filter((c) => away.includes(c.id)) : [];

/** A night at a settlement's inn for those on the road: travel.innTier's room and travel.innFood's meals each. */
export function innCost(state: GameState, away?: string[]): number {
  const T = GUILD.travel;
  return onTheRoad(state, 'road', away).length * (GUILD.inns[T.innTier].pricePerPerson + GUILD.food[T.innFood].pricePerPerson);
}

/** Food and lodging for one day and night (with `inn`, those on the road spend it at a settlement's inn). */
export const dailyUpkeep = (state: GameState, night: 'road' | 'city' = 'road', away?: string[], inn = false) =>
  lodgingCost(state, night, away) + foodCost(state, night, away) + (inn ? innCost(state, away) : 0);

/** Members lodging at a residence. */
export function residents(state: GameState, ring: Ring): Character[] {
  return boarders(state).filter((c) => lodgingOf(state, c) === ring);
}

/**
 * Set where a member sleeps in the city. Only members the party houses (see boarders) need lodging; a residence
 * must be owned and have room (residences.capacity). Returns an error message, or null.
 */
export function setLodging(state: GameState, id: string, where: CityLodging): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c) return 'Not in the party.';
  if (!isHoused(c)) return `${c.name} finds their own lodging.`;
  if (isResidence(where)) {
    const home = GUILD.residences[where];
    if (!state.residences.includes(where)) return `You don't own the ${home.name}.`;
    if (lodgingOf(state, c) !== where && residents(state, where).length >= GUILD.residences.capacity) {
      return `The ${home.name} is full (${GUILD.residences.capacity} residents).`;
    }
  }
  // Their default (see defaultLodging) isn't stored, so a change of default in guild.json reaches them.
  if (where === defaultLodging(c)) delete state.lodging[id];
  else state.lodging[id] = where;
  return null;
}

/**
 * What buying a residence with a loan costs (residences.loan): `down` gold up front, then `owed` in all, `payment` each
 * payday (rounded up; the last one is what's left).
 */
export function loanTerms(ring: Ring): { down: number; owed: number; payment: number } {
  const { price } = GUILD.residences[ring];
  const L = GUILD.residences.loan;
  const down = Math.round(price * L.downShare);
  const owed = Math.round((price - down) * L.repayShare);
  return { down, owed, payment: Math.ceil(owed / L.weeks) };
}

/** Paydays until a loan is paid off. */
export const loanWeeksLeft = (loan: ResidenceLoan) => Math.ceil(loan.owed / loan.payment);

/** Buy a residence in a ring, outright or with a loan (loanTerms). Returns an error message, or null. */
export function buyResidence(state: GameState, ring: Ring, loan = false): string | null {
  const home = GUILD.residences[ring];
  if (state.residences.includes(ring)) return `You already own the ${home.name}.`;
  const { down, owed, payment } = loanTerms(ring);
  const price = loan ? down : home.price;
  if (state.gold < price) return `Not enough gold (${price} needed).`;
  state.gold -= price;
  state.residences.push(ring);
  if (loan && owed > 0) (state.loans ??= {})[ring] = { owed, payment };
  note(state, loan ? `Bought the ${home.name} with a loan: ${down} gold now, then ${payment} each payday (${down + owed} in all).` : `Bought the ${home.name} for ${home.price} gold.`);
  return null;
}

/** What the Estate Office pays for a residence owned outright. */
export const residenceSellPrice = (ring: Ring) => Math.round(GUILD.residences[ring].price * GUILD.residences.sellShare);

/** What the party gets for a residence it sells: residenceSellPrice, less what it still owes on its loan (never below 0). */
export const residenceSaleGold = (state: GameState, ring: Ring) => Math.max(0, residenceSellPrice(ring) - (state.loans?.[ring]?.owed ?? 0));

/** The loan on a residence is settled (paid off, or the residence is gone). */
function clearLoan(state: GameState, ring: Ring): void {
  if (!state.loans?.[ring]) return;
  delete state.loans[ring];
  if (!Object.keys(state.loans).length) delete state.loans;
}

/**
 * A residence goes back to the Estate Office for residenceSaleGold, which settles its loan. Its residents go back to
 * their default lodging until moved. Returns the gold received and a sentence about the residents ('' if none).
 */
function returnResidence(state: GameState, ring: Ring): { gold: number; moved: string } {
  const gold = residenceSaleGold(state, ring);
  const moved = residents(state, ring);
  for (const c of moved) delete state.lodging[c.id];
  state.residences = state.residences.filter((r) => r !== ring);
  clearLoan(state, ring);
  state.gold += gold;
  return { gold, moved: moved.length ? ` ${moved.map((c) => `${c.name} goes back to ${lodgingName(defaultLodging(c))}`).join(', ')} until you find them somewhere.` : '' };
}

/** Sell a residence back to the Estate Office (returnResidence). Returns the gold received (0 if not owned, or if its loan takes it all). */
export function sellResidence(state: GameState, ring: Ring): number {
  if (!state.residences.includes(ring)) return 0;
  const owed = state.loans?.[ring]?.owed ?? 0;
  const { gold, moved } = returnResidence(state, ring);
  const { name } = GUILD.residences[ring];
  note(state, `${gold || !owed ? `Sold the ${name} to the Estate Office for ${gold} gold${owed ? `, after the ${owed} still owed on its loan` : ''}.` : `Gave the ${name} back to the Estate Office, which settles its loan.`}${moved}`);
  return gold;
}

/** End the day in the city: every housed member spends the night where they lodge (see setLodging). Returns the messages. */
export function endDay(state: GameState, rng: Rng, opts: { inn?: boolean } = {}): string[] {
  const { night, away } = tonight(state);
  return advanceDay(state, rng, night, away, opts);
}

/**
 * Who can have a round of drinks today: only right after a quest, and only the members who went on it (and are still
 * in the party). Empty on any other day, or once the round has been had.
 */
export function drinkers(state: GameState): Character[] {
  if (state.lastQuestDay !== state.day || state.drinksDay === state.day) return [];
  // Only those in the city: anyone already back out on the road misses the round.
  const went = new Set(state.questMembers);
  const away = new Set(state.travel?.members ?? []);
  return state.party.filter((c) => went.has(c.id) && !away.has(c.id));
}

/** Back from a quest today and the members who went haven't had their round of drinks yet (End Day warns about it). */
export const drinksSkipped = (state: GameState) => drinkers(state).length > 0;

/** A round of drinks at an inn for the members back from today's quest (once, after a quest). Returns an error message, or null. */
export function buyDrinks(state: GameState, inn: InnTier): string | null {
  if (state.drinksDay === state.day && state.lastQuestDay === state.day) return 'The party already had a round today.';
  const who = drinkers(state);
  if (!who.length) return 'Drinks are for celebrating a quest: come back after one.';
  const cost = drinksCost(state, inn);
  if (state.gold < cost) return `Not enough gold (${cost} needed).`;
  state.gold -= cost;
  state.drinksDay = state.day;
  const base = GUILD.inns[inn].drinksMorale;
  const extra: string[] = [];
  for (const c of who) {
    // A Heavy Drinker gets more out of it, and a Life of the Party lifts everyone else at the table.
    const lift = who.filter((o) => o !== c && traitValueOf(o, 'partyDrinks'));
    const morale = scaleByTraits(c, 'drinksMorale', base) + lift.reduce((s, o) => s + traitValueOf(o, 'partyDrinks')!.value, 0);
    for (const o of lift) revealAll(o, traitsWith(o, 'partyDrinks'));
    changeMorale(c, morale);
    if (morale !== base) extra.push(`${c.name} +${morale}`);
  }
  note(state, `A round of drinks at a ${GUILD.inns[inn].name.toLowerCase()} (${cost} gold): Morale +${base} for ${who.map((c) => c.name).join(', ')}${extra.length ? ` (${extra.join(', ')})` : ''}.`);
  return null;
}

/** A round for the members back from today's quest: drinksPerPerson each (a Heavy Drinker's share costs double). */
export const drinksCost = (state: GameState, inn: InnTier) =>
  Math.round(drinkers(state).reduce((n, c) => n + traitMult(c, 'drinksCost'), 0) * GUILD.inns[inn].drinksPerPerson);

/** Members who follow their schedule today: everyone not on (or just back from) a quest. */
export function scheduledMembers(state: GameState, away: string[] = []): Character[] {
  const busy = new Set([...away, ...(state.lastQuestDay === state.day ? state.questMembers : [])]);
  return state.party.filter((c) => !busy.has(c.id));
}

/** The day's work: each member's scheduled activity, and everyone's nightly recovery. */
function runSchedule(state: GameState, away: string[]): string[] {
  const S = GUILD.schedule;
  const out: string[] = [];
  const home = new Set(scheduledMembers(state, away).map((c) => c.id));
  const done: Record<string, string[]> = {};
  for (const c of state.party) {
    const act = home.has(c.id) ? activityOf(state, c) : null;
    const was = healthOf(c);
    changeHealth(c, GUILD.condition.healthPerDay * (act === 'recover' ? S.recoverMultiplier : 1));
    if (was < 100 && healthOf(c) === 100) out.push(`${c.name} has fully recovered.`);
    // The schedule stays as the player set it, except Recover once Health is full: back to Day Off.
    if (state.schedule[c.id] === 'recover' && healthOf(c) === 100) {
      state.schedule[c.id] = 'dayOff';
      out.push(`${c.name} is at full Health: back to Day Off.`);
    }
    if (!act) continue;
    if (act === 'training') {
      const levels = grantXp(c, traitXp(c, gainFor(state, trainingXp(c.level))));
      if (levels > 0) out.push(`${c.name} reached level ${c.level} through training! +${levels} skill point${levels > 1 ? 's' : ''}.`);
    } else if (act === 'oddJobs') state.gold += incomeFor(state, Math.round(scaleByTraits(c, 'oddJobs', oddJobsGold(c.level))));
    else if (act === 'dayOff') {
      // Restless: a Day Off does less for them.
      const t = traitValueOf(c, 'dayOffMorale');
      changeMorale(c, t?.value ?? S.dayOffMorale);
      if (t && t.value !== S.dayOffMorale) revealTrait(c, t.id);
    }
    // Restless: a day's work lifts them.
    const work = act === 'training' || act === 'oddJobs' || act === 'marketplace' ? traitValueOf(c, 'workMorale') : null;
    if (work) {
      changeMorale(c, work.value);
      revealTrait(c, work.id);
    }
    (done[act] ??= []).push(c.name);
  }
  const parts = Object.entries(done).map(([a, names]) => `${ACTIVITY_INFO[a as keyof typeof ACTIVITY_INFO].name}: ${names.join(', ')}`);
  if (parts.length) out.unshift(`Today: ${parts.join(' · ')}.`);
  const sales = marketplaceDay(state, state.party.filter((c) => home.has(c.id) && activityOf(state, c) === 'marketplace'));
  if (sales) out.push(sales);
  return out;
}

/** What the next payday's wages come to (the week ending on it, prorated for contract members who joined or leave midweek, plus wages carried over from a renewal). */
export function weeklyWages(state: GameState): number {
  const next = lastPayday(state.day) + 7;
  return state.party.reduce((s, c) => s + (isContractMember(c) ? paydayWages(c, next) : 0), 0);
}

/**
 * Renew a contract member's contract on new terms. The wages they've earned under the old terms since payday aren't paid
 * now: they carry over (carriedWages) and are paid with the rest on the next payday.
 */
export function renewContract(state: GameState, id: string, terms: ContractTerms): string[] {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isContractMember(c) || c.contract.permanent) return [];
  const out: string[] = [];
  const owed = proratedWages(c, state.day);
  if (owed) {
    c.contract.carriedWages = owed;
    out.push(note(state, `${c.name}'s wages under the old contract (${owed} gold) will be paid on payday.`));
  }
  Object.assign(c.contract, { ...terms, startDay: state.day, endDay: state.day + terms.termWeeks * 7 });
  return out;
}

/** Property tax on the party's slaves, due each payday (see slaveTax). */
export function weeklyTaxes(state: GameState): number {
  return state.party.reduce((s, c) => s + (isSlave(c) ? slaveTax(c) : 0), 0);
}

export const isPayday = (day: number) => day % 7 === 0;

// ---- what the end of a day costs ---------------------------------------------------------------------------
// advanceDay and forecastNight both use these, so the End Day warning names exactly what End Day will charge.

/**
 * Where tonight is spent: out on the regional map, those on the journey camp on the road (free lodging) and everyone
 * else lives a city day and night; otherwise it's a night in the city for the whole party.
 */
export function tonight(state: GameState): { night: 'road' | 'city'; away?: string[] } {
  return state.travel ? { night: 'road', away: state.travel.members } : { night: 'city' };
}

/** Wages paid as the day `day` begins: on payday, each contract member's week (paydayWages). */
function wagesDue(state: GameState, day: number): { c: Character & { contract: MemberContract }; due: number }[] {
  return state.party.filter(isContractMember)
    .map((c) => ({ c, due: isPayday(day) ? paydayWages(c, day) : 0 }))
    .filter((w) => w.due > 0);
}

/** Slave tax paid as the day `day` begins: on payday, each slave's (slaveTax). */
function taxesDue(state: GameState, day: number): { c: Character; tax: number }[] {
  return state.party.filter(isSlave)
    .map((c) => ({ c, tax: isPayday(day) ? slaveTax(c) : 0 }))
    .filter((t) => t.tax > 0);
}

/** Residence loan payments due as the day `day` begins: on payday, each loan's (the last one: what's left). */
function loansDue(state: GameState, day: number): { ring: Ring; due: number }[] {
  if (!isPayday(day)) return [];
  return state.residences.flatMap((ring) => {
    const loan = state.loans?.[ring];
    return loan ? [{ ring, due: Math.min(loan.payment, loan.owed) }] : [];
  });
}

/** Contract members whose contract lapses as the day `day` begins: it ended and the grace period is over. */
const lapsing = (state: GameState, day: number) => state.party.filter(isContractMember).filter((c) => !c.contract.permanent && day > c.contract.endDay + GUILD.contract.graceDays);

/** A lapsing contract member's final wages: the days of their term since the last payday (on payday, those were just paid). */
const finalWages = (c: Character & { contract: MemberContract }, day: number) => wagesBetween(c, lastPayday(day), day) + (isPayday(day) ? 0 : c.contract.carriedWages ?? 0);

/** What ending the day will cost, in the city or on the road, and what happens if the party can't pay (see forecastNight). */
export interface NightForecast {
  /** Gold the party has now, and what the day's odd jobs bring in before the bills. */
  gold: number;
  income: number;
  /** Tonight's food and lodging (nobody pays to lodge on the road), and a settlement's inn for those on the road. */
  upkeep: number;
  food: number;
  lodging: number;
  inn: number;
  /** Camped on the road: supplies eaten tonight, and how many short they are (some go without). */
  supplies: { eaten: number; hungry: number };
  /** Does the next day start on a payday, and the wages, slave tax and residence loan payments due; a payday sponsor's gold comes first. */
  payday: boolean;
  sponsor: number;
  wages: number;
  taxes: number;
  loans: number;
  /** Final wages of contract members whose contract lapses tonight. */
  lapses: { id: string; name: string; owed: number }[];
  /** Everything due, and how much gold is missing (0 if the party can pay it all). */
  total: number;
  shortfall: number;
  /** The party can't pay for food and lodging: nothing is paid, and everyone housed in the city goes without food and sleeps outside. */
  unfed: boolean;
  /** Contract members who won't be paid, and whether they're likely to quit over it. */
  unpaid: { id: string; name: string; due: number; quits: boolean; renown: number }[];
  /** Slaves whose tax can't be paid: the city seizes them. */
  seized: { id: string; name: string; tax: number }[];
  /** Residences whose loan payment can't be made: the Estate Office takes them back, paying `back` gold (residenceSaleGold). */
  repossessed: { ring: Ring; name: string; due: number; back: number }[];
  /** Lapsing contract members whose final wages can't be paid: they leave without them, costing renown. */
  unpaidFinal: { id: string; name: string; owed: number; renown: number }[];
}

/**
 * Forecast the next End Day (in the city, or Make Camp on the road): the day's odd jobs, then food and lodging, then
 * payday's wages, slave tax and residence loans, then lapsing contracts' final wages, in the order advanceDay charges them.
 * Assumes nobody leaves the party during the day for other reasons.
 */
export function forecastNight(state: GameState, opts: { inn?: boolean } = {}): NightForecast {
  const day = state.day + 1;
  const { night, away } = tonight(state);
  const { oddJobs, marketplace } = dayIncome(state);
  const income = oddJobs.gold + marketplace.gold;
  const food = foodCost(state, night, away);
  const lodging = lodgingCost(state, night, away);
  const inn = opts.inn ? innCost(state, away) : 0;
  const upkeep = food + lodging + inn;
  const road = onTheRoad(state, night, away);
  // As far as the party knows its members' appetites (Glutton) and Foragers.
  const needed = opts.inn ? 0 : nightlySupplies(road);
  const supplies = { eaten: Math.min(needed, packOf(state).supplies), hungry: Math.max(0, needed - packOf(state).supplies) };
  let gold = state.gold + income;
  const unfed = upkeep > gold;
  // Can't pay it all: only a settlement's inn is paid (the travellers are already there).
  gold = Math.max(0, gold - (unfed ? inn : upkeep));
  const sponsor = isPayday(day) ? paydaySponsorGold(state) : 0;
  gold += sponsor;
  let wages = 0;
  let taxes = 0;
  const unpaid: NightForecast['unpaid'] = [];
  const seized: NightForecast['seized'] = [];
  const repossessed: NightForecast['repossessed'] = [];
  let loans = 0;
  const unpaidFinal: NightForecast['unpaidFinal'] = [];
  for (const { c, due } of wagesDue(state, day)) {
    wages += due;
    if (gold >= due) gold -= due;
    else {
      const rel = relationshipOf(c) + GUILD.contract.relationshipUnpaid;
      unpaid.push({ id: c.id, name: c.name, due, quits: rel <= 0, renown: Math.min(state.renown, quitRenown(c)) });
    }
  }
  for (const { c, tax } of taxesDue(state, day)) {
    taxes += tax;
    if (gold >= tax) gold -= tax;
    else seized.push({ id: c.id, name: c.name, tax });
  }
  for (const { ring, due } of loansDue(state, day)) {
    loans += due;
    if (gold >= due) gold -= due;
    else {
      const back = residenceSaleGold(state, ring);
      gold += back;
      repossessed.push({ ring, name: GUILD.residences[ring].name, due, back });
    }
  }
  const lapses = lapsing(state, day).filter((c) => !unpaid.some((u) => u.id === c.id && u.quits))
    .map((c) => ({ id: c.id, name: c.name, owed: finalWages(c, day) }));
  for (const l of lapses) {
    if (gold >= l.owed) gold -= l.owed;
    else unpaidFinal.push({ ...l, renown: Math.min(state.renown, quitRenown(state.party.find((m) => m.id === l.id)!)) });
  }
  const total = upkeep + wages + taxes + loans + lapses.reduce((s, l) => s + l.owed, 0);
  return {
    gold: state.gold, income, upkeep, food, lodging, inn, supplies, payday: isPayday(day), sponsor, wages, taxes, loans, lapses, total,
    shortfall: Math.max(0, total - state.gold - income - (unfed ? 0 : sponsor)), unfed, unpaid, seized, repossessed, unpaidFinal,
  };
}

/**
 * What the party earns at the next End Day: odd jobs (oddJobsGold each) and the Marketplace (the items at the top of
 * the sale list that today's sellers will sell), with who earns it.
 */
export function dayIncome(state: GameState): {
  oddJobs: { names: string[]; gold: number };
  marketplace: { names: string[]; items: number; gold: number };
} {
  const home = scheduledMembers(state, tonight(state).away);
  const doing = (a: string) => home.filter((c) => activityOf(state, c) === a);
  const jobs = doing('oddJobs');
  const sellers = doing('marketplace');
  const sales = stallSales(state, sellers);
  return {
    oddJobs: { names: jobs.map((c) => c.name), gold: jobs.reduce((s, c) => s + incomeFor(state, Math.round(oddJobsGold(c.level) * traitMult(c, 'oddJobs'))), 0) },
    marketplace: { names: sellers.map((c) => c.name), items: sales.reduce((n, x) => n + x.items.length, 0), gold: incomeFor(state, sales.reduce((g, x) => g + x.value, 0)) },
  };
}

/** One line of the Finances panel: what, who or how many, and the gold (+ income, - expense). */
export interface FinanceLine {
  label: string;
  detail: string;
  amount: number;
}

/** The party's money at a glance (the header's Finances panel): the next End Day's income and expenses, and payday's. */
export interface Finances {
  income: FinanceLine[];
  expenses: FinanceLine[];
  /** Income minus expenses, a day. */
  net: number;
  /** Payday's wages, slave tax and residence loans (every 7th day). */
  weekly: FinanceLine[];
  /** Days to the next payday (0 = today). */
  paydayIn: number;
  /** Items on the Marketplace sale list, and what they're worth. */
  stall: { items: number; gold: number };
}

export function finances(state: GameState): Finances {
  const { oddJobs, marketplace } = dayIncome(state);
  const { night, away } = tonight(state);
  const fed = boarders(state).filter((c) => !onTheRoad(state, night, away).includes(c));
  const lodged = cityBoarders(state, night, away);
  const income: FinanceLine[] = [
    { label: 'Odd Jobs', detail: oddJobs.names.length ? oddJobs.names.join(', ') : 'Nobody', amount: oddJobs.gold },
    {
      label: 'Marketplace',
      detail: !marketplace.names.length ? 'Nobody on duty' : !marketplace.items ? `${marketplace.names.join(', ')} · nothing on sale` : `${marketplace.names.join(', ')} · ${marketplace.items} item${marketplace.items === 1 ? '' : 's'}`,
      amount: marketplace.gold,
    },
  ];
  const expenses: FinanceLine[] = [
    { label: 'Food', detail: `${fed.length} fed`, amount: -foodCost(state, night, away) },
    { label: 'Lodging', detail: `${lodged.length} housed`, amount: -lodgingCost(state, night, away) },
  ];
  const weekly: FinanceLine[] = [
    { label: 'Wages', detail: `${state.party.filter(isContractMember).length} contract member${state.party.filter(isContractMember).length === 1 ? '' : 's'}`, amount: -weeklyWages(state) },
    { label: 'Slave Tax', detail: `${state.party.filter(isSlave).length} slave${state.party.filter(isSlave).length === 1 ? '' : 's'}`, amount: -weeklyTaxes(state) },
  ];
  const loans = loansDue(state, lastPayday(state.day) + 7);
  if (loans.length) weekly.push({ label: 'Loans', detail: `${loans.length} residence${loans.length === 1 ? '' : 's'}`, amount: -loans.reduce((s, l) => s + l.due, 0) });
  const sponsor = currentSponsor(state);
  if (sponsor?.pays === 'payday') weekly.unshift({ label: 'Sponsor', detail: sponsor.name, amount: paydaySponsorGold(state) });
  return {
    income, expenses, weekly,
    net: [...income, ...expenses].reduce((s, l) => s + l.amount, 0),
    paydayIn: (7 - (state.day % 7)) % 7,
    stall: { items: state.marketplace.length, gold: incomeFor(state, state.marketplace.reduce((s, i) => s + itemValue(i), 0)) },
  };
}

/** Pass `days` days (nights on the road). Returns the messages for the player. */
export function advanceDays(state: GameState, days: number, rng: Rng): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) out.push(...advanceDay(state, rng));
  return out;
}

/**
 * End the day with a night in the city (each housed member where they lodge) or on the road (a multi-day quest),
 * then start the next one: the day's schedule and recovery, upkeep, housed contract members' and slaves' feelings about
 * their food and where they slept, payday, contracts, the rest of the guild, the board and the market.
 * `away`: on a road night, the members out on the quest: they sleep on the road for free and don't follow their
 * schedule, while everyone else lives a normal city day and night. Without it, the whole party is on the road.
 * Everything is paid on the spot, on the road as in the city.
 */
export function advanceDay(state: GameState, rng: Rng, night: 'road' | 'city' = 'road', away?: string[], opts: { inn?: boolean } = {}): string[] {
  const out: string[] = [];
  const say = (t: string) => out.push(note(state, t));
  const worked = new Set(state.party.filter((c) => worksToday(state, c, away ?? [])).map((c) => c.id));
  for (const t of runSchedule(state, away ?? [])) say(t);
  state.day += 1;
  state.hour = DAWN;
  for (const t of smithyDay(state)) say(t);
  for (const t of workshopDay(state)) say(t);

  // Out on the road: a night at a settlement's inn, or camped, each traveller eating one of the supplies (stables and
  // poor food, by travel.roadFood; worse for one who goes without).
  const road = onTheRoad(state, night, away);
  if (road.length) {
    const T = GUILD.travel;
    const moods: string[] = [];
    const feel = (c: Character, d: number, why: string) => {
      const got = moraleChange(c, d);
      if (got) moods.push(`${c.name} ${got > 0 ? '+' : ''}${got} (${why})`);
    };
    if (opts.inn) {
      for (const c of road) {
        feel(c, innMorale(c), `${GUILD.inns[T.innTier].name.toLowerCase()}, ${GUILD.food[T.innFood].name.toLowerCase()} food`);
        revealIfMatters(c, ['ascetic', 'highborn'], innMorale);
        goodMeal(c);
      }
      say(`A night at the inn.${moods.length ? ` Morale: ${moods.join(', ')}.` : ''}`);
    } else {
      // A Camp Cook in the camp makes the supplies count a step better (the best cook's).
      const cook = campCook(road);
      const better = cook?.value ?? 0;
      const before = packOf(state).supplies;
      const { fed, hungry, foraged } = eatSupplies(state, road);
      for (const c of fed) {
        goodMeal(c);
        feel(c, campMorale(c, better), 'camped, supplies');
        revealIfMatters(c, ['ascetic', 'highborn'], (x) => campMorale(x, better));
        if (cook && campMorale(c, better) !== campMorale(c)) revealTrait(cook.c, cook.id);
      }
      for (const c of hungry) {
        feel(c, campMorale(c) - T.hungryMorale, 'camped, no supplies');
        revealIfMatters(c, ['ascetic', 'highborn'], (x) => campMorale(x));
      }
      // Two or more camped together and nobody went without: the contract members and slaves among them grow closer.
      const close = road.length > 1 && !hungry.length ? road.filter(isBonded) : [];
      for (const c of close) changeRelationship(c, T.campRelationship);
      const eaten = before - packOf(state).supplies;
      say(`Supplies: ${eaten} eaten${foraged ? ` (${foraged} more found by foraging)` : ''}, ${packOf(state).supplies} left${hungry.length ? `; ${hungry.map((c) => c.name).join(', ')} went hungry` : ''}.${moods.length ? ` Morale: ${moods.join(', ')}.` : ''}${close.length ? ` Camped together, everyone fed: ${close.map((c) => c.name).join(', ')} +${T.campRelationship} relationship.` : ''}`);
    }
  }

  // Food and lodging. When the party can't pay it all, nothing is paid but a settlement's inn (the travellers are
  // already there): everyone housed in the city goes without food (No Food) and sleeps outside (No Lodging).
  const owing = dailyUpkeep(state, night, away, opts.inn);
  const unfed = owing > state.gold;
  if (unfed) {
    state.gold = Math.max(0, state.gold - (opts.inn ? innCost(state, away) : 0));
    say(`Not enough gold for food and lodging (${owing} needed): everyone in the city goes without food and sleeps outside.`);
  } else {
    state.gold -= owing;
    // A Glutton's appetite shows in the food bill.
    for (const c of boarders(state)) if (foodOf(state, c) !== 'none') revealAll(c, traitsWith(c, 'foodCost'));
  }
  // Everyone the party feeds in the city compares the day's food with what they expect: Morale up or down.
  const meals: string[] = [];
  const travelling = new Set(road.map((c) => c.id));
  for (const c of state.party) {
    if (!isHoused(c) || travelling.has(c.id)) continue;
    const tier: FoodTier = unfed ? 'none' : foodOf(state, c);
    const d = moraleChange(c, foodMorale(c, tier));
    revealIfMatters(c, ['ascetic', 'highborn'], (x) => foodMorale(x, tier));
    if (tier !== 'none') goodMeal(c);
    if (d) meals.push(`${c.name} ${d > 0 ? '+' : ''}${d} (${tier === 'none' ? 'no food; ' : ''}expects ${FOOD_EXPECT_TEXT[expectedQuality(c)]})`);
  }
  if (meals.length) say(`Food. Morale: ${meals.join(', ')}.`);
  // Housed members who slept in the city compare it with what they expect.
  {
    const moods: string[] = [];
    for (const c of cityBoarders(state, night, away)) {
      const where: CityLodging = unfed ? 'outside' : lodgingOf(state, c);
      const d = moraleChange(c, lodgingMorale(c, where));
      revealIfMatters(c, ['ascetic', 'highborn'], (x) => lodgingMorale(x, where));
      const slept = where === 'stables' ? 'slept in the stables' : where === 'outside' ? 'slept outside' : `at ${lodgingName(where)}`;
      if (d) moods.push(`${c.name} ${d > 0 ? '+' : ''}${d} (${slept}; expects ${QUALITY_TEXT[expectedQuality(c)]})`);
    }
    if (moods.length) say(`The night. Morale: ${moods.join(', ')}.`);
  }
  for (const t of nightTraits(state, night, away, unfed)) say(t);

  // Low Morale sours contract members and slaves a little more every day; at 0 Morale, members leave.
  const sour: string[] = [];
  for (const c of state.party) {
    if (!isBonded(c) || moraleOf(c) >= GUILD.condition.lowMorale) continue;
    changeRelationship(c, -GUILD.condition.lowMoraleRelationshipPerDay);
    sour.push(c.name);
  }
  if (sour.length) say(`Low morale (below ${GUILD.condition.lowMorale}): ${sour.join(', ')} -${GUILD.condition.lowMoraleRelationshipPerDay} relationship.`);
  out.push(...obedienceDrift(state, worked));
  out.push(...moraleDepartures(state), ...relationshipDepartures(state));

  {
    // Payday: a payday sponsor's gold, then wages, then slave property tax, then residence loans.
    if (isPayday(state.day)) for (const t of sponsorPayday(state)) say(t);
    let paid = 0;
    for (const { c, due } of wagesDue(state, state.day)) {
      if (state.gold >= due) {
        state.gold -= due;
        earn(c, due);
        paid += due;
      } else {
        shiftRelationship(c, GUILD.contract.relationshipUnpaid);
        say(`You couldn't pay ${c.name} (${due} gold).`);
        if (relationshipOf(c) <= 0) {
          const lost = quit(state, c);
          say(`${c.name} quits over unpaid wages.${lost ? ` Renown -${Math.round(lost)}.` : ''}`);
        }
      }
    }
    if (isPayday(state.day)) for (const c of state.party.filter(isContractMember)) delete c.contract.carriedWages;
    if (paid) say(`Payday: ${paid} gold in wages.`);
    // Property tax on slaves: one the party can't pay for is seized and sold at the slave market.
    let taxed = 0;
    for (const { c, tax } of taxesDue(state, state.day)) {
      if (state.gold >= tax) {
        state.gold -= tax;
        taxed += tax;
      } else {
        seizeSlave(state, c);
        say(`You couldn't pay the property tax on ${c.name} (${tax} gold): the city seized them for the slave market.`);
      }
    }
    if (taxed) say(`Slave property tax: ${taxed} gold.`);
    // Loans on residences: miss a payment and the Estate Office takes the residence back, as if sold.
    let repaid = 0;
    for (const { ring, due } of loansDue(state, state.day)) {
      const { name } = GUILD.residences[ring];
      if (state.gold < due) {
        const { gold, moved } = returnResidence(state, ring);
        say(`You couldn't make the loan payment on the ${name} (${due} gold): the Estate Office took it back${gold ? ` and paid you ${gold} gold, its price less what you owed` : ''}.${moved}`);
        continue;
      }
      state.gold -= due;
      repaid += due;
      const loan = state.loans![ring]!;
      loan.owed -= due;
      if (loan.owed <= 0) {
        clearLoan(state, ring);
        say(`The loan on the ${name} is paid off: it's all yours.`);
      }
    }
    if (repaid) say(`Residence loans: ${repaid} gold.`);
  }

  // Contracts running out.
  for (const c of state.party.filter(isContractMember)) {
    const k = c.contract;
    if (!k.permanent && k.endDay === state.day) say(`${c.name}'s contract has ended. Renew it within ${GUILD.contract.graceDays} days (Party screen) or they will leave.`);
  }
  {
    for (const c of lapsing(state, state.day)) {
      const owed = finalWages(c, state.day);
      if (state.gold >= owed) {
        state.gold -= owed;
        earn(c, owed);
        leaveParty(state, c, c.contract.greed);
        say(`${c.name} left the party: their contract was not renewed.${owed ? ` Final wages: ${owed} gold.` : ''}`);
      } else {
        const lost = quit(state, c);
        say(`${c.name} left the party: their contract was not renewed, and you couldn't pay their final wages (${owed} gold).${lost ? ` Renown -${Math.round(lost)}.` : ''}`);
      }
    }
  }
  tidyLineup(state);
  // A custom recruit the guild was looking for arrives.
  for (const t of scoutingDay(state, rng)) say(t);
  for (const t of adjustPartyMemberPay(state)) say(t);
  // Members spend their own money on their gear.
  for (const t of wealthDay(state, rng, away)) say(t);

  simulateGuildDay(state, rng);
  out.push(...rankNews(state));
  refillBoard(state, rng);
  huntersGuildDay(state, rng);
  out.push(...marketDay(state, rng));
  // The sponsor's contract renews at the end of its term (at a pay for the party's renown now), or lapses.
  for (const t of sponsorRenewal(state)) say(t);
  for (const t of takeReveals()) say(t);
  return out;
}

/**
 * What a night does through traits: Wanderlust (Morale on the road, and restlessness after cityNights in a row in the
 * city) and a Grumbler below their Morale line souring everyone who lodges with them (the same inn quality, residence
 * or stables; on the road, the whole camp). Counts each member's nights in a row in the city. Returns the messages.
 */
function nightTraits(state: GameState, night: 'road' | 'city', away?: string[], unfed = false): string[] {
  const out: string[] = [];
  const road = onTheRoad(state, night, away);
  const city = state.party.filter((c) => !road.includes(c));
  // Who sleeps together: the road camp, and in the city everyone lodging at the same kind of place (all outside, unfed).
  const groups = new Map<string, Character[]>();
  if (road.length) groups.set('road', road);
  for (const c of city) {
    const where = isHoused(c) ? (unfed ? 'outside' : lodgingOf(state, c)) : 'own';
    if (!groups.has(where)) groups.set(where, []);
    groups.get(where)!.push(c);
  }
  for (const group of groups.values()) {
    for (const g of group) {
      const t = traitValueOf(g, 'grumbleMorale');
      if (!t || moraleOf(g) >= (TRAITS[t.id].grumbleBelow ?? 0)) continue;
      const others = group.filter((o) => o !== g);
      if (!others.length) continue;
      for (const o of others) moraleChange(o, t.value);
      revealTrait(g, t.id);
      out.push(`${g.name} grumbled all night: ${others.map((o) => o.name).join(', ')} Morale ${t.value}.`);
    }
  }
  for (const c of road) {
    delete c.cityNights;
    const t = traitValueOf(c, 'roadMorale');
    if (!t) continue;
    const d = moraleChange(c, t.value);
    revealTrait(c, t.id);
    if (d) out.push(d > 0 ? `${c.name} loves life on the road: Morale +${d}.` : `${c.name} misses the city: Morale ${d}.`);
  }
  for (const c of city) {
    const t = traitValueOf(c, 'cityMorale');
    if (!t) continue;
    c.cityNights = (c.cityNights ?? 0) + 1;
    if (c.cityNights <= (TRAITS[t.id].cityNights ?? 0)) continue;
    const d = moraleChange(c, t.value);
    revealTrait(c, t.id);
    if (d > 0) out.push(`${c.name} is glad of a night in the city: Morale +${d}.`);
    else if (d < 0) out.push(`${c.name} is itching to set out again (${c.cityNights} nights in the city): Morale ${d}.`);
  }
  return out;
}

// ---- the slave market --------------------------------------------------------------------------------------

const round5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);

/**
 * A slave for sale: a random adventurer, mostly level 1 and rarely high (marketSlaveLevel: whatever the party's rank),
 * valued by level and talent, with a rolled Obedience and personality.
 */
function marketSlave(_state: GameState, rng: Rng): Offer {
  const c = randomAdventurer(marketSlaveLevel(rng), rng, { unarmed: true });
  const obedience = marketObedience(rng);
  return { character: c, price: round5(slavePrice(c, obedience)), obedience, greed: rollGreed(rng) };
}

/** A slave's Obedience on the market (an offer without one, as hand-edited into a save: 50). */
export const offerObedience = (o: Offer) => o.obedience ?? 50;

/**
 * Asking price of a slave for sale: its price at its Obedience (slavePrice) x the market's price index. Worked out
 * from the slave itself, not the offer's stored price, so it always matches the value shown once they're bought.
 */
export const askingPrice = (state: GameState, o: Offer) => round5(slavePrice(o.character, offerObedience(o)) * state.market.priceIndex);

/**
 * What the market pays for one of the party's slaves right now: sellBackShare of its current price at its Obedience.
 * It doesn't buy prisoners.
 */
export function marketBuyPrice(state: GameState, c: Character): number {
  const obedience = isSlave(c) ? c.contract.obedience : 0;
  return Math.round(round5(slavePrice(c, obedience)) * state.market.priceIndex * GUILD.slave.sellBackShare);
}

/** A party slave going on the market, keeping their Obedience and personality. */
function toOffer(c: Character): Offer {
  const obedience = isSlave(c) ? Math.round(c.contract.obedience) : 50;
  const greed = isSlave(c) ? c.contract.greed : undefined;
  const { contract: _k, ...character } = c;
  return { character, price: round5(slavePrice(character, obedience)), obedience, ...(greed === undefined ? {} : { greed }) };
}

/** Is a shipment due on `day` (market.shipmentWeekdays)? And the next shipment day from `day` on. */
export const isShipmentDay = (day: number) => GUILD.market.shipmentWeekdays.includes(day % 7);
export function nextShipmentDay(day: number): number {
  for (let d = day; d < day + 8; d++) if (isShipmentDay(d)) return d;
  return day;
}

/** Stock the market for a new game: somewhere in the middle of its range. */
export function restockMarket(state: GameState, rng: Rng): void {
  const [lo, hi] = GUILD.market.stock;
  const n = randInt(Math.round(lo + (hi - lo) * 0.25), Math.round(lo + (hi - lo) * 0.75), rng);
  state.market.slaves = Array.from({ length: n }, () => marketSlave(state, rng)).sort((a, b) => a.character.level - b.character.level);
  state.market.priceIndex = 1;
}

/** Debug: a new stock of slaves for sale, as at the start of a game, keeping today's prices. */
export function refreshMarket(state: GameState, rng: Rng): void {
  const idx = state.market.priceIndex;
  restockMarket(state, rng);
  state.market.priceIndex = idx;
}

/** Keep the market's price index in step with supply (stock) and a little random demand. */
function updatePrices(state: GameState, rng: Rng): void {
  const M = GUILD.market;
  const stock = Math.max(1, state.market.slaves.length);
  const target = Math.sqrt(M.stockReference / stock);
  let idx = state.market.priceIndex * (1 + (rng() * 2 - 1) * M.drift);
  idx += (target - idx) * 0.15;
  state.market.priceIndex = Math.round(Math.max(M.priceIndex[0], Math.min(M.priceIndex[1], idx)) * 1000) / 1000;
}

/** A day at the slave market: a few slaves sold to other buyers, a shipment twice a week, prices follow supply. */
export function marketDay(state: GameState, rng: Rng): string[] {
  const M = GUILD.market;
  const m = state.market;
  const sales = randInt(M.dailySales[0], M.dailySales[1], rng);
  for (let i = 0; i < sales && m.slaves.length > M.stock[0]; i++) m.slaves.splice(Math.floor(rng() * m.slaves.length), 1);
  const out: string[] = [];
  if (isShipmentDay(state.day)) {
    const n = Math.min(randInt(M.shipmentSize[0], M.shipmentSize[1], rng), M.stock[1] - m.slaves.length);
    for (let i = 0; i < n; i++) m.slaves.push(marketSlave(state, rng));
    m.slaves.sort((a, b) => a.character.level - b.character.level);
    if (n > 0) state.guild.news.push({ day: state.day, text: `A shipment of ${n} slaves arrived at the Slave Market.` });
  }
  updatePrices(state, rng);
  return out;
}

export function buySlave(state: GameState, id: string): string | null {
  const offer = state.market.slaves.find((o) => o.character.id === id);
  if (!offer) return 'No longer for sale.';
  const away = leaderAwayBlock(state);
  if (away) return away;
  if (state.party.length >= GUILD.maxRoster) return `Your party is full (${GUILD.maxRoster}).`;
  const price = askingPrice(state, offer);
  if (state.gold < price) return `Not enough gold (${price} needed).`;
  state.gold -= price;
  state.market.slaves = state.market.slaves.filter((o) => o !== offer);
  state.party.push({ ...offer.character, contract: slaveContract('market', price, offerObedience(offer), offer.greed), relationship: slaveRelationship(offer.character, offer.greed) });
  return null;
}

/**
 * Sell a party slave to the market (sellBackShare of the current price). Returns the gold received.
 */
export function sellSlave(state: GameState, id: string): number {
  const c = state.party.find((m) => m.id === id);
  if (!c || c.contract?.type !== 'slave') return 0;
  const gold = marketBuyPrice(state, c);
  state.gold += gold;
  // A slave is sold without their gear: it stays in the party's stash (to sell: it fits nobody else).
  takeGear(state, c);
  state.party = state.party.filter((m) => m !== c);
  state.lineup = state.lineup.filter((x) => x !== c.id);
  delete state.schedule[c.id];
  delete state.food[c.id];
  delete state.lodging[c.id];
  state.market.slaves.push(toOffer(c));
  return gold;
}

/** The city takes a slave whose property tax went unpaid; it goes up for sale at the slave market. */
function seizeSlave(state: GameState, c: Character): void {
  takeGear(state, c);
  state.party = state.party.filter((m) => m !== c);
  state.lineup = state.lineup.filter((x) => x !== c.id);
  delete state.schedule[c.id];
  delete state.food[c.id];
  delete state.lodging[c.id];
  state.market.slaves.push(toOffer(c));
}

// ---- prisoners: registered at the city gate --------------------------------------------------------

/** Prisoners waiting at the city gate: the party can't do anything else in the city until each one is registered. */
export const prisonersAtGate = (state: GameState) => state.prisoners.length > 0;

/** A prisoner's wanted level. A prisoner from a save before wanted levels counts as just enslavable. */
export const prisonerWanted = (p: Offer) => p.wanted ?? LOOT.wanted.slaveFrom;

/** May this prisoner be registered as the party's slave (wanted level loot.wanted.slaveFrom and up)? */
export const canEnslave = (p: Offer) => enslavable(prisonerWanted(p));

/**
 * Turn a prisoner in for the bounty. One who could have been enslaved is sold at the slave market (at Obedience 0);
 * the others go to prison. Returns the gold received (the bounty less the campaign's income cut; 0 if unknown).
 */
export function turnInPrisoner(state: GameState, id: string): number {
  const p = state.prisoners.find((o) => o.character.id === id);
  if (!p) return 0;
  state.prisoners = state.prisoners.filter((o) => o !== p);
  const gold = incomeFor(state, p.price);
  state.gold += gold;
  if (canEnslave(p)) {
    forgetSkills(p.character);
    state.market.slaves.push({ character: p.character, price: round5(slavePrice(p.character, 0)), obedience: 0, ...(p.greed === undefined ? {} : { greed: p.greed }) });
  }
  return gold;
}

/**
 * Register a prisoner as the party's slave for its registration fee (see registrationFee): they start at Obedience 0.
 * Returns an error message, or null.
 */
export function registerPrisoner(state: GameState, id: string): string | null {
  const p = state.prisoners.find((o) => o.character.id === id);
  if (!p) return 'No such prisoner.';
  if (!canEnslave(p)) return `Only prisoners of wanted level ${LOOT.wanted.slaveFrom} and up may be enslaved.`;
  if (state.party.length >= GUILD.maxRoster) return `Your party is full (${GUILD.maxRoster}).`;
  const fee = registrationFee(p);
  if (state.gold < fee) return `The registration fee is ${fee} gold.`;
  state.gold -= fee;
  state.prisoners = state.prisoners.filter((o) => o !== p);
  // Enslaved, they start over: no skills, every skill point to spend.
  forgetSkills(p.character);
  state.party.push({ ...p.character, contract: slaveContract('prisoner', fee, 0, p.greed), relationship: slaveRelationship(p.character, p.greed) });
  return null;
}
