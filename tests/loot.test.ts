// What enemies leave behind (enemies.json drops): materials and valuables (sold), trophies (gold at the city gate) and
// crystals (XP), set by hand per type; and prisoners' bounties, by wanted level.
import { describe, expect, it } from 'vitest';
import enemiesJson from '../src/data/enemies.json';
import { ENEMIES, LOOT, parseEnemies, wantedChances } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { xpToNext } from '../src/data/content';
import type { DropDef, GameState } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { equipItem, itemName, itemValue, sortItems, stacks, trophies, turnInTrophies, useCrystals } from '../src/game/inventory';
import { battleLoot, bounty, enemyLoot, enslavable, rollWanted } from '../src/game/loot';
import { fairReward, typeStrength } from '../src/game/board';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
/** The one item called `name` in the drops of `type`. */
const drop = (type: string, name: string) => ENEMIES[type].drops.find((d) => d.name === name)!;
const total = (drops: DropDef[], of: (d: DropDef) => number) => drops.reduce((n, d) => n + d.count * of(d), 0);

describe('loot data', () => {
  it('each type leaves what is worth something on it: weak ones a thing or two, mighty ones many', () => {
    expect(ENEMIES.giant_rat.drops).toEqual([{ name: 'Giant Rat Hide', kind: 'material', count: 1, kg: 0.5, value: 9 }]);
    expect(ENEMIES.goblin.drops.map((d) => [d.kind, d.name])).toEqual([['trophy', 'Goblin Ear'], ['junk', 'Stolen Trinkets']]);
    expect(ENEMIES.young_dragon.drops.map((d) => `${d.name} ×${d.count}`)).toEqual(['Dragon Scales ×2', 'Dragon Horn ×2', 'Dragon Teeth ×1', 'Dragon Blood ×1', 'Mana Core ×1']);
    const items = (t: string) => total(ENEMIES[t].drops, () => 1);
    expect(['giant_rat', 'brown_bear', 'fire_drake', 'ancient_dragon'].map(items)).toEqual([1, 3, 6, 9]);
    // Trophies come from the tribes and crystals from the evil, each type of them; humans leave one belonging.
    for (const e of Object.values(ENEMIES)) {
      const kinds = e.drops.map((d) => d.kind);
      expect(kinds.filter((k) => k === 'trophy').length, e.id).toBe(e.ai === 'tribal' ? 1 : 0);
      expect(kinds.filter((k) => k === 'crystal').length, e.id).toBe(e.ai === 'evil' ? 1 : 0);
      if (e.ai === 'human') expect(kinds, e.id).toEqual(['junk']);
    }
  });

  it('prices follow the difficulty of the creature, and nothing is worth less than a supply for its weight', () => {
    for (const e of Object.values(ENEMIES)) {
      // Against the usual gold of a quest to fight one of it (a bounty at wanted level 1).
      const ratio = total(e.drops, (d) => d.value) / bounty(e.id, 1);
      const [lo, hi] = e.ai === 'human' ? [0.5, 0.75] : [1.25, 2.15];
      expect(ratio, e.id).toBeGreaterThan(lo);
      expect(ratio, e.id).toBeLessThan(hi);
      for (const d of e.drops) expect(d.value / d.kg, d.name).toBeGreaterThanOrEqual(GUILD.travel.supplyPrice / GUILD.travel.cargo.supply);
    }
    for (const r of Object.values(GUILD.questTypes.collect.resources)) expect(r.value / r.kg, r.id).toBeGreaterThanOrEqual(GUILD.travel.supplyPrice);
  });

  it('is validated: a list of items, each with a name, kind, whole count and value, and a weight in tenths of a kg', () => {
    const wolf = (drops: unknown) => {
      const bad = JSON.parse(JSON.stringify(enemiesJson));
      bad.enemies.grey_wolf.drops = drops;
      return () => parseEnemies(bad);
    };
    const pelt = { name: 'Wolf Pelt', kind: 'material', kg: 2, value: 20 };
    expect(wolf([pelt])).not.toThrow();
    for (const none of [undefined, [], pelt]) expect(wolf(none)).toThrow(/enemies.grey_wolf.drops.*at least one item/);
    expect(wolf([pelt, { ...pelt, name: '' }])).toThrow(/enemies.grey_wolf.drops\[1\].name/);
    expect(wolf([{ ...pelt, kind: 'weapon' }])).toThrow(/enemies.grey_wolf.drops\[0\].kind.*material, trophy, crystal, junk/);
    for (const kg of [undefined, 0, -1, 0.25, '1']) expect(wolf([{ ...pelt, kg }]), String(kg)).toThrow(/drops\[0\].kg.*tenths/);
    for (const x of [0, 1.5, -2]) {
      expect(wolf([{ ...pelt, count: x }]), String(x)).toThrow(/drops\[0\].count.*whole number/);
      expect(wolf([{ ...pelt, value: x }]), String(x)).toThrow(/drops\[0\].value.*whole number/);
    }
    // An item of the same name is the same everywhere.
    expect(wolf([{ name: 'Bear Pelt', kind: 'material', kg: 10, value: 42 }])).not.toThrow();
    expect(wolf([{ name: 'Bear Pelt', kind: 'material', kg: 10, value: 99 }])).toThrow(/isn't the same as the other "Bear Pelt"/);
  });
});

describe('enemy loot', () => {
  it('a bounty is the usual gold of a quest to fight one of the type (at least 5) x wanted^1.5', () => {
    expect(LOOT.bounty).toEqual({ exponent: 0.8, factor: 1, min: 5 });
    for (const t of Object.keys(ENEMIES)) {
      expect(bounty(t, 1), t).toBe(Math.max(5, Math.ceil(typeStrength(t) ** 0.8 - 1e-9)));
      expect(bounty(t, 1), t).toBe(Math.max(5, Math.ceil(fairReward({ mix: { [t]: 1 } }) - 1e-9)));
    }
    expect(bounty('bandit', 4)).toBe(8 * bounty('bandit', 1));
    expect(bounty('bandit', 3)).toBe(Math.round(3 ** 1.5 * bounty('bandit', 1)));
    expect(bounty('bandit_chief', 1)).toBeGreaterThan(bounty('bandit', 1));
  });

  it('each enemy leaves all of its drops; weapons and armor stay on the field', () => {
    const loot = (t: string) => enemyLoot(makeEnemy(t, 5, makeRng(1))).map((i) => [i.kind, i.name, i.value, i.source]);
    expect(loot('grey_wolf')).toEqual([['material', 'Wolf Pelt', 20, 'grey_wolf'], ['material', 'Wolf Fangs', 4, 'grey_wolf']]);
    expect(loot('skeleton')).toEqual([['crystal', 'Bone Crystal', 8, 'skeleton']]);
    expect(loot('minotaur').map((i) => i[1])).toEqual(['Minotaur Horn', 'Minotaur Horn', 'Minotaur Hide', 'Brass Nose Ring']);
    const bandit = makeEnemy('bandit', 5, makeRng(4));
    expect(bandit.weapon).toBeTruthy();
    expect(enemyLoot(bandit).map((i) => [i.kind, i.name, i.value])).toEqual([['junk', 'Lockpicks', 7]]);
  });

  it('a win brings the drops of the dead and the captured; a defeat brings nothing', () => {
    const wolves = [makeEnemy('grey_wolf', 4, makeRng(1)), makeEnemy('grey_wolf', 4, makeRng(2))];
    const goblin = makeEnemy('goblin', 5, makeRng(5));
    const captive = makeEnemy('bandit', 5, makeRng(3));
    const win = battleLoot([...wolves, goblin], [captive], 'victory');
    expect(win.map((i) => [i.kind, itemName(i)])).toEqual([
      ['material', 'Wolf Pelt'], ['material', 'Wolf Fangs'], ['material', 'Wolf Pelt'], ['material', 'Wolf Fangs'], ['trophy', 'Goblin Ear'], ['junk', 'Stolen Trinkets'], ['junk', 'Lockpicks'],
    ]);
    expect(battleLoot(wolves, [captive], 'defeat')).toEqual([]);
  });

  it('a won quest reports each kind of loot and puts it in the stash', () => {
    const s = start();
    acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
    s.quest!.days = 1;
    const reward = s.quest!.reward;
    const gold = s.gold;
    const killed = [makeEnemy('grey_wolf', 4, makeRng(1)), makeEnemy('grey_wolf', 4, makeRng(2)), makeEnemy('goblin', 5, makeRng(5)), makeEnemy('skeleton', 6, makeRng(6))];
    const lines = resolveQuest(s, 'victory', makeRng(3), [], [], { killed, total: 4 }).join(' ');
    expect(s.gold).toBe(gold + reward);
    expect(lines).toContain('Trophies: Goblin Ear. Turn them in at the city gate (9 gold).');
    expect(lines).toContain('Materials: Wolf Pelt ×2, Wolf Fangs ×2 (to sell at the Marketplace: 48 gold).');
    expect(lines).toContain('Crystals: Bone Crystal (to use on members in Equipment: 8 XP in all).');
    expect(lines).toContain('Valuables: Stolen Trinkets (to sell at the Marketplace: 5 gold).');
    expect(trophies(s)).toHaveLength(1);
  });
});

describe('wanted levels', () => {
  it('1 to 5, each less likely by the same factor, 2.5 times the lowest bounty on average', () => {
    const W = LOOT.wanted;
    expect(W).toMatchObject({ levels: 5, exponent: 1.5, meanBounty: 2.5, slaveFrom: 3 });
    expect(W.chances).toHaveLength(5);
    expect(W.chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(W.chances.reduce((sum, c, i) => sum + c * (i + 1) ** 1.5, 0)).toBeCloseTo(2.5, 6);
    const r = W.chances[1] / W.chances[0];
    for (let i = 2; i < 5; i++) expect(W.chances[i] / W.chances[i - 1]).toBeCloseTo(r, 9);
    expect(W.chances.map((c) => Math.round(c * 100))).toEqual([57, 25, 11, 5, 2]);
    expect(wantedChances(3, 1, 2)).toEqual([1 / 3, 1 / 3, 1 / 3].map((x) => expect.closeTo(x, 6)));
  });

  it('are rolled by those chances; only 3 and up may be enslaved', () => {
    const rng = makeRng(7);
    const n = 20000;
    const counts = [0, 0, 0, 0, 0];
    let pay = 0;
    for (let i = 0; i < n; i++) { const w = rollWanted(rng); counts[w - 1]++; pay += w ** 1.5; }
    counts.forEach((c, i) => expect(c / n).toBeCloseTo(LOOT.wanted.chances[i], 1));
    expect(pay / n).toBeCloseTo(2.5, 1);
    expect([1, 2, 3, 4, 5].map(enslavable)).toEqual([false, false, true, true, true]);
  });

  it('is validated', () => {
    const bad = JSON.parse(JSON.stringify(enemiesJson));
    bad.loot.wanted.meanBounty = 20;
    expect(() => parseEnemies(bad)).toThrow(/loot.wanted.meanBounty/);
  });
});

describe('the stash with loot', () => {
  it('stacks identical loot; sorts gear, then materials, trophies, crystals and valuables', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('skeleton', 6, makeRng(9))));
    s.inventory.push(...enemyLoot(makeEnemy('brown_bear', 12, makeRng(1))), ...enemyLoot(makeEnemy('brown_bear', 12, makeRng(2))));
    s.inventory.push(...enemyLoot(makeEnemy('brown_bear', 12, makeRng(3))), ...enemyLoot(makeEnemy('orc', 6, makeRng(4))));
    const sorted = sortItems(s.inventory);
    expect(sorted.map((i) => i.kind)).toEqual([...Array(9).fill('material'), 'trophy', 'crystal', 'junk']);
    expect(stacks(sorted).map((st) => [itemName(st.item), itemValue(st.item), st.count])).toEqual([
      ['Bear Pelt', 42, 3], ['Bear Gall', 18, 3], ['Bear Claws', 10, 3], ['Orc Tusk', 19, 1], ['Bone Crystal', 8, 1], ['Iron Arm Ring', 11, 1],
    ]);
    expect(equipItem(s, s.party[0].id, sorted[0].id)).toMatch(/can't be equipped/);
  });

  it('trophies are turned in at the gate for their value; other loot stays', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('troll', 16, makeRng(2))));
    const gold = s.gold;
    const worth = drop('troll', 'Troll Tooth').value;
    expect(turnInTrophies(s)).toBe(worth);
    expect(s.gold).toBe(gold + worth);
    expect(trophies(s)).toHaveLength(0);
    expect(s.inventory.map(itemName)).toEqual(['Wolf Pelt', 'Wolf Fangs', 'Troll Hide', 'Troll Blood']);
    expect(turnInTrophies(s)).toBe(0);
  });

  it('crystals are used on a member for their XP, and used up', () => {
    const s = start();
    const crystals = [...enemyLoot(makeEnemy('demon', 20, makeRng(1))), ...enemyLoot(makeEnemy('demon', 20, makeRng(2)))].filter((i) => i.kind === 'crystal');
    s.inventory.push(...crystals, ...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(3))));
    const c = s.party[0];
    const xp = 2 * drop('demon', 'Brimstone Crystal').value;
    let levels = 0;
    for (let left = xp, L = c.level, x = c.xp + left; x >= xpToNext(L); x -= xpToNext(L), L++) levels++;
    expect(useCrystals(s, c.id, crystals.map((i) => i.id))).toEqual({ xp, levels });
    expect(s.inventory.map((i) => i.kind)).toEqual(['material', 'material']);
    expect(useCrystals(s, c.id, crystals.map((i) => i.id))).toMatch(/No crystal/);
    expect(useCrystals(s, 'nobody', [s.inventory[0].id])).toMatch(/No such/);
  });

  it('loot survives a save and load', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('wraith', 12, makeRng(2))));
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.inventory).toEqual(s.inventory);
    const file = JSON.parse(serializeSave(s));
    file.inventory[0].value = -3;
    expect(parseSave(JSON.stringify(file)).ok).toBe(false);
  });
});
