// The Smithy: Crude and Common gear on the spot, Fine and Masterwork to order, three orders worked at a time, each piece made
// for one member.
import { describe, expect, it } from 'vitest';
import { SMITHY } from '../src/data/content';
import type { GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, newCampaign } from '../src/game/city';
import { handOverText, type HandOver } from '../src/game/gifts';
import { equipItem, itemName, madeFor, statChanges } from '../src/game/inventory';
import { randomAdventurer } from '../src/game/people';
import { CITY_NODE } from '../src/data/region';
import { returnHome } from '../src/game/travel';
import { buyGear, buyOptions, cancelOrder, fitBlock, inProgress, isReady, orderDays, orderEtas, orderGear, orderOptions, rushBlock, rushCost, rushOrder, smithyDay } from '../src/game/smithy';
import { parseSave, serializeSave } from '../src/game/save';

const start = (gold = 10000): GameState => {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword'), 'Testers', makeRng(1));
  s.gold = gold;
  return s;
};

describe('the Smithy', () => {
  it('sells Crude gear for 20 and Common for 100, and takes Fine (500, 5 days) and Masterwork (2500, 25 days) orders, 3 at a time', () => {
    expect(buyOptions()).toEqual([{ quality: 'crude', price: 20 }, { quality: 'common', price: 100 }]);
    expect(buyOptions(0.6)).toEqual([{ quality: 'crude', price: 12 }, { quality: 'common', price: 60 }]);
    expect(orderOptions()).toEqual([
      { quality: 'fine', price: 500, days: 5, rush: { days: 2, renown: 40 } },
      { quality: 'masterwork', price: 2500, days: 25, rush: { days: 10, renown: 200 } },
    ]);
    expect(SMITHY.workers).toBe(3);
  });

  it('a Crude or Common piece is made on the spot and worn at once; the old one goes to the stash', () => {
    const s = start(150);
    expect(buyGear(s, s.mainId, 'weapon', 'greatsword', 'common')).toMatchObject({ given: 'Common Greatsword', kept: 'Crude Sword' });
    expect(buyGear(s, s.mainId, 'armor', 'plate', 'common')).toMatch(/Not enough gold/);
    expect(buyGear(s, s.mainId, 'weapon', 'spear', 'crude')).toMatchObject({ given: 'Crude Spear', kept: 'Common Greatsword' });
    expect(s.gold).toBe(30);
    expect(s.party[0].weapon).toEqual({ type: 'spear', quality: 'crude' });
    expect(s.inventory.map(itemName)).toEqual(['Crude Sword', 'Common Greatsword']);
    expect(s.inventory.every((i) => madeFor(s, i) === s.party[0])).toBe(true);
    expect(buyGear(s, s.mainId, 'weapon', 'unarmed', 'crude')).toMatch(/doesn't make/);
    expect(buyGear(s, s.mainId, 'weapon', 'spear', 'fine')).toMatch(/on the spot/);
  });

  it('orders are paid up front and are put on after their days of work', () => {
    const s = start();
    expect(orderGear(s, s.mainId, 'weapon', 'bow', 'fine')).toBeNull();
    expect(orderGear(s, s.mainId, 'weapon', 'bow', 'common')).toMatch(/doesn't take orders/);
    expect(s.gold).toBe(9500);
    expect(orderEtas(s)[s.smithyOrders[0].id]).toBe(5);
    const msgs = advanceDays(s, 4, makeRng(2));
    expect(s.inventory).toEqual([]);
    expect(msgs.join(' ')).not.toMatch(/Smithy finished/);
    expect(advanceDays(s, 1, makeRng(3)).join(' ')).toContain('The Smithy finished your Fine Bow. The Crude Sword it replaces is in the stash.');
    expect(s.party[0].weapon).toEqual({ type: 'bow', quality: 'fine' });
    expect(s.inventory.map(itemName)).toEqual(['Crude Sword']);
    expect(s.smithyOrders).toEqual([]);
  });

  it('works on 3 orders at a time; the 4th waits for a free place', () => {
    const s = start();
    for (const t of ['staff', 'spear', 'greatsword', 'bow']) orderGear(s, s.mainId, 'weapon', t, 'fine');
    orderGear(s, s.mainId, 'armor', 'plate', 'masterwork');
    expect(s.smithyOrders.map((o) => inProgress(s, o))).toEqual([true, true, true, false, false]);
    const etas = orderEtas(s);
    expect(s.smithyOrders.map((o) => etas[o.id])).toEqual([5, 5, 5, 10, 30]);
    for (let d = 0; d < 5; d++) smithyDay(s);
    expect(s.inventory.map(itemName)).toEqual(['Crude Sword', 'Fine Staff', 'Fine Spear']);
    expect(s.party[0].weapon?.type).toBe('greatsword');
    expect(s.smithyOrders.map((o) => o.worked)).toEqual([0, 0]);
    smithyDay(s);
    expect(s.smithyOrders.map((o) => o.worked)).toEqual([1, 1]);
  });

  it('an order not yet started can be cancelled for a full refund', () => {
    const s = start();
    for (const t of ['staff', 'spear', 'greatsword', 'bow']) orderGear(s, s.mainId, 'weapon', t, 'fine');
    smithyDay(s);
    const [first, , , queued] = s.smithyOrders;
    expect(cancelOrder(s, first.id)).toMatch(/already started/);
    const gold = s.gold;
    expect(cancelOrder(s, queued.id)).toBeNull();
    expect(s.gold).toBe(gold + 500);
    expect(s.smithyOrders).toHaveLength(3);
  });

  it('a one-handed weapon costs 60% of a two-handed one and an off hand 40%, in gold and in rush renown', () => {
    const s = start();
    s.renown = 100;
    expect(buyGear(s, s.mainId, 'offhand', 'shield', 'common')).toMatchObject({ given: 'Common Shield', kept: null });
    expect(s.gold).toBe(10000 - 40);
    expect(s.party[0].offhand).toEqual({ type: 'shield', quality: 'common' });
    expect(orderGear(s, s.mainId, 'weapon', 'mace', 'fine', true)).toBeNull();
    expect([s.gold, s.renown]).toEqual([10000 - 40 - 300, 100 - 24]);
    expect(orderGear(s, s.mainId, 'offhand', 'hand_bow', 'fine')).toBeNull();
    const shot = s.smithyOrders.find((o) => o.kind === 'offhand')!;
    expect([rushCost(shot), orderDays(shot)]).toEqual([16, 5]);
    expect(rushOrder(s, shot.id)).toBeNull();
    expect([s.gold, s.renown]).toEqual([10000 - 40 - 300 - 200, 100 - 24 - 16]);
    expect(cancelOrder(s, shot.id)).toBeNull();
    expect([s.gold, s.renown]).toEqual([10000 - 40 - 300, 100 - 24]);
    smithyDay(s);
    smithyDay(s);
    expect([s.party[0].weapon, s.party[0].offhand]).toEqual([{ type: 'mace', quality: 'fine' }, { type: 'shield', quality: 'common' }]);
    expect(buyGear(s, s.mainId, 'offhand', 'sword', 'crude')).toMatch(/doesn't make/);
  });

  it('a weapon that takes both hands leaves no room for an off hand', () => {
    const s = start();
    const main = s.party[0];
    buyGear(s, main.id, 'offhand', 'shield', 'crude');
    // Yours: both come off and go to the stash, still yours.
    const r = buyGear(s, main.id, 'weapon', 'greatsword', 'common') as HandOver;
    expect(r.kept).toBe('Crude Sword and Crude Shield');
    expect(handOverText(main, r)).toBe('The Crude Sword and Crude Shield it replaces are in the stash.');
    expect([main.offhand, s.inventory.map(itemName)]).toEqual([null, ['Crude Sword', 'Crude Shield']]);
    const [sword, shield] = s.inventory;
    expect(equipItem(s, main.id, shield.id)).toBe('The Greatsword takes both hands.');
    expect(statChanges(main, { kind: 'offhand', type: 'shield', quality: 'fine' })).toEqual([]);
    expect(buyGear(s, main.id, 'offhand', 'dagger', 'crude')).toBe('The Greatsword takes both hands.');
    expect(orderGear(s, main.id, 'offhand', 'dagger', 'fine')).toBe('The Greatsword takes both hands.');
    // With a one-handed weapon on order the off hand can be ordered along with it. Finished first, it waits in the stash.
    expect(orderGear(s, main.id, 'offhand', 'dagger', 'fine')).not.toBeNull();
    expect(orderGear(s, main.id, 'weapon', 'mace', 'fine')).toBeNull();
    expect(orderGear(s, main.id, 'offhand', 'dagger', 'fine', false)).toBeNull();
    s.smithyOrders.reverse();
    let text = '';
    for (let i = 0; i < 5; i++) text = smithyDay(s).join(' ');
    expect(text).toContain("The Smithy finished your Fine Off-Hand Dagger. The Greatsword takes both hands. It's in the stash.");
    expect([main.weapon, main.offhand]).toEqual([{ type: 'mace', quality: 'fine' }, null]);
    // Putting the sword and shield back on, then the greatsword again: the shield comes off with the sword.
    expect(equipItem(s, main.id, sword.id)).toBeNull();
    expect(equipItem(s, main.id, shield.id)).toBeNull();
    expect(equipItem(s, main.id, s.inventory.find((i) => itemName(i) === 'Common Greatsword')!.id)).toBeNull();
    expect(main.offhand).toBeNull();
    expect(s.inventory.map(itemName).sort()).toEqual(['Crude Shield', 'Crude Sword', 'Fine Mace', 'Fine Off-Hand Dagger']);
  });

  it("a member's off hand on order waits for a free hand, and keeps them from being given a weapon that takes both", () => {
    const s = start();
    const c = randomAdventurer(3, makeRng(3));
    Object.assign(c, { contract: { type: 'slave', price: 100, origin: 'market', obedience: 50 }, traits: [], relationship: 20, weapon: { type: 'spear', quality: 'crude' }, offhand: null });
    s.party.push(c);
    expect(orderGear(s, c.id, 'offhand', 'shield', 'fine')).toBe('The Spear takes both hands.');
    expect(orderGear(s, c.id, 'weapon', 'sword', 'masterwork')).toBeNull();
    expect(orderGear(s, c.id, 'offhand', 'shield', 'fine')).toBeNull();
    expect(buyGear(s, c.id, 'weapon', 'bow', 'common')).toBe(`The Bow takes both hands, and ${c.name} has an off hand on order.`);
    for (let i = 0; i < 24; i++) smithyDay(s);
    expect([c.offhand, s.smithyOrders.map((o) => [o.kind, isReady(o)])]).toEqual([null, [['weapon', false], ['offhand', true]]]);
    smithyDay(s);
    expect([c.weapon, c.offhand, s.smithyOrders]).toEqual([{ type: 'sword', quality: 'masterwork' }, { type: 'shield', quality: 'fine' }, []]);
  });

  it('orders survive a save and load', () => {
    const s = start();
    orderGear(s, s.mainId, 'armor', 'mail', 'masterwork');
    smithyDay(s);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.smithyOrders).toEqual(s.smithyOrders);
  });

  it('a rush order costs 40 renown (Fine) or 200 (Masterwork) on top of the gold, takes 2 or 10 days and jumps the queue', () => {
    const s = start();
    s.renown = 300;
    for (const t of ['staff', 'spear', 'staff']) orderGear(s, s.mainId, 'weapon', t, 'fine');
    smithyDay(s);
    expect(orderGear(s, s.mainId, 'armor', 'plate', 'masterwork', true)).toBeNull();
    expect(s.renown).toBe(100);
    expect(s.gold).toBe(10000 - 3 * 500 - 2500);
    expect(orderGear(s, s.mainId, 'weapon', 'bow', 'fine', true)).toBeNull();
    expect(s.renown).toBe(60);
    expect(orderGear(s, s.mainId, 'weapon', 'greatsword', 'masterwork', true)).toMatch(/Not enough renown \(200 needed\)/);
    expect(s.gold).toBe(10000 - 4 * 500 - 2500);
    // Rush orders first, in the order they came; the usual orders (a day of work done) wait behind them.
    expect(s.smithyOrders.map((o) => `${o.type}${o.rush ? '!' : ''}`)).toEqual(['plate!', 'bow!', 'staff', 'spear', 'staff']);
    expect(s.smithyOrders.map((o) => inProgress(s, o))).toEqual([true, true, true, false, false]);
    const etas = orderEtas(s);
    expect(s.smithyOrders.map((o) => etas[o.id])).toEqual([10, 2, 4, 6, 8]);
    expect(orderDays(s.smithyOrders[0])).toBe(10);
    for (let d = 0; d < 2; d++) smithyDay(s);
    expect(s.party[0].weapon).toEqual({ type: 'bow', quality: 'fine' });
  });

  it('an order in the queue can be rushed later; cancelling a rush order refunds its renown too', () => {
    const s = start();
    s.renown = 100;
    orderGear(s, s.mainId, 'weapon', 'staff', 'fine');
    orderGear(s, s.mainId, 'weapon', 'spear', 'fine');
    smithyDay(s);
    smithyDay(s);
    const [staff, spear] = s.smithyOrders;
    expect(rushBlock(s, staff.id)).toBeNull();
    expect(rushOrder(s, spear.id)).toBeNull();
    expect(s.renown).toBe(60);
    expect(rushBlock(s, spear.id)).toMatch(/already rushed/);
    // 2 days of work done: a rushed order that has had its 2 days is finished the next day.
    expect(s.smithyOrders.map((o) => o.type)).toEqual(['spear', 'staff']);
    smithyDay(s);
    expect(s.party[0].weapon).toEqual({ type: 'spear', quality: 'fine' });
    orderGear(s, s.mainId, 'weapon', 'bow', 'fine', true);
    expect(s.renown).toBe(20);
    const bow = s.smithyOrders.find((o) => o.type === 'bow')!;
    expect(cancelOrder(s, bow.id)).toBeNull();
    expect(s.renown).toBe(60);
    s.renown = 10;
    expect(rushBlock(s, staff.id)).toMatch(/Not enough renown/);
  });

  it('a piece for someone on the road waits for them; one for someone who has left goes to the stash, to sell', () => {
    const s = start();
    const [away, gone] = [3, 4].map((seed) => {
      const c = randomAdventurer(3, makeRng(seed));
      c.contract = { type: 'slave', price: 100, origin: 'market', obedience: 50 };
      c.traits = [];
      c.relationship = 20;
      s.party.push(c);
      return c;
    });
    expect(orderGear(s, away.id, 'weapon', 'bow', 'fine')).toBeNull();
    expect(orderGear(s, away.id, 'weapon', 'spear', 'fine')).toMatch(/already has a weapon on order/);
    expect(orderGear(s, away.id, 'armor', 'mail', 'fine')).toBeNull();
    expect(orderGear(s, gone.id, 'weapon', 'staff', 'fine')).toBeNull();
    expect(orderGear(s, s.mainId, 'weapon', 'spear', 'fine')).toBeNull();
    s.travel = { at: CITY_NODE, members: [away.id] };
    expect(fitBlock(s, away, 'armor', 'mail', false)).toMatch(/out on the road/);
    expect(buyGear(s, away.id, 'weapon', 'spear', 'crude')).toMatch(/out on the road/);
    s.party = s.party.filter((c) => c !== gone);
    let lines: string[] = [];
    for (let i = 0; i < 5; i++) lines = smithyDay(s);
    expect(lines).toEqual(['The Smithy finished a Fine Staff for someone no longer in the party. It fits nobody else: it\'s in the stash, to sell.']);
    expect(s.inventory.map((i) => [itemName(i), madeFor(s, i)])).toEqual([['Fine Staff', undefined]]);
    // The finished pieces hold up nobody: the next order is worked on.
    expect(s.smithyOrders.map((o) => [o.type, isReady(o)])).toEqual([['bow', true], ['mail', true], ['spear', false]]);
    expect(orderEtas(s)[s.smithyOrders[0].id]).toBe(0);
    expect(rushBlock(s, s.smithyOrders[0].id)).toMatch(/finished/);
    smithyDay(s);
    expect(s.smithyOrders.find((o) => o.type === 'spear')!.worked).toBe(1);
    expect(returnHome(s).join(' ')).toContain(`The Smithy finished ${away.name}'s Fine Bow. ${away.name}'s relationship +25.`);
    expect([away.weapon, away.armor]).toEqual([{ type: 'bow', quality: 'fine' }, { type: 'mail', quality: 'fine' }]);
    expect(s.smithyOrders).toHaveLength(1);
  });

  it('rush orders survive a save', () => {
    const s = start();
    s.renown = 50;
    orderGear(s, s.mainId, 'weapon', 'staff', 'fine', true);
    const r = parseSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.smithyOrders[0].rush).toBe(40);
  });
});
