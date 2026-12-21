// Cargo: supplies, trophies, materials and prisoners share what the party can carry on the road.
import { describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { CITY_NODE, DUSK } from '../src/data/region';
import type { GameState, LootItem } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { cargoCapacity, cargoOver, cargoUsed, carriedLoot, currentLoad, keepLoad, loadCargo, packOf, suggestLoad } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { makeLoot } from '../src/game/inventory';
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
const prisoner = (seed: number, price: number) => ({ character: randomAdventurer(3, makeRng(seed)), price, wanted: 3 });

describe('cargo', () => {
  it('is 8 a member; a supply, trophy or material takes 1, a prisoner 2, crystals and gear none', () => {
    const s = onRoad();
    expect(cargoCapacity(s)).toBe(8);
    s.pack = { supplies: 2, loot: [trophy(5), makeLoot('material', 'Wolf Pelt', 9, 'grey_wolf')] };
    s.prisoners = [prisoner(1, 30)];
    expect(cargoUsed(s)).toBe(2 + 1 + 1 + 2);
    s.inventory.push(makeLoot('crystal', 'Bone Crystal', 9, 'skeleton'), { id: 'x', kind: 'weapon', type: 'spear', quality: 'fine' });
    expect(cargoUsed(s)).toBe(6);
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

  it('a battle\'s trophies and prisoners are carried; too many must be cut down before the party travels on', () => {
    const s = onRoad();
    s.pack = { supplies: 4 };
    const orcs = [1, 2, 3, 4].map((i) => makeEnemy('orc', 6, makeRng(i)));
    const bandits = [5, 6].map((i) => makeEnemy('bandit', 3, makeRng(i)));
    const lines = resolveQuest(s, 'victory', makeRng(1), [{ id: s.mainId, lowestHp: 1, fell: false }], bandits, { killed: orcs, total: 6 }, 4);
    expect(carriedLoot(s)).toHaveLength(4);
    expect(s.inventory.some((i) => i.kind === 'trophy')).toBe(false);
    expect(cargoUsed(s)).toBe(4 + 4 + 2 * 2);
    expect(cargoOver(s)).toBe(4);
    expect(lines.join(' ')).toMatch(/more than the party can carry \(12\/8 cargo\)/);
    // It can't travel or wait until something is left behind.
    const hour = s.hour;
    expect(travelBlock(s)).toMatch(/more with it than it can carry/);
    travelToward(s, CITY_NODE);
    waitFor(s, 1);
    expect([s.travel!.at, s.hour]).toEqual(['millbrook', hour]);
    expect(keepLoad(s, currentLoad(s))).toMatch(/more than the party can carry/);
    const [freed, kept] = s.prisoners.map((p) => p.character);
    expect(keepLoad(s, { supplies: 2, loot: carriedLoot(s), prisoners: [kept.id] })).toBeNull();
    expect(cargoUsed(s)).toBe(8);
    expect(s.prisoners.map((p) => p.character.id)).toEqual([kept.id]);
    expect(s.questReport!.lines.at(-1)).toBe(`Left behind on the road: 2 supplies, ${freed.name} (set free).`);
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
    const values = (l: LootItem[]) => l.map((i) => i.value);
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
    s.pack = { supplies: 6, loot: [trophy(5), trophy(6), trophy(7)] };
    expect(cargoOver(s)).toBe(1);
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pack).toEqual(s.pack);
    expect(cargoOver(r.state)).toBe(1);
    expect(GUILD.travel.cargo).toEqual({ perMember: 8, supply: 1, trophy: 1, material: 1, prisoner: 2 });
  });
});
