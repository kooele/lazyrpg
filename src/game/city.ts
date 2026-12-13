// Arch City: the calendar, the quest board, food, upkeep and pay, the slave market and prisoners.
// Pure logic (no Phaser): scenes call these and show the messages they return.
import { MAX_PARTY_SIZE } from '../data/content';
import { BATTLE_HOURS, DAWN } from '../data/region';
import { GUILD, isResidence, oddJobsGold, trainingXp, type CityLodging, type InnTier, type Ring } from '../data/guild';
import { RANKS, type CampaignSettings, type Character, type ContractTerms, type GameState, type Item, type Offer, type Quest } from '../data/types';
import { LOOT } from '../data/enemies';
import { dangerRating, makeQuest, postQuests } from './board';
import { OBJECTIVES, failShortfall, payoutShare } from './objective';
import { grantXp, type Rng } from './character';
import {
  isBonded, relationshipOf, setRelationship, slaveRelationship, canFight, isPartyMember, joinParty, partyMemberContract, partyMemberRequirement, partyMemberTerms, rosterFull, talentPriceFactor, willJoinForGood, registrationFee, slaveTax, changeRelationship, isContractMember, isHoused, isSlave, leaveParty, releaseTotal, proratedWages, paydayWages, wagesBetween, lastPayday, type MemberContract, slaveContract, slavePrice, marketObedience, marketSlaveLevel, driftObedience,
} from './contracts';
import {
  ACTIVITY_INFO, FOOD_EXPECT_TEXT, QUALITY_TEXT, activityOf, changeHealth, changeMorale, defaultLodging, expectedQuality, foodMorale, foodOf, healthLoss, healthOf, injuryRatio,
  lodgingMorale, lodgingName, lodgingOf, moraleOf,
  type BattleCondition,
} from './condition';
import { createGuild, nextRank, promotionReady, rankThreshold, renownLoss, simulateGuildDay, updateRanks } from './guild';
import { itemName, itemValue, returnGear, stacks } from './inventory';
import { battleLoot, bounty, enslavable, rollWanted } from './loot';
import { smithyDay } from './smithy';
import { earn, wealthDay } from './wealth';
import { marketplaceDay, salesPerDay } from './marketplace';
import { randInt, randomAdventurer } from './people';
import { DEFAULT_CAMPAIGN, gainFor, incomeFor } from './campaign';

// ---- a new campaign -----------------------------------------------------------------------------

export function newCampaign(main: Character, partyName: string, rng: Rng, campaign: CampaignSettings = DEFAULT_CAMPAIGN): GameState {
  main.contract = { type: 'main' };
  if (!main.traits?.includes('protagonist')) main.traits = [...(main.traits ?? []), 'protagonist'];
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
  };
  updateRanks(state);
  restockMarket(state, rng);
  refillBoard(state, rng, true);
  note(state, `Welcome to ${GUILD.city}. ${partyName} is registered at the Adventurer Guild as a ${state.rank}-rank party.`);
  return state;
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
  leaveParty(state, c, isContractMember(c) ? c.contract.greed : 1);
  return lost;
}

/** What the quest tab owes for one member: a contract member's wages or a slave's tax from a payday on the road. */
export const tabOwed = (state: GameState, id: string) => (state.tab?.wages[id] ?? 0) + (state.tab?.taxes[id] ?? 0);

/**
 * Release a contract member, paying their wages since payday, any on the quest tab and, before their term ends, the buyout
 * (releaseTotal). Returns an error message, or null.
 */
export function releaseContractMember(state: GameState, id: string): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isContractMember(c)) return 'Only contract members can be released.';
  if (c.contract.permanent) return `${c.name} is a Party Member: fire them instead.`;
  const cost = releaseTotal(c, state.day, state.rank) + tabOwed(state, id);
  if (state.gold < cost) return `Not enough gold to release ${c.name} (${cost} needed).`;
  state.gold -= cost;
  earn(c, cost);
  if (state.tab) delete state.tab.wages[id];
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

/** Why the party can't buy this adventurer a drink now (null if it can): once a day each, and guildDrink.price gold. */
export function guildDrinkBlock(state: GameState, id: string): string | null {
  const c = guildAdventurer(state, id);
  if (!c) return 'They are no longer at the guild.';
  if (c.drinkDay === state.day) return `You already bought ${c.name} a drink today.`;
  if (state.gold < GUILD.guildDrink.price) return `Not enough gold (${GUILD.guildDrink.price} needed).`;
  return null;
}

/** Buy an adventurer at the guild a drink: guildDrink.price gold for guildDrink.relationship relationship (once a day). Returns an error or null. */
export function buyGuildDrink(state: GameState, id: string): string | null {
  const err = guildDrinkBlock(state, id);
  if (err) return err;
  const c = guildAdventurer(state, id)!;
  state.gold -= GUILD.guildDrink.price;
  setRelationship(c, relationshipOf(c) + GUILD.guildDrink.relationship);
  c.drinkDay = state.day;
  return null;
}

/** The renown firing a Party Member costs: fireRenownShare of the party's current renown. */
export const fireRenown = (state: GameState) => state.renown * GUILD.partyMember.fireRenownShare;

/**
 * Fire a Party Member: pay the wages they've earned since payday and any on the quest tab, lose fireRenownShare of
 * the party's renown, and their relationship is cut by fireRelationshipShare. They go back to the guild hall with it.
 * Returns an error or null.
 */
export function firePartyMember(state: GameState, id: string): string | null {
  const c = state.party.find((m) => m.id === id);
  if (!c || !isPartyMember(c)) return 'Only Party Members can be fired.';
  const cost = proratedWages(c, state.day) + tabOwed(state, id);
  if (state.gold < cost) return `Not enough gold to pay ${c.name}'s wages (${cost} needed).`;
  state.gold -= cost;
  earn(c, cost);
  if (state.tab) delete state.tab.wages[id];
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

/** Why the party can't set out on its quest right now (null if it can). */
export function departBlock(state: GameState): string | null {
  if (!state.quest) return 'Accept a quest at the Adventurer Guild first.';
  if (state.travel) return 'The party is already out on the road.';
  if (lineupMembers(state).length === 0) return 'No adventurers in the lineup. Pick who goes in Manage Party.';
  return null;
}

// ---- quests --------------------------------------------------------------------------------------------

export { makeQuest } from './board';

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
  if (state.quest) return 'You already have a quest. Finish it first.';
  if (!canTakeQuest(state, q)) {
    return q.promotion ? `The ${q.rank}-rank promotion quest needs ${rankThreshold(q.rank)} renown.` : `Your party must be ${q.rank} rank or higher for this quest.`;
  }
  state.guild.board = state.guild.board.filter((x) => x !== q);
  state.quest = q;
  return null;
}

/** A quest's XP pool from its danger D in skulls (dangerRating, from 0.5; S rank goes past 10): xp.pool a x D^2 + b x D + c (165 at half a skull, 640 at ten). */
export function questXpPool(q: Pick<Quest, 'stage' | 'count'>): number {
  const { a, b, c } = GUILD.xp.pool;
  const d = dangerRating(q);
  return Math.round(a * d * d + b * d + c);
}

/**
 * XP each member who comes back from a quest gets: a day of training's worth at their level (trainingXp) for each day
 * of the journey, plus the quest's XP pool (questXpPool) over the square root of their number, times `defeated`
 * (the share of the enemies killed or captured: 1 for a won quest). Same order as `members`.
 */
export function questXpShares(q: Pick<Quest, 'stage' | 'count'> & { days?: number }, members: Pick<Character, 'level'>[], defeated = 1): number[] {
  if (members.length === 0) return [];
  const share = (questXpPool(q) * Math.max(0, Math.min(1, defeated))) / Math.sqrt(members.length);
  const days = Math.max(1, q.days ?? 1);
  return members.map((c) => Math.round(trainingXp(c.level) * days + share));
}

/** Grant quest XP to the members who came back (see questXpShares), with `defeated` the payout share, and report it. */
function questXpLines(state: GameState, q: Quest, members: Character[], defeated: number): string[] {
  const xp = questXpShares(q, members, defeated).map((n) => gainFor(state, n));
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
 * Morale each member who went loses for a quest (before injuries): moralePerTurn per round of the battle, and
 * moraleFailedQuest more for a failed quest, scaled by how far it fell short (see failShortfall: 1 = nothing done).
 */
export const questMoraleLoss = (turns: number, shortfall = 0) =>
  Math.max(0, turns) * GUILD.condition.moralePerTurn + Math.round(Math.max(0, Math.min(1, shortfall)) * GUILD.condition.moraleFailedQuest);

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Settle the accepted quest after its battle: injuries and deaths (from `conditions`, one per member who fought),
 * Morale, rewards. Nights on the road pass for multi-day trips; the party gets back in the evening and still needs
 * to end the day (everyone sleeps where they lodge). Returns report lines, and leaves the report for the city gate
 * (GameState.questReport).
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
  if (!q) return [];
  const went = lineupMembers(state);
  const lines: string[] = [];
  const C = GUILD.condition;
  const type = q.type;
  completion = Math.max(0, Math.min(1, completion
    ?? (foes && foes.total > 0 ? (foes.killed.length + surrendered.length) / foes.total : outcome === 'victory' ? 1 : 0)));
  const share = payoutShare(type, completion);
  const shortfall = failShortfall(share);
  const success = shortfall === 0;
  const fullAt = OBJECTIVES[type].fullAt;
  lines.push(`${OBJECTIVES[type].name}: ${pct(completion)} done${completion < fullAt ? ` (${pct(fullAt)} pays in full)` : ''}, so ${pct(share)} of the reward. ${success ? 'Quest complete.' : `Quest failed (below ${pct(GUILD.questTypes.failBelow)} of the reward).`}`);

  // Injuries, deaths (Health 0) and Morale.
  const dead: Character[] = [];
  for (const c of went) {
    changeMorale(c, -questMoraleLoss(turns, shortfall));
    const r = conditions.find((x) => x.id === c.id);
    if (!r) continue;
    const loss = healthLoss(r.lowestHp, r.fell, injuryRatio(c));
    if (loss <= 0) continue;
    changeHealth(c, -loss);
    if (healthOf(c) <= 0) {
      // The main character pulls through at 1 Health; anyone else dies.
      if (c.id === state.mainId) c.health = 1;
      else {
        dead.push(c);
        continue;
      }
    }
    changeMorale(c, -loss * C.moralePerHealthLost);
    lines.push(`${c.name} is injured: Health ${healthOf(c)}/100 (-${loss}).`);
  }
  for (const c of dead) {
    // The party brings back what they carried.
    const back = returnGear(state, c, true);
    if (back.length) lines.push(`${c.name}'s ${back.map(itemName).join(' and ')} went back to the stash.`);
    state.party = state.party.filter((m) => m !== c);
    state.lineup = state.lineup.filter((id) => id !== c.id);
    delete state.schedule[c.id];
    delete state.food[c.id];
    delete state.lodging[c.id];
    lines.push(`${c.name}'s wounds were fatal (Health 0). They did not survive.`);
    note(state, `${c.name} died on "${q.title}".`);
  }
  if (dead.length) for (const c of state.party) changeMorale(c, -C.moraleMemberDied * dead.length);
  // Renown: lost for a failed quest (scaled by the shortfall) and for every death.
  const lostRenown = renownLoss(q.renown, shortfall, dead.length);
  if (lostRenown > 0) {
    state.renown = Math.max(0, state.renown - lostRenown);
    const why = [shortfall > 0 ? 'a failed quest' : '', dead.length ? `${dead.length} death${dead.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
    lines.push(`Renown -${Math.round(lostRenown)} (${why}).`);
  }
  const members = went.filter((c) => !dead.includes(c));

  // The reward: its share of the gold whether or not the quest passed; renown only if it did.
  // What the campaign's Game Speed and Strategy Layer let the party gain from it.
  const fullGold = incomeFor(state, q.reward);
  const fullRenown = gainFor(state, q.renown);
  const gold = Math.round(fullGold * share);
  const gainedRenown = success ? Math.round(fullRenown * share) : 0;
  if (gold > 0) {
    const shares = rewardShares(members, gold);
    const paid = shares.reduce((sum, x) => sum + x.amount, 0);
    for (const x of shares) earn(members.find((m) => m.id === x.id)!, x.amount);
    state.gold += gold - paid;
    lines.push(`Reward: ${gold}${gold < fullGold ? ` of ${fullGold}` : ''} gold${paid ? ` (${shares.map((x) => `${x.name} takes ${x.amount}`).join(', ')}; you keep ${gold - paid})` : ''}.`);
  } else lines.push('No reward.');
  if (success) {
    state.progress.victories += 1;
    state.renown += gainedRenown;
    lines.push(`Renown +${gainedRenown}${gainedRenown < fullRenown ? ` of ${fullRenown}` : ''}.`);
    if (q.promotion && q.rank === nextRank(state.rank)) {
      if (share >= 1) {
        state.rank = q.rank;
        state.belowRankSince = 0;
        lines.push(note(state, `Your party passed the promotion quest and is now ${q.rank} rank!`));
      } else lines.push(`The guild wanted the job done in full (${pct(fullAt)}): no promotion this time.`);
    }
    for (const c of members) changeRelationship(c, GUILD.contract.relationshipPerQuest);
  } else {
    state.progress.defeats += 1;
    if (outcome === 'defeat') lines.push('The party limps home to recover.');
    const rel = Math.round(2 * shortfall);
    if (rel > 0) for (const c of members) changeRelationship(c, -rel);
  }
  // XP: a day of training's worth, and the quest's pool times the share earned.
  lines.push(...questXpLines(state, q, members, share));
  // Enemies who surrendered (only humans do) are taken prisoner, once the enemy is driven off: to be registered at
  // the city gate.
  if (outcome === 'victory') {
    for (const foe of surrendered) {
      // Their gear stays on the battlefield: a prisoner comes with nothing.
      const p = randomAdventurer(foe.level, rng, { avoidNames: new Set(state.party.map((m) => m.name)), unarmed: true });
      const wanted = rollWanted(rng);
      state.prisoners.push({ character: p, price: bounty(foe.enemyType ?? '', p.level, wanted), wanted });
      lines.push(`${p.name} (Lv ${p.level}, ${foe.name}, wanted level ${wanted}) surrendered and was taken prisoner. Register them at the city gate.`);
    }
  }
  // Loot (only once the enemy is driven off: the battlefield can't be looted before): every foe's drop, killed or
  // captured, whether or not the quest needed them. Trophies are turned in at the city gate, materials sell at the
  // marketplace, crystals are used on a member for XP; humans drop nothing.
  const loot = battleLoot(foes?.killed ?? [], surrendered, outcome === 'victory' ? 'victory' : 'defeat');
  if (loot.length) {
    state.inventory.push(...loot);
    const list = (kind: (k: Item['kind']) => boolean) => stacks(loot.filter((i) => kind(i.kind))).map((x) => `${itemName(x.item)}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ');
    const sum = (k: Item['kind']) => loot.filter((i) => i.kind === k).reduce((t, i) => t + itemValue(i), 0);
    const materials = list((k) => k === 'material');
    const trophyList = list((k) => k === 'trophy');
    const crystals = list((k) => k === 'crystal');
    if (trophyList) lines.push(`Trophies: ${trophyList}. Turn them in at the city gate (${sum('trophy')} gold).`);
    if (materials) lines.push(`Materials: ${materials} (in the stash, to sell: ${sum('material')} gold).`);
    if (crystals) lines.push(`Crystals: ${crystals} (in the stash: use them on members in Equipment for ${sum('crystal')} XP in all).`);
  }
  // What the quest's own job brought back beyond what it needed (Collect Resources: extra items, sold as materials).
  const haul = OBJECTIVES[type].haul?.(q, completion, outcome) ?? [];
  if (haul.length) {
    state.inventory.push(...haul);
    lines.push(`Extras kept: ${stacks(haul).map((x) => `${itemName(x.item)}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ')}, materials worth ${haul.reduce((sum, i) => sum + itemValue(i), 0)} gold (in the stash, to sell).`);
  }
  lines.push(`Morale -${questMoraleLoss(turns, shortfall)} (${turns} round${turns === 1 ? '' : 's'} of battle${shortfall > 0 ? ', a failed quest' : ''}): ${members.map((c) => `${c.name} ${Math.round(c.morale ?? 0)}`).join(', ')}.`);
  lines.push(...moraleDepartures(state));
  state.quest = null;
  // A church blessing lasts one quest.
  if (state.blessing) {
    lines.push(`The church's blessing (+${state.blessing}% all stats) has faded.`);
    delete state.blessing;
  }
  note(state, success ? `Completed "${q.title}" (${q.rank} rank, ${pct(completion)} done): ${gold} gold reward.` : `Failed "${q.title}" (${q.rank} rank, ${pct(completion)} done).`);
  const ids = members.map((c) => c.id).filter((id) => state.party.some((c) => c.id === id));
  tidyLineup(state);
  lines.push(...rankNews(state));
  if (state.travel) {
    // Out on the regional map: the battle takes a couple of hours, then the party heads home (see travel.ts).
    state.travel.fought = true;
    state.travel.members = state.travel.members.filter((id) => ids.includes(id));
    state.hour = (state.hour ?? DAWN) + BATTLE_HOURS;
    lines.push(`The battle took ${BATTLE_HOURS} hours. Head back to ${GUILD.city} on the regional map.`);
  } else {
    state.lastQuestDay = state.day;
    state.questMembers = ids;
  }
  state.questReport = {
    title: q.title, rank: q.rank, type, ending: outcome, completion, share, success,
    gold, fullGold, renown: gainedRenown - lostRenown, fullRenown, lines,
  };
  return lines;
}

/**
 * Slaves' Obedience follows their relationship: each day it moves a share of the way toward it (driftObedience).
 * Returns messages for big moves, and when a slave becomes (un)fit to work.
 */
export function obedienceDrift(state: GameState): string[] {
  const out: string[] = [];
  const work = GUILD.slave.workObedience;
  for (const c of state.party) {
    if (!isSlave(c)) continue;
    const k = c.contract;
    const before = k.obedience;
    k.obedience = driftObedience(before, relationshipOf(c));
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
function rankNews(state: GameState): string[] {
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

/** A night's lodging for one member at `where`: an inn's price, free in a residence, stablesPerPerson in the stables. */
export function lodgingPrice(where: CityLodging): number {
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

/** A day's food for everyone the party feeds, each at their own quality. */
export function foodCost(state: GameState): number {
  return boarders(state).reduce((s, c) => s + GUILD.food[foodOf(state, c)].pricePerPerson, 0);
}

/** Food and lodging for one day and night. */
export const dailyUpkeep = (state: GameState, night: 'road' | 'city' = 'road', away?: string[]) => lodgingCost(state, night, away) + foodCost(state);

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

/** Buy a residence in a ring. Returns an error message, or null. */
export function buyResidence(state: GameState, ring: Ring): string | null {
  const home = GUILD.residences[ring];
  if (state.residences.includes(ring)) return `You already own the ${home.name}.`;
  if (state.gold < home.price) return `Not enough gold (${home.price} needed).`;
  state.gold -= home.price;
  state.residences.push(ring);
  note(state, `Bought the ${home.name} for ${home.price} gold.`);
  return null;
}

/** What the Estate Office pays for a residence. */
export const residenceSellPrice = (ring: Ring) => Math.round(GUILD.residences[ring].price * GUILD.residences.sellShare);

/** Sell a residence back to the Estate Office; its residents go back to their default lodging until moved. Returns the gold received (0 if not owned). */
export function sellResidence(state: GameState, ring: Ring): number {
  if (!state.residences.includes(ring)) return 0;
  const gold = residenceSellPrice(ring);
  const moved = residents(state, ring);
  for (const c of moved) delete state.lodging[c.id];
  state.residences = state.residences.filter((r) => r !== ring);
  state.gold += gold;
  note(state, `Sold the ${GUILD.residences[ring].name} to the Estate Office for ${gold} gold.${moved.length ? ` ${moved.map((c) => `${c.name} goes back to ${lodgingName(defaultLodging(c))}`).join(', ')} until you find them somewhere.` : ''}`);
  return gold;
}

/** End the day in the city: every housed member spends the night where they lodge (see setLodging). Returns the messages. */
export function endDay(state: GameState, rng: Rng): string[] {
  return advanceDay(state, rng, 'city');
}

/**
 * Who can have a round of drinks today: only right after a quest, and only the members who went on it (and are still
 * in the party). Empty on any other day, or once the round has been had.
 */
export function drinkers(state: GameState): Character[] {
  if (state.lastQuestDay !== state.day || state.drinksDay === state.day) return [];
  const went = new Set(state.questMembers);
  return state.party.filter((c) => went.has(c.id));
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
  for (const c of who) changeMorale(c, GUILD.inns[inn].drinksMorale);
  note(state, `A round of drinks at ${GUILD.inns[inn].name} (${cost} gold): Morale +${GUILD.inns[inn].drinksMorale} for ${who.map((c) => c.name).join(', ')}.`);
  return null;
}

/** A round for the members back from today's quest: drinksPerPerson each. */
export const drinksCost = (state: GameState, inn: InnTier) => drinkers(state).length * GUILD.inns[inn].drinksPerPerson;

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
      const levels = grantXp(c, gainFor(state, trainingXp(c.level)));
      if (levels > 0) out.push(`${c.name} reached level ${c.level} through training! +${levels} skill point${levels > 1 ? 's' : ''}.`);
    } else if (act === 'oddJobs') state.gold += incomeFor(state, oddJobsGold(c.level));
    else if (act === 'dayOff') changeMorale(c, S.dayOffMorale);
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

/** The tabs a multi-day quest runs up (see GameState.tab), as the player sees them named. */
export const TAB_NAMES = { upkeep: 'Food and Lodging Tab', wages: 'Owed Wages Tab', taxes: 'Slave Tax Tab' } as const;

/** Where each tab comes from: the quest's nights, and a payday (wages) or tax day (slave tax; the same day) during it. */
export const TAB_SOURCES = { upkeep: 'nights on the quest', wages: 'payday on the quest', taxes: 'tax day on the quest' } as const;

/** A tab's name with where it comes from: "Owed Wages Tab (payday on the quest)". */
export const tabLabel = (k: keyof typeof TAB_NAMES) => `${TAB_NAMES[k]} (${TAB_SOURCES[k]})`;

/** What's on each tab, in gold. */
export function tabParts(state: GameState): Record<keyof typeof TAB_NAMES, number> {
  const t = state.tab;
  const sum = (r: Record<string, number> = {}) => Object.values(r).reduce((s, g) => s + g, 0);
  return { upkeep: t?.upkeep ?? 0, wages: sum(t?.wages), taxes: sum(t?.taxes) };
}

/** The tabs that have anything on them, as "Food and Lodging Tab 96, Owed Wages Tab 70" (with `unit` after each amount). */
export function tabList(state: GameState, unit = ''): string {
  const parts = tabParts(state);
  return (Object.keys(TAB_NAMES) as (keyof typeof TAB_NAMES)[]).filter((k) => parts[k]).map((k) => `${TAB_NAMES[k]} ${parts[k]}${unit}`).join(', ');
}

/** Everything on the quest's tabs. */
export function tabTotal(state: GameState): number {
  const p = tabParts(state);
  return p.upkeep + p.wages + p.taxes;
}

/** Wages paid as the day `day` begins: on payday each contract member's week (paydayWages), plus what the quest tab owes them. */
function wagesDue(state: GameState, day: number): { c: Character & { contract: MemberContract }; due: number }[] {
  return state.party.filter(isContractMember)
    .map((c) => ({ c, due: (isPayday(day) ? paydayWages(c, day) : 0) + (state.tab?.wages[c.id] ?? 0) }))
    .filter((w) => w.due > 0);
}

/** Slave tax paid as the day `day` begins: on payday each slave's (slaveTax), plus what the quest tab owes for them. */
function taxesDue(state: GameState, day: number): { c: Character; tax: number }[] {
  return state.party.filter(isSlave)
    .map((c) => ({ c, tax: (isPayday(day) ? slaveTax(c) : 0) + (state.tab?.taxes[c.id] ?? 0) }))
    .filter((t) => t.tax > 0);
}

/** Contract members whose contract lapses as the day `day` begins: it ended and the grace period is over. */
const lapsing = (state: GameState, day: number) => state.party.filter(isContractMember).filter((c) => !c.contract.permanent && day > c.contract.endDay + GUILD.contract.graceDays);

/** A lapsing contract member's final wages: the days of their term since the last payday (on payday, those were just paid). */
const finalWages = (c: Character & { contract: MemberContract }, day: number) => wagesBetween(c, lastPayday(day), day) + (isPayday(day) ? 0 : c.contract.carriedWages ?? 0);

/** What ending the day in the city will cost, and what happens if the party can't pay (see forecastNight). */
export interface NightForecast {
  /** Gold the party has now, and what the day's odd jobs bring in before the bills. */
  gold: number;
  income: number;
  /** Tonight's food and lodging, and what's on the quest tab (food, lodging, wages and tax from a multi-day quest). */
  upkeep: number;
  tab: number;
  /** Does the next day start on a payday, and the wages and slave tax due (tab included). */
  payday: boolean;
  wages: number;
  taxes: number;
  /** Final wages of contract members whose contract lapses tonight. */
  lapses: { id: string; name: string; owed: number }[];
  /** Everything due, and how much gold is missing (0 if the party can pay it all). */
  total: number;
  shortfall: number;
  /** The party can't pay for food and lodging: gold goes to 0 and housed members lose relationship. */
  unfed: boolean;
  /** Contract members who won't be paid, and whether they're likely to quit over it. */
  unpaid: { id: string; name: string; due: number; quits: boolean; renown: number }[];
  /** Slaves whose tax can't be paid: the city seizes them. */
  seized: { id: string; name: string; tax: number }[];
  /** Lapsing contract members whose final wages can't be paid: they leave without them, costing renown. */
  unpaidFinal: { id: string; name: string; owed: number; renown: number }[];
}

/**
 * Forecast the next End Day in the city: the day's odd jobs, then food and lodging (and the quest tab's), then wages
 * and slave tax (payday's and the tab's), then lapsing contracts' final wages, in the order advanceDay charges them.
 * Assumes nobody leaves the party during the day for other reasons.
 */
export function forecastNight(state: GameState): NightForecast {
  const day = state.day + 1;
  const { oddJobs, marketplace } = dayIncome(state);
  const income = oddJobs.gold + marketplace.gold;
  const upkeep = dailyUpkeep(state, 'city');
  let gold = state.gold + income;
  const unfed = upkeep + (state.tab?.upkeep ?? 0) > gold;
  gold = unfed ? 0 : gold - upkeep - (state.tab?.upkeep ?? 0);
  let wages = 0;
  let taxes = 0;
  const unpaid: NightForecast['unpaid'] = [];
  const seized: NightForecast['seized'] = [];
  const unpaidFinal: NightForecast['unpaidFinal'] = [];
  for (const { c, due } of wagesDue(state, day)) {
    wages += due;
    if (gold >= due) gold -= due;
    else {
      const rel = relationshipOf(c) + (unfed && isHoused(c) ? -5 : 0) + GUILD.contract.relationshipUnpaid;
      unpaid.push({ id: c.id, name: c.name, due, quits: rel <= 0, renown: Math.min(state.renown, quitRenown(c)) });
    }
  }
  for (const { c, tax } of taxesDue(state, day)) {
    taxes += tax;
    if (gold >= tax) gold -= tax;
    else seized.push({ id: c.id, name: c.name, tax });
  }
  const lapses = lapsing(state, day).filter((c) => !unpaid.some((u) => u.id === c.id && u.quits))
    .map((c) => ({ id: c.id, name: c.name, owed: finalWages(c, day) }));
  for (const l of lapses) {
    if (gold >= l.owed) gold -= l.owed;
    else unpaidFinal.push({ ...l, renown: Math.min(state.renown, quitRenown(state.party.find((m) => m.id === l.id)!)) });
  }
  const tab = tabTotal(state);
  const total = upkeep + (state.tab?.upkeep ?? 0) + wages + taxes + lapses.reduce((s, l) => s + l.owed, 0);
  return {
    gold: state.gold, income, upkeep, tab, payday: isPayday(day), wages, taxes, lapses, total,
    shortfall: Math.max(0, total - state.gold - income), unfed, unpaid, seized, unpaidFinal,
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
  const home = scheduledMembers(state);
  const doing = (a: string) => home.filter((c) => activityOf(state, c) === a);
  const jobs = doing('oddJobs');
  const sellers = doing('marketplace');
  const sold = state.marketplace.slice(0, salesPerDay(sellers.length));
  return {
    oddJobs: { names: jobs.map((c) => c.name), gold: jobs.reduce((s, c) => s + incomeFor(state, oddJobsGold(c.level)), 0) },
    marketplace: { names: sellers.map((c) => c.name), items: sold.length, gold: incomeFor(state, sold.reduce((s, i) => s + itemValue(i), 0)) },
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
  /** Payday's wages and slave tax (every 7th day). */
  weekly: FinanceLine[];
  /** Days to the next payday (0 = today). */
  paydayIn: number;
  /** What a multi-day quest ran up, due at the next End Day. */
  tab: number;
  /** Items on the Marketplace sale list, and what they're worth. */
  stall: { items: number; gold: number };
}

export function finances(state: GameState): Finances {
  const { oddJobs, marketplace } = dayIncome(state);
  const fed = boarders(state);
  const lodged = cityBoarders(state, 'city');
  const income: FinanceLine[] = [
    { label: 'Odd Jobs', detail: oddJobs.names.length ? oddJobs.names.join(', ') : 'Nobody', amount: oddJobs.gold },
    {
      label: 'Marketplace',
      detail: !marketplace.names.length ? 'Nobody on duty' : !marketplace.items ? `${marketplace.names.join(', ')} · nothing on sale` : `${marketplace.names.join(', ')} · ${marketplace.items} item${marketplace.items === 1 ? '' : 's'}`,
      amount: marketplace.gold,
    },
  ];
  const expenses: FinanceLine[] = [
    { label: 'Food', detail: `${fed.length} fed`, amount: -foodCost(state) },
    { label: 'Lodging', detail: `${lodged.length} housed`, amount: -lodgingCost(state, 'city') },
  ];
  const weekly: FinanceLine[] = [
    { label: 'Wages', detail: `${state.party.filter(isContractMember).length} contract member${state.party.filter(isContractMember).length === 1 ? '' : 's'}`, amount: -weeklyWages(state) },
    { label: 'Slave Tax', detail: `${state.party.filter(isSlave).length} slave${state.party.filter(isSlave).length === 1 ? '' : 's'}`, amount: -weeklyTaxes(state) },
  ];
  return {
    income, expenses, weekly,
    net: [...income, ...expenses].reduce((s, l) => s + l.amount, 0),
    paydayIn: (7 - (state.day % 7)) % 7,
    tab: tabTotal(state),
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
 * `onTab`: a night of a multi-day quest. Nothing is paid: food, lodging and any payday go on the quest tab
 * (GameState.tab), settled at the next End Day, and contracts don't lapse until then.
 */
export function advanceDay(state: GameState, rng: Rng, night: 'road' | 'city' = 'road', away?: string[], onTab = false): string[] {
  const out: string[] = [];
  const say = (t: string) => out.push(note(state, t));
  for (const t of runSchedule(state, away ?? [])) say(t);
  state.day += 1;
  state.hour = DAWN;
  for (const t of smithyDay(state)) say(t);
  const tab = onTab ? (state.tab ??= { upkeep: 0, wages: {}, taxes: {} }) : null;

  // Food and lodging (tonight's, and the quest tab's when the party is back).
  const upkeep = dailyUpkeep(state, night, away);
  const owing = tab ? 0 : upkeep + (state.tab?.upkeep ?? 0);
  if (owing > state.gold) {
    say(`Not enough gold for food and lodging (${owing} needed${state.tab?.upkeep ? `, ${state.tab.upkeep} of it on the ${TAB_NAMES.upkeep}` : ''}). Your contract members and slaves are unhappy.`);
    state.gold = 0;
    for (const c of state.party) if (isHoused(c)) changeRelationship(c, -5);
  } else {
    if (tab) tab.upkeep += upkeep;
    else {
      state.gold -= owing;
      if (state.tab?.upkeep) say(`Paid the ${tabLabel('upkeep')}: ${state.tab.upkeep} gold.`);
    }
    // Everyone the party feeds compares the day's food with what they expect: Morale up or down.
    const meals: string[] = [];
    for (const c of state.party) {
      if (!isHoused(c)) continue;
      const d = moraleChange(c, foodMorale(c, foodOf(state, c)));
      if (d) meals.push(`${c.name} ${d > 0 ? '+' : ''}${d} (expects ${FOOD_EXPECT_TEXT[expectedQuality(c)]})`);
    }
    if (meals.length) say(`Food. Morale: ${meals.join(', ')}.`);
    // Housed members who slept in the city compare it with what they expect.
    {
      const moods: string[] = [];
      for (const c of cityBoarders(state, night, away)) {
        const where = lodgingOf(state, c);
        const d = moraleChange(c, lodgingMorale(c, where));
        if (d) moods.push(`${c.name} ${d > 0 ? '+' : ''}${d} (${where === 'stables' ? 'slept in the stables' : `at ${lodgingName(where)}`}; expects ${QUALITY_TEXT[expectedQuality(c)]})`);
      }
      if (moods.length) say(`The night. Morale: ${moods.join(', ')}.`);
    }
  }

  // Low Morale sours contract members and slaves a little more every day; at 0 Morale, members leave.
  const sour: string[] = [];
  for (const c of state.party) {
    if (!isBonded(c) || moraleOf(c) >= GUILD.condition.lowMorale) continue;
    changeRelationship(c, -GUILD.condition.lowMoraleRelationshipPerDay);
    sour.push(c.name);
  }
  if (sour.length) say(`Low morale (below ${GUILD.condition.lowMorale}): ${sour.join(', ')} -${GUILD.condition.lowMoraleRelationshipPerDay} relationship.`);
  // High Morale warms them a little every day.
  const warm: string[] = [];
  for (const c of state.party) {
    if (!isBonded(c) || moraleOf(c) <= GUILD.condition.highMorale) continue;
    changeRelationship(c, GUILD.condition.highMoraleRelationshipPerDay);
    warm.push(c.name);
  }
  if (warm.length) say(`High morale (above ${GUILD.condition.highMorale}): ${warm.join(', ')} +${GUILD.condition.highMoraleRelationshipPerDay} relationship.`);
  out.push(...obedienceDrift(state));
  out.push(...moraleDepartures(state), ...relationshipDepartures(state));

  if (tab) {
    // Payday on the road: wages and slave tax go on the tab.
    if (isPayday(state.day)) {
      let wages = 0;
      let taxes = 0;
      for (const c of state.party) {
        const due = isContractMember(c) ? paydayWages(c, state.day) : isSlave(c) ? slaveTax(c) : 0;
        if (!due) continue;
        const book = isContractMember(c) ? tab.wages : tab.taxes;
        book[c.id] = (book[c.id] ?? 0) + due;
        if (isContractMember(c)) {
          wages += due;
          delete c.contract.carriedWages;
        } else taxes += due;
      }
      const onto = [wages ? `${wages} gold in wages onto the ${TAB_NAMES.wages}` : '', taxes ? `${taxes} gold in slave tax onto the ${TAB_NAMES.taxes}` : ''].filter(Boolean);
      if (onto.length) say(`${taxes ? 'Payday and tax day' : 'Payday'} on the road: ${onto.join(', ')}, until you're back in ${GUILD.city}.`);
    }
  } else {
    // Wages (payday's, and the tab's), then slave property tax.
    const fromTab = tabParts(state);
    let paid = 0;
    for (const { c, due } of wagesDue(state, state.day)) {
      if (state.gold >= due) {
        state.gold -= due;
        earn(c, due);
        paid += due;
      } else {
        setRelationship(c, relationshipOf(c) + GUILD.contract.relationshipUnpaid);
        say(`You couldn't pay ${c.name} (${due} gold).`);
        if (relationshipOf(c) <= 0) {
          const lost = quit(state, c);
          say(`${c.name} quits over unpaid wages.${lost ? ` Renown -${Math.round(lost)}.` : ''}`);
        }
      }
    }
    if (isPayday(state.day)) for (const c of state.party.filter(isContractMember)) delete c.contract.carriedWages;
    if (paid) {
      say(isPayday(state.day)
        ? `Payday: ${paid} gold in wages${fromTab.wages ? `, ${Math.min(paid, fromTab.wages)} of it the ${tabLabel('wages')}` : ''}.`
        : `Paid the ${tabLabel('wages')}: ${paid} gold.`);
    }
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
    if (taxed) {
      say(isPayday(state.day)
        ? `Slave property tax: ${taxed} gold${fromTab.taxes ? `, ${Math.min(taxed, fromTab.taxes)} of it the ${tabLabel('taxes')}` : ''}.`
        : `Paid the ${tabLabel('taxes')}: ${taxed} gold.`);
    }
    delete state.tab;
  }

  // Contracts running out (lapses wait until the party is back from a multi-day quest).
  for (const c of state.party.filter(isContractMember)) {
    const k = c.contract;
    if (!k.permanent && k.endDay === state.day) say(`${c.name}'s contract has ended. Renew it within ${GUILD.contract.graceDays} days (Party screen) or they will leave.`);
  }
  if (!tab) {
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
  for (const t of adjustPartyMemberPay(state)) say(t);
  // Members spend their own money on their gear (not while the party is away on a multi-day quest).
  if (!tab) for (const t of wealthDay(state, rng)) say(t);

  simulateGuildDay(state, rng);
  out.push(...rankNews(state));
  refillBoard(state, rng);
  out.push(...marketDay(state, rng));
  return out;
}

// ---- the slave market --------------------------------------------------------------------------------------

const round5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);

/**
 * A slave for sale: a random adventurer, mostly level 1 and rarely high (marketSlaveLevel: whatever the party's rank),
 * valued by level and talent, with a rolled Obedience.
 */
function marketSlave(_state: GameState, rng: Rng): Offer {
  const c = randomAdventurer(marketSlaveLevel(rng), rng, { unarmed: true });
  const obedience = marketObedience(rng);
  return { character: c, price: round5(slavePrice(c, obedience)), obedience };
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

/** A party slave going on the market, keeping their Obedience. */
function toOffer(c: Character): Offer {
  const obedience = isSlave(c) ? Math.round(c.contract.obedience) : 50;
  const { contract: _k, ...character } = c;
  return { character, price: round5(slavePrice(character, obedience)), obedience };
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
  if (state.party.length >= GUILD.maxRoster) return `Your party is full (${GUILD.maxRoster}).`;
  const price = askingPrice(state, offer);
  if (state.gold < price) return `Not enough gold (${price} needed).`;
  state.gold -= price;
  state.market.slaves = state.market.slaves.filter((o) => o !== offer);
  state.party.push({ ...offer.character, contract: slaveContract('market', price, offerObedience(offer)), relationship: slaveRelationship(offer.character) });
  return null;
}

/**
 * Sell a party slave to the market (sellBackShare of the current price). Tax on the quest tab for them comes out of
 * the sale. Returns the gold received.
 */
export function sellSlave(state: GameState, id: string): number {
  const c = state.party.find((m) => m.id === id);
  if (!c || c.contract?.type !== 'slave') return 0;
  const gold = Math.max(0, marketBuyPrice(state, c) - tabOwed(state, id));
  if (state.tab) delete state.tab.taxes[id];
  state.gold += gold;
  // A slave is sold without their gear: it stays in the party's stash.
  returnGear(state, c, true);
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
  returnGear(state, c, true);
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
  if (canEnslave(p)) state.market.slaves.push({ character: p.character, price: round5(slavePrice(p.character, 0)), obedience: 0 });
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
  state.party.push({ ...p.character, contract: slaveContract('prisoner', fee, 0), relationship: slaveRelationship(p.character) });
  return null;
}
