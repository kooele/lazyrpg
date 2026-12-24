// The Renown Expansion: custom recruits, sponsors (Patrons' Hall), the Hunter's Guild's special quests (Bounty
// Hunts and Treasure Hunts) and showmatches against rival parties. (Rush orders are in smithy.test.ts.)
import { describe, expect, it } from 'vitest';
import { MAX_PARTY_SIZE } from '../src/data/content';
import { extrasDrawn } from '../src/game/rivals';
import { ENEMIES, ENEMY_GROUPS } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { RANKS, SPECIAL_QUEST_TYPES, type Character, type GameState, type Sponsor, type Talents } from '../src/data/types';
import { Battle, makeEnemy, makeUnit } from '../src/game/battle';
import { questDifficulty, questUnits, rollQuestType, usualGold } from '../src/game/board';
import { gainFor, incomeFor } from '../src/game/campaign';
import { cloneCharacter, createCharacter, makeRng } from '../src/game/character';
import { deploymentTiles } from '../src/game/battle';
import { advanceDay, advanceDays, battleInjuries, newCampaign, resolveQuest, toggleLineup, turnInPrisoner } from '../src/game/city';
import { healthLoss, healthOf } from '../src/game/condition';
import { isPartyMember, joinParty, memberContract, openingTerms, slaveContract } from '../src/game/contracts';
import { DIRS, OPPOSITE, coverBetween, depthFrom, fromSide, inBounds, passable, reachableTiles } from '../src/game/grid';
import { generateArenaMap, generateMap } from '../src/game/maps';
import { createGuild, leaderboard } from '../src/game/guild';
import { claimBlock, claimCost, claimSpecialQuest, huntWorth, huntersGuildDay, makeSpecialQuest } from '../src/game/huntersGuild';
import { bounty } from '../src/game/loot';
import { itemName, itemValue, itemXp, trophies } from '../src/game/inventory';
import { OBJECTIVES, applyFoeTraits, chestValue, treasureNeeded } from '../src/game/objective';
import { parseSave, serializeSave } from '../src/game/save';
import { commissionBlock, commissionRecruit, scoutCost, scoutDays, scoutingDay, startingTalents, stepsCost } from '../src/game/scouting';
import { resolveShowmatch, showmatchBet, showmatchBlock, showmatchCheck, showmatchFighters, showmatchRank, wouldAccept } from '../src/game/showmatch';
import {
  endSponsorship, rollSponsors, signBlock, signSponsor, sponsorBattlePay, sponsorDef, sponsorOffer, sponsorPayout, sponsorQuestPay, sponsorRate, sponsorRenewal, sponsorsOf,
} from '../src/game/sponsors';
import { talentStats } from '../src/game/talent';
import { returnHome } from '../src/game/travel';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

/** Talents with the first `s` growing stats at S and the rest at D. */
function grades(s: number): Talents {
  const t = startingTalents();
  talentStats().slice(0, s).forEach((k) => (t[k] = 'S'));
  return t;
}

describe('custom recruits', () => {
  it('cost n^2 renown for the nth step up from D: SSSDDD 650, SSSSSS 4900; a day of searching per 100 renown', () => {
    expect(talentStats()).toHaveLength(6);
    expect(Object.values(startingTalents())).toEqual(['D', 'D', 'D', 'D', 'D', 'D']);
    expect(stepsCost(1)).toBe(1);
    expect(stepsCost(2)).toBe(5);
    expect(scoutCost({ talents: startingTalents() })).toBe(0);
    expect(scoutCost({ talents: grades(3) })).toBe(650);
    expect(scoutCost({ talents: grades(6) })).toBe(4900);
    expect(scoutCost({ talents: { ...startingTalents(), health: 'C' } })).toBe(1);
    expect(scoutDays(0)).toBe(1);
    expect(scoutDays(650)).toBe(7);
    expect(scoutDays(4900)).toBe(49);
  });

  it('the renown is paid up front; the recruit joins as a level-1 Party Member when found', () => {
    const s = start();
    const c = createCharacter('Wanted Hero', '#aa3333', 'longbow', undefined, grades(3));
    c.level = 7;
    expect(commissionBlock(s, c)).toMatch(/Not enough renown/);
    s.renown = 700;
    expect(commissionBlock(s, { talents: { ...grades(3), health: 'F' } })).toMatch(/below D/);
    expect(commissionRecruit(s, c)).toBeNull();
    expect(s.renown).toBe(50);
    expect(s.scouting).toMatchObject({ cost: 650, readyDay: s.day + 7 });
    expect(s.scouting!.character.level).toBe(1);
    expect(commissionRecruit(s, createCharacter('Another'))).toMatch(/already looking/);
    advanceDays(s, 6, makeRng(2));
    expect(s.party.some((m) => m.name === 'Wanted Hero')).toBe(false);
    advanceDay(s, makeRng(3));
    const joined = s.party.find((m) => m.name === 'Wanted Hero')!;
    expect(joined).toBeDefined();
    expect(isPartyMember(joined)).toBe(true);
    expect(joined.level).toBe(1);
    expect(joined.talents).toEqual(grades(3));
    expect(joined.relationship).toBe(25);
    expect(s.lineup).toContain(joined.id);
    expect(s.scouting).toBeUndefined();
  });

  it('a full party makes them wait at the guild until there is room', () => {
    const s = start();
    s.renown = 10;
    expect(commissionRecruit(s, createCharacter('Late', undefined, undefined, undefined, startingTalents()))).toBeNull();
    while (s.party.length < GUILD.maxRoster) s.party.push({ ...cloneCharacter(s.party[0]), id: `x${s.party.length}`, contract: undefined });
    s.day = s.scouting!.readyDay;
    expect(scoutingDay(s, makeRng(1))[0]).toMatch(/party is full/);
    s.day += 1;
    expect(scoutingDay(s, makeRng(1))).toEqual([]);
    s.party.pop();
    expect(scoutingDay(s, makeRng(1))[0]).toMatch(/joined the party/);
    expect(s.party.at(-1)!.name).toBe('Late');
  });
});

describe('sponsors', () => {
  /** A sponsor made for a test, on the given terms. */
  const patron = (id: string, terms: Pick<Sponsor, 'pays'> & Partial<Sponsor>): Sponsor => ({ id, name: `Patron ${id}`, title: 'Tester', minRenown: 0, gold: 10, ...terms });
  const effectOf = (d: Sponsor) => GUILD.sponsors.effects.find((e) => e.pays === d.pays && e.ai === d.ai && String(e.types) === String(d.types))!;

  it('are rolled for each campaign: one per tier, each with its own name and terms', () => {
    const S = GUILD.sponsors;
    const a = rollSponsors(makeRng(1));
    expect(a.map((d) => d.minRenown)).toEqual(S.tiers.map((t) => t.minRenown).sort((x, y) => x - y));
    expect(new Set(a.map((d) => d.id)).size).toBe(a.length);
    expect(new Set(a.map((d) => d.name)).size).toBe(a.length);
    expect(new Set(a.map((d) => d.name.split(' ').at(-1))).size).toBe(a.length);
    // No two alike, while there are terms enough.
    expect(S.effects.length).toBeGreaterThanOrEqual(S.tiers.length);
    expect(new Set(a.map(effectOf)).size).toBe(a.length);
    for (const d of a) {
      const e = effectOf(d);
      const t = S.tiers.find((x) => x.minRenown === d.minRenown)!;
      expect(e.titles).toContain(d.title);
      expect(e.fromRenown).toBeLessThanOrEqual(d.minRenown);
      expect(d.gold).toBeGreaterThanOrEqual(Math.floor(e.gold * t.scale * (1 - S.goldSpread)));
      expect(d.gold).toBeLessThanOrEqual(Math.ceil(e.gold * t.scale * (1 + S.goldSpread)));
    }
    // Showmatches need C rank: no sponsor below its renown pays for them.
    for (let seed = 1; seed <= 40; seed++) {
      for (const d of rollSponsors(makeRng(seed))) if (d.pays === 'showmatch') expect(d.minRenown).toBeGreaterThanOrEqual(GUILD.ranks.renown.C);
    }
    // Another campaign, other sponsors.
    const b = rollSponsors(makeRng(2));
    expect(b.map((d) => d.name)).not.toEqual(a.map((d) => d.name));
    expect(b.map((d) => `${d.pays}${d.ai ?? ''}${d.types ?? ''}`)).not.toEqual(a.map((d) => `${d.pays}${d.ai ?? ''}${d.types ?? ''}`));
    // A new campaign has its own.
    expect(start().sponsors).toHaveLength(S.tiers.length);
  });

  it('sign when the renown is there, one at a time, with a cooldown after ending one', () => {
    const s = start();
    const [cheap, next] = sponsorsOf(s);
    expect(signBlock(s, cheap.id)).toMatch(/only sponsors a party with/);
    s.renown = next.minRenown;
    expect(signSponsor(s, cheap.id)).toBeNull();
    expect(signBlock(s, next.id)).toMatch(/only one sponsor at a time/);
    expect(endSponsorship(s)).toBeNull();
    expect(signBlock(s, next.id)).toMatch(/no sponsor signs before Day/);
    s.day += GUILD.sponsors.cooldownDays;
    expect(signSponsor(s, next.id)).toBeNull();
    expect(signBlock(s, 'nobody')).toBe('No such sponsor.');
  });

  it('pay on their terms, by the square root of the renown with a little more for each rank, less the campaign cut', () => {
    const s = start();
    s.sponsors = [
      patron('a', { pays: 'payday', gold: 30 }), patron('b', { pays: 'kill', ai: 'beast', gold: 4 }),
      patron('c', { pays: 'quest', types: ['explore', 'collect'], gold: 30 }), patron('d', { pays: 'capture', gold: 6 }),
      patron('e', { pays: 'quest', gold: 12 }),
    ];
    const payday = sponsorDef(s, 'a')!;
    const unit = GUILD.sponsors.renownUnit;
    expect(sponsorRate(payday, unit, 'D')).toBe(30);
    // Four times the renown, twice the pay; each rank adds a little.
    expect(sponsorRate(payday, unit * 4, 'D')).toBe(60);
    expect(GUILD.sponsors.rankBonus.C).toBeGreaterThan(0);
    expect(GUILD.sponsors.rankBonus.C).toBeLessThan(0.25);
    expect(sponsorRate(payday, unit * 4, 'C')).toBe(Math.round(60 * (1 + GUILD.sponsors.rankBonus.C)));
    expect(sponsorRate(payday, unit * 4, 'S')).toBeGreaterThan(sponsorRate(payday, unit * 4, 'B'));
    // Never less than at the renown they ask for.
    expect(sponsorRate({ ...payday, minRenown: unit * 9 }, 0, 'D')).toBe(90);
    s.renown = unit * 4;
    expect(sponsorOffer(s, payday)).toBe(60);
    s.campaign.strategy = 'hard';
    expect(sponsorOffer(s, payday)).toBe(incomeFor(s, 60));
    s.campaign.strategy = 'normal';

    // The contract's pay is set when it's signed, and holds whatever the renown does.
    signSponsor(s, payday.id);
    expect(s.sponsor).toMatchObject({ pay: 60, termEnds: s.day + GUILD.sponsors.termDays });
    s.renown = unit * 16;
    expect(sponsorOffer(s, payday)).toBe(120);
    expect(sponsorPayout(s, payday)).toBe(60);
    s.day = 6; // payday is day 7
    const out = advanceDay(s, makeRng(1));
    expect(out.join(' ')).toMatch(new RegExp(`${payday.name} pays 60 gold`));
    expect(s.sponsor!.paid).toBe(60);

    const next = (id: string) => {
      endSponsorship(s);
      s.sponsorFreeDay = 0;
      signSponsor(s, id);
    };
    next('b');
    const wolves = [makeEnemy('grey_wolf', 3, makeRng(1)), makeEnemy('grey_wolf', 3, makeRng(2)), makeEnemy('bandit', 3, makeRng(3))];
    expect(sponsorBattlePay(s, wolves, 0)[0]).toMatch(/pays .* \(2 kills\)/);

    next('c');
    expect(sponsorQuestPay(s, 'explore')).toHaveLength(1);
    expect(sponsorQuestPay(s, 'assault')).toEqual([]);
    expect(sponsorBattlePay(s, wolves, 3)).toEqual([]);

    next('e');
    expect(sponsorQuestPay(s, 'assault')).toHaveLength(1);

    next('d');
    const gold = s.gold;
    expect(sponsorBattlePay(s, wolves, 3)[0]).toMatch(/3 prisoners/);
    expect(s.gold - gold).toBe(sponsorPayout(s, sponsorDef(s, 'd')!) * 3);
    expect(sponsorQuestPay(s, 'subjugation')).toEqual([]);
    expect(sponsorBattlePay(s, wolves, 0)).toEqual([]);
  });

  it('kills and prisoners on a journey are paid for once the party is back, at the pay they were earned at', () => {
    const wolves = [makeEnemy('grey_wolf', 3, makeRng(1)), makeEnemy('grey_wolf', 3, makeRng(2))];
    const onRoad = () => {
      const s = start();
      s.renown = 100;
      s.sponsors = [patron('b', { pays: 'kill', ai: 'beast', gold: 10, minRenown: 0 })];
      expect(signSponsor(s, 'b')).toBeNull();
      s.travel = { at: 'thornfield', members: [s.mainId], roaming: true };
      return s;
    };
    const s = onRoad();
    const { gold } = s;
    const each = s.sponsor!.pay;
    expect(sponsorBattlePay(s, wolves, 0)[0]).toMatch(/will pay .* for 2 kills once the party is back/);
    sponsorBattlePay(s, wolves.slice(1), 0);
    expect(s.gold).toBe(gold);
    expect(s.travel!.sponsorOwed).toEqual([{ id: 'b', gold: 3 * each, count: 3 }]);
    // Kept in the save, and owed even if the contract has ended since.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.travel!.sponsorOwed).toEqual(s.travel!.sponsorOwed);
    endSponsorship(r.state);
    for (const x of [s, r.state]) {
      expect(returnHome(x).join(' ')).toMatch(/pays .* gold \(3 kills\)/);
      expect(x.gold).toBe(gold + 3 * each);
    }
    expect(s.sponsor!.paid).toBe(3 * each);
    // Nobody back to claim it: nothing.
    const lost = onRoad();
    sponsorBattlePay(lost, wolves, 0);
    lost.travel!.members = [];
    returnHome(lost);
    expect(lost.gold).toBe(gold);
  });

  it('renew the contract at the end of each term at a pay set afresh, or not if the renown is below theirs', () => {
    const s = start();
    s.sponsors = [patron('a', { pays: 'quest', gold: 20, minRenown: 100 })];
    const d = sponsorDef(s, 'a')!;
    s.renown = 100;
    signSponsor(s, 'a');
    const first = s.sponsor!.pay;
    const ends = s.sponsor!.termEnds;
    expect(ends).toBe(s.day + GUILD.sponsors.termDays);
    // Mid-term, the renown can fall below theirs: the patron stays, at the same pay.
    s.renown = 50;
    s.day = ends - 1;
    expect(sponsorRenewal(s)).toEqual([]);
    expect(s.sponsor!.pay).toBe(first);
    // The term ends (at the end of the day it ends on): renewed at a pay for the renown now.
    s.renown = 400;
    s.day = ends - 2;
    const out = advanceDays(s, 1, makeRng(3)).concat(advanceDay(s, makeRng(4)));
    expect(s.day).toBe(ends);
    expect(out.join(' ')).toMatch(new RegExp(`${d.name} renewed the sponsorship until Day ${ends + GUILD.sponsors.termDays}`));
    expect(s.sponsor!.pay).toBe(sponsorOffer(s, d));
    expect(s.sponsor!.pay).toBeGreaterThan(first);
    // Below their renown when it ends again: they don't renew.
    s.renown = 99;
    s.day = s.sponsor!.termEnds;
    expect(sponsorRenewal(s)[0]).toMatch(/didn't renew the sponsorship: your renown is below 100/);
    expect(s.sponsor).toBeUndefined();
  });
});

describe("the Hunter's Guild", () => {
  it('starts a campaign with a few special quests, adds one a day up to the cap and drops expired ones; never on the board', () => {
    const s = start();
    const H = GUILD.huntersGuild;
    expect(s.specialQuests).toHaveLength(H.startOffers);
    expect(s.specialQuests!.every((q) => SPECIAL_QUEST_TYPES.includes(q.type))).toBe(true);
    // Their last days are spread out, the last one staysDays away.
    expect(new Set(s.specialQuests!.map((q) => q.expires)).size).toBe(H.startOffers);
    expect(Math.max(...s.specialQuests!.map((q) => q.expires))).toBe(s.day + H.staysDays);
    for (let i = 0; i < 300; i++) expect(SPECIAL_QUEST_TYPES).not.toContain(rollQuestType('D', makeRng(i)));
    const day0 = s.day;
    s.specialQuests![0].expires = day0;
    s.day = day0 + H.newEveryDays;
    huntersGuildDay(s, makeRng(1));
    expect(s.specialQuests).toHaveLength(H.startOffers);
    expect(s.specialQuests!.every((q) => q.expires >= s.day)).toBe(true);
    // Never more than the cap.
    for (let d = 1; d <= 40; d++) {
      s.day += 1;
      huntersGuildDay(s, makeRng(100 + d));
      expect(s.specialQuests!.length).toBeLessThanOrEqual(H.offers);
    }
    expect(s.specialQuests).toHaveLength(H.offers);
  });

  it('hands a quest over for its renown', () => {
    const s = start();
    const q = s.specialQuests![0];
    const cost = claimCost(q);
    expect(cost).toBe(Math.max(1, Math.ceil(q.renown * GUILD.huntersGuild.claimRenownShare)));
    s.renown = cost - 1;
    expect(claimBlock(s, q.id)).toMatch(/Not enough renown/);
    s.renown = cost + 5;
    expect(claimSpecialQuest(s, q.id)).toBeNull();
    expect(s.quest).toBe(q);
    expect(s.renown).toBe(5);
    expect(s.specialQuests).not.toContain(q);
    expect(s.specialQuests).toHaveLength(GUILD.huntersGuild.startOffers - 1);
  });

  it('special quests earn no renown, even in full', () => {
    const s = start();
    s.renown = 50;
    s.quest = { ...makeSpecialQuest(1, makeRng(5), 'treasure'), days: 1 };
    const lines = resolveQuest(s, 'victory', makeRng(2), [], [], { killed: [], total: 2 }, 4, 1);
    expect(s.renown).toBe(50);
    expect(s.questReport!.success).toBe(true);
    expect(s.questReport!.renown).toBe(0);
    expect(s.questReport!.fullRenown).toBe(0);
    expect(lines.join(' ')).not.toMatch(/Renown \+/);
  });
});

describe('Bounty Hunts', () => {
  const setup = () => {
    const q = makeSpecialQuest(1, makeRng(4), 'bounty');
    const rng = makeRng(9);
    const map = generateMap(rng, 20, 20);
    const foes = [makeEnemy('bandit', 5, makeRng(1)), makeEnemy('bandit', 8, makeRng(2)), makeEnemy('bandit', 5, makeRng(3))];
    const s = OBJECTIVES.bounty.setup(map, 1, foes.length, rng, foes);
    const units = [
      makeUnit(createCharacter('Hero'), 'player', s.party[0]),
      ...foes.map((c, i) => makeUnit(c, 'enemy', s.foes[i])),
    ];
    units.filter((u) => u.team === 'enemy').forEach((u, i) => applyFoeTraits(u, s.traits?.[i], q));
    return { q, b: new Battle(map, units, rng, undefined, s.options), foes };
  };

  it('are on ordinary enemies, a band or a single one; the strongest is the ringleader, by the name on the quest', () => {
    const { q, b, foes } = setup();
    expect(q.target).toBeTruthy();
    const enemies = b.units.filter((u) => u.team === 'enemy');
    expect(enemies.map((u) => u.character.name === q.target)).toEqual([false, true, false]);
    enemies.forEach((u, i) => expect(u.stats).toEqual(makeUnit(cloneCharacter(foes[i]), 'enemy', { x: 0, y: 0 }).stats));
    // The band gives the hunt its name; a single outlaw gives their own.
    const hunts = Array.from({ length: 300 }, (_, i) => makeSpecialQuest(1, makeRng(i), 'bounty'));
    for (const h of hunts) {
      const one = questUnits(h) === 1;
      expect(h.title.startsWith(`Bounty: ${one ? h.target : ENEMY_GROUPS[h.group!].name} at `), h.title).toBe(true);
      expect(h.description).toContain(`Wanted: ${h.target}, a`);
    }
  });

  it('are scored on the whole band, like a Subjugation', () => {
    const { b } = setup();
    const o = OBJECTIVES.bounty;
    const [first, leader, last] = b.units.filter((u) => u.team === 'enemy');
    expect(o.completion(b)).toBe(0);
    leader.alive = false;
    expect(o.completion(b)).toBeCloseTo(1 / 3);
    first.alive = false;
    first.surrendered = true;
    expect(o.completion(b)).toBeCloseTo(2 / 3);
    last.alive = false;
    last.escaped = true;
    expect(o.completion(b)).toBeCloseTo((2 + GUILD.questTypes.subjugation.escapedShare) / 3);
    expect(o.completion(b)).toBe(OBJECTIVES.subjugation.completion(b));
    expect([o.fullAt, o.status(b)]).toEqual([OBJECTIVES.subjugation.fullAt, OBJECTIVES.subjugation.status(b)]);
  });

  /** A Bounty Hunt on three bandits, the ringleader and two others, and the campaign it's in. */
  const hunt = () => {
    const s = start();
    const q = { ...makeSpecialQuest(1, makeRng(7), 'bounty'), days: 1, mix: { bandit: 3 } };
    q.worth = huntWorth(q, makeRng(1));
    s.quest = q;
    const [leader, a, b] = [1, 2, 3].map((i) => makeEnemy('bandit', 3, makeRng(i)));
    leader.name = q.target!;
    return { s, q, leader, a, b };
  };
  const [five, four] = [bounty('bandit', 5), bounty('bandit', 4)];

  it('pay for prisoners only: the ringleader is wanted at level 5, the rest at 4, at their ordinary bounty', () => {
    const { s, q, leader, a, b } = hunt();
    expect(q.worth).toBe(five + 2 * four);
    const { gold } = s;
    const lines = resolveQuest(s, 'victory', makeRng(1), [], [a, leader], { killed: [b], total: 3 }, 3, 1);
    expect(s.prisoners.map((p) => [p.wanted, p.price])).toEqual([[4, four], [5, five]]);
    expect(s.prisoners[1].character.name).toBe(q.target);
    expect(trophies(s)).toEqual([]);
    expect(lines.join(' ')).not.toMatch(/of the reward|No reward/);
    expect(s.questReport).toMatchObject({ success: true, gold: 0, fullGold: 0, prize: { got: four + five, full: q.worth } });
    expect(s.gold).toBe(gold);
    for (const p of [...s.prisoners]) turnInPrisoner(s, p.character.id);
    expect(s.gold).toBe(gold + four + five);
  });

  it('are completed by killing them all, for nothing', () => {
    const { s, leader, a, b } = hunt();
    resolveQuest(s, 'victory', makeRng(1), [], [], { killed: [leader, a, b], total: 3 }, 3, 1);
    expect(s.prisoners).toEqual([]);
    expect(s.questReport).toMatchObject({ success: true, prize: { got: 0 } });
  });

  it('are always on humans, who can surrender', () => {
    for (let i = 0; i < 300; i++) for (const t of Object.keys(makeSpecialQuest(1, makeRng(i), 'bounty').mix)) expect(ENEMIES[t].ai, t).toBe('human');
  });
});

describe('what special quests are worth', () => {
  it('no gold, but up to 2 to 3 times or so the usual gold of a board quest like them; 5 to 10 skulls, whatever the rank', () => {
    const T = GUILD.questTypes.treasure;
    expect([T.payoff, GUILD.questTypes.bounty.wanted, GUILD.huntersGuild.skulls]).toEqual([[2, 2.8], { leader: 5, band: 4 }, [5, 10]]);
    const rng = makeRng(1);
    const ratio = { bounty: [] as number[], treasure: [] as number[] };
    const skulls = { bounty: [] as number[], treasure: [] as number[] };
    for (let i = 0; i < 800; i++) {
      const b = makeSpecialQuest(1, rng, 'bounty');
      const t = makeSpecialQuest(1, rng, 'treasure');
      expect([b.reward, t.reward]).toEqual([0, 0]);
      const all = OBJECTIVES.treasure.haul!(t, 1, 'victory', rng).reduce((n, x) => n + itemValue(x), 0);
      expect(Math.abs(all - t.worth!)).toBeLessThanOrEqual(T.chests);
      ratio.bounty.push(b.worth! / usualGold(b));
      ratio.treasure.push(all / usualGold(t));
      skulls.bounty.push(questDifficulty(b));
      skulls.treasure.push(questDifficulty(t));
    }
    const mean = (x: number[]) => x.reduce((n, v) => n + v, 0) / x.length;
    expect(mean(ratio.bounty)).toBeGreaterThan(2.4);
    expect(mean(ratio.bounty)).toBeLessThan(3.4);
    expect(mean(ratio.treasure)).toBeCloseTo(2.4, 1);
    expect(Math.min(...ratio.treasure)).toBeGreaterThan(1.95);
    expect(Math.max(...ratio.treasure)).toBeLessThan(2.85);
    for (const x of Object.values(skulls)) {
      expect(Math.min(...x)).toBeGreaterThan(4.5);
      expect(Math.max(...x)).toBeLessThan(10.5);
    }
    expect(Math.max(...skulls.treasure)).toBeGreaterThan(9);
    expect(Math.max(...skulls.bounty)).toBeGreaterThan(7.5); // the strongest band of humans there is, about 8
  });

  it('either kind costs about the same renown at the same danger', () => {
    const rng = makeRng(3);
    // On average, by danger in bands of a skull.
    const cost = (type: 'bounty' | 'treasure') => {
      const by = new Map<number, number[]>();
      for (let i = 0; i < 1500; i++) {
        const q = makeSpecialQuest(1, rng, type);
        const k = Math.floor(questDifficulty(q));
        by.set(k, [...(by.get(k) ?? []), claimCost(q)]);
      }
      return (k: number) => by.get(k)!.reduce((n, v) => n + v, 0) / by.get(k)!.length;
    };
    const [bountyCost, treasureCost] = [cost('bounty'), cost('treasure')];
    for (const k of [5, 6, 7]) expect(Math.abs(bountyCost(k) / treasureCost(k) - 1), `${k} skulls: ${bountyCost(k)} and ${treasureCost(k)}`).toBeLessThan(0.25);
  });

  it('any party can claim one it has the renown for', () => {
    for (const rank of RANKS) {
      const s = start();
      s.rank = rank;
      const q = s.specialQuests[0];
      s.renown = claimCost(q);
      expect(claimSpecialQuest(s, q.id), rank).toBeNull();
    }
  });

  it('a hunt posted while they still paid gold keeps its terms', () => {
    const s = start();
    const old = JSON.parse(serializeSave(s));
    old.specialQuests = [{ ...makeSpecialQuest(1, makeRng(2), 'treasure'), reward: 300, worth: undefined }];
    const r = parseSave(JSON.stringify(old));
    if (!r.ok) throw new Error(r.error);
    const [q] = r.state.specialQuests;
    expect([q.reward, q.worth]).toEqual([300, undefined]);
    r.state.quest = { ...q, days: 1 };
    const { gold } = r.state;
    resolveQuest(r.state, 'victory', makeRng(1), [], [], { killed: [], total: 1 }, 3, 1);
    expect(r.state.gold).toBe(gold + 300);
    // And today's come back as they are.
    const now = parseSave(serializeSave(s));
    expect(now.ok && now.state.specialQuests).toEqual(s.specialQuests);
  });
});

describe('Treasure Hunts', () => {
  it('bring home a valuable per chest opened, and a relic as the prize at the full reward', () => {
    const q = makeSpecialQuest(1, makeRng(3), 'treasure');
    const T = GUILD.questTypes.treasure;
    const o = OBJECTIVES.treasure;
    expect(treasureNeeded()).toBe(Math.round(T.chests * GUILD.questTypes.fullAt.treasure));
    const full = o.haul!(q, 1, 'victory', makeRng(1));
    expect(full.filter((i) => i.kind === 'junk')).toHaveLength(T.chests);
    expect(full.filter((i) => i.kind === 'junk').every((i) => itemValue(i) === chestValue(q))).toBe(true);
    // The prize is an essence: XP for a member, or gold.
    const prize = full.filter((i) => i.kind !== 'junk');
    const value = Math.round(q.worth! * T.relicShare);
    expect(prize.map((i) => [i.kind, itemValue(i), itemXp(i)])).toEqual([['crystal', value, 2 * value]]);
    // Which one goes by the hunt's danger.
    const tier = T.relics.filter((x) => x.skulls <= questDifficulty(q)).at(-1)!;
    expect(tier.names.map((x) => x.name)).toContain(itemName(prize[0]));
    expect(T.relics.map((x) => x.skulls)).toEqual([5, 6, 7, 8, 9]);
    const part = o.haul!(q, 2 / T.chests, 'left', makeRng(1));
    expect(part).toHaveLength(2);
    expect(o.haul!(q, 1, 'defeat', makeRng(1))).toEqual([]);
  });

  it('resolveQuest stashes the finds', () => {
    const s = start();
    s.quest = { ...makeSpecialQuest(1, makeRng(5), 'treasure'), days: 1 };
    const lines = resolveQuest(s, 'victory', makeRng(2), [], [], { killed: [], total: 2 }, 4, 1);
    expect(lines.join(' ')).toMatch(/Found: .*valuables worth/);
    expect(lines.join(' ')).toMatch(/The relic: .* \(an essence: \d+ XP for a member in Equipment, or \d+ gold at the Marketplace\)/);
    expect(s.inventory.filter((i) => i.kind === 'crystal')).toHaveLength(1);
  });
});

describe('rival parties', () => {
  it('mostly start with at least the members expected for their rank', () => {
    const S = GUILD.simulation;
    let full = 0;
    let all = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const p of createGuild(makeRng(seed)).rivals) {
        all += 1;
        if (p.members.length >= S.rankPartySize[p.rank]) full += 1;
        expect(p.members.length).toBeLessThanOrEqual(MAX_PARTY_SIZE + extrasDrawn(p.renown));
      }
    }
    expect(full / all).toBeGreaterThanOrEqual(S.fullPartyShare - 0.05);
  });
});

describe('showmatches', () => {
  /** A campaign with the player in the middle of the C-rank-and-up rivals on the leaderboard, and a near rival and a far one. */
  const setup = () => {
    const s = start();
    const rivals = leaderboard(s).filter((e) => !e.isPlayer && showmatchRank(e.rank));
    // Put the party just above the middle one.
    const mid = rivals[Math.floor(rivals.length / 2)];
    s.renown = mid.renown + 1;
    s.rank = mid.rank;
    const near = leaderboard(s).find((e) => !e.isPlayer && wouldAccept(s, e.id))!;
    const far = leaderboard(s).find((e) => !e.isPlayer && showmatchRank(e.rank) && !wouldAccept(s, e.id))!;
    return { s, near: s.guild.rivals.find((p) => p.id === near.id)!, far };
  };

  it('only rivals near the party accept, once a week', () => {
    const { s, near, far } = setup();
    expect(far).toBeDefined();
    expect(showmatchBlock(s, far.id)).toMatch(/won't accept/);
    near.lastDay = 0;
    expect(showmatchBlock(s, near.id)).toBeNull();
    const fighters = showmatchFighters(s, near.id);
    expect(fighters.length).toBe(Math.min(GUILD.showmatch.fighters, near.members.length));
    // Copies of its members, as they are (the leader leading them there too).
    for (const c of fighters) {
      const own = near.members.find((m) => m.character.id === c.id)!.character;
      expect(c).toEqual(own.id === near.leader ? { ...own, contract: { type: 'main' } } : own);
      expect(c).not.toBe(own);
    }
  });

  it('are for C-rank parties and up, on both sides', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    expect(GUILD.showmatch.minRank).toBe('C');
    expect(showmatchRank('C')).toBe(true);
    expect(showmatchRank('D')).toBe(false);
    s.rank = 'D';
    expect(wouldAccept(s, near.id)).toBe(false);
    expect(showmatchCheck(s, near.id)).toEqual({ why: expect.stringMatching(/C-rank parties and up/), short: 'Requires C Rank' });
    s.rank = near.rank;
    const rank = near.rank;
    near.rank = 'D';
    expect(showmatchCheck(s, near.id)?.short).toBe('Rival Is D Rank');
    near.rank = rank;
    expect(showmatchCheck(s, near.id)).toBeNull();
  });

  it('each side bets a tenth of its renown and the winner takes the loser\'s bet; the day is spent', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    const theirs = near.renown;
    const mine = s.renown;
    expect(showmatchBet(1000)).toBe(100);
    resolveShowmatch(s, near.id, true, [], 4);
    expect(near.renown).toBe(theirs - showmatchBet(theirs));
    expect(s.renown).toBe(mine + gainFor(s, showmatchBet(theirs)));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 0 });
    expect(s.lastQuestDay).toBe(s.day);
    expect(showmatchBlock(s, near.id)).toMatch(/already went out today/);
    s.day += 1;
    expect(showmatchBlock(s, near.id)).toMatch(/accept again on Day/);
    s.day += GUILD.showmatch.cooldownDays;
    s.renown = mine;
    near.lastDay = 0;
    const before = near.renown;
    resolveShowmatch(s, near.id, false, [], 2);
    expect(s.renown).toBe(mine - showmatchBet(mine));
    expect(near.renown).toBe(before + showmatchBet(mine));
    expect(s.showmatch).toMatchObject({ won: 1, lost: 1 });
  });

  it('a win raises the relationship of the contract members and slaves who fought by showmatch.relationship', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    const c = joinParty(s, s.guild.pool[0], memberContract(openingTerms(2, 1), s.day, 1));
    c.traits = [];
    c.relationship = 50;
    toggleLineup(s, c.id);
    expect(GUILD.showmatch.relationship).toBe(2);
    resolveShowmatch(s, near.id, true, [], 4);
    expect(c.relationship).toBe(50 + GUILD.showmatch.relationship);
  });

  it('cost the slaves who fought 1 Obedience, like any battle', () => {
    const { s, near } = setup();
    near.lastDay = 0;
    const c = { ...s.guild.pool[0].character, contract: slaveContract('market', 100, 60) };
    s.party.push(c);
    toggleLineup(s, c.id);
    const lines = resolveShowmatch(s, near.id, false, [], 4);
    expect(c.contract.obedience).toBe(59);
    expect(lines).toContain(`Obedience -1 for fighting: ${c.name} 59.`);
  });

  it('are fought on a walled tournament ground, the same on both halves, with room for both sides', () => {
    const { mapWidth: W, mapHeight: H, fighters } = GUILD.showmatch;
    for (let seed = 1; seed <= 30; seed++) {
      for (const entry of ['W', 'E', 'N', 'S'] as const) {
        const m = generateArenaMap(makeRng(seed), W, H, entry);
        expect(m.look).toBe('arena');
        expect([m.width, m.height]).toEqual([W, H]);
        expect(m.tiles.flat().every((t) => t === 'sand' || t === 'wall' || t === 'rock')).toBe(true);
        // Walled corners, mirrored from one end to the other.
        expect(m.tiles[0][0]).toBe('wall');
        const deep = depthFrom(m, entry);
        const across = deep === W ? H : W;
        for (let d = 0; d < deep; d++) {
          for (let l = 0; l < across; l++) {
            const a = fromSide(m, entry, d, l);
            const b = fromSide(m, OPPOSITE[entry], d, across - 1 - l);
            expect(m.tiles[a.y][a.x]).toBe(m.tiles[b.y][b.x]);
            // The barricades between the tiles too (the opposite way round).
            for (const s of DIRS) {
              const [p, q] = [{ x: a.x + s.x, y: a.y + s.y }, { x: b.x - s.x, y: b.y - s.y }];
              if (inBounds(m, p.x, p.y)) expect(coverBetween(m, a, p)).toBe(coverBetween(m, b, q));
            }
          }
        }
        const mine = deploymentTiles(m, 'player', fighters);
        expect(mine).toHaveLength(fighters);
        expect(deploymentTiles(m, 'enemy', fighters)).toHaveLength(fighters);
        let open = 0;
        for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (passable(m, x, y)) open++;
        expect(reachableTiles(m, mine[0]).size).toBe(open);
      }
    }
  });

  it('injuries are half a quest\'s', () => {
    const s = start();
    const c = s.party[0];
    const cond = [{ id: c.id, lowestHp: 0.1, fell: false }];
    const before = healthOf(c);
    battleInjuries(s, [c], cond, 'in a test', GUILD.showmatch.injuryShare);
    expect(before - healthOf(c)).toBe(Math.round(healthLoss(0.1) * GUILD.showmatch.injuryShare));
  });
});

describe('saving', () => {
  it("keeps the search, the sponsor, the Hunter's Guild's offers and the showmatch record", () => {
    const s = start();
    s.renown = 5000;
    commissionRecruit(s, createCharacter('Saved', '#123456', 'longbow', undefined, grades(2)) as Character);
    signSponsor(s, sponsorsOf(s)[0].id);
    s.showmatch = { last: { [s.guild.rivals[0].id]: 1 }, won: 2, lost: 1 };
    s.sponsorFreeDay = 4;
    s.specialQuests!.push(makeSpecialQuest(1, makeRng(8), 'bounty'));
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.scouting).toEqual(s.scouting);
    expect(r.state.sponsor).toEqual(s.sponsor);
    expect(r.state.sponsors).toEqual(s.sponsors);
    expect(r.state.showmatch).toEqual(s.showmatch);
    expect(r.state.sponsorFreeDay).toBe(4);
    expect(r.state.specialQuests).toEqual(s.specialQuests);
    expect(r.state.specialQuests!.at(-1)!.target).toBeTruthy();
    // A sponsor not among the campaign's is dropped.
    const raw = JSON.parse(serializeSave(s));
    raw.sponsor.id = 'nobody';
    const r2 = parseSave(JSON.stringify(raw));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.sponsor).toBeUndefined();
    // A contract without its terms is dropped.
    const noTerms = JSON.parse(serializeSave(s));
    delete noTerms.sponsor.pay;
    const r6 = parseSave(JSON.stringify(noTerms));
    if (!r6.ok) throw new Error(r6.error);
    expect(r6.state.sponsor).toBeUndefined();
    // A save from before sponsors were rolled gets its own, the same each time it loads.
    delete raw.sponsors;
    const r3 = parseSave(JSON.stringify(raw));
    const r4 = parseSave(JSON.stringify(raw));
    if (!r3.ok || !r4.ok) throw new Error('should load');
    expect(r3.state.sponsors).toHaveLength(GUILD.sponsors.tiers.length);
    expect(r4.state.sponsors).toEqual(r3.state.sponsors);
    // Hand edits are checked.
    raw.sponsors = [{ ...s.sponsors[0], pays: 'bribes' }];
    const r5 = parseSave(JSON.stringify(raw));
    expect(r5.ok ? '' : r5.error).toMatch(/sponsors\[0\]\.pays must be one of/);
  });
});
