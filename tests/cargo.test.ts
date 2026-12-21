// Cargo: supplies, loot, gear and prisoners share what the party can carry on the road, loot and gear by weight.
import { describe, expect, it } from 'vitest';
import { ARMORS, ARMOR_TYPES, WEAPONS, WEAPON_TYPES } from '../src/data/content';
import { ENEMIES } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { CITY_NODE, DUSK } from '../src/data/region';
import { isCargo, type GameState, type Item, type LootItem } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { cargoCapacity, cargoOver, cargoUsed, carriedLoot, currentLoad, itemCargo, keepLoad, loadCargo, packOf, suggestLoad } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { giftWorn } from '../src/game/gifts';
import { equipItem, isAway, itemName, itemsFor, itemValue, makeItem, makeLoot, returnGear, unequip, useCrystals } from '../src/game/inventory';
import { lootValue } from '../src/game/loot';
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
/** 0.1 cargo. */
const trophy = (value: number) => makeLoot('trophy', 'Goblin Ear', value, 'goblin');
/** 1 cargo. */
const pelt = (value: number) => makeLoot('material', 'Wolf Pelt', value, 'grey_wolf');
/** 1.5 cargo, 500 gold. */
const SPEAR = () => makeItem('weapon', { type: 'spear', quality: 'fine' });
const prisoner = (seed: number, price: number) => ({ character: randomAdventurer(3, makeRng(seed)), price, wanted: 3 });

describe('cargo', () => {
  it('is 8 a member; a supply takes 1, a prisoner 2, loot and gear by their weight', () => {
    const s = onRoad();
    expect(cargoCapacity(s)).toBe(8);
    s.pack = { supplies: 2, loot: [trophy(5), pelt(9)] };
    s.prisoners = [prisoner(1, 30)];
    expect(cargoUsed(s)).toBe(5.1);
    // What's in the stash at home takes none, nor does the gear being worn.
    s.inventory.push(makeLoot('crystal', 'Bone Crystal', 9, 'skeleton'), SPEAR());
    expect(cargoUsed(s)).toBe(5.1);
    s.pack.loot!.push(makeLoot('crystal', 'Bone Crystal', 9, 'skeleton'), SPEAR());
    expect(cargoUsed(s)).toBe(6.8);
    s.pack.loot!.splice(2);
    // Loot leaves less room for supplies (whole ones only), and more members carry more.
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
    expect(cargoUsed(s)).toBe(9.8); // 4 supplies, 4 x (0.1 + 0.3), 2 x 0.1, 2 prisoners
    expect(cargoOver(s)).toBe(1.8);
    expect(lines.join(' ')).toMatch(/more than the party can carry \(9\.8\/8 cargo\)/);
    // It can't travel or wait until something is left behind.
    const hour = s.hour;
    expect(travelBlock(s)).toMatch(/more with it than it can carry/);
    travelToward(s, CITY_NODE);
    waitFor(s, 1);
    expect([s.travel!.at, s.hour]).toEqual(['millbrook', hour]);
    expect(keepLoad(s, currentLoad(s))).toMatch(/more than the party can carry/);
    const [freed, kept] = s.prisoners.map((p) => p.character);
    expect(keepLoad(s, { supplies: 2, loot: carriedLoot(s).filter((i) => i.kind === 'trophy'), prisoners: [kept.id] })).toBeNull();
    expect(cargoUsed(s)).toBe(4.4);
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
    const loot = [pelt(5), pelt(40), pelt(20)];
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

  it('what is worth the most for its weight is kept first: a bear\'s claw before its pelt', () => {
    const s = onRoad();
    s.pack = { supplies: 6, loot: [makeLoot('material', 'Bear Pelt', 49, 'brown_bear'), pelt(17), makeLoot('junk', 'Bear Claw', 24, 'brown_bear'), SPEAR()] };
    expect(suggestLoad(s, 6).loot.map(itemName)).toEqual(['Fine Spear', 'Bear Claw']);
    const b = suggestLoad(s, 5);
    expect(b.loot.map(itemName)).toEqual(['Fine Spear', 'Bear Claw', 'Wolf Pelt']);
    expect(loadCargo(b)).toBe(7.6);
    expect(keepLoad(s, b)).toBeNull();
  });

  it('everything the party can carry has a weight in tenths, and every enemy drop is worth at least a supply for it', () => {
    const price = GUILD.travel.supplyPrice / GUILD.travel.cargo.supply;
    for (const e of Object.values(ENEMIES)) {
      for (const [kind, d] of Object.entries(e.drops) as [LootItem['kind'], { name: string; cargo: number }][]) {
        const value = lootValue(kind, e.id);
        expect(isCargo(d.cargo), d.name).toBe(true);
        expect(itemCargo(makeLoot(kind, d.name, value, e.id)), d.name).toBe(d.cargo);
        expect(value / d.cargo, d.name).toBeGreaterThanOrEqual(price);
      }
    }
    for (const type of WEAPON_TYPES) expect(itemCargo(makeItem('weapon', { type, quality: 'fine' })), type).toBe(WEAPONS[type].cargo);
    for (const type of ARMOR_TYPES) expect(itemCargo(makeItem('armor', { type, quality: 'crude' })), type).toBe(ARMORS[type].cargo);
    expect([ARMORS.leather.cargo, ARMORS.mail.cargo, ARMORS.plate.cargo]).toEqual([4, 8, 15]);
    const { treasure, collect } = GUILD.questTypes;
    for (const v of treasure.valuables) expect(itemCargo(makeLoot('material', v.name, 50, 'treasure')), v.name).toBe(v.cargo);
    for (const r of Object.values(collect.resources)) expect(itemCargo(makeLoot('material', r.item, 20, `resource:${r.id}`)), r.id).toBe(r.cargo);
    // By where it came from, so loot saved under an older name keeps its weight; what's no longer in the game takes 1.
    expect(itemCargo(makeLoot('material', 'Bear Hide', 49, 'brown_bear'))).toBe(7);
    expect(itemCargo(makeLoot('material', 'Unicorn Horn', 49, 'unicorn'))).toBe(1);
    expect(itemCargo(makeLoot('trophy', 'Wolf Head', 49, 'grey_wolf'))).toBe(1);
  });

  it('fractions add up exactly: 80 goblin ears fill a member\'s 8 cargo, one more is too much', () => {
    const s = onRoad();
    s.pack = { supplies: 0, loot: Array.from({ length: 80 }, () => trophy(9)) };
    expect([cargoUsed(s), cargoOver(s)]).toEqual([8, 0]);
    s.pack.loot!.push(trophy(9));
    expect([cargoUsed(s), cargoOver(s)]).toEqual([8.1, 0.1]);
    const kept = suggestLoad(s, 0);
    expect(kept.loot).toHaveLength(80);
    expect(keepLoad(s, kept)).toBeNull();
    expect(cargoOver(s)).toBe(0);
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
    expect(cargoUsed(s)).toBe(6.2);
    expect(unequip(s, main.id, 'armor')).toBeNull();
    expect(cargoUsed(s)).toBe(10.2);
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
    s.pack = { supplies: 6, loot: [trophy(5), makeLoot('crystal', 'Bone Crystal', 6, 'skeleton'), SPEAR(), SPEAR()] };
    expect(cargoOver(s)).toBe(1.3);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pack).toEqual(s.pack);
    expect(cargoOver(r.state)).toBe(1.3);
    expect(GUILD.travel.cargo).toEqual({ perMember: 8, supply: 1, prisoner: 2, other: 1 });
  });
});
