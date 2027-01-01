// The Marketplace: the party's stall, sold from the top by members on Marketplace duty.
import { describe, expect, it } from 'vitest';
import type { Character, GameState } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { advanceDays, finances, forecastNight, newCampaign } from '../src/game/city';
import { activityOf, canDoActivity } from '../src/game/condition';
import { gear } from '../src/game/gear';
import { addItem, itemName, makeLoot } from '../src/game/inventory';
import { enemyLoot } from '../src/game/loot';
import { listAllIds, listItems, marketplaceDay, moveGroup, saleGroups, unlistItems } from '../src/game/marketplace';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
function slave(s: GameState): Character {
  const c = randomAdventurer(3, makeRng(s.party.length + 3), { unarmed: true });
  c.contract = { type: 'slave', price: 800, origin: 'market', obedience: 60 };
  c.relationship = 50;
  s.party.push(c);
  return c;
}
const material = (s: GameState, name: string, value: number) => {
  const i = makeLoot('material', name, value, 'test');
  s.inventory.push(i);
  return i;
};

describe('the Marketplace', () => {
  it('anyone can mind the stall', () => {
    const s = start();
    const main = s.party[0];
    const sv = slave(s);
    expect(canDoActivity(main, 'marketplace')).toBe(true);
    expect(canDoActivity(sv, 'marketplace')).toBe(true);
    s.schedule[main.id] = 'marketplace';
    expect(activityOf(s, main)).toBe('marketplace');
  });

  it('List Materials / Valuables / Essences / Gear / All pick the matching stash items (never trophies, or gear made for a member)', () => {
    const s = start();
    s.inventory = [];
    const pelt = material(s, 'Wolf Pelt', 18);
    const crude = addItem(s, 'weapon', gear('longbow'));
    const common = addItem(s, 'armor', gear('plate', 'common'));
    const gem = makeLoot('essence', 'Soul Gem', 9, 'test');
    s.inventory.push(makeLoot('trophy', 'Goblin Ear', 5, 'test'), gem);
    const ring = makeLoot('valuable', 'Gnawed Ring', 6, 'test');
    s.inventory.push(ring);
    expect(listAllIds(s, 'material')).toEqual([pelt.id]);
    expect(listAllIds(s, 'valuable')).toEqual([ring.id]);
    expect(listAllIds(s, 'essence')).toEqual([gem.id]);
    const mine = addItem(s, 'weapon', gear('spear'), s.mainId);
    expect(listAllIds(s, 'gear')).toEqual([crude.id, common.id]);
    expect(listAllIds(s, 'all').sort()).toEqual([pelt.id, ring.id, gem.id, crude.id, common.id].sort());
    expect(listItems(s, listAllIds(s, 'all'))).toBeNull();
    expect(s.inventory.map(itemName)).toEqual(['Goblin Ear', 'Crude Spear']);
    // It can still be sold by itself.
    expect(listItems(s, [mine.id])).toBeNull();
  });

  it('items move from the stash to the sale list and back; trophies stay out', () => {
    const s = start();
    const a = material(s, 'Wolf Pelt', 18);
    const bow = addItem(s, 'weapon', gear('longbow', 'common'));
    const trophy = enemyLoot(makeEnemy('goblin', 4, makeRng(1)))[0];
    s.inventory.push(trophy);
    expect(listItems(s, [trophy.id])).toMatch(/Trophies/);
    expect(listItems(s, [a.id, bow.id])).toBeNull();
    // Sorted by value: the Longbow is worth more.
    expect(s.marketplace.map(itemName)).toEqual(['Common Longbow', 'Wolf Pelt']);
    expect(s.inventory.map(itemName)).toEqual(['Goblin Ear']);
    unlistItems(s, [bow.id]);
    expect(s.marketplace.map(itemName)).toEqual(['Wolf Pelt']);
    expect(s.inventory.map(itemName)).toEqual(['Goblin Ear', 'Common Longbow']);
  });

  it('identical neighbours group up; groups move up, down and to the top', () => {
    const s = start();
    const ids = [material(s, 'Wolf Pelt', 18), material(s, 'Wolf Pelt', 18), material(s, 'Goblin Spear', 23), material(s, 'Slime Gel', 9)].map((i) => i.id);
    listItems(s, ids);
    const names = () => saleGroups(s).map((g) => `${itemName(g.item)} x${g.ids.length}`);
    // Listing sorts by value.
    expect(names()).toEqual(['Goblin Spear x1', 'Wolf Pelt x2', 'Slime Gel x1']);
    moveGroup(s, 0, 1);
    expect(names()).toEqual(['Wolf Pelt x2', 'Goblin Spear x1', 'Slime Gel x1']);
    moveGroup(s, 2, 'top');
    expect(names()).toEqual(['Slime Gel x1', 'Wolf Pelt x2', 'Goblin Spear x1']);
    moveGroup(s, 0, -1); // already at the top
    expect(names()[0]).toBe('Slime Gel x1');
  });

  it('each seller sells 2 items a day from the top, at full value', () => {
    const s = start();
    const a = slave(s);
    const b = slave(s);
    listItems(s, [material(s, 'A', 10), material(s, 'B', 20), material(s, 'C', 30), material(s, 'D', 40), material(s, 'E', 50)].map((i) => i.id));
    const gold = s.gold;
    // The most valuable first.
    expect(marketplaceDay(s, [a])).toBe('Sold at the Marketplace for 90 gold: E, D.');
    expect(s.gold).toBe(gold + 90);
    expect(marketplaceDay(s, [a, b])).toBe('Sold at the Marketplace for 60 gold: C, B, A. The stall is empty now.');
    expect(marketplaceDay(s, [a])).toMatch(/minded an empty stall/);
    expect(marketplaceDay(s, [])).toBeNull();
  });

  it('runs with the day: members on Marketplace duty sell, those away on a quest don\'t', () => {
    const s = start();
    s.schedule[s.mainId] = 'training';
    const sv = slave(s);
    s.schedule[sv.id] = 'marketplace';
    listItems(s, [material(s, 'A', 10), material(s, 'B', 20), material(s, 'C', 30)].map((i) => i.id));
    const lines = advanceDays(s, 1, makeRng(2));
    expect(lines.join(' ')).toContain('Sold at the Marketplace for 50 gold: C, B.');
    expect(s.marketplace.map(itemName)).toEqual(['A']);
    // Away on a quest: no sales that day.
    s.lastQuestDay = s.day;
    s.questMembers = [sv.id];
    expect(advanceDays(s, 1, makeRng(3)).join(' ')).not.toMatch(/Sold at the Marketplace/);
    expect(s.marketplace.map(itemName)).toEqual(['A']);
  });

  it('the sale list survives a save and load', () => {
    const s = start();
    listItems(s, [material(s, 'Wolf Pelt', 18).id]);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.marketplace).toEqual(s.marketplace);
  });
});

describe('Finances', () => {
  it('shows Minor Quests and Marketplace income next to food, lodging, wages and slave tax', () => {
    const s = start();
    s.schedule[s.mainId] = 'training';
    const sv = slave(s);
    s.schedule[sv.id] = 'marketplace';
    listItems(s, [material(s, 'A', 10), material(s, 'B', 20), material(s, 'C', 30)].map((i) => i.id));
    const f = finances(s);
    expect(f.income).toEqual([
      { label: 'Minor Quests', detail: 'Nobody', amount: 0 },
      { label: 'Marketplace', detail: `${sv.name} · 2 items`, amount: 50 },
    ]);
    expect(f.expenses.map((l) => l.label)).toEqual(['Food', 'Lodging']);
    expect(f.net).toBe(50 + f.expenses[0].amount + f.expenses[1].amount);
    expect(f.weekly.find((l) => l.label === 'Slave Tax')!.amount).toBeLessThan(0);
    expect(f.stall).toEqual({ items: 3, gold: 60 });
    // The End Day forecast counts the sales too.
    expect(forecastNight(s).income).toBe(50);
  });
});
