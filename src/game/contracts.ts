// Contracts: contract negotiations, slaves. Pure logic (no Phaser).
import { GUILD } from '../data/guild';
import type { Character, ContractTerms, Contract, FreeAdventurer, GameState, Rank } from '../data/types';
import { MAX_MORALE, moraleOf } from './condition';
import { GREED_RANGE } from './people';
import { talentScore } from './talent';
import { revealTrait, traitPriceFactor, traitsWith } from './traits';
import { TRAITS } from '../data/traits';

const C = GUILD.contract;
const round5 = (v: number) => Math.max(0, Math.round(v / 5) * 5);

export type MemberContract = Extract<Contract, { type: 'contract' }>;
export const isContractMember = (c: Character): c is Character & { contract: MemberContract } => c.contract?.type === 'contract';
export type SlaveContract = Extract<Contract, { type: 'slave' }>;
export const isSlave = (c: Character): c is Character & { contract: SlaveContract } => c.contract?.type === 'slave';

/** Party Members: permanent contract members (see partyMember in guild.json). */
export const isPartyMember = (c: Character): c is Character & { contract: MemberContract } => isContractMember(c) && !!c.contract.permanent;

/** Members whose relationship moves with how the party treats them: contract members and slaves. */
export const isBonded = (c: Character) => isContractMember(c) || isSlave(c);

/** An adventurer's relationship with the player's party (0-100; 0 if they have none). */
export const relationshipOf = (c: Pick<Character, 'relationship'>) => c.relationship ?? 0;

/** Set an adventurer's relationship (kept within 0-100). */
export function setRelationship(c: Character, value: number): void {
  c.relationship = Math.max(0, Math.min(100, value));
}

/** Change a contract member's or slave's relationship (0-100). No-op for everyone else. */
export function changeRelationship(c: Character, delta: number): void {
  if (isBonded(c)) shiftRelationship(c, delta);
}

/**
 * Move an adventurer's relationship by `delta` (kept within 0-100), after traits: Friendly doubles gains, Stubborn
 * halves gains and losses, Loner and Materialistic halve gains. A `gift` of gear: Materialistic doubles it instead. A
 * trait that made a difference is revealed. Returns the change.
 */
export function shiftRelationship(c: Character, delta: number, gift = false): number {
  const was = relationshipOf(c);
  const giftIds = gift && delta > 0 ? traitsWith(c, 'giftRelationship') : [];
  const key = giftIds.length ? 'giftRelationship' : delta > 0 ? 'relationshipGain' : 'relationshipLoss';
  const ids = giftIds.length ? giftIds : delta ? traitsWith(c, key) : [];
  const d = ids.reduce((x, t) => x * (TRAITS[t][key] ?? 1), delta);
  setRelationship(c, was + d);
  const plain = Math.max(0, Math.min(100, was + delta));
  if (relationshipOf(c) !== plain) for (const t of ids) revealTrait(c, t);
  return relationshipOf(c) - was;
}

/** Members whose food and lodging the party pays: everyone in the party (contract members always have it included). */
export const isHoused = (c: Character) => !!c.contract;

// ---- talent ----------------------------------------------------------------------------------------

/**
 * Talent's and traits' price modifier: the adventurer's average stat growth rate (talentScore), so price follows how
 * much more (or less) they grow per level (all C = x1, all S = x1.6, all F = x0.6), times what their known traits are
 * worth (traitPriceFactor: x1.1 for each good one, x0.9 for each bad one; hidden traits don't count). It scales the
 * per-level part of wages and slave prices.
 */
export function talentPriceFactor(c: Pick<Character, 'talents' | 'traits' | 'hiddenTraits'>): number {
  return talentScore(c) * traitPriceFactor(c);
}

// ---- contracts (contract members) -------------------------------------------------------------------

/** How much a loot cut is worth per week to a candidate, given the party's rank. */
export const lootValue = (lootPct: number, rank: Rank) => (lootPct / 100) * C.expectedWeeklyLoot[rank];

/** What the terms are worth to a contract member, in gold per week: base pay plus the loot cut valued at the party's `rank`. */
export function offerValue(t: Pick<ContractTerms, 'basePay' | 'lootPct'>, rank: Rank): number {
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
export function contractDemand(level: number, greed: number, termWeeks: number, relationship = 0, talent = 1, premium = 0, need = 1): number {
  return C.worthPerLevel * level * talent * demandFactor(greed, termWeeks, relationship, premium, need);
}

/** What a candidate expects: base pay (gold a week) and a loot cut (% of each reward). Both must be met. */
export interface Expectations {
  pay: number;
  cutPct: number;
}

/**
 * A candidate's expectations: wageShare of their worth (contractDemand) as base pay, and cutPct of every reward as a
 * loot cut, the same at any level (rewards already grow with level), scaled by greed, term, relationship and premium.
 */
export function contractExpectations(level: number, greed: number, termWeeks: number, relationship = 0, talent = 1, premium = 0, need = 1): Expectations {
  return {
    pay: contractDemand(level, greed, termWeeks, relationship, talent, premium, need) * C.wageShare,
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
export function openingTerms(level: number, greed: number, relationship = 0, talent = 1, premium = 0, need = 1): ContractTerms {
  const termWeeks = C.terms[0];
  const want = contractExpectations(level, greed, termWeeks, relationship, talent, premium, need);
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
 * The candidate's answer to an offer. They expect both a base pay and a loot cut (contractExpectations): more of one
 * doesn't make up for less of the other. They say which terms fall short and counter with their own numbers for
 * those (usually above what they'd settle for: counterMarkup). Close offers (both parts at least 80% of what they
 * expect) cost 1 patience, low ones offend (2). Out of patience, they walk away for a week.
 */
export function evaluateOffer(
  who: { name: string; level: number; greed: number; relationship?: number; patience: number; talent?: number; premium?: number; need?: number },
  terms: ContractTerms,
  rng: () => number = Math.random,
): NegotiationResult {
  const want = contractExpectations(who.level, who.greed, terms.termWeeks, who.relationship ?? 0, who.talent ?? 1, who.premium ?? 0, who.need ?? 1);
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
  const K = GUILD.contract;
  return K.patience + Math.floor(Math.max(0, relationship) / Math.max(1, K.patiencePerRelationship));
}

/** Patience an offer costs. */
export const patienceCost = (r: NegotiationResult) => (r.verdict === 'counter' ? 1 : r.verdict === 'accept' ? 0 : 2);

export function memberContract(terms: ContractTerms, day: number, greed: number): MemberContract {
  return {
    type: 'contract', ...terms, startDay: day, endDay: day + terms.termWeeks * 7, greed,
  };
}

/** The day a contract runs out (Party Members: never). */
const contractEnd = (k: MemberContract) => (k.permanent ? Infinity : k.endDay);
/** Days left on a member's contract (negative = in the grace period; Infinity for a Party Member). */
export const daysLeft = (c: MemberContract, day: number) => contractEnd(c) - day;
export const isExpired = (c: Character, day: number) => isContractMember(c) && contractEnd(c.contract) <= day;

/**
 * Base pay a contract member earns for the days from `from` to `to` (each day after `from`, up to `to`), prorated by the day:
 * only days under contract count (after startDay, up to endDay).
 */
export function wagesBetween(c: Character & { contract: MemberContract }, from: number, to: number): number {
  const worked = Math.max(0, Math.min(to, contractEnd(c.contract)) - Math.max(from, c.contract.startDay));
  return Math.round((c.contract.basePay * worked) / 7);
}

/** The last payday on or before `day` (paydays are every 7th day). */
export const lastPayday = (day: number) => day - (day % 7);

/**
 * Base pay a contract member has earned since the last payday, prorated by the day: what they're owed if they leave (or
 * renew) before the next one, including wages carried over from earlier terms (carriedWages). Days after their term ended don't count.
 */
export const proratedWages = (c: Character & { contract: MemberContract }, day: number) => wagesBetween(c, lastPayday(day), day) + (c.contract.carriedWages ?? 0);

/** What a contract member is due on the payday `day`: the week ending on it, prorated, plus wages carried over from earlier terms. */
export const paydayWages = (c: Character & { contract: MemberContract }, day: number) => wagesBetween(c, day - 7, day) + (c.contract.carriedWages ?? 0);

/** Everything releasing a contract member costs: the wages they've earned since payday, plus the buyout (releaseCost). */
export const releaseTotal = (c: Character & { contract: MemberContract }, day: number, rank: Rank) => proratedWages(c, day) + releaseCost(c, day, rank);

/**
 * The buyout for releasing a contract member before their term ends: the smaller of releaseMinWeeks weeks of their compensation
 * and releaseShareOfRemaining of the compensation for the days left. Compensation is their total weekly worth: base
 * pay + expected loot cut at the party's rank (see offerValue). Free once the term has ended.
 */
export function releaseCost(c: Character & { contract: MemberContract }, day: number, rank: Rank): number {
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
  const want = contractExpectations(level, PM.minGreed, C.terms[0], 100, talent, 0);
  return { basePay: Math.round(want.pay), lootPct: Math.round(want.cutPct) };
}

/** A new Party Member's contract. */
export function partyMemberContract(c: Pick<Character, 'level' | 'talents'>, day: number, greed: number): MemberContract {
  return {
    type: 'contract', ...partyMemberTerms(c.level, talentPriceFactor(c)), termWeeks: C.terms[0], startDay: day, endDay: day,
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
export function slaveContract(origin: SlaveContract['origin'], price: number, obedience = 0, greed = 1): SlaveContract {
  return { type: 'slave', price, origin, obedience, greed };
}

/**
 * A new slave's relationship: what they already have with the party (a slave sold back to the market keeps it), or by
 * their personality: from slave.startingRelationship[0] for the greediest to [1] for the most modest (whole points).
 */
export function slaveRelationship(c: Pick<Character, 'relationship'>, greed = 1): number {
  if (c.relationship !== undefined) return c.relationship;
  const [lo, hi] = GUILD.slave.startingRelationship;
  const [modest, greediest] = GREED_RANGE;
  const share = Math.max(0, Math.min(1, (greediest - greed) / (greediest - modest)));
  return Math.round(lo + (hi - lo) * share);
}

/**
 * A market slave's level: 1 + a geometric roll, each level `decay` times as likely as the one below, `decay` set so
 * that marketAboveTenShare of them are above level 10 (decay^10 = that share); at most `max` (rolled again).
 */
export function marketSlaveLevel(rng: () => number, max = 25): number {
  const decay = Math.pow(GUILD.slave.marketAboveTenShare, 1 / 10);
  for (;;) {
    // P(level > L) = decay^L.
    const level = 1 + Math.floor(Math.log(1 - rng()) / Math.log(decay));
    if (level <= max) return level;
  }
}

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

/** Obedience after a day's end: a day's work (Minor Quests, the Marketplace) costs obediencePerWorkDay, then it drifts (driftObedience). */
export const obedienceAfterDay = (obedience: number, relationship: number, worked: boolean) =>
  driftObedience(Math.max(0, obedience - (worked ? GUILD.slave.obediencePerWorkDay : 0)), relationship);

// ---- the roster -------------------------------------------------------------------------------------

/** Members who can fight on the next quest (lapsed contract members sit out; the injured fight at a penalty). */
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
  // Signing on: at least contract.startingRelationship (more if they already have more).
  if (contract.type === 'contract') setRelationship(c, Math.max(relationshipOf(c), GUILD.contract.startingRelationship));
  state.party.push(c);
  return c;
}

/** The free adventurers in the guild hall, there to be seen and hired: all but those lying low (quitter). */
export const hallOf = (state: GameState): FreeAdventurer[] => state.guild.pool.filter((a) => !a.lyingLow);

/**
 * Someone who quit a party, the player's or a rival's. If it was their Morale that drove them out (0), being gone does
 * them good (condition.quitMorale). They lie low until it's at least condition.hallMorale (see backInHall).
 */
export function quitter(a: FreeAdventurer): FreeAdventurer {
  const c = a.character;
  if (moraleOf(c) <= 0) c.morale = Math.min(MAX_MORALE, moraleOf(c) + GUILD.condition.quitMorale);
  a.lyingLow = true;
  backInHall(a);
  return a;
}

/** Someone lying low shows up in the guild hall again once their Morale is good enough. */
export function backInHall(a: FreeAdventurer): void {
  if (a.lyingLow && moraleOf(a.character) >= GUILD.condition.hallMorale) delete a.lyingLow;
}

/**
 * A member leaves (released, fired, contract over; or `quits`, see quitter) and goes back to the guild hall with their
 * relationship, wealth and gear (what the party had made for them was a gift).
 */
export function leaveParty(state: GameState, c: Character, greed = 1, quits = false): void {
  state.party = state.party.filter((m) => m.id !== c.id);
  state.lineup = state.lineup.filter((id) => id !== c.id);
  delete state.schedule[c.id];
  delete state.food[c.id];
  delete state.lodging[c.id];
  const { contract: _contract, ...character } = c;
  const a: FreeAdventurer = { character, greed, patience: GUILD.contract.patience, refusedUntil: state.day + 3 };
  state.guild.pool.push(quits ? quitter(a) : a);
}
