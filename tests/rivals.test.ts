// Rival parties as full adventurers: pay and cuts into their own wealth, gear upgrades, real level-ups, saves.
import { describe, expect, it } from 'vitest';
import { GUILD, oddJobsGold } from '../src/data/guild';
import type { Character, GameState, RivalMember, RivalParty } from '../src/data/types';
import { createCharacter, freePoints, makeRng } from '../src/game/character';
import { buySlave, marketDay, newCampaign, sellSlave } from '../src/game/city';
import { healthOf, moraleOf } from '../src/game/condition';
import { MAX_PARTY_SIZE } from '../src/data/content';
import { contractExpectations, isSlave, slaveContract, slaveRelationship, slaveTax, talentPriceFactor } from '../src/game/contracts';
import { rivalFighters, simulateGuildDay } from '../src/game/guild';
import { gear } from '../src/game/gear';
import { parseSave, serializeSave } from '../src/game/save';
import { randomAdventurer } from '../src/game/people';
import { averagePenalty, breakUp, extrasDrawn, fitToQuest, leaderOf, livingOf, partyRelationship, rivalDay, rivalHiring, rivalLineup, rivalTerms, seatLeader, shareReward, takeToll } from '../src/game/rivals';
import { resolveShowmatch, showmatchCheck } from '../src/game/showmatch';
import { takeReveals } from '../src/game/traits';
import { wealthOf } from '../src/game/wealth';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

describe('rival parties', () => {
  it('are made of full adventurers with talents, skills, gear, wealth and a personality', () => {
    const s = start();
    const members = s.guild.rivals.flatMap((p) => p.members);
    expect(members.length).toBeGreaterThan(20);
    const leaders = new Set(s.guild.rivals.map((p) => p.leader));
    for (const m of members) {
      expect(m.character.id).toBeTruthy();
      expect(m.character.weapon).toBeTruthy();
      expect(m.character.talents).toBeTruthy();
      // Everyone but slaves and leaders (the party's gold is theirs) has money of their own.
      if (isSlave(m.character) || leaders.has(m.character.id)) expect(wealthOf(m.character)).toBe(0);
      else expect(wealthOf(m.character)).toBeGreaterThan(0);
      expect(m.greed).toBeGreaterThanOrEqual(0.8);
      expect(freePoints(m.character)).toBe(0);
    }
    // The strength model sees them as they are.
    expect(rivalFighters(s.guild.rivals[0])).toHaveLength(Math.min(MAX_PARTY_SIZE, s.guild.rivals[0].members.length));
  });

  it('members are paid every 7th day (what they\'d ask of a party) and spend it on their gear', () => {
    const s = start();
    const p = s.guild.rivals[0];
    const m = p.members.find((x) => x.character.id !== p.leader && !isSlave(x.character))!;
    m.character.weapon = gear(m.character.weapon!.type, 'masterwork');
    m.character.armor = gear('leather', 'masterwork');
    m.character.wealth = 0;
    while ((s.day + 1) % 7 !== 0) s.day += 1;
    s.day += 1;
    simulateGuildDay(s, () => 0.99); // nobody quests, retires or dies
    if (!s.guild.rivals.includes(p) || !p.members.includes(m)) return; // the party broke up (can't with rng 0.99)
    const pay = contractExpectations(m.character.level, m.greed, GUILD.contract.terms[0], 0, talentPriceFactor(m.character), 0).pay;
    expect(wealthOf(m.character)).toBe(Math.round(pay));
    // With plenty of money and something to upgrade, they're all but sure to buy it (the rng's 0.99 is under the chance).
    m.character.armor = gear('leather', 'crude');
    m.character.wealth = 100000;
    s.day += 1;
    simulateGuildDay(s, () => 0.99);
    expect(m.character.armor).toEqual({ type: 'leather', quality: 'common' });
    expect(wealthOf(m.character)).toBe(99900);
  });

  it('over a season, rivals earn, upgrade, and level up with their points spent', () => {
    const s = start();
    const rng = makeRng(5);
    const before = new Map(s.guild.rivals.flatMap((p) => p.members).map((m) => [m.character.id, m.character.level]));
    for (let d = 0; d < 120; d++) {
      s.day += 1;
      simulateGuildDay(s, rng);
    }
    const members = s.guild.rivals.flatMap((p) => p.members);
    const leveled = members.filter((m) => before.has(m.character.id) && m.character.level > before.get(m.character.id)!);
    expect(leveled.length).toBeGreaterThan(0);
    for (const m of members) expect(freePoints(m.character)).toBe(0);
  });

  it('saves keep rival members whole', () => {
    const s = start();
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.rivals).toEqual(s.guild.rivals);
    for (const m of r.state.guild.rivals.flatMap((p) => p.members)) expect(freePoints(m.character)).toBe(0);
  });
});

describe('how rival parties live', () => {
  const S = GUILD.simulation;
  const quiet = () => undefined;
  /** A rival party of `n` free, traitless members at `level`, in full Health and Morale, with `gold` and `renown`. */
  const party = (s: GameState, n: number, level: number, renown: number, gold: number): RivalParty => {
    const p = s.guild.rivals[0];
    p.members = Array.from({ length: n }, (_, i) => {
      const character = { ...randomAdventurer(level, makeRng(100 + i)), wealth: 0, health: 100, morale: 100 };
      delete character.traits;
      delete character.hiddenTraits;
      delete character.passiveIds; // no Iron Will
      return { character, greed: 1 };
    });
    Object.assign(p, { renown, gold });
    delete p.slavers;
    return p;
  };
  const enslaved = (m: RivalMember, obedience: number) => {
    m.character.contract = slaveContract('market', 500, obedience, m.greed);
    return m.character as Character & { contract: { obedience: number } };
  };

  it('a battle costs Health, Morale and Obedience, but never the last of their Health', () => {
    const s = start();
    const p = party(s, 3, 8, 100, 1000);
    takeToll(p.members[0], { lowestHp: 0.5, rounds: 8, shortfall: 0 });
    expect(healthOf(p.members[0].character)).toBe(70);
    expect(moraleOf(p.members[0].character)).toBe(90); // 8 rounds: -4, 30 Health: -6
    const c = enslaved(p.members[1], 50);
    takeToll(p.members[1], { lowestHp: 0, rounds: 8, shortfall: 1 });
    expect(c.contract.obedience).toBe(50 - GUILD.slave.obediencePerFight);
    takeToll(p.members[1], { lowestHp: 0, rounds: 8, shortfall: 1 });
    expect(healthOf(c)).toBe(1);
  });

  it('those at home rest or work; those who quested only heal; the party pays its way', () => {
    const s = start();
    s.day = 8;
    const p = party(s, 4, 8, 100, 1000);
    const [worker, hurt, low, away] = p.members.map((m) => m.character);
    hurt.health = 60;
    low.morale = 60;
    away.health = 60;
    rivalDay(s, p, new Set([away.id]), () => 0.99, quiet);
    expect([worker, hurt, low, away].map((c) => [healthOf(c), moraleOf(c)])).toEqual([[100, 97], [75, 100], [100, 75], [65, 100]]);
    expect(p.gold).toBe(1000 + oddJobsGold(8) - 4 * (GUILD.food.common.pricePerPerson + GUILD.inns.standard.pricePerPerson));
  });

  it('a slave\'s Obedience moves toward what their personality gives, and one at 0 Morale walks free', () => {
    const s = start();
    const p = party(s, 4, 8, 100, 1000);
    const c = enslaved(p.members[1], 20);
    rivalDay(s, p, new Set(), () => 0.99, quiet);
    expect(c.contract.obedience).toBeGreaterThan(20);
    c.morale = 0;
    c.health = 1; // so they Recover, and their Morale stays where it is
    rivalDay(s, p, new Set(), () => 0.99, quiet);
    expect(p.members).toHaveLength(3);
    // Out of the hall until they're back at 50 Morale.
    const quit = s.guild.pool.find((a) => a.character.id === c.id)!;
    expect(quit.character.contract).toBeUndefined();
    expect([moraleOf(quit.character), quit.lyingLow]).toEqual([GUILD.condition.quitMorale, true]);
    expect(p.renown).toBe(100 - 8 * GUILD.ranks.quitRenownPerLevel);
  });

  it('a battered party rests, and the fittest go first', () => {
    const s = start();
    const p = party(s, 6, 8, 100, 1000);
    expect(fitToQuest(p)).toBe(true);
    p.members[0].character.health = 40;
    expect(rivalLineup(p)).toHaveLength(MAX_PARTY_SIZE);
    expect(rivalLineup(p)).not.toContain(p.members[0]);
    for (const m of p.members) m.character.health = 60;
    expect(fitToQuest(p)).toBe(false);
  });

  it('with a place free they hire from the hall: near their level, or else someone lower, down to the last one', () => {
    const s = start();
    const p = party(s, 4, 12, 600, 0);
    const [low, near, high] = s.guild.pool.slice(0, 3);
    [low, near, high].forEach((a, i) => { a.character.level = [2, 9, 17][i]; });
    s.guild.pool = [low, near, high];
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members.at(-1)!.character.id).toBe(near.character.id);
    // Nobody left at their level (4 either way): the lower one will do, never someone far above it.
    p.members.pop();
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members.at(-1)!.character.id).toBe(low.character.id);
    p.members.pop();
    rivalHiring(s, p, () => 0, quiet);
    expect([p.members.length, s.guild.pool]).toEqual([4, [high]]);
    // Nothing is kept back for the player.
    high.character.level = 12;
    rivalHiring(s, p, () => 0, quiet);
    expect([p.members.length, s.guild.pool]).toEqual([5, []]);
  });

  it('past a full lineup they only take someone near their level', () => {
    const s = start();
    const p = party(s, 5, 12, 600, 1e6);
    s.guild.pool = s.guild.pool.slice(0, 1);
    s.guild.pool[0].character.level = 2;
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members).toHaveLength(5);
    s.guild.pool[0].character.level = 10;
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members).toHaveLength(6);
  });

  it('leaders run the party\'s gold: no wages or cut, and their savings are part of it; they never leave', () => {
    const s = start();
    s.day = 7;
    const p = party(s, 3, 8, 100, 1000);
    const [lead, other] = p.members.map((m) => m.character);
    delete p.leader;
    lead.level = 9;
    lead.wealth = 300;
    seatLeader(p);
    expect([p.leader, p.gold, wealthOf(lead)]).toEqual([lead.id, 1300, 0]);
    shareReward(p, p.members, 100);
    expect(wealthOf(lead)).toBe(0);
    expect(wealthOf(other)).toBeGreaterThan(0);
    // Payday: everyone but the leader is paid.
    const before = wealthOf(other);
    rivalDay(s, p, new Set(), () => 0.99, quiet);
    expect(wealthOf(lead)).toBe(0);
    expect(wealthOf(other)).toBeGreaterThan(before);
    // At 0 Morale the others walk out; the leader stays, even alone.
    s.day = 8;
    for (const m of p.members) Object.assign(m.character, { morale: 0, health: 1 });
    rivalDay(s, p, new Set(), () => 0.99, quiet);
    expect(p.members.map((m) => m.character.id)).toEqual([lead.id]);
    expect(breakUp(s, p, quiet)).toBe(false);
  });

  it('past a full lineup, renown and gold decide how many more: up to 3', () => {
    const R = GUILD.ranks.renown;
    expect([0, R.C, R.B, R.A, R.S].map(extrasDrawn)).toEqual([0, 1, 2, 3, 3]);
    const hire = (renown: number, gold: number) => {
      const s = start();
      const p = party(s, 5, 3, renown, gold);
      for (let i = 0; i < 10; i++) rivalHiring(s, p, () => 0, quiet);
      return p.members.length;
    };
    expect(hire(R.C - 1, 1e6)).toBe(5);
    expect(hire(R.C, 1e6)).toBe(6);
    expect(hire(R.B, 1e6)).toBe(7);
    expect(hire(R.A, 1e6)).toBe(8);
    expect(hire(R.S, 1e6)).toBe(8);
    // No gold in hand, no extras, however renowned.
    expect(hire(R.S, 0)).toBe(5);
  });

  it('they live as well as they can afford, which moves their Morale', () => {
    const s = start();
    s.day = 8;
    const p = party(s, 4, 8, 100, 0);
    const slave = enslaved(p.members[3], 60);
    p.leader = p.members[0].character.id;
    const slaves = GUILD.food.poor.pricePerPerson + GUILD.lodging.stablesPerPerson;
    const cost = (food: number, night: number) => 3 * (food + night) + slaves;
    const F = GUILD.food;
    const I = GUILD.inns;
    const [poor, common, fine, luxury] = [
      cost(F.poor.pricePerPerson, GUILD.lodging.stablesPerPerson), cost(F.common.pricePerPerson, I.standard.pricePerPerson),
      cost(F.fine.pricePerPerson, I.highEnd.pricePerPerson), cost(F.luxury.pricePerPerson, I.luxury.pricePerPerson),
    ];
    // Four paydays: two members' wages and the slave's tax.
    const reserve = 4 * (rivalTerms(p.members[1]).pay + rivalTerms(p.members[2]).pay + slaveTax(slave));
    const food = (gold: number) => livingOf(p, gold).food;
    expect([poor - 1, poor, 7 * common - 1, 7 * common].map(food)).toEqual(['none', 'poor', 'poor', 'common']);
    expect([28 * fine + reserve - 1, 28 * fine + reserve, 28 * luxury + reserve].map((g) => food(Math.ceil(g)))).toEqual(['common', 'fine', 'luxury']);
    // A day of it, everyone hurt enough to Recover (which leaves Morale alone): what it costs, and what they make of it.
    const day = (gold: number) => {
      p.gold = Math.ceil(gold);
      for (const m of p.members) Object.assign(m.character, { health: 30, morale: 50 });
      rivalDay(s, p, new Set(), () => 0.99, quiet);
      return [Math.ceil(gold) - p.gold, moraleOf(p.members[1].character), moraleOf(slave)];
    };
    expect(day(28 * luxury + reserve)).toEqual([luxury, 56, 50]);
    expect(day(28 * fine + reserve)).toEqual([fine, 53, 50]);
    expect(day(7 * common)).toEqual([common, 50, 50]);
    expect(day(poor)).toEqual([poor, 47, 50]);
    // Not a day of the worst: no food and a night outside, slaves too.
    expect(day(poor - 1)).toEqual([0, 44, 47]);
  });

  it('those that keep slaves buy them at the market, never more than their free members', () => {
    const s = start();
    const p = party(s, 2, 3, 100, 1e6);
    p.slavers = true;
    const stock = s.market.slaves.length;
    expect(stock).toBeGreaterThan(GUILD.market.stock[0] + 1);
    // Only with nobody at their level in the hall.
    const hall = s.guild.pool;
    for (const a of hall) a.character.level = 20;
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members.filter((m) => isSlave(m.character))).toHaveLength(1);
    expect(s.market.slaves).toHaveLength(stock - 1);
    expect(p.gold).toBeLessThan(1e6);
    const bought = p.members[2].character;
    expect([bought.weapon?.quality, bought.armor?.quality]).toEqual(['crude', 'crude']);
    rivalHiring(s, p, () => 0, quiet);
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members).toHaveLength(4);
    // Two free, two slaves: no more until someone free joins.
    hall[0].character.level = 1;
    rivalHiring(s, p, () => 0, quiet);
    expect(p.members.map((m) => isSlave(m.character))).toEqual([false, false, true, true, false]);
  });

  it('on payday, slaves whose tax can\'t be paid are seized and unpaid extras leave; the rest stay on', () => {
    const s = start();
    s.day = 7;
    const p = party(s, 7, 3, 100, 0);
    const c = enslaved(p.members[6], 50);
    c.level = 1;
    p.members[2].character.level = 2; // the lowest free member: the one to go
    const lowest = p.members[2];
    const market = s.market.slaves.length;
    for (const m of p.members) m.character.health = 50; // nobody works, so there's no gold
    rivalDay(s, p, new Set(), () => 0.99, quiet);
    expect(p.members.length).toBe(MAX_PARTY_SIZE);
    expect(p.members).not.toContain(lowest);
    expect(p.members.some((m) => isSlave(m.character))).toBe(false);
    expect(s.market.slaves).toHaveLength(market + 1);
    expect(s.market.slaves.at(-1)!.character).toMatchObject({ id: c.id, weapon: null, armor: null });
  });

  it('with only slaves left, a party breaks up and they go to the market', () => {
    const s = start();
    const p = party(s, 3, 3, 100, 100);
    for (const m of p.members) enslaved(m, 50);
    const market = s.market.slaves.length;
    expect(breakUp(s, p, quiet)).toBe(true);
    expect(s.guild.rivals).not.toContain(p);
    expect(s.market.slaves).toHaveLength(market + 3);
  });

  it('only a minority have slaves, most parties fill their lineup, and none grows past 8', () => {
    let withSlaves = 0;
    let full = 0;
    let all = 0;
    for (const seed of [1, 2]) {
      const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(seed));
      const rng = makeRng(seed * 7);
      for (let d = 0; d < 240; d++) {
        s.day += 1;
        simulateGuildDay(s, rng);
        marketDay(s, rng);
        for (const p of s.guild.rivals) {
          all += 1;
          if (p.members.some((m) => isSlave(m.character))) withSlaves += 1;
          if (p.members.length >= MAX_PARTY_SIZE) full += 1;
          expect(p.members.length).toBeLessThanOrEqual(MAX_PARTY_SIZE + S.maxExtras);
          expect(p.members.some((m) => m.character.id === p.leader && !isSlave(m.character))).toBe(true);
          expect(p.members.filter((m) => isSlave(m.character)).length).toBeLessThan(p.members.length);
        }
      }
      const people = s.guild.rivals.flatMap((p) => p.members.map((m) => m.character));
      expect(people.some((c) => healthOf(c) < 100)).toBe(true);
      expect(people.some((c) => moraleOf(c) < 100)).toBe(true);
      // What they go through isn't the player's to see.
      expect(takeReveals()).toEqual([]);
      // Saves keep all of it.
      const r = parseSave(serializeSave(s));
      if (!r.ok) throw new Error(r.error);
      expect(r.state.guild.rivals).toEqual(s.guild.rivals);
    }
    expect(withSlaves / all).toBeGreaterThan(0.02);
    expect(withSlaves / all).toBeLessThan(0.4);
    expect(full / all).toBeGreaterThan(0.75);
  }, 30000); // a long simulation

  it('the highest-level free member leads, and another takes over when they\'re gone', () => {
    const s = start();
    for (const r of s.guild.rivals) {
      const lead = r.members.find((m) => m.character.id === r.leader)!;
      expect(isSlave(lead.character)).toBe(false);
      for (const m of r.members) if (!isSlave(m.character)) expect(m.character.level).toBeLessThanOrEqual(lead.character.level);
    }
    const p = party(s, 4, 8, 100, 1000);
    const [a, b, c, d] = p.members;
    [a, b, c, d].forEach((m, i) => { m.character.level = [10, 9, 12, 8][i]; });
    enslaved(c, 50); // the highest level, but a slave can't lead
    p.leader = a.character.id;
    const heard: string[] = [];
    // A member who outgrows them doesn't take their place.
    b.character.level = 11;
    seatLeader(p, (t) => heard.push(t));
    expect([p.leader, heard]).toEqual([a.character.id, []]);
    p.members = [b, c, d];
    seatLeader(p, (t) => heard.push(t));
    expect(leaderOf(p)).toBe(b);
    expect([p.leader, heard]).toEqual([b.character.id, [`${b.character.name} now leads ${p.name}.`]]);
  });

  it('party relationship: the average of the leader\'s and the whole party\'s', () => {
    const s = start();
    const rel = (leader: number, ...others: number[]) => {
      const p = party(s, 1 + others.length, 8, 100, 1000);
      [leader, ...others].forEach((r, i) => { p.members[i].character.relationship = r; });
      p.leader = p.members[0].character.id;
      return partyRelationship(p);
    };
    // In a party of two the leader is 75% of it; in one of five, 60%.
    expect(rel(100, 0)).toBe(75);
    expect(rel(0, 100)).toBe(25);
    expect(rel(100, 0, 0, 0, 0)).toBe(60);
    expect(rel(40, 40, 40)).toBe(40);
    expect(rel(0, 0)).toBe(0);
  });

  it('rival parties in a save from before they had gold and a leader get them', () => {
    const s = start();
    const raw = JSON.parse(serializeSave(s));
    for (const p of raw.guild.rivals) {
      delete p.gold;
      delete p.slavers;
      delete p.leader;
    }
    const r = parseSave(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.rivals[0]).not.toHaveProperty('gold');
    expect(leaderOf(r.state.guild.rivals[0])).toBeDefined();
    r.state.day += 1;
    simulateGuildDay(r.state, makeRng(3));
    expect(r.state.guild.rivals.every((p) => p.gold !== undefined && p.members.some((m) => m.character.id === p.leader))).toBe(true);
  });

  it('they refuse a showmatch while their lineup averages more than a 10% battle penalty', () => {
    const s = start();
    const p = party(s, 5, 8, 1000, 1000);
    Object.assign(p, { rank: 'C', lastDay: 0 });
    // Right next to them on the leaderboard.
    Object.assign(s, { rank: 'C', renown: 1001 });
    for (const r of s.guild.rivals) if (r !== p) r.renown = 1;
    for (const m of p.members) m.character.health = 70; // -10% each
    expect(averagePenalty(p)).toBeCloseTo(GUILD.showmatch.maxPenalty);
    expect(showmatchCheck(s, p.id)).toBeNull();
    p.members[0].character.health = 67;
    expect(showmatchCheck(s, p.id)?.short).toBe('They Need Rest');
  });

  it('a showmatch leaves the rival\'s fighters hurt and lower in spirits', () => {
    const s = start();
    const p = party(s, 5, 8, 100, 1000);
    const [a, b] = p.members.map((m) => m.character);
    resolveShowmatch(s, p.id, true, [], 6, [{ id: a.id, lowestHp: 0, fell: true }, { id: b.id, lowestHp: 1, fell: false }]);
    expect(healthOf(a)).toBe(100 - GUILD.condition.maxHealthLoss * GUILD.showmatch.injuryShare);
    expect(healthOf(b)).toBe(100);
    expect(moraleOf(b)).toBe(100 - 3 - GUILD.condition.moraleFailedQuest);
  });
});

describe('relationships live on the adventurer', () => {
  it('a slave sold back to the market keeps their relationship, and has it if bought again', () => {
    const s = start();
    s.gold = 100000;
    const offer = s.market.slaves[0];
    const id = offer.character.id;
    expect(buySlave(s, id)).toBeNull();
    const c = s.party.find((m) => m.id === id)!;
    expect(c.relationship).toBe(slaveRelationship({}, offer.greed));
    c.relationship = 64;
    sellSlave(s, id);
    const back = s.market.slaves.find((o) => o.character.id === id)!;
    expect(back.character.relationship).toBe(64);
    expect(buySlave(s, id)).toBeNull();
    expect(s.party.find((m) => m.id === id)!.relationship).toBe(64);
  });
});

describe('drinks at the guild', () => {
  it('a drink costs guildDrink.price gold and raises relationship by guildDrink.relationship, once a day per adventurer', async () => {
    const { buyGuildDrink, guildDrinkBlock } = await import('../src/game/city');
    const s = start();
    s.gold = 100;
    const D = GUILD.guildDrink;
    expect([D.price, D.relationship]).toEqual([4, 1]);
    const hall = s.guild.pool[0].character;
    const rival = s.guild.rivals[0].members[0].character;
    hall.traits = []; // nobody Friendly or Stubborn
    rival.traits = [];
    expect(buyGuildDrink(s, hall.id)).toBeNull();
    expect(hall.relationship).toBe(1);
    expect(s.gold).toBe(96);
    expect(buyGuildDrink(s, hall.id)).toMatch(/already/);
    expect(buyGuildDrink(s, rival.id)).toBeNull();
    expect(rival.relationship).toBe(1);
    expect(s.gold).toBe(92);
    // The next day, again.
    s.day += 1;
    expect(guildDrinkBlock(s, hall.id)).toBeNull();
    hall.relationship = 100;
    expect(buyGuildDrink(s, hall.id)).toBeNull();
    expect(hall.relationship).toBe(100);
    // Not enough gold; your own character; someone not at the guild.
    s.gold = 3;
    expect(buyGuildDrink(s, rival.id)).toMatch(/Not enough gold/);
    expect(buyGuildDrink(s, s.mainId)).toMatch(/no relationship/);
    expect(buyGuildDrink(s, 'nobody')).toMatch(/no longer at the guild/);
    // Saves keep who had a drink today.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.pool[0].character.drinkDay).toBe(s.day);
  });

  it('your own contract members and slaves can have a drink too, unless they\'re out on the road', async () => {
    const { buyGuildDrink, guildDrinkBlock } = await import('../src/game/city');
    const { joinParty, memberContract, openingTerms } = await import('../src/game/contracts');
    const s = start();
    s.gold = 100;
    const c = joinParty(s, s.guild.pool[0], memberContract(openingTerms(2, 1), s.day, 1));
    c.traits = [];
    c.relationship = 30;
    s.travel = { members: [c.id] } as unknown as GameState['travel'];
    expect(guildDrinkBlock(s, c.id)).toMatch(/out on the road/);
    delete s.travel;
    expect(buyGuildDrink(s, c.id)).toBeNull();
    expect(c.relationship).toBe(30 + GUILD.guildDrink.relationship);
    expect(s.gold).toBe(100 - GUILD.guildDrink.price);
    expect(buyGuildDrink(s, c.id)).toMatch(/already/);
  });
});
