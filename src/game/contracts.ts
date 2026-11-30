// Contracts: mercenary fees (old saves), contract negotiations, slaves. Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import type { Character, CompanionTerms, Contract, FreeAdventurer, GameState, Rank } from '../data/types';
import { itemName, returnGear } from './inventory';
import { talentScore } from './talent';

const C = GUILD.companion;
const round5 = (v: number) => Math.max(0, Math.round(v / 5) * 5);

export type CompanionContract = Extract<Contract, { type: 'companion' }>;
export const isCompanion = (c: Character): c is Character & { contract: CompanionContract } => c.contract?.type === 'companion';
export type SlaveContract = Extract<Contract, { type: 'slave' }>;
export const isSlave = (c: Character): c is Character & { contract: SlaveContract } => c.contract?.type === 'slave';

/** Party Members: permanent contract members (see partyMember in guild.json). */
export const isPartyMember = (c: Character): c is Character & { contract: CompanionContract } => isCompanion(c) && !!c.contract.permanent;

/** Members whose relationship moves with how the party treats them: companions and slaves. */
export const isBonded = (c: Character) => isCompanion(c) || isSlave(c);

/** An adventurer's relationship with the player's party (0-100; 0 if they have none). */
export const relationshipOf = (c: Pick<Character, 'relationship'>) => c.relationship ?? 0;

/** Set an adventurer's relationship (kept within 0-100). */
export function setRelationship(c: Character, value: number): void {
  c.relationship = Math.max(0, Math.min(100, value));
}

/** Change a companion's or slave's relationship (0-100). No-op for everyone else. */
export function changeRelationship(c: Character, delta: number): void {
  if (isBonded(c)) setRelationship(c, relationshipOf(c) + delta);
}

/** Members whose food and lodging the party pays: everyone but mercenaries (contract members always have it included). */
export const isHoused = (c: Character) => c.contract?.type === 'main' || c.contract?.type === 'slave' || isCompanion(c);

// ---- talent ----------------------------------------------------------------------------------------

/**
 * Talent's price modifier: the adventurer's average stat growth rate (talentScore), so price follows how much more
 * (or less) they grow per level: all C = x1, all S = x1.6, all F = x0.6. It scales the per-level part of wages and
 * slave prices, and mercenary fees and cuts.
 */
export function talentPriceFactor(c: Pick<Character, 'talents'>): number {
  return talentScore(c);
}

// ---- mercenaries --------------------------------------------------------------------------------
// Hiring mercenaries is switched off for now; this stays for mercenaries in older saves.

/** What a mercenary asks: the larger of a fixed fee (paid up front) and a % of the next quest's reward. */
export function mercenaryRates(level: number, greed: number, talent = 1): { fee: number; cutPct: number } {
  const m = GUILD.mercenary;
  return {
    fee: round5(m.feePerLevel * level * greed * talent),
    cutPct: Math.max(1, Math.round((m.cutBase + m.cutPerLevel * level) * greed * talent)),
  };
}

// ---- contracts (companions) -------------------------------------------------------------------
// The UI calls companions "contract members"; the code and saves still call them companions.

/** How much a loot cut is worth per week to a candidate, given the party's rank. */
export const lootValue = (lootPct: number, rank: Rank) => (lootPct / 100) * C.expectedWeeklyLoot[rank];

/** What the terms are worth to a contract member, in gold per week: base pay plus the loot cut valued at the party's `rank`. */
export function offerValue(t: Pick<CompanionTerms, 'basePay' | 'lootPct'>, rank: Rank): number {
  return t.basePay + lootValue(t.lootPct, rank);
}

/**
 * How a candidate's expectations scale: greed, x termDemand (longer terms cost more: they'd be underpaid as they
 * level), x `need` (their wealth tier's demand, wealthDemand: the poor settle for less), less the renewal discount
 * for a good relationship (up to renewalDiscountAtMax at 100), plus `premium` (renownPremium) for a party short of
 * the renown they look for.
 */
function demandFactor(greed: number, termWeeks: number, relationship: number, premium: number, need: number): number {
  const term = C.termDemand[String(termWeeks)] ?? 1;
  return greed * term * need * (1 - C.renewalDiscountAtMax * Math.max(0, Math.min(100, relationship)) / 100) * (1 + premium);
}

/** What a candidate is worth per week for a term: worthPerLevel x level x talent (talentPriceFactor), x demandFactor. */
export function companionDemand(level: number, greed: number, termWeeks: number, relationship = 0, talent = 1, premium = 0, need = 1): number {
  return C.worthPerLevel * level * talent * demandFactor(greed, termWeeks, relationship, premium, need);
}

/** What a candidate expects: base pay (gold a week) and a loot cut (% of each reward). Both must be met. */
export interface Expectations {
  pay: number;
  cutPct: number;
}

/**
 * A candidate's expectations: wageShare of their worth (companionDemand) as base pay, and cutPct of every reward as a
 * loot cut, the same at any level (rewards already grow with level), scaled by greed, term, relationship and premium.
 */
export function companionExpectations(level: number, greed: number, termWeeks: number, relationship = 0, talent = 1, premium = 0, need = 1): Expectations {
  return {
    pay: companionDemand(level, greed, termWeeks, relationship, talent, premium, need) * C.wageShare,
    cutPct: C.cutPct * demandFactor(greed, termWeeks, relationship, premium, need),
  };
}

// ---- hiring: the renown a candidate wants ------------------------------------------------------

const H = GUILD.hiring;
/** An adventurer's rank by level (as guild.ts adventurerRank). */
const rankOfLevel = (level: number): Rank => {
  const r = GUILD.adventurerRanks;
  return level >= r.S ? 'S' : level >= r.A ? 'A' : level >= r.B ? 'B' : level >= r.C ? 'C' : 'D';
};

/** The renown a candidate looks for in a party: their own adventurer rank's threshold (D: none). */
export function renownWanted(level: number): number {
  const rank = rankOfLevel(level);
  return rank === 'D' ? 0 : GUILD.ranks.renown[rank];
}

/** The least renown a party needs to hire them at all (hiring.hardShare of renownWanted, rounded to 5). */
export const renownRequired = (level: number) => round5(H.hardShare * renownWanted(level));

/**
 * The extra a candidate asks of a party with `renown`, as a share of their pay (0.4 = +40%): hiring.maxPremium at the
 * hard line, falling evenly to nothing at renownWanted. Null below the hard line: they won't sign at all.
 */
export function renownPremium(level: number, renown: number): number | null {
  const want = renownWanted(level);
  const need = renownRequired(level);
  if (renown >= want) return 0;
  if (renown < need) return null;
  return H.maxPremium * (want - renown) / Math.max(1, want - need);
}

/** How many offers a candidate hears from a party of `rank`: patience, less hiring.patienceAboveRank if their rank is above it (at least 1). */
export function hirePatience(level: number, rank: Rank): number {
  const above = RANK_ORDER.indexOf(rankOfLevel(level)) > RANK_ORDER.indexOf(rank);
  return Math.max(1, C.patience - (above ? H.patienceAboveRank : 0));
}
const RANK_ORDER: Rank[] = ['D', 'C', 'B', 'A', 'S'];

/** A first offer: the shortest term, a little under the pay they expect, and the usual cut (openingCutPct). */
export function openingTerms(level: number, greed: number, relationship = 0, talent = 1, premium = 0, need = 1): CompanionTerms {
  const termWeeks = C.terms[0];
  const want = companionExpectations(level, greed, termWeeks, relationship, talent, premium, need);
  return { basePay: round5(want.pay * 0.85), lootPct: C.openingCutPct, termWeeks };
}

export type Verdict = 'accept' | 'counter' | 'reject' | 'walkout';

export interface NegotiationResult {
  verdict: Verdict;
  /** How close the offer comes, for the part furthest short (offer / expectation): 1 or more on both is a deal. */
  ratio: number;
  /** Which terms fall short of what they expect. */
  short?: { pay: boolean; cut: boolean };
  /** Their counter-offer (counters and insults): the base pay and loot cut they ask for (each at least what was offered). */
  counterPay?: number;
  counterCut?: number;
  message: string;
}

/**
 * How much a counter-offer asks over what they'd really settle for: counterMarkupPerGreed x greed, plus or minus half
 * of counterMarkupSpread at random (never below 0: they don't ask for less than they expect).
 */
export function counterMarkup(greed: number, rng: () => number = Math.random): number {
  return Math.max(0, C.counterMarkupPerGreed * greed + C.counterMarkupSpread * (rng() - 0.5));
}

/**
 * The candidate's answer to an offer. They expect both a base pay and a loot cut (companionExpectations): more of one
 * doesn't make up for less of the other. They say which terms fall short and counter with their own numbers for
 * those (usually above what they'd settle for: counterMarkup). Close offers (both parts at least 80% of what they
 * expect) cost 1 patience, low ones offend (2). Out of patience, they walk away for a week.
 */
export function evaluateOffer(
  who: { name: string; level: number; greed: number; relationship?: number; patience: number; talent?: number; premium?: number; need?: number },
  terms: CompanionTerms,
  rng: () => number = Math.random,
): NegotiationResult {
  const want = companionExpectations(who.level, who.greed, terms.termWeeks, who.relationship ?? 0, who.talent ?? 1, who.premium ?? 0, who.need ?? 1);
  const payRatio = terms.basePay / Math.max(1, want.pay);
  const cutRatio = want.cutPct > 0 ? terms.lootPct / want.cutPct : Infinity;
  const ratio = Math.min(payRatio, cutRatio);
  if (ratio >= 1) return { verdict: 'accept', ratio, message: `"You have a deal." ${who.name} signs the contract.` };
  const short = { pay: payRatio < 1, cut: cutRatio < 1 };
  const what = `${[judge(payRatio, 'pay', 'low'), judge(cutRatio, 'cut', 'small')].filter(Boolean).join(', and ')}.`;
  const cost = ratio >= 0.8 ? 1 : 2;
  if (who.patience - cost <= 0) {
    return { verdict: 'walkout', ratio, short, message: `"I don't think we'll come to terms: ${what}" ${who.name} leaves the table. (Try again in a week.)` };
  }
  const k = 1 + counterMarkup(who.greed, rng);
  const counterPay = short.pay ? Math.max(terms.basePay, Math.ceil((want.pay * k) / 5) * 5) : terms.basePay;
  const counterCut = short.cut ? Math.min(100, Math.max(terms.lootPct, Math.ceil(want.cutPct * k - 1e-9))) : terms.lootPct;
  const ask = [short.pay ? `${counterPay} gold a week` : '', short.cut ? `${counterCut}% of every reward` : ''].filter(Boolean).join(' and ');
  if (ratio >= 0.8) return { verdict: 'counter', ratio, short, counterPay, counterCut, message: `"Close, but ${what} Make it ${ask}, and we can talk."` };
  return { verdict: 'reject', ratio, short, counterPay, counterCut, message: `"Is that a joke?" ${who.name} looks offended. "${cap(what)} ${cap(ask)}, or find someone else."` };
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** What a candidate says about one term of an offer: an insult below 80% of what they expect, a little short below 100%, nothing otherwise. */
const judge = (ratio: number, term: string, short: string) => (ratio < 0.8 ? `the ${term} is an insult` : ratio < 1 ? `the ${term} is a little ${short}` : '');

/** Patience a candidate starts a negotiation with: the base, plus 1 per patiencePerRelationship relationship. */
export function maxPatience(relationship = 0): number {
  const K = GUILD.companion;
  return K.patience + Math.floor(Math.max(0, relationship) / Math.max(1, K.patiencePerRelationship));
}

/** Patience an offer costs. */
export const patienceCost = (r: NegotiationResult) => (r.verdict === 'counter' ? 1 : r.verdict === 'accept' ? 0 : 2);

export function companionContract(terms: CompanionTerms, day: number, greed: number): CompanionContract {
  return {
    type: 'companion', ...terms, startDay: day, endDay: day + terms.termWeeks * 7, greed,
  };
}

/** The day a contract runs out (Party Members: never). */
const contractEnd = (k: CompanionContract) => (k.permanent ? Infinity : k.endDay);
/** Days left on a companion contract (negative = in the grace period; Infinity for a Party Member). */
export const daysLeft = (c: CompanionContract, day: number) => contractEnd(c) - day;
export const isExpired = (c: Character, day: number) => isCompanion(c) && contractEnd(c.contract) <= day;

/**
 * Base pay a companion earns for the days from `from` to `to` (each day after `from`, up to `to`), prorated by the day:
 * only days under contract count (after startDay, up to endDay).
 */
export function wagesBetween(c: Character & { contract: CompanionContract }, from: number, to: number): number {
  const worked = Math.max(0, Math.min(to, contractEnd(c.contract)) - Math.max(from, c.contract.startDay));
  return Math.round((c.contract.basePay * worked) / 7);
}

/** The last payday on or before `day` (paydays are every 7th day). */
export const lastPayday = (day: number) => day - (day % 7);

/**
 * Base pay a companion has earned since the last payday, prorated by the day: what they're owed if they leave (or
 * renew) before the next one, including wages carried over from earlier terms (carriedWages). Days after their term ended don't count.
 */
export const proratedWages = (c: Character & { contract: CompanionContract }, day: number) => wagesBetween(c, lastPayday(day), day) + (c.contract.carriedWages ?? 0);

/** What a companion is due on the payday `day`: the week ending on it, prorated, plus wages carried over from earlier terms. */
export const paydayWages = (c: Character & { contract: CompanionContract }, day: number) => wagesBetween(c, day - 7, day) + (c.contract.carriedWages ?? 0);

/** Everything releasing a companion costs: the wages they've earned since payday, plus the buyout (releaseCost). */
export const releaseTotal = (c: Character & { contract: CompanionContract }, day: number, rank: Rank) => proratedWages(c, day) + releaseCost(c, day, rank);

/**
 * The buyout for releasing a companion before their term ends: the smaller of releaseMinWeeks weeks of their compensation
 * and releaseShareOfRemaining of the compensation for the days left. Compensation is their total weekly worth: base
 * pay + expected loot cut at the party's rank (see offerValue). Free once the term has ended.
 */
export function releaseCost(c: Character & { contract: CompanionContract }, day: number, rank: Rank): number {
  const left = daysLeft(c.contract, day);
  if (left <= 0 || c.contract.permanent) return 0;
  const weekly = offerValue(c.contract, rank);
  const weeks = Math.min(C.releaseMinWeeks, (C.releaseShareOfRemaining * left) / 7);
  return round5(weekly * weeks);
}

// ---- Party Members -------------------------------------------------------------------------------

const PM = GUILD.partyMember;

/**
 * The renown the guild expects of an adventurer at a level: a smooth curve through the rank thresholds (ranks.renown
 * at the level each adventurer rank starts), growing by the same factor each level between two of them, and at the
 * first (last) gap's rate below C (above S).
 */
export function renownForLevel(level: number): number {
  const pts = (['C', 'B', 'A', 'S'] as const).map((r) => [GUILD.adventurerRanks[r], GUILD.ranks.renown[r]] as const);
  const at = (i: number, L: number) => {
    const [[a, va], [b, vb]] = [pts[i], pts[i + 1]];
    return va * (vb / va) ** ((L - a) / (b - a));
  };
  if (level <= pts[0][0]) return at(0, level);
  for (let i = 0; i < pts.length - 1; i++) if (level <= pts[i + 1][0]) return at(i, level);
  return at(pts.length - 2, level);
}

/**
 * The relationship an adventurer needs to agree to become a Party Member: relationshipBase, less perDoubling for
 * every doubling of the party's renown over the renown expected at their level (more when it's under), plus
 * greedWeight x (greed - 1). No limits: above 100, they won't yet.
 */
export function partyMemberRequirement(level: number, greed: number, renown: number): number {
  return PM.relationshipBase - PM.perDoubling * Math.log2(Math.max(1, renown) / renownForLevel(level)) + PM.greedWeight * (greed - 1);
}

/** Would this adventurer agree to become a Party Member now? */
export const willJoinForGood = (level: number, greed: number, relationship: number, renown: number) => {
  const need = partyMemberRequirement(level, greed, renown);
  return need <= 100 && relationship >= need;
};

/** A Party Member's pay and cut: what the least demanding adventurer at their level would take (minGreed, relationship 100, shortest term, no premium). */
export function partyMemberTerms(level: number, talent = 1): { basePay: number; lootPct: number } {
  const want = companionExpectations(level, PM.minGreed, C.terms[0], 100, talent, 0);
  return { basePay: Math.round(want.pay), lootPct: Math.round(want.cutPct) };
}

/** A new Party Member's contract. */
export function partyMemberContract(c: Pick<Character, 'level' | 'talents'>, day: number, greed: number): CompanionContract {
  return {
    type: 'companion', ...partyMemberTerms(c.level, talentPriceFactor(c)), termWeeks: C.terms[0], startDay: day, endDay: day,
    greed, permanent: true,
  };
}

// ---- slaves ---------------------------------------------------------------------------------------

/** A slave's normal market value: what the market asks for them at price index 1. */
export function slaveValue(c: Pick<Character, 'level' | 'talents'>): number {
  const s = GUILD.slave;
  return s.priceBase + s.pricePerLevel * c.level * talentPriceFactor(c);
}

/**
 * A slave's price at an Obedience, at price index 1: its value, less priceObedienceShare of it in proportion to the
 * missing Obedience (0.5% per point: Obedience 0 is half price).
 */
export function slavePrice(c: Pick<Character, 'level' | 'talents'>, obedience: number): number {
  const missing = (100 - Math.max(0, Math.min(100, obedience))) / 100;
  return slaveValue(c) * (1 - GUILD.slave.priceObedienceShare * missing);
}

/**
 * Registering a prisoner as the party's slave costs its price at Obedience 0 (what it starts at) minus its bounty: at
 * a normal market, enslaving it (and selling it at once) and turning it in come to the same.
 */
export const registrationFee = (p: { character: Pick<Character, 'level' | 'talents'>; price: number }) => Math.max(0, round5(slavePrice(p.character, 0) - p.price));

/** Weekly property tax on a slave the party owns (paid on payday with the wages). */
export const slaveTax = (c: Pick<Character, 'level' | 'talents'>) => Math.max(1, Math.round(slaveValue(c) * GUILD.slave.weeklyTaxShare));

/** A new slave's contract: bought slaves keep the Obedience they were offered with; registered prisoners start at 0. */
export function slaveContract(origin: SlaveContract['origin'], price: number, obedience = 0): SlaveContract {
  return { type: 'slave', price, origin, obedience };
}

/** A new slave's relationship: what they already have with the party (a slave sold back to the market keeps it), or slave.startingRelationship. */
export const slaveRelationship = (c: Pick<Character, 'relationship'>) => c.relationship ?? GUILD.slave.startingRelationship;

/** A market slave's Obedience: the average of obedienceMarketRolls rolls of 0-100, a bell curve around 50 (whole points). */
export function marketObedience(rng: () => number): number {
  const n = GUILD.slave.obedienceMarketRolls;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += rng();
  return Math.round((sum / n) * 100);
}

/**
 * Obedience after a day: it moves obedienceDriftShare of the way toward the relationship, at least obedienceDriftMin
 * (but never past it), in quarter points.
 */
export function driftObedience(obedience: number, relationship: number): number {
  const S = GUILD.slave;
  const gap = relationship - obedience;
  if (gap === 0) return obedience;
  const step = Math.sign(gap) * Math.max(S.obedienceDriftMin, Math.abs(gap) * S.obedienceDriftShare);
  // Within a step: settle at the relationship exactly. Otherwise move in quarter points.
  if (Math.abs(step) >= Math.abs(gap)) return Math.max(0, Math.min(100, relationship));
  return Math.max(0, Math.min(100, Math.round((obedience + step) * 4) / 4));
}

// ---- the roster -------------------------------------------------------------------------------------

/** Members who can fight on the next quest (lapsed companions sit out; the injured fight at a penalty). */
export function canFight(state: GameState, c: Character): boolean {
  return !isExpired(c, state.day);
}

export function rosterFull(state: GameState): boolean {
  return state.party.length >= GUILD.maxRoster;
}

/** Turn a free adventurer into a party member. */
export function joinParty(state: GameState, a: FreeAdventurer, contract: Contract): Character {
  state.guild.pool = state.guild.pool.filter((p) => p !== a);
  const c: Character = { ...a.character, contract };
  // Signing on: at least companion.startingRelationship (more if they already have more).
  if (contract.type === 'companion') setRelationship(c, Math.max(relationshipOf(c), GUILD.companion.startingRelationship));
  state.party.push(c);
  return c;
}

/**
 * A member leaves (released, fired, contract over, mercenary job done) and goes back to the guild hall with their
 * relationship and wealth. Gear handed out from the stash stays with the party; they take their own.
 */
export function leaveParty(state: GameState, c: Character, greed = 1): void {
  const back = returnGear(state, c);
  if (back.length) {
    state.log.push({ day: state.day, text: `${c.name} handed back the party's ${back.map(itemName).join(' and ')} (in the stash).` });
    state.log = state.log.slice(-60);
  }
  state.party = state.party.filter((m) => m.id !== c.id);
  state.lineup = state.lineup.filter((id) => id !== c.id);
  delete state.schedule[c.id];
  delete state.food[c.id];
  delete state.lodging[c.id];
  const { contract: _contract, ...character } = c;
  state.guild.pool.push({ character, greed, patience: GUILD.companion.patience, refusedUntil: state.day + 3 });
}
