// Adventurers' personal wealth: earned from their pay, spent on upgrading their own gear at the Smithy.
import { describe, expect, it } from 'vitest';
import { GUILD, oddJobsGold } from '../src/data/guild';
import type { Character, GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDay, newCampaign, releaseCompanion, resolveQuest, acceptQuest, canTakeQuest } from '../src/game/city';
import { companionContract, joinParty, leaveParty } from '../src/game/contracts';
import { addItem, equipItem } from '../src/game/inventory';
import { parseSave, serializeSave } from '../src/game/save';
import { cancelOrder, smithyDay } from '../src/game/smithy';
import { hallDay, livingCost, nextUpgrade, upgradeChance, pendingUpgrade, startingWealth, tierOfGold, wealthDay, wealthDemand, wealthOf, wealthWord } from '../src/game/wealth';
import { gear } from '../src/game/gear';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

/** A contract member at 70 gold a week, in Crude gear, with no wealth. */
function member(s: GameState): Character {
  const c = joinParty(s, s.guild.pool[0], companionContract({ basePay: 70, lootPct: 10, termWeeks: 4 }, s.day, 1));
  c.weapon = gear('spear');
  c.armor = gear('leather');
  delete c.ownGear;
  delete c.wealth;
  return c;
}

/** An rng that always buys when there's any chance. */
const sure = () => 0;

describe('personal wealth', () => {
  it('free adventurers arrive with about wealth.startingPerLevel x level', () => {
    const s = start();
    expect(s.guild.pool.length).toBeGreaterThan(0);
    const [lo, hi] = GUILD.wealth.startingSpread;
    for (const a of s.guild.pool) {
      const usual = startingWealth(a.character.level);
      expect(a.character.wealth).toBeGreaterThanOrEqual(Math.floor(usual * lo));
      expect(a.character.wealth).toBeLessThanOrEqual(Math.ceil(usual * hi));
    }
    expect(startingWealth(4)).toBe(4 * GUILD.wealth.startingPerLevel);
  });

  it('wealth shows as a tier, not a number', () => {
    expect(wealthWord({ wealth: 0 })).toBe('Destitute');
    expect(wealthWord({})).toBe('Destitute');
    expect(wealthWord({ wealth: 100 })).toBe('Poor');
    expect(wealthWord({ wealth: 1e7 })).toBe('Rich');
    expect(wealthDemand({ wealth: 0 })).toBeLessThan(wealthDemand({ wealth: 1e7 }));
  });

  it('out of work in the guild hall, they live on odd jobs and pay their own food and lodging', () => {
    const a = { character: { wealth: 30, level: 1 } as Character, greed: 1, patience: 3, refusedUntil: 0 };
    // Destitute: poor food and the stables.
    hallDay(a);
    expect(a.character.wealth).toBe(30 + oddJobsGold(1) - livingCost(tierOfGold(30 + oddJobsGold(1))));
    expect(livingCost(tierOfGold(0))).toBe(GUILD.food.poor.pricePerPerson + GUILD.lodging.stablesPerPerson);
    // The rich live well, and a low-level one slowly spends it.
    const rich = { ...a, character: { wealth: 100000, level: 1 } as Character };
    hallDay(rich);
    expect(rich.character.wealth).toBeLessThan(100000);
    expect(livingCost(tierOfGold(100000))).toBe(GUILD.food.luxury.pricePerPerson + GUILD.inns.luxury.pricePerPerson);
    // Never below 0.
    const broke = { ...a, character: { wealth: 0, level: 1 } as Character };
    for (let i = 0; i < 10; i++) hallDay(broke);
    expect(broke.character.wealth).toBeGreaterThanOrEqual(0);
  });

  it('wages they are paid go to their wealth', () => {
    const s = start();
    const c = member(s);
    s.gold = 10000;
    while (s.day % 7 !== 6) advanceDay(s, makeRng(2), 'city');
    c.contract = { ...c.contract!, startDay: s.day - 7 } as never;
    // Keep them from spending it: nothing left to upgrade.
    c.weapon = gear('spear', 'masterwork');
    c.armor = gear('leather', 'masterwork');
    advanceDay(s, makeRng(2), 'city');
    expect(wealthOf(c)).toBe(70);
  });

  it('a loot cut goes to their wealth; the leader has none and takes no cut', () => {
    const s = start();
    const c = member(s);
    s.lineup = [s.mainId, c.id];
    acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
    s.quest!.days = 1;
    const reward = s.quest!.reward;
    const gold = s.gold;
    resolveQuest(s, 'victory', makeRng(3));
    expect(wealthOf(c)).toBe(Math.round(reward * 0.1));
    expect(s.gold).toBe(gold + reward - Math.round(reward * 0.1));
    expect(s.party[0].wealth).toBeUndefined();
    // Nothing to spend: they never upgrade their gear on their own.
    s.party[0].wealth = 1000;
    expect(wealthDay(s, sure).join(' ')).not.toContain(s.party[0].name);
  });

  it('releasing a member pays them, and they keep their wealth in the guild hall', () => {
    const s = start();
    const c = member(s);
    s.gold = 10000;
    const gold = s.gold;
    expect(releaseCompanion(s, c.id)).toBeNull();
    const back = s.guild.pool.find((a) => a.character.id === c.id)!;
    expect(back.character.wealth).toBe(gold - s.gold);
  });

  it('the chance to buy an upgrade falls with how much of their wealth it takes', () => {
    expect(upgradeChance(100, 99)).toBe(0);
    expect(upgradeChance(100, 100)).toBe(0);
    expect(upgradeChance(100, 200)).toBeCloseTo(0.5 ** GUILD.wealth.upgradeChanceExponent);
    expect(upgradeChance(100, 1000)).toBeGreaterThan(upgradeChance(100, 200));
    // A roll above the chance: they keep saving.
    const s = start();
    const c = member(s);
    c.wealth = 200;
    expect(wealthDay(s, () => 0.99)).toEqual([]);
    expect(wealthOf(c)).toBe(200);
  });

  it('they upgrade the cheaper of their own pieces one quality, on the spot for Crude and Common', () => {
    const s = start();
    const c = member(s);
    expect(nextUpgrade(c)).toMatchObject({ kind: 'weapon', quality: 'common', price: 100, ordered: false });
    c.wealth = 99;
    expect(wealthDay(s, sure).filter((t) => t.includes(c.name))).toEqual([]);
    c.wealth = 250;
    expect(wealthDay(s, sure).join(' ')).toContain(`${c.name} bought a Common Spear`);
    expect(c.weapon).toEqual({ type: 'spear', quality: 'common' });
    expect(wealthOf(c)).toBe(150);
    // One a day: the armor waits for the next End Day.
    expect(c.armor).toEqual({ type: 'leather', quality: 'crude' });
    wealthDay(s, sure);
    expect(c.armor).toEqual({ type: 'leather', quality: 'common' });
    expect(wealthOf(c)).toBe(50);
  });

  it('Fine and up are ordered from the Smithy and delivered to them; the party can\'t cancel them', () => {
    const s = start();
    const c = member(s);
    c.weapon = gear('spear', 'common');
    c.armor = gear('leather', 'masterwork');
    c.wealth = 600;
    expect(wealthDay(s, sure).join(' ')).toContain(`${c.name} ordered a Fine Spear`);
    expect(wealthOf(c)).toBe(100);
    const o = pendingUpgrade(s, c)!;
    expect(o.owner).toBe(c.id);
    expect(cancelOrder(s, o.id)).toMatch(/own money/);
    // No second order while one is open.
    c.wealth = 5000;
    wealthDay(s, sure);
    expect(s.smithyOrders.filter((x) => x.owner === c.id)).toHaveLength(1);
    // Saves keep the order's owner and the wealth.
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.smithyOrders[0].owner).toBe(c.id);
    expect(r.state.party.find((m) => m.id === c.id)!.wealth).toBe(5000);
    for (let i = 0; i < 5; i++) smithyDay(s);
    expect(c.weapon).toEqual({ type: 'spear', quality: 'fine' });
    expect(s.inventory).toEqual([]);
  });

  it('a member wearing stash gear upgrades their own piece in their pack', () => {
    const s = start();
    const c = member(s);
    const axe = addItem(s, 'weapon', gear('greatsword', 'fine'));
    expect(equipItem(s, c.id, axe.id)).toBeNull();
    expect(c.ownGear?.weapon).toEqual({ type: 'spear', quality: 'crude' });
    c.wealth = 200;
    wealthDay(s, sure);
    expect(c.ownGear?.weapon).toEqual({ type: 'spear', quality: 'common' });
    expect(c.weapon).toEqual({ type: 'greatsword', quality: 'fine', issued: true });
  });

  it('an order for someone who has left the party still reaches them in the guild hall', () => {
    const s = start();
    const c = member(s);
    c.weapon = gear('spear', 'common');
    c.armor = gear('leather', 'masterwork');
    c.wealth = 1000;
    wealthDay(s, sure);
    leaveParty(s, c);
    for (let i = 0; i < 5; i++) smithyDay(s);
    expect(s.guild.pool.find((a) => a.character.id === c.id)!.character.weapon).toEqual({ type: 'spear', quality: 'fine' });
  });

  it('older saves: hall adventurers get their starting wealth, members none', () => {
    const s = start();
    const raw = JSON.parse(serializeSave(s));
    for (const a of raw.guild.pool) delete a.character.wealth;
    const r = parseSave(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.error);
    for (const a of r.state.guild.pool) expect(a.character.wealth).toBe(startingWealth(a.character.level));
    expect(r.state.party[0].wealth).toBeUndefined();
  });
});
