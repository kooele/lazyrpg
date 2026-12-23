// The rival parties' own life between quests (their quests and ranks are in guild.ts): who goes out, what a battle does
// to them, how each member spends the day, the party's gold, and who they take on. By the same rules and prices as the
// player's party, with nobody there to see it: none of their hidden traits are revealed. Pure logic (no Phaser).
import { MAX_PARTY_SIZE, QUALITIES, WEAPON_TYPES } from '../data/content';
import { GUILD, foodOfQuality, foodQuality, isResidence, type CityLodging, type FoodTier, type Living } from '../data/guild';
import type { FreeAdventurer, GameState, RivalMember, RivalParty } from '../data/types';
import type { Rng } from './character';
import { changeHealth, changeMorale, combatPenalty, foodMorale, healthLoss, healthOf, injuryRatio, lodgingMorale, moraleOf, ownActivity, questMoraleLoss, spendDay } from './condition';
import { contractExpectations, hallOf, isSlave, obedienceAfterDay, quitter, relationshipOf, renownPremium, slaveContract, slaveRelationship, slaveTax, talentPriceFactor } from './contracts';
import { gear } from './gear';
import { askingPrice, offerObedience, toOffer } from './slaveMarket';
import { traitMult } from './traits';
import { decidesToBuy, earn, minorQuestsGold, nextUpgrade, upgradeOwn, wealthOf } from './wealth';

const SIM = GUILD.simulation;
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

const slavesOf = (p: RivalParty) => p.members.filter((m) => isSlave(m.character));
const freeMembersOf = (p: RivalParty) => p.members.filter((m) => !isSlave(m.character));

// ---- the leader ----------------------------------------------------------------------------------------

/** Who leads a rival party: the member it has as its leader, or, with none, who would be: the highest-level free one. */
export function leaderOf(p: RivalParty): RivalMember | undefined {
  return p.members.find((m) => m.character.id === p.leader)
    ?? freeMembersOf(p).reduce<RivalMember | undefined>((best, m) => (best && best.character.level >= m.character.level ? best : m), undefined);
}

/**
 * Give a party without a leader one (leaderOf): a new party, or one whose leader died, which makes the news. Like the
 * player, a leader runs the party's gold as their own: they draw no wages or cut, their savings join it, and they never
 * leave.
 */
export function seatLeader(p: RivalParty, news?: (text: string) => void): void {
  const lead = leaderOf(p);
  if (!lead) return;
  const { character: c } = lead;
  p.gold = (p.gold ?? 0) + wealthOf(c);
  delete c.wealth;
  if (c.id === p.leader) return;
  if (p.leader !== undefined) news?.(`${c.name} now leads ${p.name}.`);
  p.leader = c.id;
}

/**
 * A rival party's relationship with the player's (0-100): the average of its leader's and of the whole party's, the
 * leader included (so the leader is 75% of it in a party of two, 60% in one of five). Nothing goes by it yet.
 */
export function partyRelationship(p: RivalParty): number {
  const lead = leaderOf(p);
  if (!lead) return 0;
  return (relationshipOf(lead.character) + sum(p.members, (m) => relationshipOf(m.character)) / p.members.length) / 2;
}

// ---- battles -------------------------------------------------------------------------------------------

/** Who a rival party sends out: up to `size` of its members, those who'd fight best as they are now. */
export function rivalLineup(p: RivalParty, size = MAX_PARTY_SIZE): RivalMember[] {
  const worth = (m: RivalMember) => m.character.level * (1 - combatPenalty(m.character));
  return [...p.members].sort((a, b) => worth(b) - worth(a)).slice(0, size);
}

/** The average battle penalty of a rival party's lineup (0-1). */
export function averagePenalty(p: RivalParty): number {
  const lineup = rivalLineup(p);
  return sum(lineup, (m) => combatPenalty(m.character)) / Math.max(1, lineup.length);
}

/** Is the party in shape to set out? Its lineup's penalties average at most simulation.fitPenalty; otherwise it rests. */
export const fitToQuest = (p: RivalParty) => p.members.length > 0 && averagePenalty(p) <= SIM.fitPenalty;

/** How a battle went for one member of a rival party. */
export interface Toll {
  /** The lowest their HP was taken (0-1 of max), and whether they fell. */
  lowestHp: number;
  fell?: boolean;
  rounds: number;
  /** How far the battle fell short: 0 for a win, 1 for a loss with nothing done. */
  shortfall: number;
  /** Share of a quest's injuries it leaves (a showmatch: showmatch.injuryShare). */
  injuryShare?: number;
}

/**
 * What a battle costs a rival party's member who comes back from it: Health for how low they were taken, Morale for
 * the rounds, a failure and the injuries, and a slave's Obedience for fighting. Whether they come back at all is rolled
 * apart (simulation.lossChance...), so this never takes their last Health.
 */
export function takeToll({ character: c }: RivalMember, t: Toll): void {
  const loss = Math.min(healthOf(c) - 1, Math.round(healthLoss(t.lowestHp, t.fell, injuryRatio(c)) * (t.injuryShare ?? 1)));
  if (loss > 0) changeHealth(c, -loss, false);
  changeMorale(c, -questMoraleLoss(t.rounds, t.shortfall, traitMult(c, 'roundMorale')) - loss * GUILD.condition.moralePerHealthLost, false);
  if (isSlave(c)) c.contract.obedience = Math.max(0, c.contract.obedience - GUILD.slave.obediencePerFight);
}

/**
 * A simulated quest's toll: a win costs more the closer it was (up to simulation.winInjury x the chance of failing, as a
 * share of max HP), a failure between simulation.failInjury[0] and [1] of it.
 */
export function rollToll(chance: number, won: boolean, shortfall: number, rounds: number, rng: Rng): Toll {
  const [lo, hi] = SIM.failInjury;
  const hit = won ? (1 - chance) * SIM.winInjury * rng() : lo + (hi - lo) * rng();
  return { lowestHp: Math.max(0, 1 - hit), rounds, shortfall };
}

/** Everyone left in the party mourns those who died. */
export function mourn(p: RivalParty, dead: number): void {
  if (dead > 0) for (const m of p.members) changeMorale(m.character, -GUILD.condition.moraleMemberDied * dead, false);
}

// ---- gold ----------------------------------------------------------------------------------------------

/** What a rival member is paid: what they'd ask of a party (their expectations on the shortest term), every payday, and their cut of each win. */
export const rivalTerms = (m: RivalMember) => contractExpectations(m.character.level, m.greed, GUILD.contract.terms[0], 0, talentPriceFactor(m.character), 0);

/** What a member costs their party each payday: wages, or the tax on a slave. */
const paydayCost = (m: RivalMember) => (isSlave(m.character) ? slaveTax(m.character) : rivalTerms(m).pay);

/** Those the party owes something each payday: everyone but its leader. */
const payroll = (p: RivalParty) => p.members.filter((m) => m !== leaderOf(p));

/** What someone eats and where they sleep. */
type Keep = { food: FoodTier; lodging: CityLodging };
const keepCost = (k: Keep) => GUILD.food[k.food].pricePerPerson
  + (k.lodging === 'outside' ? 0 : k.lodging === 'stables' ? GUILD.lodging.stablesPerPerson : isResidence(k.lodging) ? 0 : GUILD.inns[k.lodging].pricePerPerson);

/** Unpaid for: no food, and a night outside. */
const NOTHING: Keep = { food: 'none', lodging: 'outside' };
/** What members expect: slaves poor food and the stables, everyone else common food and an inn. */
const SLAVES_KEEP: Keep = { food: foodOfQuality(GUILD.lodging.slaveExpectedQuality), lodging: 'stables' };
const USUAL_KEEP: Keep = { food: foodOfQuality(GUILD.lodging.expectedQuality), lodging: 'standard' };

/** A day's food and lodging for the whole party, its free members living at `k` (slaves get theirs, if anyone does). */
const partyKeep = (p: RivalParty, k: Keep) =>
  sum(p.members, (m) => keepCost(k !== NOTHING && isSlave(m.character) ? SLAVES_KEEP : k));

/**
 * How well a party lives with `gold` in hand: the best of simulation.living it has that many days' cost of, on top of
 * its reserve for anything better than its members expect. Not even a day of the worst: nothing.
 */
export function livingOf(p: RivalParty, gold = p.gold ?? 0): Keep {
  const spare = (l: Living) => (foodQuality(l.food) > GUILD.lodging.expectedQuality ? reserve(p) : 0);
  return [...SIM.living].reverse().find((l) => gold >= l.days * partyKeep(p, l) + spare(l)) ?? NOTHING;
}

/**
 * Give a party its purse (simulation.startingWeeks of what it costs to run, at random) and settle whether it keeps
 * slaves (simulation.slaverShare do). For new parties, and those of a 0.4 save from before rivals had either.
 */
export function endow(p: RivalParty, rng: Rng): void {
  const [lo, hi] = SIM.startingWeeks;
  p.gold = Math.round((sum(payroll(p), paydayCost) + 7 * partyKeep(p, USUAL_KEEP)) * (lo + (hi - lo) * rng()));
  if (rng() < SIM.slaverShare) p.slavers = true;
}

/** A won quest's gold: each member who went takes their cut of the reward (the leader and slaves none); the rest and the loot (simulation.lootShare) are the party's. */
export function shareReward(p: RivalParty, went: RivalMember[], reward: number): void {
  let left = reward * (1 + SIM.lootShare);
  const lead = leaderOf(p);
  for (const m of went) {
    if (m === lead || isSlave(m.character)) continue;
    const cut = (reward * rivalTerms(m).cutPct) / 100;
    earn(m.character, cut);
    left -= cut;
  }
  p.gold = Math.max(0, Math.round((p.gold ?? 0) + left));
}

/**
 * Payday: wages and slave tax, the highest levels first. A slave whose tax can't be paid is seized for the market; of
 * those who go unpaid, the lowest levels past a full lineup leave for the hall, and the rest stay on.
 */
function payday(state: GameState, p: RivalParty): void {
  const unpaid: RivalMember[] = [];
  for (const m of payroll(p).sort((a, b) => b.character.level - a.character.level)) {
    const due = Math.round(paydayCost(m));
    if ((p.gold ?? 0) >= due) {
      p.gold = (p.gold ?? 0) - due;
      if (!isSlave(m.character)) earn(m.character, due);
    } else if (isSlave(m.character)) leaveRival(state, p, m);
    else unpaid.unshift(m);
  }
  for (const m of unpaid) if (p.members.length > MAX_PARTY_SIZE) leaveRival(state, p, m);
}

/** A member may buy the next upgrade of their gear with their own money (upgradeChance); the leader's and slaves' come out of what the party can spare. */
function shopping(p: RivalParty, m: RivalMember, rng: Rng): void {
  const c = m.character;
  const u = nextUpgrade(c);
  if (!u) return;
  const shared = isSlave(c) || m === leaderOf(p);
  const purse = shared ? (p.gold ?? 0) - reserve(p) : wealthOf(c);
  if (!decidesToBuy(u, { wealth: purse }, rng)) return;
  if (shared) p.gold = (p.gold ?? 0) - u.price;
  else c.wealth = purse - u.price;
  upgradeOwn(c, u.kind, u.type, u.quality);
}

// ---- days ----------------------------------------------------------------------------------------------

/**
 * A rival party's day: everyone recovers overnight, and those who didn't go on a quest (`went`) rest or do Minor Quests
 * as an adventurer on Auto would (ownActivity), for the party's gold. The party pays for food and lodging as well as
 * it can afford (livingOf), which moves Morale, and on payday wages and slave tax. Slaves' Obedience moves as the player's do. Members at 0 Morale walk out, all but the leader.
 */
export function rivalDay(state: GameState, p: RivalParty, went: ReadonlySet<string>, rng: Rng, news: (text: string) => void): void {
  let gold = p.gold ?? 0;
  for (const m of p.members) {
    const c = m.character;
    const act = went.has(c.id) ? null : ownActivity(c);
    spendDay(c, act, false);
    if (act === 'oddJobs') gold += minorQuestsGold(c);
    if (isSlave(c)) c.contract.obedience = obedienceAfterDay(c.contract.obedience, slaveRelationship({}, m.greed), act === 'oddJobs');
  }
  // Food and lodging, as well as the party can afford, and what everyone makes of it.
  const living = livingOf(p, gold);
  p.gold = gold - partyKeep(p, living);
  for (const { character: c } of p.members) {
    const { food, lodging } = living !== NOTHING && isSlave(c) ? SLAVES_KEEP : living;
    changeMorale(c, foodMorale(c, food) + lodgingMorale(c, lodging), false);
  }
  if (state.day % 7 === 0) payday(state, p);
  for (const m of p.members) shopping(p, m, rng);
  const lead = leaderOf(p);
  for (const m of p.members.filter((x) => x !== lead && moraleOf(x.character) <= 0)) {
    // A slave who walks out is free, as when one leaves the player's party.
    delete m.character.contract;
    leaveRival(state, p, m);
    p.renown = Math.max(0, p.renown - GUILD.ranks.quitRenownPerLevel * m.character.level);
    news(`${m.character.name} has had enough of ${p.name} and left.`);
  }
}

// ---- joining and leaving -------------------------------------------------------------------------------

/** A guild hall adventurer joining a rival party: the same adventurer, with their personality. */
export const rivalOf = (a: FreeAdventurer): RivalMember => ({ character: a.character, greed: a.greed });

/** A member leaves a rival party: an adventurer who quits goes back to the guild hall (quitter); a slave to the slave market, without their gear. */
export function leaveRival(state: GameState, p: RivalParty, m: RivalMember): void {
  p.members = p.members.filter((x) => x !== m);
  if (isSlave(m.character)) state.market.slaves.push(toOffer({ ...m.character, weapon: null, armor: null }));
  else state.guild.pool.push(quitter({ character: m.character, greed: m.greed, patience: GUILD.contract.patience, refusedUntil: 0 }));
}

/**
 * A party with no free member left to lead it is over, and its slaves go to the market. (A leader on their own keeps
 * the party going, like the player.) Returns whether it's over.
 */
export function breakUp(state: GameState, p: RivalParty, news: (text: string) => void): boolean {
  if (freeMembersOf(p).length) return false;
  state.guild.rivals = state.guild.rivals.filter((x) => x !== p);
  for (const m of [...p.members]) leaveRival(state, p, m);
  news(`That was the end of ${p.name}.`);
  return true;
}

/** How many members past a full lineup a party's renown draws: one for each rank from C up that it has the renown of, at most simulation.maxExtras. */
export const extrasDrawn = (renown: number) =>
  Math.min(SIM.maxExtras, (['C', 'B', 'A', 'S'] as const).filter((r) => renown >= GUILD.ranks.renown[r]).length);

/** Gold a party keeps back before it spends on more than it needs: simulation.reserveWeeks paydays, `more` a week included. */
const reserve = (p: RivalParty, more = 0) => SIM.reserveWeeks * (sum(payroll(p), paydayCost) + more);

/**
 * Can a party take on someone who costs `upfront` now and `weekly` each payday? With a place free in its lineup, if it
 * has the gold for the price and the first payday's tax. Past that, its renown must draw them (extrasDrawn), and it needs
 * its reserve on top of the price.
 */
function canTakeOn(p: RivalParty, weekly: number, upfront: number): boolean {
  const extra = p.members.length - MAX_PARTY_SIZE;
  if (extra < 0) return !upfront || (p.gold ?? 0) >= upfront + weekly;
  return extra < extrasDrawn(p.renown) && (p.gold ?? 0) >= upfront + reserve(p, weekly);
}

/** A party's level, for who suits it: the middle of its lineup's, so one weak recruit doesn't lower its sights. */
function partyLevel(p: RivalParty): number {
  const levels = rivalLineup(p).map((m) => m.character.level).sort((a, b) => b - a);
  return levels[Math.floor((levels.length - 1) / 2)] ?? 1;
}

/**
 * A party with room looks for someone to take on: each day with a chance of simulation.hireChance while its lineup isn't
 * full, extraHireChance past that. First someone from the guild hall within simulation.recruitLevelGap levels of its own
 * (partyLevel); with nobody like that, one that keeps slaves looks at the slave market (never more slaves than free
 * members); and to fill its lineup, it settles for the best adventurer below its level.
 */
export function rivalHiring(state: GameState, p: RivalParty, rng: Rng, news: (text: string) => void): void {
  const full = p.members.length >= MAX_PARTY_SIZE;
  if (full && p.members.length - MAX_PARTY_SIZE >= extrasDrawn(p.renown)) return;
  if (rng() >= (full ? SIM.extraHireChance : SIM.hireChance)) return;
  const level = partyLevel(p);
  const gap = (a: FreeAdventurer) => Math.abs(a.character.level - level);
  /**
   * Sign the one nearest the party's level among those in the hall who `suit` it, would join a party of its renown, and it
   * can afford. Nobody at low Morale (condition.lowMorale): they'd soon walk out.
   */
  const sign = (suit: (a: FreeAdventurer) => boolean): boolean => {
    const a = hallOf(state)
      .filter((x) => suit(x) && moraleOf(x.character) >= GUILD.condition.lowMorale && renownPremium(x.character.level, p.renown) !== null && canTakeOn(p, paydayCost(rivalOf(x)), 0))
      .sort((x, y) => gap(x) - gap(y))[0];
    if (!a) return false;
    state.guild.pool.splice(state.guild.pool.indexOf(a), 1);
    p.members.push(rivalOf(a));
    news(`${a.character.name} joined ${p.name}.`);
    return true;
  };
  if (sign((a) => gap(a) <= SIM.recruitLevelGap)) return;
  if (p.slavers && slavesOf(p).length < freeMembersOf(p).length && buySlave(state, p, level, rng, news)) return;
  if (!full) sign((a) => a.character.level < level);
}

/** Buy the highest-level slave on the market who suits the party and that it can afford, with Crude gear. Returns whether it did. */
function buySlave(state: GameState, p: RivalParty, level: number, rng: Rng, news: (text: string) => void): boolean {
  const m = state.market;
  // Like the market's other buyers, rivals leave it its smallest stock.
  if (m.slaves.length <= GUILD.market.stock[0]) return false;
  const kit = 2 * QUALITIES.crude.value;
  const o = m.slaves
    .filter((x) => x.character.level >= level - 2 * SIM.recruitLevelGap && canTakeOn(p, slaveTax(x.character), askingPrice(state, x) + kit))
    .sort((x, y) => y.character.level - x.character.level || offerObedience(y) - offerObedience(x))[0];
  if (!o) return false;
  const price = askingPrice(state, o);
  p.gold = (p.gold ?? 0) - price - kit;
  m.slaves = m.slaves.filter((x) => x !== o);
  const weapon = WEAPON_TYPES[Math.floor(rng() * WEAPON_TYPES.length)];
  p.members.push({
    character: { ...o.character, weapon: gear(weapon), armor: gear('leather'), contract: slaveContract('market', price, offerObedience(o), o.greed) },
    greed: o.greed ?? 1,
  });
  news(`${p.name} bought a slave, ${o.character.name} (level ${o.character.level}).`);
  return true;
}
