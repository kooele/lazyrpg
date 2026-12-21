// Cargo: supplies, trophies, materials and prisoners share what the party can carry on the road.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { CITY_NODE, DUSK } from '../src/data/region';
import type { GameState, Item } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { cargoCapacity, cargoOver, cargoUsed, carriedLoot, currentLoad, keepLoad, loadCargo, packOf, suggestLoad } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { giftWorn } from '../src/game/gifts';
import { equipItem, isAway, itemName, itemsFor, itemValue, makeItem, makeLoot, returnGear, unequip, useCrystals } from '../src/game/inventory';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { buySupplies } from '../src/game/supplies';
import { setOut, suppliesAhead, travelBlock, travelToward, waitFor } from '../src/game/travel';

/** The main character alone at Millbrook, on a quest there: 8 cargo. */
function onRoad(): GameState {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
  s.gold = 1000;
  acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
  s.quest!.place = 'millbrook';
  setOut(s);
  s.travel = { at: 'millbrook', members: s.travel!.members };
  return s;
}
const trophy = (value: number) => makeLoot('trophy', 'Goblin Ear', value, 'goblin');
const SPEAR = () => makeItem('weapon', { type: 'spear', quality: 'fine' });
const prisoner = (seed: number, price: number) => ({ character: randomAdventurer(3, makeRng(seed)), price, wanted: 3 });

describe('cargo', () => {
  it('is 8 a member; a supply, a piece of loot or gear takes 1, a prisoner 2', () => {
    const s = onRoad();
    expect(cargoCapacity(s)).toBe(8);
    s.pack = { supplies: 2, loot: [trophy(5), makeLoot('material', 'Wolf Pelt', 9, 'grey_wolf')] };
    s.prisoners = [prisoner(1, 30)];
    expect(cargoUsed(s)).toBe(2 + 1 + 1 + 2);
    // What's in the stash at home takes none, nor does the gear being worn.
    s.inventory.push(makeLoot('crystal', 'Bone Crystal', 9, 'skeleton'), SPEAR());
    expect(cargoUsed(s)).toBe(6);
    s.pack.loot!.push(makeLoot('crystal', 'Bone Crystal', 9, 'skeleton'), SPEAR());
    expect(cargoUsed(s)).toBe(8);
    s.pack.loot!.splice(2);
    // Loot leaves less room for supplies, and more members carry more.
    s.travel!.at = CITY_NODE;
    buySupplies(s, 99);
    expect(packOf(s).supplies).toBe(4);
    const c = randomAdventurer(3, makeRng(5));
    c.traits = [];
    s.party.push(c);
    s.travel!.members.push(c.id);
    expect(cargoCapacity(s)).toBe(16);
  });

  it('a battle\'s trophies, junk and prisoners are carried; too many must be cut down before the party travels on', () => {
    const s = onRoad();
    s.pack = { supplies: 4 };
    const orcs = [1, 2, 3, 4].map((i) => makeEnemy('orc', 6, makeRng(i)));
    const bandits = [5, 6].map((i) => makeEnemy('bandit', 3, makeRng(i)));
    const lines = resolveQuest(s, 'victory', makeRng(1), [{ id: s.mainId, lowestHp: 1, fell: false }], bandits, { killed: orcs, total: 6 }, 4);
    // Four orcs' tusks and arm rings, and two bandits' masks.
    expect(carriedLoot(s).filter((i) => i.kind === 'trophy')).toHaveLength(4);
    expect(carriedLoot(s).filter((i) => i.kind === 'junk')).toHaveLength(6);
    expect(s.inventory.some((i) => i.kind === 'trophy' || i.kind === 'junk')).toBe(false);
    expect(cargoUsed(s)).toBe(4 + 10 + 2 * 2);
    expect(cargoOver(s)).toBe(10);
    expect(lines.join(' ')).toMatch(/more than the party can carry \(18\/8 cargo\)/);
    // It can't travel or wait until something is left behind.
    const hour = s.hour;
    expect(travelBlock(s)).toMatch(/more with it than it can carry/);
    travelToward(s, CITY_NODE);
    waitFor(s, 1);
    expect([s.travel!.at, s.hour]).toEqual(['millbrook', hour]);
    expect(keepLoad(s, currentLoad(s))).toMatch(/more than the party can carry/);
    const [freed, kept] = s.prisoners.map((p) => p.character);
    expect(keepLoad(s, { supplies: 2, loot: carriedLoot(s).filter((i) => i.kind === 'trophy'), prisoners: [kept.id] })).toBeNull();
    expect(cargoUsed(s)).toBe(8);
    expect(s.prisoners.map((p) => p.character.id)).toEqual([kept.id]);
    expect(s.questReport!.lines.at(-1)).toBe(`Left behind on the road: 2 supplies, Iron Arm Ring ×4, Bandit Mask ×2, ${freed.name} (set free).`);
    // Home: the trophies reach the stash (to turn in at the gate), and the supplies stay packed.
    s.hour = 6;
    expect(travelBlock(s)).toBeNull();
    for (let i = 0; i < 5 && s.travel; i++) {
      travelToward(s, CITY_NODE);
      if (s.hour! >= DUSK) s.hour = 6;
    }
    expect(s.travel).toBeUndefined();
    expect(s.inventory.filter((i) => i.kind === 'trophy')).toHaveLength(4);
    expect(s.pack).toEqual({ supplies: 2 });
  });

  it('suggests the supplies the road needs, then the most gold for the cargo, then spare supplies', () => {
    const s = onRoad();
    const loot = [trophy(5), trophy(40), trophy(20)];
    s.pack = { supplies: 5, loot };
    s.prisoners = [prisoner(1, 60), prisoner(2, 4)];
    const values = (l: Item[]) => l.map(itemValue);
    const a = suggestLoad(s, 2);
    expect(values(a.loot)).toEqual([40, 20, 5]);
    expect(a.prisoners).toEqual([s.prisoners[0].character.id]);
    expect(a.supplies).toBe(3);
    expect(loadCargo(a)).toBe(8);
    // With more to eat on the way, the cheapest loot goes first.
    const b = suggestLoad(s, 5);
    expect(b.supplies).toBe(5);
    expect(values(b.loot)).toEqual([40]);
    expect(b.prisoners).toHaveLength(1);
  });

  it('crystals and gear are weighed by their worth like the rest', () => {
    const s = onRoad();
    s.pack = { supplies: 6, loot: [trophy(5), makeLoot('crystal', 'Bone Crystal', 30, 'skeleton'), SPEAR(), trophy(40)] };
    expect(suggestLoad(s, 6).loot.map(itemName)).toEqual(['Fine Spear', 'Goblin Ear']);
    expect(suggestLoad(s, 5).loot.map(itemName)).toEqual(['Fine Spear', 'Goblin Ear', 'Bone Crystal']);
  });

  it('gear that comes off a member on the road is carried; at home it goes to the stash', () => {
    const s = onRoad();
    const away = s.party[0];
    away.weapon = { type: 'spear', quality: 'fine', issued: true };
    const home = randomAdventurer(3, makeRng(5));
    home.weapon = { type: 'staff', quality: 'common', issued: true };
    s.party.push(home);
    s.inventory = [];
    returnGear(s, away);
    returnGear(s, home);
    expect(carriedLoot(s).map(itemName)).toEqual(['Fine Spear']);
    expect(s.inventory.map(itemName)).toEqual(['Common Staff']);
    // A member who dies in battle: the party carries what they had on.
    const c = randomAdventurer(3, makeRng(6));
    c.weapon = { type: 'longbow', quality: 'common' };
    c.armor = { type: 'leather', quality: 'common' };
    c.health = 1;
    s.party.push(c);
    s.lineup.push(c.id);
    s.travel!.members.push(c.id);
    const lines = resolveQuest(s, 'victory', makeRng(1), [{ id: c.id, lowestHp: 0, fell: true }], [], { killed: [], total: 1 }, 4);
    expect(lines).toContain(`The party carries ${c.name}'s Common Longbow and Common Leather home.`);
    expect(carriedLoot(s)).toHaveLength(3);
    expect(s.inventory).toHaveLength(1);
  });

  it('travellers use what the party carries, those in the city the stash', () => {
    const s = onRoad();
    const [main] = s.party;
    const home = randomAdventurer(3, makeRng(5));
    home.traits = [];
    s.party.push(home);
    const plate = makeItem('armor', { type: 'plate', quality: 'common' });
    const bone = makeLoot('crystal', 'Bone Crystal', 30, 'skeleton');
    const spear = SPEAR();
    const grave = makeLoot('crystal', 'Grave Crystal', 20, 'zombie');
    s.pack = { supplies: 3, loot: [spear, bone] };
    s.inventory = [plate, grave];
    expect([isAway(s, main), isAway(s, home)]).toEqual([true, false]);
    expect(itemsFor(s, main)).toEqual([spear, bone]);
    expect(itemsFor(s, home)).toEqual([plate, grave]);
    // Neither side reaches the other's things.
    expect(equipItem(s, main.id, plate.id)).toMatch(/no longer carries/);
    expect(equipItem(s, home.id, spear.id)).toMatch(/no longer in the stash/);
    expect(useCrystals(s, main.id, [grave.id])).toMatch(/No crystal/);
    expect(useCrystals(s, home.id, [bone.id])).toMatch(/No crystal/);
    // A swap on the road leaves the old piece in the cargo; taking one off adds to it.
    expect(equipItem(s, main.id, spear.id)).toBeNull();
    expect(carriedLoot(s).map(itemName)).toEqual(['Bone Crystal', 'Crude Sword and Shield']);
    expect(cargoUsed(s)).toBe(5);
    expect(unequip(s, main.id, 'armor')).toBeNull();
    expect(cargoUsed(s)).toBe(6);
    expect(useCrystals(s, main.id, [bone.id])).toMatchObject({ xp: 30 });
    expect(carriedLoot(s).map(itemName)).toEqual(['Crude Sword and Shield', 'Crude Leather']);
    expect(packOf(s).supplies).toBe(3);
    expect(s.inventory).toEqual([plate, grave]);
    // Gifts wait until they're back.
    const lent = randomAdventurer(3, makeRng(6));
    lent.contract = { type: 'slave', price: 100, origin: 'market', obedience: 50 };
    lent.weapon = { type: 'spear', quality: 'fine', issued: true };
    s.party.push(lent);
    s.travel!.members.push(lent.id);
    expect(giftWorn(s, lent.id, 'weapon')).toMatch(/gifts wait until they're back/);
  });

  it('the road ahead: on to the quest and home, then just home', () => {
    const s = onRoad();
    s.quest!.place = 'gallowsGap';
    const there = suppliesAhead(s);
    expect(there.nights).toBeGreaterThan(0);
    expect(there.needed).toBe(there.nights);
    s.travel!.fought = true;
    expect(suppliesAhead(s).nights).toBeLessThan(there.nights);
  });

  it('is kept in the save, over the limit or not', () => {
    const s = onRoad();
    s.pack = { supplies: 6, loot: [trophy(5), makeLoot('crystal', 'Bone Crystal', 6, 'skeleton'), SPEAR()] };
    expect(cargoOver(s)).toBe(1);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pack).toEqual(s.pack);
    expect(cargoOver(r.state)).toBe(1);
    expect(GUILD.travel.cargo).toEqual({ perMember: 8, supply: 1, trophy: 1, material: 1, crystal: 1, junk: 1, gear: 1, prisoner: 2 });
  });
});
