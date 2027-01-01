// How adventurers spend their days: the rules the guild hall and Auto (Manage Party) share, and what work costs.
import { describe, expect, it } from 'vitest';
import { GUILD, SCHEDULES, minorQuestsPay } from '../src/data/guild';
import type { Character, FreeAdventurer, GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, dayIncome, endDay, forecastNight, guildDrinkBlock, moraleDepartures, newCampaign, recruitBlock } from '../src/game/city';
import { hallOf, joinParty, leaveParty, memberContract } from '../src/game/contracts';
import { simulateGuildDay } from '../src/game/guild';
import { activityOf, healthOf, moraleOf, ownActivity, scheduleOf } from '../src/game/condition';
import { makeLoot } from '../src/game/inventory';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { takeReveals } from '../src/game/traits';
import { hallDay, wealthOf } from '../src/game/wealth';

const S = GUILD.schedule;

function start(): GameState {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
  s.gold = 10000;
  return s;
}
/** A slave on Auto, obedient unless told otherwise, without traits. */
function member(s: GameState, obedience = 60): Character {
  const c = randomAdventurer(3, makeRng(s.party.length + 3), { unarmed: true });
  delete c.traits;
  delete c.hiddenTraits;
  c.contract = { type: 'slave', price: 800, origin: 'market', obedience };
  c.relationship = 50;
  s.party.push(c);
  s.schedule[c.id] = 'auto';
  return c;
}
const stock = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) s.marketplace.push(makeLoot('material', `Pelt ${i}`, 10, 'test'));
};
const at = (health: number, morale: number, traits?: Character['traits']) => ({ ...createCharacter('A', '#3d7be0', 'sword_shield'), health, morale, traits });
const free = (character: Character): FreeAdventurer => ({ character, greed: 1, patience: 3, refusedUntil: 0 });

describe('how adventurers spend their days', () => {
  it('everyone starts at 100 Morale', () => {
    expect(moraleOf(start().party[0])).toBe(100);
  });

  it('Recover when it cuts the battle penalty more than a Day Off, a Day Off at 85 Morale or less, else work', () => {
    expect(ownActivity(at(100, 100))).toBe('minorQuests');
    expect(ownActivity(at(100, 86))).toBe('minorQuests');
    expect(ownActivity(at(100, 85))).toBe('dayOff');
    // Hurt: Recover does more for them.
    expect(ownActivity(at(60, 100))).toBe('recover');
    expect(ownActivity(at(80, 80))).toBe('recover');
    expect(ownActivity(at(40, 40))).toBe('recover');
    // A scratch the night heals anyway: nothing to choose between the two, so they work.
    expect(ownActivity(at(95, 100))).toBe('minorQuests');
    // Lower in spirits than hurt: a Day Off does more, but only at 85 Morale or less do they take one.
    expect(ownActivity(at(90, 70))).toBe('dayOff');
    expect(ownActivity(at(90, 40))).toBe('dayOff');
    expect(ownActivity(at(90, 85))).toBe('dayOff');
    expect(ownActivity(at(90, 86))).toBe('minorQuests');
    // Traits count: a Restless adventurer gets only 5 Morale from a Day Off.
    expect(ownActivity(at(90, 70, ['restless']))).toBe('recover');
  });

  it('a day of Minor Quests or at the stall costs 3 Morale; Training doesn\'t; Restless gain from all of them', () => {
    for (const [act, after] of [['minorQuests', 87], ['marketplace', 87], ['training', 90], ['recover', 90], ['dayOff', 100]] as const) {
      const s = start();
      const main = s.party[0];
      main.morale = 90;
      s.schedule[main.id] = act;
      endDay(s, makeRng(1));
      expect(moraleOf(main), act).toBe(after);
    }
    for (const act of ['minorQuests', 'marketplace', 'training'] as const) {
      const s = start();
      const main = s.party[0];
      main.morale = 90;
      main.traits = ['restless'];
      s.schedule[main.id] = act;
      endDay(s, makeRng(1));
      expect(moraleOf(main), act).toBe(93);
    }
  });
});

describe('Auto', () => {
  it('works on Minor Quests with nothing to sell, and stays on Auto as the days pass', () => {
    const s = start();
    const main = s.party[0];
    // Everyone starts on Auto.
    expect(scheduleOf(s, main)).toBe('auto');
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      seen.push(activityOf(s, main));
      endDay(s, makeRng(i));
    }
    // 100, 97, 94, 91, 88, then 85: a Day Off, and back to work at 100.
    expect(seen).toEqual(['minorQuests', 'minorQuests', 'minorQuests', 'minorQuests', 'minorQuests', 'dayOff', 'minorQuests', 'minorQuests']);
    main.health = 80;
    main.morale = 100;
    expect(activityOf(s, main)).toBe('recover');
    endDay(s, makeRng(1));
    endDay(s, makeRng(1));
    expect(healthOf(main)).toBe(100);
    expect(scheduleOf(s, main)).toBe('auto');
  });

  it('sends only as many to the Marketplace as there are items to sell; the rest do Minor Quests', () => {
    const s = start();
    s.schedule[s.mainId] = 'training';
    const [a, b, c] = [member(s), member(s), member(s)];
    const plan = () => [a, b, c].map((m) => activityOf(s, m));
    expect(plan()).toEqual(['minorQuests', 'minorQuests', 'minorQuests']);
    stock(s, 1);
    expect(plan()).toEqual(['marketplace', 'minorQuests', 'minorQuests']);
    stock(s, 2);
    expect(plan()).toEqual(['marketplace', 'marketplace', 'minorQuests']);
    // Someone set to Marketplace duty goes first, wherever they are in the party.
    s.schedule[c.id] = 'marketplace';
    expect(plan()).toEqual(['marketplace', 'minorQuests', 'marketplace']);
    // One who rests, or is away on a quest, leaves the stall to the next.
    a.morale = 50;
    expect(plan()).toEqual(['dayOff', 'marketplace', 'marketplace']);
    a.morale = 100;
    s.lastQuestDay = s.day;
    s.questMembers = [c.id];
    expect(plan().slice(0, 2)).toEqual(['marketplace', 'marketplace']);
  });

  it('the day goes as the forecast said', () => {
    const s = start();
    s.schedule[s.mainId] = 'auto';
    member(s);
    member(s);
    stock(s, 3);
    const income = dayIncome(s);
    expect(income.marketplace).toMatchObject({ items: 3, gold: 30 });
    expect(income.minorQuests.gold).toBe(minorQuestsPay(3));
    const f = forecastNight(s);
    const gold = s.gold;
    endDay(s, makeRng(4));
    expect(s.gold).toBe(gold + f.income - f.total);
    expect(s.marketplace).toEqual([]);
  });

  it('a slave too unruly to work takes days off', () => {
    const s = start();
    const c = member(s, GUILD.slave.workObedience - 1);
    stock(s, 5);
    expect(activityOf(s, c)).toBe('dayOff');
    c.health = 50;
    expect(activityOf(s, c)).toBe('recover');
  });

  it('doesn\'t give a hidden trait away', () => {
    const s = start();
    const c = member(s);
    Object.assign(c, { health: 90, morale: 70, traits: ['restless'], hiddenTraits: ['restless'] });
    expect(activityOf(s, c)).toBe('dayOff');
    delete c.hiddenTraits;
    expect(activityOf(s, c)).toBe('recover');
  });

  it('survives a save, like every other schedule', () => {
    for (const a of SCHEDULES) {
      const s = start();
      s.schedule[s.mainId] = a;
      const r = parseSave(serializeSave(s));
      if (!r.ok) throw new Error(r.error);
      expect(r.state.schedule[s.mainId]).toBe(a);
    }
  });
});

describe('days in the guild hall', () => {
  it('the hurt recover, the low-spirited take a day off, and only those who work are paid', () => {
    const day = (health: number, morale: number) => {
      const a = free({ ...at(health, morale), wealth: 100 });
      hallDay(a);
      return { health: healthOf(a.character), morale: moraleOf(a.character), wealth: wealthOf(a.character) };
    };
    const worked = day(100, 100);
    const off = day(100, 60);
    const hurt = day(60, 100);
    expect(worked).toMatchObject({ health: 100, morale: 100 - S.workMorale });
    expect(off).toMatchObject({ health: 100, morale: 60 + S.dayOffMorale });
    expect(hurt).toMatchObject({ health: 60 + GUILD.condition.healthPerDay * S.recoverMultiplier, morale: 100 });
    expect(worked.wealth - off.wealth).toBe(minorQuestsPay(1));
    expect(hurt.wealth).toBe(off.wealth);
    // Food and lodging are paid on every one of those days.
    expect(off.wealth).toBeLessThan(100);
  });

  it('someone who left the party in a bad way gets back on their feet, and to work', () => {
    const s = start();
    const a = free(at(10, 0));
    s.guild.pool = [a];
    advanceDays(s, 1, makeRng(2));
    // No rival party signs them at such low Morale: they rest in the hall.
    expect(s.guild.pool).toContain(a);
    expect(healthOf(a.character)).toBe(25);
    for (let i = 0; i < 25; i++) hallDay(a);
    expect(healthOf(a.character)).toBe(100);
    expect(moraleOf(a.character)).toBeGreaterThanOrEqual(S.autoDayOffMorale - S.workMorale);
  });

  it('someone who quits at 0 Morale gets 25 back, and stays out of the hall until they\'re at 50', () => {
    const s = start();
    s.guild.rivals = [];
    const c = joinParty(s, s.guild.pool[0], memberContract({ basePay: 10, lootPct: 10, termWeeks: 6 }, s.day, 1));
    Object.assign(c, { health: 100, morale: 0, traits: undefined, hiddenTraits: undefined, relationship: 50 });
    moraleDepartures(s);
    const a = s.guild.pool.find((x) => x.character.id === c.id)!;
    expect(moraleOf(a.character)).toBe(25);
    // Nobody can find them: not to hire, for good or not, nor to buy them a drink.
    const seen = () => hallOf(s).includes(a);
    expect(seen()).toBe(false);
    expect(recruitBlock(s, c.id)).toMatch(/no longer/i);
    expect(guildDrinkBlock(s, c.id)).toMatch(/no longer/i);
    // Saves keep them out of sight.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.guild.pool.find((x) => x.character.id === c.id)!.lyingLow).toBe(true);
    // Their days go on: a Day Off each, 25, 40, then 55.
    const days: [number, boolean][] = [];
    for (let i = 0; i < 2; i++) {
      s.day += 1;
      simulateGuildDay(s, () => 0.99);
      days.push([moraleOf(a.character), seen()]);
    }
    expect(days).toEqual([[40, false], [55, true]]);
  });

  it('someone who quits in good spirits, or is released, goes straight to the hall', () => {
    const s = start();
    const leave = (morale: number, quits: boolean) => {
      const c = joinParty(s, s.guild.pool[0], memberContract({ basePay: 10, lootPct: 10, termWeeks: 6 }, s.day, 1));
      c.morale = morale;
      leaveParty(s, c, 1, quits);
      const a = s.guild.pool.at(-1)!;
      return [moraleOf(a.character), hallOf(s).includes(a)];
    };
    expect(leave(60, true)).toEqual([60, true]);
    expect(leave(30, true)).toEqual([30, false]); // over their pay, say: no Morale back
    expect(leave(30, false)).toEqual([30, true]);
  });

  it('reveals none of their hidden traits', () => {
    takeReveals();
    for (const [health, morale] of [[100, 100], [100, 50], [50, 100]]) {
      const c = at(health, morale, ['restless', 'apathetic', 'hardy', 'handy']);
      c.hiddenTraits = [...c.traits!];
      hallDay(free(c));
      expect(c.hiddenTraits).toEqual(['restless', 'apathetic', 'hardy', 'handy']);
    }
    expect(takeReveals()).toEqual([]);
  });
});
