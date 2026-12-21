// Enemy drops by AI type: tribal trophies (gold at the city gate), wildlife materials (sold), evil crystals (XP);
// humans none of these (their bounty as prisoners, by wanted level). And a junk item from every enemy (sold).
import { describe, expect, it } from 'vitest';
import enemiesJson from '../src/data/enemies.json';
import { ENEMIES, LOOT, parseEnemies, wantedChances } from '../src/data/enemies';
import { xpToNext } from '../src/data/content';
import type { GameState } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { equipItem, itemName, itemValue, sortItems, stacks, trophies, turnInTrophies, useCrystals } from '../src/game/inventory';
import { battleLoot, bounty, enemyLoot, enslavable, lootValue, rollWanted, trophyWorth } from '../src/game/loot';
import { fairReward, typeStrength } from '../src/game/board';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
const worth = (type: string) => Math.max(5, Math.ceil(typeStrength(type) ** 0.8 - 1e-9));

describe('loot data', () => {
  it('each AI type drops its own kind (wildlife a material, tribal a trophy, evil a crystal, humans none), and all of them junk', () => {
    expect(LOOT.value).toMatchObject({ exponent: 0.8, trophyFactor: 1, minTrophy: 5, materialFactor: 1.2, materialBonus: 2, crystalTrophies: 1, junkFactor: 0.6, minJunk: 3 });
    const want = { beast: 'material', tribal: 'trophy', evil: 'crystal', human: undefined } as const;
    for (const e of Object.values(ENEMIES)) {
      expect(Object.keys(e.drops), e.id).toEqual(want[e.ai] ? [want[e.ai], 'junk'] : ['junk']);
    }
    // Every drop has a name of its own.
    const names = Object.values(ENEMIES).flatMap((e) => Object.values(e.drops).map((d) => d.name));
    expect(new Set(names).size).toBe(names.length);
    expect(ENEMIES.grey_wolf.drops).toEqual({ material: { name: 'Wolf Pelt', cargo: 1 }, junk: { name: 'Wolf Fang', cargo: 0.1 } });
    expect(ENEMIES.goblin.drops).toEqual({ trophy: { name: 'Goblin Ear', cargo: 0.1 }, junk: { name: 'Stolen Trinkets', cargo: 0.5 } });
    expect(ENEMIES.skeleton.drops).toEqual({ crystal: { name: 'Bone Crystal', cargo: 0.2 }, junk: { name: 'Rusted Helmet', cargo: 1 } });
    expect(ENEMIES.bandit.drops).toEqual({ junk: { name: 'Bandit Mask', cargo: 0.1 } });
  });

  it('is validated: the right kind for the AI type, and required where there is one', () => {
    const bad = JSON.parse(JSON.stringify(enemiesJson));
    delete bad.enemies.grey_wolf.drops;
    expect(() => parseEnemies(bad)).toThrow(/enemies.grey_wolf.drops/);
    const wrong = JSON.parse(JSON.stringify(enemiesJson));
    wrong.enemies.grey_wolf.drops = { trophy: { name: 'Wolf Head', cargo: 1 }, junk: { name: 'Wolf Fang', cargo: 0.1 } };
    expect(() => parseEnemies(wrong)).toThrow(/enemies.grey_wolf.drops.trophy/);
    const human = JSON.parse(JSON.stringify(enemiesJson));
    human.enemies.bandit.drops = { trophy: { name: 'Bandit Ear', cargo: 0.1 }, junk: { name: 'Bandit Mask', cargo: 0.1 } };
    expect(() => parseEnemies(human)).toThrow(/enemies.bandit.drops.trophy.*they drop junk/);
    const clean = JSON.parse(JSON.stringify(enemiesJson));
    clean.enemies.grey_wolf.drops = { material: { name: 'Wolf Pelt', cargo: 1 } };
    expect(() => parseEnemies(clean)).toThrow(/enemies.grey_wolf.drops.junk/);
    // Cargo is in tenths, at least 0.1.
    for (const cargo of [undefined, 0, -1, 0.25, '1']) {
      const heavy = JSON.parse(JSON.stringify(enemiesJson));
      heavy.enemies.grey_wolf.drops.junk.cargo = cargo;
      expect(() => parseEnemies(heavy), String(cargo)).toThrow(/enemies.grey_wolf.drops.junk.cargo.*tenths/);
    }
  });
});

describe('enemy loot', () => {
  it('values: a trophy strength^0.8 (at least 5), a material 1.2x a trophy + 2, a crystal a trophy in XP, a bounty a trophy x wanted^1.5', () => {
    for (const t of Object.keys(ENEMIES)) expect(trophyWorth(t), t).toBe(worth(t));
    expect(lootValue('trophy', 'orc')).toBe(trophyWorth('orc'));
    expect(lootValue('material', 'grey_wolf')).toBe(Math.ceil(trophyWorth('grey_wolf') * 1.2 + 2 - 1e-9));
    expect(lootValue('material', 'giant_rat')).toBe(Math.ceil(trophyWorth('giant_rat') * 1.2 + 2 - 1e-9));
    expect(lootValue('crystal', 'demon')).toBe(trophyWorth('demon'));
    expect(bounty('bandit', 1)).toBe(trophyWorth('bandit'));
    expect(bounty('bandit', 4)).toBe(8 * trophyWorth('bandit'));
    expect(bounty('bandit', 3)).toBe(Math.round(3 ** 1.5 * trophyWorth('bandit')));
    // Stronger types are worth more; every enemy of a type is worth the same.
    expect(trophyWorth('dire_wolf')).toBeGreaterThan(trophyWorth('grey_wolf'));
    expect(trophyWorth('grey_wolf')).toBeGreaterThan(trophyWorth('giant_rat'));
    expect(trophyWorth('demon')).toBeGreaterThan(trophyWorth('dire_wolf'));
    expect(trophyWorth('bandit_chief')).toBeGreaterThan(trophyWorth('bandit'));
  });

  it('goes by the enemy itself: a trophy is the usual gold of a quest to fight one of it', () => {
    for (const t of Object.keys(ENEMIES)) expect(trophyWorth(t), t).toBe(Math.max(5, Math.ceil(fairReward({ mix: { [t]: 1 } }) - 1e-9)));
    // The weakest get the least a trophy is worth; the strongest are told apart (none is past the end of the scale).
    expect(Object.keys(ENEMIES).filter((t) => typeStrength(t) ** 0.8 <= 4).sort()).toEqual(['giant_rat', 'green_slime', 'kobold']);
    const tops = ['young_dragon', 'lich', 'pit_fiend', 'adult_dragon', 'ancient_dragon'];
    for (let i = 1; i < tops.length; i++) expect(trophyWorth(tops[i]), tops[i]).toBeGreaterThan(trophyWorth(tops[i - 1]));
    expect([lootValue('trophy', 'kobold'), lootValue('material', 'giant_rat'), lootValue('trophy', 'orc'), lootValue('material', 'brown_bear')]).toEqual([5, 8, 19, 49]);
    expect([lootValue('crystal', 'pit_fiend'), lootValue('material', 'adult_dragon'), lootValue('material', 'ancient_dragon')]).toEqual([456, 587, 1273]);
  });

  it('junk: 0.6x a trophy, rounded up, at least 3; always worth less than what else the enemy drops', () => {
    for (const e of Object.values(ENEMIES)) {
      const junk = lootValue('junk', e.id);
      expect(junk, e.id).toBe(Math.max(3, Math.ceil(trophyWorth(e.id) * 0.6 - 1e-9)));
      for (const kind of ['material', 'trophy', 'crystal'] as const) if (e.drops[kind]) expect(junk, e.id).toBeLessThan(lootValue(kind, e.id));
    }
    expect(['giant_rat', 'goblin', 'orc', 'troll', 'ancient_dragon'].map((t) => lootValue('junk', t))).toEqual([3, 6, 12, 52, 636]);
  });

  it('each enemy drops one item of its kind and its junk (humans only junk); tribal weapons and human gear stay on the field', () => {
    const wolf = enemyLoot(makeEnemy('grey_wolf', 4, makeRng(1)));
    expect(wolf.map((i) => [i.kind, i.name, i.value])).toEqual([['material', 'Wolf Pelt', lootValue('material', 'grey_wolf')], ['junk', 'Wolf Fang', lootValue('junk', 'grey_wolf')]]);
    expect(enemyLoot(makeEnemy('goblin', 5, makeRng(2))).map((i) => [i.kind, i.name])).toEqual([['trophy', 'Goblin Ear'], ['junk', 'Stolen Trinkets']]);
    expect(enemyLoot(makeEnemy('skeleton', 8, makeRng(3))).map((i) => [i.kind, i.name])).toEqual([['crystal', 'Bone Crystal'], ['junk', 'Rusted Helmet']]);
    const bandit = makeEnemy('bandit', 5, makeRng(4));
    expect(bandit.weapon).toBeTruthy();
    expect(enemyLoot(bandit).map((i) => [i.kind, i.name, i.value])).toEqual([['junk', 'Bandit Mask', 7]]);
  });

  it('a win brings the drops of the dead and the captured; a defeat brings nothing', () => {
    const wolves = [makeEnemy('grey_wolf', 4, makeRng(1)), makeEnemy('grey_wolf', 4, makeRng(2))];
    const goblin = makeEnemy('goblin', 5, makeRng(5));
    const captive = makeEnemy('bandit', 5, makeRng(3));
    const win = battleLoot([...wolves, goblin], [captive], 'victory');
    expect(win.map((i) => [i.kind, itemName(i)])).toEqual([
      ['material', 'Wolf Pelt'], ['junk', 'Wolf Fang'], ['material', 'Wolf Pelt'], ['junk', 'Wolf Fang'], ['trophy', 'Goblin Ear'], ['junk', 'Stolen Trinkets'], ['junk', 'Bandit Mask'],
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
    expect(lines).toContain(`Trophies: Goblin Ear. Turn them in at the city gate (${lootValue('trophy', 'goblin')} gold).`);
    expect(lines).toContain(`Materials: Wolf Pelt ×2 (to sell at the Marketplace: ${2 * lootValue('material', 'grey_wolf')} gold).`);
    expect(lines).toContain(`Crystals: Bone Crystal (to use on members in Equipment: ${lootValue('crystal', 'skeleton')} XP in all).`);
    expect(lines).toContain(`Junk: Wolf Fang ×2, Stolen Trinkets, Rusted Helmet (to sell at the Marketplace: ${2 * lootValue('junk', 'grey_wolf') + lootValue('junk', 'goblin') + lootValue('junk', 'skeleton')} gold).`);
    expect(trophies(s)).toHaveLength(1);
  });
});

describe('wanted levels', () => {
  it('1 to 5, each less likely by the same factor, a bounty of 2.5 trophies on average', () => {
    const W = LOOT.wanted;
    expect(W).toMatchObject({ levels: 5, exponent: 1.5, meanTrophies: 2.5, slaveFrom: 3 });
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
    bad.loot.wanted.meanTrophies = 20;
    expect(() => parseEnemies(bad)).toThrow(/loot.wanted.meanTrophies/);
  });
});

describe('the stash with loot', () => {
  it('stacks identical loot; sorts gear, then materials, trophies, crystals and junk', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('skeleton', 6, makeRng(9))));
    s.inventory.push(...enemyLoot(makeEnemy('brown_bear', 12, makeRng(1))), ...enemyLoot(makeEnemy('brown_bear', 12, makeRng(2))));
    s.inventory.push(...enemyLoot(makeEnemy('brown_bear', 12, makeRng(3))), ...enemyLoot(makeEnemy('orc', 6, makeRng(4))));
    const sorted = sortItems(s.inventory);
    expect(sorted.map((i) => i.kind)).toEqual(['material', 'material', 'material', 'trophy', 'crystal', 'junk', 'junk', 'junk', 'junk', 'junk']);
    expect(stacks(sorted).map((st) => [itemName(st.item), itemValue(st.item), st.count])).toEqual([
      ['Bear Pelt', lootValue('material', 'brown_bear'), 3], ['Orc Tusk', lootValue('trophy', 'orc'), 1], ['Bone Crystal', lootValue('crystal', 'skeleton'), 1],
      ['Bear Claw', lootValue('junk', 'brown_bear'), 3], ['Iron Arm Ring', lootValue('junk', 'orc'), 1], ['Rusted Helmet', lootValue('junk', 'skeleton'), 1],
    ]);
    expect(equipItem(s, s.party[0].id, sorted[0].id)).toMatch(/can't be equipped/);
  });

  it('trophies are turned in at the gate for their value; other loot stays', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('troll', 16, makeRng(2))));
    const gold = s.gold;
    const worth = lootValue('trophy', 'troll');
    expect(turnInTrophies(s)).toBe(worth);
    expect(s.gold).toBe(gold + worth);
    expect(trophies(s)).toHaveLength(0);
    expect(s.inventory.map(itemName)).toEqual(['Wolf Pelt', 'Wolf Fang', 'Troll Claw']);
    expect(turnInTrophies(s)).toBe(0);
  });

  it('crystals are used on a member for their XP, and used up', () => {
    const s = start();
    const crystals = [...enemyLoot(makeEnemy('demon', 20, makeRng(1))), ...enemyLoot(makeEnemy('demon', 20, makeRng(2)))].filter((i) => i.kind === 'crystal');
    s.inventory.push(...crystals, ...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(3))));
    const c = s.party[0];
    const xp = 2 * lootValue('crystal', 'demon');
    let levels = 0;
    for (let left = xp, L = c.level, x = c.xp + left; x >= xpToNext(L); x -= xpToNext(L), L++) levels++;
    expect(useCrystals(s, c.id, crystals.map((i) => i.id))).toEqual({ xp, levels });
    expect(s.inventory.map((i) => i.kind)).toEqual(['material', 'junk']);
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
