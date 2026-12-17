// Sponsors (the Gilded Salon, a location in the city): wealthy people who pay the party on their own terms once its
// renown is high enough. Each campaign rolls its own from guild.json sponsors. One at a time. Pure logic (no Phaser).
import { ENEMIES } from '../data/enemies';
import { GUILD, type SponsorEffect } from '../data/guild';
import type { Character, GameState, QuestType, Rank, Sponsor } from '../data/types';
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
  const allows = (t: { minRenown: number }) => (e: SponsorEffect) => e.fromRenown <= t.minRenown;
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

/** Gold a sponsor pays each time for a party of `rank`: its gold x sponsors.rankScale (before the campaign's cut). */
export const sponsorGold = (d: Sponsor, rank: Rank) => Math.round(d.gold * GUILD.sponsors.rankScale[rank]);

/** What the party receives from a sponsor each time now: sponsorGold at its rank, less the campaign's Strategy Layer cut. */
export const sponsorPayout = (state: GameState, d: Sponsor) => incomeFor(state, sponsorGold(d, state.rank));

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
  if (now) return `${now.name} sponsors you: only one sponsor at a time. End that sponsorship first.`;
  if (state.renown < d.minRenown) return `${d.name} only sponsors a party with ${d.minRenown} renown.`;
  if ((state.sponsorFreeDay ?? 0) > state.day) return `Word is out that you ended a sponsorship: no sponsor signs before Day ${state.sponsorFreeDay}.`;
  return null;
}

/** Sign with a sponsor. Returns an error or null. */
export function signSponsor(state: GameState, id: string): string | null {
  const err = signBlock(state, id);
  if (err) return err;
  state.sponsor = { id, since: state.day, paid: 0 };
  log(state, `${sponsorDef(state, id)!.name} now sponsors the party.`);
  return null;
}

/** End the sponsorship: no new sponsor signs for sponsors.cooldownDays days. Returns an error or null. */
export function endSponsorship(state: GameState): string | null {
  const d = currentSponsor(state);
  if (!d) return 'You have no sponsor.';
  delete state.sponsor;
  state.sponsorFreeDay = state.day + GUILD.sponsors.cooldownDays;
  log(state, `You ended ${d.name}'s sponsorship.`);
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

/** What a quest brought a sponsor's way: its type, whether it was completed, the enemies killed and the prisoners taken. */
export interface QuestDeeds {
  type: QuestType;
  success: boolean;
  killed: readonly Character[];
  prisoners: number;
}

/**
 * A quest's sponsor money: for a completed quest (of the sponsor's types), for each enemy of the sponsor's kind killed
 * on it, or for each prisoner taken (whether or not it passed). Returns report lines.
 */
export function sponsorQuestPay(state: GameState, q: QuestDeeds): string[] {
  const d = currentSponsor(state);
  if (!d) return [];
  if (d.pays === 'quest' && q.success && (!d.types || d.types.includes(q.type))) return pay(state, d, 1, 'a quest completed');
  if (d.pays === 'kill') {
    const n = q.killed.filter((c) => c.enemyType && ENEMIES[c.enemyType]?.ai === d.ai).length;
    if (n > 0) return pay(state, d, n, `${n} kill${n === 1 ? '' : 's'}`);
  }
  if (d.pays === 'capture' && q.prisoners > 0) return pay(state, d, q.prisoners, `${q.prisoners} prisoner${q.prisoners === 1 ? '' : 's'}`);
  return [];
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

/** A sponsor whose minimum renown the party has fallen below withdraws (checked at the end of each day). */
export function sponsorWithdrawal(state: GameState): string[] {
  const d = currentSponsor(state);
  if (!state.sponsor) return [];
  if (!d) {
    // A sponsor not among the campaign's: the sponsorship simply ends.
    delete state.sponsor;
    return [];
  }
  if (state.renown >= d.minRenown) return [];
  delete state.sponsor;
  return [`${d.name} ended the sponsorship: your renown fell below ${d.minRenown}.`];
}

function log(state: GameState, text: string): void {
  state.log.push({ day: state.day, text });
  state.log = state.log.slice(-60);
}
