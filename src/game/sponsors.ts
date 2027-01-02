// Sponsors (Patrons' Hall, a location in the city): wealthy people who pay the party on their own terms once its
// renown is high enough, on a contract renewed every few weeks. Each campaign rolls its own from guild.json sponsors.
// One at a time. Pure logic (no Phaser).
import { ENEMIES } from '../data/enemies';
import { GUILD, type SponsorEffect } from '../data/guild';
import type { Character, GameState, QuestType, Rank, Sponsor, Travel } from '../data/types';
import type { Rng } from './character';
import { incomeFor } from './campaign';
import { OBJECTIVES } from './objective';
import { randomName, shuffle } from './people';

/**
 * A new campaign's sponsors: one for each tier of guild.json sponsors, cheapest renown first, each with a random name,
 * terms drawn from the effects (no two alike while there are enough), a title to match, and its gold.
 */
export function rollSponsors(rng: Rng): Sponsor[] {
  const S = GUILD.sponsors;
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  const allows = (t: { minRenown: number }) => (e: SponsorEffect) => e.fromRenown <= t.minRenown && t.minRenown <= e.toRenown;
  const tiers = [...S.tiers].sort((a, b) => a.minRenown - b.minRenown);
  const pool = shuffle(S.effects, rng);
  const firstNames = new Set<string>();
  const surnames = new Set<string>();
  return tiers.map((t, i): Sponsor => {
    const k = pool.findIndex(allows(t));
    const e = k >= 0 ? pool.splice(k, 1)[0] : pick(S.effects.filter(allows(t)));
    const sex = rng() < 0.5 ? 'male' : 'female';
    const first = randomName(sex, rng, firstNames);
    firstNames.add(first);
    const free = S.surnames.filter((n) => !surnames.has(n));
    const surname = pick(free.length ? free : S.surnames);
    surnames.add(surname);
    const gold = Math.max(1, Math.round(e.gold * t.scale * (1 + (rng() * 2 - 1) * S.goldSpread)));
    return {
      id: `s${i + 1}`, name: [pick(S.honorifics[sex]), first, surname].filter(Boolean).join(' '), title: pick(e.titles),
      minRenown: t.minRenown, pays: e.pays, ...(e.types ? { types: [...e.types] } : {}), ...(e.ai ? { ai: e.ai } : {}), gold,
    };
  });
}

/** The campaign's sponsors, cheapest renown first. */
export const sponsorsOf = (state: GameState): Sponsor[] => [...state.sponsors].sort((a, b) => a.minRenown - b.minRenown);

export const sponsorDef = (state: GameState, id: string): Sponsor | null => state.sponsors.find((s) => s.id === id) ?? null;

/** The party's sponsor, if it has one. */
export const currentSponsor = (state: GameState): Sponsor | null => (state.sponsor ? sponsorDef(state, state.sponsor.id) : null);

/**
 * Gold a sponsor pays each time under a contract that starts with the party at `renown` and `rank` (before the
 * campaign's cut): their gold, growing with the square root of the renown (never less than their own minimum), plus a
 * small bonus for each rank (sponsors.renownUnit, rankBonus).
 */
export function sponsorRate(d: Sponsor, renown: number, rank: Rank): number {
  const S = GUILD.sponsors;
  return Math.max(1, Math.round(d.gold * Math.sqrt(Math.max(renown, d.minRenown) / S.renownUnit) * (1 + S.rankBonus[rank])));
}

/** What a contract signed (or renewed) today would pay each time: sponsorRate now, less the Strategy Layer cut. */
export const sponsorOffer = (state: GameState, d: Sponsor) => incomeFor(state, sponsorRate(d, state.renown, state.rank));

/** What the party gets from this sponsor each time: the contract's pay if it's theirs, else what they'd offer today. */
export const sponsorPayout = (state: GameState, d: Sponsor) => (state.sponsor?.id === d.id ? state.sponsor.pay : sponsorOffer(state, d));

/** The enemies a kill sponsor pays for, in a word or two. */
const AI_WORDS: Record<NonNullable<Sponsor['ai']>, string> = {
  beast: 'beast (wolves, spiders, bears...)',
  tribal: 'goblin, orc, ogre or troll',
  human: 'outlaw',
  evil: 'undead or demon',
};

/** "Explore or Collect Resources". */
const typeNames = (types: QuestType[]) => {
  const names = types.map((t) => OBJECTIVES[t].name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0];
};

/** What a sponsor pays for, as a sentence: "Pays 30 gold every payday." */
export function sponsorTerms(d: Sponsor, gold: number): string {
  switch (d.pays) {
    case 'payday': return `Pays ${gold} gold every payday.`;
    case 'quest': return d.types ? `Pays ${gold} gold for each ${typeNames(d.types)} quest you complete.` : `Pays ${gold} gold for each quest you complete.`;
    case 'kill': return `Pays ${gold} gold for each ${AI_WORDS[d.ai ?? 'beast']} you kill on a quest.`;
    case 'capture': return `Pays ${gold} gold for each prisoner you take on a quest.`;
    case 'showmatch': return `Pays ${gold} gold for each showmatch you win.`;
  }
}

/** Why the party can't sign with this sponsor now (null if it can). */
export function signBlock(state: GameState, id: string): string | null {
  const d = sponsorDef(state, id);
  if (!d) return 'No such sponsor.';
  if (state.sponsor?.id === id) return `${d.name} is already your sponsor.`;
  const now = currentSponsor(state);
  if (now) return `${now.name} sponsors you: only one sponsor at a time. End that contract first.`;
  if (state.renown < d.minRenown) return `${d.name} only sponsors a party with ${d.minRenown} renown.`;
  if ((state.sponsorFreeDay ?? 0) > state.day) return `Word is out that you ended a contract early: no sponsor signs before Day ${state.sponsorFreeDay}.`;
  return null;
}

/** Sign with a sponsor. Returns an error or null. */
export function signSponsor(state: GameState, id: string): string | null {
  const err = signBlock(state, id);
  if (err) return err;
  const d = sponsorDef(state, id)!;
  const pay = sponsorOffer(state, d);
  state.sponsor = { id, since: state.day, paid: 0, pay, termEnds: state.day + GUILD.sponsors.termDays };
  log(state, `${d.name} now sponsors the party, until Day ${state.sponsor.termEnds}: ${sponsorTerms(d, pay)}`);
  return null;
}

/** End the contract early: no new sponsor signs for sponsors.cooldownDays days. Returns an error or null. */
export function endSponsorship(state: GameState): string | null {
  const d = currentSponsor(state);
  if (!d) return 'You have no sponsor.';
  delete state.sponsor;
  state.sponsorFreeDay = state.day + GUILD.sponsors.cooldownDays;
  log(state, `You ended ${d.name}'s contract early.`);
  return null;
}

/** Pay the sponsor's gold `times` times; returns the report line, or nothing if nothing was paid. */
function pay(state: GameState, d: Sponsor, times: number, why: string): string[] {
  const gold = sponsorPayout(state, d) * times;
  if (gold <= 0 || !state.sponsor) return [];
  state.gold += gold;
  state.sponsor.paid += gold;
  return [`${d.name} pays ${gold} gold (${why}).`];
}

/** A completed quest's sponsor money, from one who pays for its type. Returns report lines. */
export function sponsorQuestPay(state: GameState, type: QuestType): string[] {
  const d = currentSponsor(state);
  return d?.pays === 'quest' && (!d.types || d.types.includes(type)) ? pay(state, d, 1, 'a quest completed') : [];
}

const deeds = (d: Sponsor, n: number) => `${n} ${d.pays === 'kill' ? 'kill' : 'prisoner'}${n === 1 ? '' : 's'}`;

/**
 * What a battle earns from a sponsor who pays for kills (of their kind of enemy) or prisoners. On a journey they owe it, at
 * the pay of the contract now, until the party is back (Travel.sponsorOwed, settleSponsors); otherwise they pay at once.
 * Returns report lines.
 */
export function sponsorBattlePay(state: GameState, killed: readonly Character[], prisoners: number): string[] {
  const d = currentSponsor(state);
  const n = d?.pays === 'kill' ? killed.filter((c) => c.enemyType && ENEMIES[c.enemyType]?.ai === d.ai).length : d?.pays === 'capture' ? prisoners : 0;
  if (!d || n <= 0) return [];
  if (!state.travel) return pay(state, d, n, deeds(d, n));
  const gold = sponsorPayout(state, d) * n;
  const owed = state.travel.sponsorOwed ??= [];
  const before = owed.find((o) => o.id === d.id);
  if (before) {
    before.gold += gold;
    before.count += n;
  } else owed.push({ id: d.id, gold, count: n });
  return [`${d.name} will pay ${gold} gold for ${deeds(d, n)} once the party is back in ${GUILD.city}.`];
}

/** The party is back: sponsors pay what they owe for its journey, even if their contract has ended since. Returns report lines. */
export function settleSponsors(state: GameState, owed: Travel['sponsorOwed'] = []): string[] {
  const lines: string[] = [];
  for (const o of owed) {
    const d = sponsorDef(state, o.id);
    if (!d || o.gold <= 0) continue;
    state.gold += o.gold;
    if (state.sponsor?.id === d.id) state.sponsor.paid += o.gold;
    lines.push(`${d.name} pays ${o.gold} gold (${deeds(d, o.count)}).`);
    log(state, lines[lines.length - 1]);
  }
  return lines;
}

/** A won showmatch's sponsor money. */
export function sponsorShowmatchPay(state: GameState): string[] {
  const d = currentSponsor(state);
  return d?.pays === 'showmatch' ? pay(state, d, 1, 'a showmatch won') : [];
}

/** What a payday sponsor pays on payday (0 for any other sponsor), for the End Day forecast. */
export function paydaySponsorGold(state: GameState): number {
  const d = currentSponsor(state);
  return d?.pays === 'payday' ? sponsorPayout(state, d) : 0;
}

/** Payday's sponsor money (a payday sponsor), paid before wages. */
export function sponsorPayday(state: GameState): string[] {
  const d = currentSponsor(state);
  return d?.pays === 'payday' ? pay(state, d, 1, 'payday') : [];
}

/**
 * The contract's term ends (checked at the end of each day): the sponsor renews it for another term at a pay set for
 * the party's renown and rank now, or doesn't if its renown is below what they ask. Returns report lines.
 */
export function sponsorRenewal(state: GameState): string[] {
  const d = currentSponsor(state);
  if (!state.sponsor) return [];
  if (!d) {
    // A sponsor not among the campaign's: the contract simply ends.
    delete state.sponsor;
    return [];
  }
  if (state.day < state.sponsor.termEnds) return [];
  if (state.renown < d.minRenown) {
    delete state.sponsor;
    return [`${d.name} didn't renew the sponsorship: your renown is below ${d.minRenown}.`];
  }
  const was = state.sponsor.pay;
  state.sponsor.pay = sponsorOffer(state, d);
  while (state.sponsor.termEnds <= state.day) state.sponsor.termEnds += GUILD.sponsors.termDays;
  return [`${d.name} renewed the sponsorship until Day ${state.sponsor.termEnds} (it paid ${was} gold each time): ${sponsorTerms(d, state.sponsor.pay)}`];
}

function log(state: GameState, text: string): void {
  state.log.push({ day: state.day, text });
  state.log = state.log.slice(-60);
}
