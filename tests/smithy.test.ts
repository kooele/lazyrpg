// The Smithy: Crude and Common gear on the spot, Fine and Masterwork to order, three orders worked at a time.
import { describe, expect, it } from 'vitest';
import { SMITHY } from '../src/data/content';
import type { GameState } from '../src/data/types';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, newCampaign } from '../src/game/city';
import { itemName } from '../src/game/inventory';
import { buyGear, buyOptions, buyPrice, cancelOrder, inProgress, orderEtas, orderGear, orderOptions, smithyDay } from '../src/game/smithy';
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
    expect(orderOptions()).toEqual([{ quality: 'fine', price: 500, days: 5 }, { quality: 'masterwork', price: 2500, days: 25 }]);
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

  it('orders survive a save and load; older saves have none', () => {
    const s = start();
    orderGear(s, 'armor', 'mail', 'masterwork');
    smithyDay(s);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.smithyOrders).toEqual(s.smithyOrders);
    const file = JSON.parse(serializeSave(s));
    delete file.smithyOrders;
    const old = parseSave(JSON.stringify(file));
    expect(old.ok && old.state.smithyOrders).toEqual([]);
  });
});
