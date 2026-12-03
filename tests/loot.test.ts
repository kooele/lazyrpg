// Enemy drops by AI type: tribal trophies (gold at the city gate), wildlife materials (sold), evil crystals (XP);
// humans nothing (their bounty as prisoners).
import { describe, expect, it } from 'vitest';
import enemiesJson from '../src/data/enemies.json';
import { ENEMIES, LOOT, parseEnemies } from '../src/data/enemies';
import { xpToNext } from '../src/data/content';
import type { GameState, LootItem } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { equipItem, itemName, itemValue, sortedInventory, stacks, trophies, turnInTrophies, useCrystals } from '../src/game/inventory';
import { battleLoot, bounty, enemyLoot, lootValue, trophyWorth } from '../src/game/loot';
import { typeStrengthPerUnit } from '../src/game/board';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(1));
const base = (type: string, level: number) => typeStrengthPerUnit(type, level) ** 0.8 / 3;

describe('loot data', () => {
  it('each AI type drops its own kind: wildlife a material, tribal a trophy, evil a crystal, humans nothing', () => {
    expect(LOOT.value).toMatchObject({ exponent: 0.8, divisor: 3, trophyFactor: 2, materialFactor: 1.2, materialBonus: 5, crystalTrophies: 1, bountyTrophies: 2 });
    const want = { beast: 'material', tribal: 'trophy', evil: 'crystal', human: undefined } as const;
    for (const e of Object.values(ENEMIES)) {
      const kinds = Object.keys(e.drops ?? {});
      expect(kinds, e.id).toEqual(want[e.ai] ? [want[e.ai]] : []);
    }
    expect(ENEMIES.wolf.drops).toEqual({ material: 'Wolf Pelt' });
    expect(ENEMIES.goblin.drops).toEqual({ trophy: 'Goblin Ear' });
    expect(ENEMIES.skeleton.drops).toEqual({ crystal: 'Bone Crystal' });
    expect(ENEMIES.bandit.drops).toBeUndefined();
  });

  it('is validated: the right kind for the AI type, and required where there is one', () => {
    const bad = JSON.parse(JSON.stringify(enemiesJson));
    delete bad.enemies.wolf.drops;
    expect(() => parseEnemies(bad)).toThrow(/enemies.wolf.drops/);
    const wrong = JSON.parse(JSON.stringify(enemiesJson));
    wrong.enemies.wolf.drops = { trophy: 'Wolf Fang' };
    expect(() => parseEnemies(wrong)).toThrow(/enemies.wolf.drops.trophy/);
    const human = JSON.parse(JSON.stringify(enemiesJson));
    human.enemies.bandit.drops = { trophy: 'Bandit Mask' };
    expect(() => parseEnemies(human)).toThrow(/enemies.bandit.drops.trophy.*drop nothing/);
  });
});

describe('enemy loot', () => {
  it('values: a trophy 2x the base, a material 1.2x a trophy + 5, a crystal a trophy in XP, a bounty 2 trophies', () => {
    expect(trophyWorth('orc', 9)).toBe(Math.ceil(base('orc', 9) * 2 - 1e-9));
    expect(lootValue('trophy', 'orc', 9)).toBe(trophyWorth('orc', 9));
    expect(lootValue('material', 'wolf', 4)).toBe(Math.ceil(trophyWorth('wolf', 4) * 1.2 + 5 - 1e-9));
    expect(lootValue('crystal', 'demon', 20)).toBe(trophyWorth('demon', 20));
    expect(bounty('bandit', 5)).toBe(2 * trophyWorth('bandit', 5));
    // Stronger enemies are worth more; a level past a type's range counts as its top level.
    expect(trophyWorth('wolf', 4)).toBeGreaterThan(trophyWorth('wolf', 2));
    expect(trophyWorth('demon', 20)).toBeGreaterThan(trophyWorth('wolf', 4));
    expect(trophyWorth('wolf', 9)).toBe(trophyWorth('wolf', 4));
  });

  it('each enemy drops one item of its kind; tribal weapons and human gear stay on the field', () => {
    const wolf = enemyLoot(makeEnemy('wolf', 4, makeRng(1)));
    expect(wolf.map((i) => [i.kind, i.name, i.value])).toEqual([['material', 'Wolf Pelt', lootValue('material', 'wolf', 4)]]);
    expect(enemyLoot(makeEnemy('goblin', 5, makeRng(2))).map((i) => [i.kind, i.name])).toEqual([['trophy', 'Goblin Ear']]);
    expect(enemyLoot(makeEnemy('skeleton', 8, makeRng(3))).map((i) => [i.kind, i.name])).toEqual([['crystal', 'Bone Crystal']]);
    const bandit = makeEnemy('bandit', 5, makeRng(4));
    expect(bandit.weapon).toBeTruthy();
    expect(enemyLoot(bandit)).toEqual([]);
  });

  it('a win brings the drops of the dead and the captured; a defeat brings nothing', () => {
    const wolves = [makeEnemy('wolf', 4, makeRng(1)), makeEnemy('wolf', 4, makeRng(2))];
    const goblin = makeEnemy('goblin', 5, makeRng(5));
    const captive = makeEnemy('bandit', 5, makeRng(3));
    const win = battleLoot([...wolves, goblin], [captive], 'victory');
    expect(win.map((i) => [i.kind, itemName(i)])).toEqual([['material', 'Wolf Pelt'], ['material', 'Wolf Pelt'], ['trophy', 'Goblin Ear']]);
    expect(battleLoot(wolves, [captive], 'defeat')).toEqual([]);
  });

  it('a won quest reports each kind of loot and puts it in the stash', () => {
    const s = start();
    acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
    s.quest!.days = 1;
    const reward = s.quest!.reward;
    const gold = s.gold;
    const killed = [makeEnemy('wolf', 4, makeRng(1)), makeEnemy('wolf', 4, makeRng(2)), makeEnemy('goblin', 5, makeRng(5)), makeEnemy('skeleton', 6, makeRng(6))];
    const lines = resolveQuest(s, 'victory', makeRng(3), [], [], { killed, total: 4 }).join(' ');
    expect(s.gold).toBe(gold + reward);
    expect(lines).toContain(`Trophies: Goblin Ear. Turn them in at the city gate (${lootValue('trophy', 'goblin', 5)} gold).`);
    expect(lines).toContain(`Materials: Wolf Pelt ×2 (in the stash, to sell: ${2 * lootValue('material', 'wolf', 4)} gold).`);
    expect(lines).toContain(`Crystals: Bone Crystal (in the stash: use them on members in Equipment for ${lootValue('crystal', 'skeleton', 6)} XP in all).`);
    expect(trophies(s)).toHaveLength(1);
  });
});

describe('the stash with loot', () => {
  it('stacks identical loot; sorts gear, then materials, trophies and crystals', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('skeleton', 6, makeRng(9))));
    s.inventory.push(...enemyLoot(makeEnemy('bear', 11, makeRng(1))), ...enemyLoot(makeEnemy('bear', 11, makeRng(2))));
    s.inventory.push(...enemyLoot(makeEnemy('bear', 13, makeRng(3))), ...enemyLoot(makeEnemy('orc', 9, makeRng(4))));
    const [lo, hi] = [lootValue('material', 'bear', 11), lootValue('material', 'bear', 13)];
    const sorted = sortedInventory(s);
    expect(sorted.map((i) => i.kind)).toEqual(['material', 'material', 'material', 'trophy', 'crystal']);
    expect(stacks(sorted).slice(0, 2).map((st) => [itemName(st.item), itemValue(st.item), st.count])).toEqual([['Bear Pelt', hi, 1], ['Bear Pelt', lo, 2]]);
    expect(equipItem(s, s.party[0].id, sorted[0].id)).toMatch(/can't be equipped/);
  });

  it('trophies are turned in at the gate for their value; other loot stays', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('troll', 16, makeRng(2))));
    const gold = s.gold;
    const worth = lootValue('trophy', 'troll', 16);
    expect(turnInTrophies(s)).toBe(worth);
    expect(s.gold).toBe(gold + worth);
    expect(trophies(s)).toHaveLength(0);
    expect(s.inventory.map(itemName)).toEqual(['Wolf Pelt']);
    expect(turnInTrophies(s)).toBe(0);
  });

  it('crystals are used on a member for their XP, and used up', () => {
    const s = start();
    const crystals = [...enemyLoot(makeEnemy('demon', 20, makeRng(1))), ...enemyLoot(makeEnemy('demon', 20, makeRng(2)))];
    s.inventory.push(...crystals, ...enemyLoot(makeEnemy('wolf', 4, makeRng(3))));
    const c = s.party[0];
    const xp = 2 * lootValue('crystal', 'demon', 20);
    let levels = 0;
    for (let left = xp, L = c.level, x = c.xp + left; x >= xpToNext(L); x -= xpToNext(L), L++) levels++;
    expect(useCrystals(s, c.id, crystals.map((i) => i.id))).toEqual({ xp, levels });
    expect(s.inventory.map((i) => i.kind)).toEqual(['material']);
    expect(useCrystals(s, c.id, crystals.map((i) => i.id))).toMatch(/No crystal/);
    expect(useCrystals(s, 'nobody', [s.inventory[0].id])).toMatch(/No such/);
  });

  it('loot survives a save and load; an old save\'s junk loads as materials', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('wraith', 12, makeRng(2))));
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.state.inventory).toEqual(s.inventory);
    const old = JSON.parse(serializeSave(s));
    old.inventory[0].kind = 'junk';
    const o = parseSave(JSON.stringify(old));
    expect(o.ok && (o.state.inventory[0] as LootItem).kind).toBe('material');
    const file = JSON.parse(serializeSave(s));
    file.inventory[0].value = -3;
    expect(parseSave(JSON.stringify(file)).ok).toBe(false);
  });
});
