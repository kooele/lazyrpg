// Rival parties as full adventurers: pay and cuts into their own wealth, gear upgrades, real level-ups, saves.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import type { GameState } from '../src/data/types';
import { createCharacter, freePoints, makeRng } from '../src/game/character';
import { buySlave, newCampaign, sellSlave } from '../src/game/city';
import { companionExpectations, talentPriceFactor } from '../src/game/contracts';
import { rivalFighters, simulateGuildDay } from '../src/game/guild';
import { gear } from '../src/game/gear';
import { parseSave, serializeSave } from '../src/game/save';
import { wealthOf } from '../src/game/wealth';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

describe('rival parties', () => {
  it('are made of full adventurers with talents, skills, gear, wealth and a personality', () => {
    const s = start();
    const members = s.guild.rivals.flatMap((p) => p.members);
    expect(members.length).toBeGreaterThan(20);
    for (const m of members) {
      expect(m.character.id).toBeTruthy();
      expect(m.character.weapon).toBeTruthy();
      expect(m.character.talents).toBeTruthy();
      expect(wealthOf(m.character)).toBeGreaterThan(0);
      expect(m.greed).toBeGreaterThanOrEqual(0.8);
      expect(freePoints(m.character)).toBe(0);
    }
    // The strength model sees them as they are.
    expect(rivalFighters(s.guild.rivals[0])).toHaveLength(s.guild.rivals[0].members.length);
  });

  it('members are paid every 7th day (what they\'d ask of a party) and spend it on their gear', () => {
    const s = start();
    const p = s.guild.rivals[0];
    const m = p.members[0];
    m.character.weapon = gear(m.character.weapon!.type, 'masterwork');
    m.character.armor = gear('leather', 'masterwork');
    m.character.wealth = 0;
    while ((s.day + 1) % 7 !== 0) s.day += 1;
    s.day += 1;
    simulateGuildDay(s, () => 0.99); // nobody quests, retires or dies
    if (!s.guild.rivals.includes(p) || !p.members.includes(m)) return; // the party broke up (can't with rng 0.99)
    const pay = companionExpectations(m.character.level, m.greed, GUILD.companion.terms[0], 0, talentPriceFactor(m.character), 0).pay;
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

  it('saves keep rival members whole; older saves\' name-and-level members become adventurers', () => {
    const s = start();
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.rivals).toEqual(s.guild.rivals);
    const raw = JSON.parse(serializeSave(s));
    raw.guild.rivals[0].members = [{ name: 'Old Timer', level: 7, weaponId: 'spear', relationship: 20 }, { name: 'Greedy Gus', level: 3, weaponId: 'longbow', greed: 1.2 }];
    const o = parseSave(JSON.stringify(raw));
    if (!o.ok) throw new Error(o.error);
    const [a, b] = o.state.guild.rivals[0].members;
    expect(a.character).toMatchObject({ name: 'Old Timer', level: 7, relationship: 20 });
    expect(a.character.weapon?.type).toBe('spear');
    expect(a.greed).toBe(1);
    expect(b.character).toMatchObject({ name: 'Greedy Gus', level: 3 });
    expect(b.greed).toBe(1.2);
    expect(freePoints(a.character)).toBe(0);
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
    expect(c.relationship).toBe(GUILD.slave.startingRelationship);
    c.relationship = 64;
    sellSlave(s, id);
    const back = s.market.slaves.find((o) => o.character.id === id)!;
    expect(back.character.relationship).toBe(64);
    expect(buySlave(s, id)).toBeNull();
    expect(s.party.find((m) => m.id === id)!.relationship).toBe(64);
  });

  it('older saves: a contract\'s relationship moves onto the adventurer', () => {
    const s = start();
    const raw = JSON.parse(serializeSave(s));
    const main = raw.party[0];
    raw.party.push({ ...JSON.parse(JSON.stringify(main)), id: 'c_old', name: 'Oldie', contract: { type: 'companion', basePay: 50, lootPct: 5, foodLodging: true, termWeeks: 4, startDay: 0, endDay: 28, relationship: 42, greed: 1 } });
    raw.party.push({ ...JSON.parse(JSON.stringify(main)), id: 'c_slv', name: 'Slavey', contract: { type: 'slave', price: 500, origin: 'market', relationship: 55, obedience: 50 } });
    raw.guild.pool[0].relationship = 30;
    const r = parseSave(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.party.find((m) => m.id === 'c_old')!.relationship).toBe(42);
    expect(r.state.party.find((m) => m.id === 'c_slv')!.relationship).toBe(55);
    expect(r.state.guild.pool[0].character.relationship).toBe(30);
    expect(r.state.party.find((m) => m.id === 'c_old')!.contract).not.toHaveProperty('relationship');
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
    // Not enough gold; someone not at the guild.
    s.gold = 3;
    expect(buyGuildDrink(s, rival.id)).toMatch(/Not enough gold/);
    expect(buyGuildDrink(s, s.mainId)).toMatch(/no longer at the guild/);
    // Saves keep who had a drink today.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.pool[0].character.drinkDay).toBe(s.day);
  });
});
