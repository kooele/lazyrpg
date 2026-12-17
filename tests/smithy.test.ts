// The Smithy: Crude and Common gear on the spot, Fine and Masterwork to order, three orders worked at a time.
import { describe, expect, it } from 'vitest';
import { SMITHY } from '../src/data/content';
import type { GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, newCampaign } from '../src/game/city';
import { itemName } from '../src/game/inventory';
import { buyGear, buyOptions, buyPrice, cancelOrder, inProgress, orderDays, orderEtas, orderGear, orderOptions, rushBlock, rushOrder, smithyDay } from '../src/game/smithy';
import { parseSave, serializeSave } from '../src/game/save';

const start = (gold = 10000): GameState => {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
  s.gold = gold;
  return s;
};

describe('the Smithy', () => {
  it('sells Crude gear for 20 and Common for 100, and takes Fine (500, 5 days) and Masterwork (2500, 25 days) orders, 3 at a time', () => {
    expect(buyOptions()).toEqual([{ quality: 'crude', price: 20 }, { quality: 'common', price: 100 }]);
    expect(buyPrice('common')).toBe(100);
    expect(orderOptions()).toEqual([
      { quality: 'fine', price: 500, days: 5, rush: { days: 2, renown: 40 } },
      { quality: 'masterwork', price: 2500, days: 25, rush: { days: 10, renown: 200 } },
    ]);
    expect(SMITHY.workers).toBe(3);
  });

  it('buying puts a Crude or Common piece in the stash at once', () => {
    const s = start(150);
    expect(buyGear(s, 'weapon', 'greatsword', 'common')).toBeNull();
    expect(buyGear(s, 'armor', 'plate', 'common')).toMatch(/Not enough gold/);
    expect(buyGear(s, 'weapon', 'spear', 'crude')).toBeNull();
    expect(s.gold).toBe(30);
    expect(s.inventory.map(itemName)).toEqual(['Common Greatsword', 'Crude Spear']);
    expect(buyGear(s, 'weapon', 'unarmed', 'crude')).toMatch(/doesn't make/);
    expect(buyGear(s, 'weapon', 'spear', 'fine')).toMatch(/on the spot/);
  });

  it('orders are paid up front and arrive in the stash after their days of work', () => {
    const s = start();
    expect(orderGear(s, 'weapon', 'longbow', 'fine')).toBeNull();
    expect(orderGear(s, 'weapon', 'longbow', 'common')).toMatch(/doesn't take orders/);
    expect(s.gold).toBe(9500);
    expect(orderEtas(s)[s.smithyOrders[0].id]).toBe(5);
    const msgs = advanceDays(s, 4, makeRng(2));
    expect(s.inventory).toEqual([]);
    expect(msgs.join(' ')).not.toMatch(/Smithy finished/);
    expect(advanceDays(s, 1, makeRng(3)).join(' ')).toContain('The Smithy finished your Fine Longbow');
    expect(s.inventory.map(itemName)).toEqual(['Fine Longbow']);
    expect(s.smithyOrders).toEqual([]);
  });

  it('works on 3 orders at a time; the 4th waits for a free place', () => {
    const s = start();
    for (const t of ['staff', 'spear', 'dagger', 'crystal']) orderGear(s, 'weapon', t, 'fine');
    orderGear(s, 'armor', 'plate', 'masterwork');
    expect(s.smithyOrders.map((o) => inProgress(s, o))).toEqual([true, true, true, false, false]);
    const etas = orderEtas(s);
    expect(s.smithyOrders.map((o) => etas[o.id])).toEqual([5, 5, 5, 10, 30]);
    for (let d = 0; d < 5; d++) smithyDay(s);
    expect(s.inventory.map(itemName)).toEqual(['Fine Staff', 'Fine Spear', 'Fine Dagger and Hand Bow']);
    expect(s.smithyOrders.map((o) => o.worked)).toEqual([0, 0]);
    smithyDay(s);
    expect(s.smithyOrders.map((o) => o.worked)).toEqual([1, 1]);
  });

  it('an order not yet started can be cancelled for a full refund', () => {
    const s = start();
    for (const t of ['staff', 'spear', 'dagger', 'crystal']) orderGear(s, 'weapon', t, 'fine');
    smithyDay(s);
    const [first, , , queued] = s.smithyOrders;
    expect(cancelOrder(s, first.id)).toMatch(/already started/);
    const gold = s.gold;
    expect(cancelOrder(s, queued.id)).toBeNull();
    expect(s.gold).toBe(gold + 500);
    expect(s.smithyOrders).toHaveLength(3);
  });

  it('orders survive a save and load', () => {
    const s = start();
    orderGear(s, 'armor', 'mail', 'masterwork');
    smithyDay(s);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.smithyOrders).toEqual(s.smithyOrders);
  });

  it('a rush order costs 40 renown (Fine) or 200 (Masterwork) on top of the gold, takes 2 or 10 days and jumps the queue', () => {
    const s = start();
    s.renown = 300;
    for (const t of ['staff', 'spear', 'dagger']) orderGear(s, 'weapon', t, 'fine');
    smithyDay(s);
    expect(orderGear(s, 'armor', 'plate', 'masterwork', true)).toBeNull();
    expect(s.renown).toBe(100);
    expect(s.gold).toBe(10000 - 3 * 500 - 2500);
    expect(orderGear(s, 'weapon', 'longbow', 'fine', true)).toBeNull();
    expect(s.renown).toBe(60);
    expect(orderGear(s, 'weapon', 'greatsword', 'masterwork', true)).toMatch(/Not enough renown \(200 needed\)/);
    expect(s.gold).toBe(10000 - 4 * 500 - 2500);
    // Rush orders first, in the order they came; the usual orders (a day of work done) wait behind them.
    expect(s.smithyOrders.map((o) => `${o.type}${o.rush ? '!' : ''}`)).toEqual(['plate!', 'longbow!', 'staff', 'spear', 'dagger']);
    expect(s.smithyOrders.map((o) => inProgress(s, o))).toEqual([true, true, true, false, false]);
    const etas = orderEtas(s);
    expect(s.smithyOrders.map((o) => etas[o.id])).toEqual([10, 2, 4, 6, 8]);
    expect(orderDays(s.smithyOrders[0])).toBe(10);
    for (let d = 0; d < 2; d++) smithyDay(s);
    expect(s.inventory.map(itemName)).toEqual(['Fine Longbow']);
  });

  it('an order in the queue can be rushed later; cancelling a rush order refunds its renown too', () => {
    const s = start();
    s.renown = 100;
    orderGear(s, 'weapon', 'staff', 'fine');
    orderGear(s, 'weapon', 'spear', 'fine');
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
    expect(s.inventory.map(itemName)).toEqual(['Fine Spear']);
    orderGear(s, 'weapon', 'dagger', 'fine', true);
    expect(s.renown).toBe(20);
    const dagger = s.smithyOrders.find((o) => o.type === 'dagger')!;
    expect(cancelOrder(s, dagger.id)).toBeNull();
    expect(s.renown).toBe(60);
    s.renown = 10;
    expect(rushBlock(s, staff.id)).toMatch(/Not enough renown/);
  });

  it('rush orders survive a save', () => {
    const s = start();
    s.renown = 50;
    orderGear(s, 'weapon', 'staff', 'fine', true);
    const r = parseSave(serializeSave(s));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.smithyOrders[0].rush).toBe(40);
  });
});
