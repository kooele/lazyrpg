// Cargo: supplies, loot, gear and prisoners share the kg the party can carry on the road.
import { describe, expect, it } from 'vitest';
import { ARMORS, ARMOR_TYPES, WEAPONS, WEAPON_TYPES } from '../src/data/content';
import { ENEMIES } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { CITY_NODE, DUSK } from '../src/data/region';
import { isKg, type GameState, type Item } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { cargoCapacity, cargoOver, cargoUsed, carriedLoot, currentLoad, itemKg, keepLoad, loadCargo, packOf, suggestLoad } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { giftWorn } from '../src/game/gifts';
import { equipItem, isAway, itemName, itemsFor, itemValue, makeItem, makeLoot, returnGear, unequip, useEssences } from '../src/game/inventory';
import { randomAdventurer } from '../src/game/people';
import { parseSave, serializeSave } from '../src/game/save';
import { buySupplies } from '../src/game/supplies';
import { setOut, suppliesAhead, travelBlock, travelToward, waitFor } from '../src/game/travel';

/** The main character alone at Millbrook, on a quest there: 10 kg of cargo. */
function onRoad(): GameState {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
  s.gold = 1000;
  acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
  s.quest!.place = 'millbrook';
  setOut(s);
  s.travel = { at: 'millbrook', members: s.travel!.members };
  return s;
}
/** 0.1 kg. */
const trophy = (value: number) => makeLoot('trophy', 'Goblin Ear', value, 'goblin');
/** 2 kg. */
const pelt = (value: number) => makeLoot('material', 'Wolf Pelt', value, 'grey_wolf');
/** 2 kg, 500 gold. */
const SPEAR = () => makeItem('weapon', { type: 'spear', quality: 'fine' });
const prisoner = (seed: number, price: number) => ({ character: randomAdventurer(3, makeRng(seed)), price, wanted: 3 });

describe('cargo', () => {
  it('is 10 kg a member; a supply takes 1, a prisoner 2, loot and gear their weight', () => {
    const s = onRoad();
    expect(cargoCapacity(s)).toBe(10);
    s.pack = { supplies: 2, loot: [trophy(5), pelt(9)] };
    s.prisoners = [prisoner(1, 30)];
    expect(cargoUsed(s)).toBe(6.1);
    // What's in the stash at home takes none, nor does the gear being worn.
    s.inventory.push(makeLoot('crystal', 'Lesser Soul Gem', 9, 'wraith'), SPEAR());
    expect(cargoUsed(s)).toBe(6.1);
    s.pack.loot!.push(makeLoot('crystal', 'Lesser Soul Gem', 9, 'wraith'), SPEAR());
    expect(cargoUsed(s)).toBe(8.2);
    s.pack.loot!.splice(2);
    // Loot leaves less room for supplies (whole ones only), and more members carry more.
    s.travel!.at = CITY_NODE;
    buySupplies(s, 99);
    expect(packOf(s).supplies).toBe(5);
    const c = randomAdventurer(3, makeRng(5));
    c.traits = [];
    s.party.push(c);
    s.travel!.members.push(c.id);
    expect(cargoCapacity(s)).toBe(20);
  });

  it('a battle\'s loot and prisoners are carried; too many must be cut down before the party travels on', () => {
    const s = onRoad();
    s.pack = { supplies: 4 };
    const orcs = [1, 2, 3, 4].map((i) => makeEnemy('orc', 6, makeRng(i)));
    const bandits = [5, 6].map((i) => makeEnemy('bandit', 3, makeRng(i)));
    bandits.forEach((b, i) => Object.assign(b, { weapon: { type: 'spear', quality: i ? 'shoddy' : 'crude' }, armor: null }));
    const lines = resolveQuest(s, 'victory', makeRng(1), [{ id: s.mainId, lowestHp: 1, fell: false }], bandits, { killed: orcs, total: 6 }, 4);
    // Four orcs' tusks and arm rings, and one bandit's spear (the other's isn't worth taking).
    expect(carriedLoot(s).filter((i) => i.kind === 'trophy')).toHaveLength(4);
    expect(carriedLoot(s).filter((i) => i.kind === 'junk')).toHaveLength(4);
    expect(carriedLoot(s).filter((i) => i.kind === 'weapon').map(itemName)).toEqual(['Crude Spear']);
    expect(s.inventory.some((i) => i.kind === 'trophy' || i.kind === 'junk')).toBe(false);
    expect(cargoUsed(s)).toBe(12.4); // 4 supplies, 4 x (0.2 + 0.4), a spear, 2 prisoners
    expect(cargoOver(s)).toBe(2.4);
    expect(lines.join(' ')).toMatch(/more than the party can carry \(12\.4\/10 kg\)/);
    // It can't travel or wait until something is left behind.
    const hour = s.hour;
    expect(travelBlock(s)).toMatch(/more with it than it can carry/);
    travelToward(s, CITY_NODE);
    waitFor(s, 1);
    expect([s.travel!.at, s.hour]).toEqual(['millbrook', hour]);
    expect(keepLoad(s, currentLoad(s))).toMatch(/more than the party can carry/);
    const [freed, kept] = s.prisoners.map((p) => p.character);
    expect(keepLoad(s, { supplies: 2, loot: carriedLoot(s).filter((i) => i.kind === 'trophy'), prisoners: [kept.id] })).toBeNull();
    expect(cargoUsed(s)).toBe(4.8);
    expect(s.prisoners.map((p) => p.character.id)).toEqual([kept.id]);
    expect(s.questReport!.lines.at(-1)).toBe(`Left behind on the road: 2 supplies, Iron Arm Ring ×4, Crude Spear, ${freed.name} (set free).`);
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

  it('suggests the supplies the road needs, then the most gold for the weight, then spare supplies', () => {
    const s = onRoad();
    const loot = [pelt(5), pelt(40), pelt(20)];
    s.pack = { supplies: 5, loot };
    s.prisoners = [prisoner(1, 60), prisoner(2, 4)];
    const values = (l: Item[]) => l.map(itemValue);
    const a = suggestLoad(s, 1);
    expect(values(a.loot)).toEqual([40, 20, 5]);
    expect(a.prisoners).toEqual([s.prisoners[0].character.id]);
    expect(a.supplies).toBe(2);
    expect(loadCargo(a)).toBe(10);
    // With more to eat on the way, the cheapest loot goes first.
    const b = suggestLoad(s, 5);
    expect(b.supplies).toBe(5);
    expect(values(b.loot)).toEqual([40]);
    expect(b.prisoners).toHaveLength(1);
  });

  it('what is worth the most for its weight is kept first: a bear\'s claws before its pelt', () => {
    const s = onRoad();
    s.pack = { supplies: 7, loot: [makeLoot('material', 'Bear Pelt', 42, 'brown_bear'), pelt(20), makeLoot('material', 'Bear Claws', 10, 'brown_bear'), SPEAR()] };
    expect(suggestLoad(s, 7).loot.map(itemName)).toEqual(['Fine Spear', 'Bear Claws']);
    const b = suggestLoad(s, 5);
    expect(b.loot.map(itemName)).toEqual(['Fine Spear', 'Bear Claws', 'Wolf Pelt']);
    expect(loadCargo(b)).toBe(9.4);
    expect(keepLoad(s, b)).toBeNull();
  });

  it('everything the party can carry has a weight in kg, in tenths', () => {
    for (const e of Object.values(ENEMIES)) for (const d of e.drops) expect(itemKg(makeLoot(d.kind, d.name, d.value, e.id)), d.name).toBe(d.kg);
    for (const type of WEAPON_TYPES) expect(itemKg(makeItem('weapon', { type, quality: 'fine' })), type).toBe(WEAPONS[type].kg);
    for (const type of ARMOR_TYPES) expect(itemKg(makeItem('armor', { type, quality: 'crude' })), type).toBe(ARMORS[type].kg);
    expect([ARMORS.leather.kg, ARMORS.mail.kg, ARMORS.plate.kg, WEAPONS.spear.kg]).toEqual([5, 12, 20, 2]);
    const { treasure, collect } = GUILD.questTypes;
    for (const v of treasure.valuables) expect(itemKg(makeLoot('junk', v.name, 50, 'treasure')), v.name).toBe(v.kg);
    for (const r of Object.values(collect.resources)) expect(itemKg(makeLoot('material', r.item, 20, `resource:${r.id}`)), r.id).toBe(r.kg);
    expect([0.1, 2, 12.7].every(isKg)).toBe(true);
    expect([0, 0.25, -1, '2', undefined].some(isKg)).toBe(false);
    // Loot no longer in the game (from an older save) weighs 1 kg.
    expect(itemKg(makeLoot('junk', 'Rusted Helmet', 4, 'skeleton'))).toBe(1);
    expect(itemKg(makeLoot('material', 'Unicorn Horn', 49, 'unicorn'))).toBe(1);
  });

  it('fractions add up exactly: 100 goblin ears are a member\'s 10 kg, one more is too much', () => {
    const s = onRoad();
    s.pack = { supplies: 0, loot: Array.from({ length: 100 }, () => trophy(9)) };
    expect([cargoUsed(s), cargoOver(s)]).toEqual([10, 0]);
    s.pack.loot!.push(trophy(9));
    expect([cargoUsed(s), cargoOver(s)]).toEqual([10.1, 0.1]);
    const kept = suggestLoad(s, 0);
    expect(kept.loot).toHaveLength(100);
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
    const gem = makeLoot('crystal', 'Lesser Soul Gem', 30, 'wraith');
    const spear = SPEAR();
    const ember = makeLoot('crystal', 'Hellfire Ember', 20, 'imp');
    s.pack = { supplies: 3, loot: [spear, gem] };
    s.inventory = [plate, ember];
    expect([isAway(s, main), isAway(s, home)]).toEqual([true, false]);
    expect(itemsFor(s, main)).toEqual([spear, gem]);
    expect(itemsFor(s, home)).toEqual([plate, ember]);
    // Neither side reaches the other's things.
    expect(equipItem(s, main.id, plate.id)).toMatch(/no longer carries/);
    expect(equipItem(s, home.id, spear.id)).toMatch(/no longer in the stash/);
    expect(useEssences(s, main.id, [ember.id])).toMatch(/No essence/);
    expect(useEssences(s, home.id, [gem.id])).toMatch(/No essence/);
    // A swap on the road leaves the old piece in the cargo; taking one off adds to it.
    expect(equipItem(s, main.id, spear.id)).toBeNull();
    expect(carriedLoot(s).map(itemName)).toEqual(['Lesser Soul Gem', 'Crude Sword and Shield']);
    expect(cargoUsed(s)).toBe(7.6);
    expect(unequip(s, main.id, 'armor')).toBeNull();
    expect(cargoUsed(s)).toBe(12.6);
    expect(useEssences(s, main.id, [gem.id])).toMatchObject({ xp: 60 });
    expect(carriedLoot(s).map(itemName)).toEqual(['Crude Sword and Shield', 'Crude Leather']);
    expect(packOf(s).supplies).toBe(3);
    expect(s.inventory).toEqual([plate, ember]);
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
    s.pack = { supplies: 6, loot: [trophy(5), makeLoot('crystal', 'Lesser Soul Gem', 6, 'wraith'), SPEAR(), SPEAR()] };
    expect(cargoOver(s)).toBe(0.2);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pack).toEqual(s.pack);
    expect(cargoOver(r.state)).toBe(0.2);
    expect(GUILD.travel.cargo).toEqual({ perMember: 10, supply: 1, prisoner: 2, other: 1 });
  });
});
