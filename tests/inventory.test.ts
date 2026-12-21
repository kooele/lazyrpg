// The party's stash, and gear that only fits the person it was made for (Manage Party > Equipment).
import { describe, expect, it } from 'vitest';
import type { Character, GameState } from '../src/data/types';
import { createCharacter, deriveStats, makeRng } from '../src/game/character';
import { newCampaign, sellSlave } from '../src/game/city';
import { leaveParty } from '../src/game/contracts';
import { gear } from '../src/game/gear';
import { addItem, equipItem, itemName, itemValue, madeFor, sortItems, stacks, statChanges, takeGear } from '../src/game/inventory';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));

function join(state: GameState, contract: Character['contract'], unarmed = false): Character {
  const c = randomAdventurer(3, makeRng(state.party.length + 7), { unarmed });
  c.contract = contract;
  state.party.push(c);
  return c;
}
const contractMember = (state: GameState) => join(state, { type: 'contract', basePay: 100, lootPct: 10, termWeeks: 4, startDay: 1, endDay: 29, greed: 1 });
const slave = (state: GameState) => join(state, { type: 'slave', price: 800, origin: 'market', obedience: 60 }, true);

describe('the stash', () => {
  it('starts empty; items are named, valued and sorted (weapons, then armor, best first)', () => {
    const s = start();
    expect(s.inventory).toEqual([]);
    addItem(s, 'armor', gear('plate', 'common'));
    addItem(s, 'weapon', gear('spear', 'crude'));
    addItem(s, 'weapon', gear('staff', 'fine'));
    addItem(s, 'weapon', gear('staff', 'masterwork'));
    expect(sortItems(s.inventory).map(itemName)).toEqual(['Crude Spear', 'Masterwork Staff', 'Fine Staff', 'Common Plate']); // equipment.json order: Spear before Staff
    // Used gear sells for half of what the Smithy asks.
    expect(s.inventory.map(itemValue)).toEqual([50, 10, 250, 1250]);
    expect(new Set(s.inventory.map((i) => i.id)).size).toBe(4);
  });

  it('the main character swaps between the pieces made for them: the old one goes to the stash, still theirs', () => {
    const s = start();
    const main = s.party[0];
    const fine = addItem(s, 'weapon', gear('greatsword', 'fine'), main.id);
    expect(madeFor(s, fine)).toBe(main);
    const before = deriveStats(main).pAtk;
    expect(statChanges(main, fine).find((x) => x.key === 'pAtk')).toEqual({ key: 'pAtk', before, after: Math.round((100 + 80) * 1.2) });
    expect(equipItem(s, main.id, fine.id)).toBeNull();
    expect(main.weapon).toEqual({ type: 'greatsword', quality: 'fine' });
    expect(s.inventory.map(itemName)).toEqual(['Crude Sword and Shield']);
    expect(equipItem(s, main.id, fine.id)).toMatch(/no longer in the stash/);
    expect(equipItem(s, main.id, s.inventory[0].id)).toBeNull();
    expect(s.inventory.map(itemName)).toEqual(['Fine Greatsword']);
  });

  it("gear only fits the person it was made for: looted gear fits nobody, and members can't trade", () => {
    const s = start();
    const main = s.party[0];
    const c = contractMember(s);
    const looted = addItem(s, 'armor', gear('plate', 'fine'));
    const mine = addItem(s, 'weapon', gear('longbow', 'fine'), main.id);
    expect(madeFor(s, looted)).toBeUndefined();
    for (const m of [main, c]) expect(equipItem(s, m.id, looted.id)).toMatch(/doesn't fit/);
    expect(equipItem(s, c.id, mine.id)).toMatch(new RegExp(`doesn't fit ${c.name}`));
    expect(s.inventory).toEqual([looted, mine]);
    // The same piece for someone else is another stack.
    addItem(s, 'weapon', gear('longbow', 'fine'));
    expect(stacks(s.inventory).map((x) => x.count)).toEqual([1, 1, 1]);
  });

  it('a contract member who leaves takes their gear with them', () => {
    const s = start();
    const c = contractMember(s);
    c.armor = gear('plate', 'fine');
    const { weapon, armor } = c;
    leaveParty(s, c);
    expect(s.inventory).toEqual([]);
    const back = s.guild.pool.find((a) => a.character.id === c.id)!.character;
    expect([back.weapon, back.armor]).toEqual([weapon, armor]);
  });

  it('a slave is sold without their gear', () => {
    const s = start();
    const sv = slave(s);
    sv.weapon = gear('longbow', 'common');
    sellSlave(s, sv.id);
    expect(s.inventory.map(itemName)).toEqual(['Common Longbow']);
    const offer = s.market.slaves.find((o) => o.character.id === sv.id)!;
    expect(offer.character.weapon).toBeNull();
  });

  it("what someone who's gone wore fits nobody else", () => {
    const s = start();
    const sv = slave(s);
    sv.weapon = gear('longbow', 'common');
    sv.armor = gear('leather');
    expect(takeGear(s, sv).map(itemName)).toEqual(['Common Longbow', 'Crude Leather']);
    expect([sv.weapon, sv.armor]).toEqual([null, null]);
    expect(s.inventory.map((i) => madeFor(s, i))).toEqual([undefined, undefined]);
  });

  it('survives a save and load; bad items are rejected', () => {
    const s = start();
    addItem(s, 'weapon', gear('dagger', 'masterwork'));
    const plate = addItem(s, 'armor', gear('plate'), s.mainId);
    equipItem(s, s.mainId, plate.id);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.inventory).toEqual(s.inventory);
    expect(r.ok && r.state.party[0].armor).toEqual({ type: 'plate', quality: 'crude' });
    const file = JSON.parse(serializeSave(s));
    file.inventory[0].quality = 'goblin';
    const bad = parseSave(JSON.stringify(file));
    expect(!bad.ok && bad.error).toMatch(/inventory\[0\].quality/);
  });

  it('a 0.4 save from before gear was made to fit still loads: members keep what they wear, loose orders are refunded', () => {
    const s = start();
    const c = contractMember(s);
    s.gold = 100;
    s.renown = 5;
    const file = JSON.parse(serializeSave(s));
    const old = file.party.find((m: { id: string }) => m.id === c.id);
    old.wealth = 10;
    old.weapon = { type: 'longbow', quality: 'fine', issued: true };
    old.armor = null;
    old.ownGear = { weapon: { type: 'spear', quality: 'common' }, armor: { type: 'mail', quality: 'crude' } };
    file.smithyOrders = [{ id: 'o_old', kind: 'weapon', type: 'staff', quality: 'fine', worked: 1, paid: 500, day: 1, rush: 40 }];
    const r = parseSave(JSON.stringify(file));
    if (!r.ok) throw new Error(r.error);
    const m = r.state.party.find((x) => x.id === c.id)!;
    expect([m.weapon, m.armor, m.wealth]).toEqual([{ type: 'longbow', quality: 'fine' }, { type: 'mail', quality: 'crude' }, 60]);
    expect([r.state.smithyOrders, r.state.gold, r.state.renown]).toEqual([[], 600, 45]);
  });
});
