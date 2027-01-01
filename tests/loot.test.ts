// What enemies leave behind (enemies.json drops): materials, valuables, trophies and essences, set by hand per type, and
// the gear of those who fight with it; and prisoners' bounties, by wanted level.
import { describe, expect, it } from 'vitest';
import enemiesJson from '../src/data/enemies.json';
import { ENEMIES, LOOT, parseEnemies, wantedChances } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { xpToNext } from '../src/data/content';
import { RANKS, type DropDef, type GameState, type Rank } from '../src/data/types';
import { generateMix, makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveQuest } from '../src/game/city';
import { equipItem, itemName, itemValue, itemXp, sortItems, stacks, trophies, turnInTrophies, useEssences } from '../src/game/inventory';
import { listItems, marketplaceDay } from '../src/game/marketplace';
import { battleLoot, bounty, enemyLoot, enslavable, rollWanted } from '../src/game/loot';
import { fairReward, makeQuest, mostLoot, typeStrength } from '../src/game/board';
import { OBJECTIVES } from '../src/game/objective';
import { parseSave, serializeSave } from '../src/game/save';

const start = (): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword'), 'Testers', makeRng(1));
/** The one item called `name` in the drops of `type`. */
const drop = (type: string, name: string) => ENEMIES[type].drops.find((d) => d.name === name)!;
const total = (drops: DropDef[], of: (d: DropDef) => number) => drops.reduce((n, d) => n + d.count * of(d), 0);

describe('loot data', () => {
  it('each type leaves whatever is worth something on it: weak ones a thing or two, mighty ones many', () => {
    expect(ENEMIES.giant_rat.drops).toEqual([{ name: 'Giant Rat Hide', kind: 'material', count: 1, kg: 0.5, value: 5 }]);
    expect(ENEMIES.young_dragon.drops.map((d) => `${d.name} ×${d.count}`)).toEqual(['Dragon Scales ×2', 'Dragon Horn ×2', 'Dragon Teeth ×1', 'Dragon Blood ×1', 'Mana Core ×1']);
    const items = (t: string) => total(ENEMIES[t].drops, () => 1);
    expect(['giant_rat', 'brown_bear', 'fire_drake', 'ancient_dragon'].map(items)).toEqual([1, 3, 6, 9]);
    // What it leaves follows the creature, not its side: a troll's blood and heart, a ghoul's claws, a beast's magic.
    const kinds = (t: string) => ENEMIES[t].drops.map((d) => d.kind);
    expect(kinds('troll')).toEqual(['material', 'material', 'essence']);
    expect(kinds('ghoul')).toEqual(['material', 'valuable']);
    expect(kinds('green_slime')).toEqual(['material', 'essence']);
    expect(kinds('goblin')).toEqual(['trophy', 'valuable']);
    expect(kinds('zombie')).toEqual(['trophy']);
  });

  it('a posted quest\'s loot averages about 0.6 times its gold and never comes to more than it', () => {
    const share: Partial<Record<Rank, number>> = {};
    for (const rank of RANKS) {
      const rng = makeRng(RANKS.indexOf(rank) + 1);
      let sum = 0;
      const n = 600;
      for (let i = 0; i < n; i++) {
        const q = makeQuest(rank, 1, rng);
        const loot = generateMix(q.mix, rng).flatMap(enemyLoot).reduce((t, x) => t + itemValue(x), 0);
        // With everything picked up, a Collect Resources quest's extras too.
        const extras = q.type === 'collect' ? OBJECTIVES.collect.haul!(q, 1, 'victory', rng).reduce((t, x) => t + itemValue(x), 0) : 0;
        expect(loot + extras, `${q.title} (${q.reward} gold)`).toBeLessThanOrEqual(mostLoot(q));
        expect(mostLoot(q), `${q.title} (${q.reward} gold)`).toBeLessThanOrEqual(q.reward);
        sum += loot / q.reward;
      }
      share[rank] = sum / n;
      expect(share[rank], rank).toBeGreaterThan(0.45);
      expect(share[rank], rank).toBeLessThan(0.75);
    }
    // As often as the board posts each rank.
    const w = GUILD.board.rankWeights;
    const mean = RANKS.reduce((t, r) => t + share[r]! * w[r], 0) / RANKS.reduce((t, r) => t + w[r], 0);
    // (0.53 since armor was cut and the same enemies pay a little more: for the balance pass, docs/plans/weapon-trees.md.)
    expect(mean).toBeGreaterThan(0.5);
    expect(mean).toBeLessThan(0.65);
  });

  it('a trophy is one of a kind, and nothing is worth less than a supply for its weight', () => {
    for (const e of Object.values(ENEMIES).filter((x) => x.drops.some((d) => d.kind === 'trophy'))) {
      expect(e.drops.filter((d) => d.kind === 'trophy').map((d) => d.count), e.id).toEqual([1]);
      expect(e.drops.some((d) => d.kind === 'essence'), e.id).toBe(false);
    }
    for (const d of Object.values(ENEMIES).flatMap((e) => e.drops)) expect(d.value / d.kg, d.name).toBeGreaterThanOrEqual(GUILD.travel.supplyPrice / GUILD.travel.cargo.supply);
    for (const r of Object.values(GUILD.questTypes.collect.resources)) expect(r.value / r.kg, r.id).toBeGreaterThanOrEqual(GUILD.travel.supplyPrice);
  });

  it('is validated: a list of items, each with a name, kind, whole count and value, and a weight in tenths of a kg', () => {
    const wolf = (drops: unknown) => {
      const bad = JSON.parse(JSON.stringify(enemiesJson));
      bad.enemies.grey_wolf.drops = drops;
      return () => parseEnemies(bad);
    };
    const pelt = { name: 'Wolf Pelt', kind: 'material', kg: 2, value: 24 };
    expect(wolf([pelt])).not.toThrow();
    for (const none of [undefined, [], pelt]) expect(wolf(none)).toThrow(/enemies.grey_wolf.drops.*at least one item/);
    expect(wolf([pelt, { ...pelt, name: '' }])).toThrow(/enemies.grey_wolf.drops\[1\].name/);
    expect(wolf([{ ...pelt, kind: 'weapon' }])).toThrow(/enemies.grey_wolf.drops\[0\].kind.*material, trophy, essence, valuable/);
    for (const kg of [undefined, 0, -1, 0.25, '1']) expect(wolf([{ ...pelt, kg }]), String(kg)).toThrow(/drops\[0\].kg.*tenths/);
    for (const x of [0, 1.5, -2]) {
      expect(wolf([{ ...pelt, count: x }]), String(x)).toThrow(/drops\[0\].count.*whole number/);
      expect(wolf([{ ...pelt, value: x }]), String(x)).toThrow(/drops\[0\].value.*whole number/);
    }
    // An item of the same name is the same everywhere.
    expect(wolf([{ name: 'Bear Pelt', kind: 'material', kg: 10, value: 52 }])).not.toThrow();
    expect(wolf([{ name: 'Bear Pelt', kind: 'material', kg: 10, value: 99 }])).toThrow(/isn't the same as the other "Bear Pelt"/);
    // A bandit has its gear to leave; a human's gear is rolled, not set.
    const bad = JSON.parse(JSON.stringify(enemiesJson));
    expect(bad.enemies.bandit.drops).toBeUndefined();
    bad.enemies.bandit.gearQuality = 'fine';
    expect(() => parseEnemies(bad)).toThrow(/enemies.bandit.gearQuality/);
    delete bad.enemies.bandit.gearQuality;
    bad.loot.humanGear.worst = 'crude';
    expect(() => parseEnemies(bad)).toThrow(/loot.humanGear.worst/);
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

  it('each enemy leaves all of its drops, and the gear it fought with if the party could use it', () => {
    const loot = (t: string) => enemyLoot(makeEnemy(t, ENEMIES[t].level, makeRng(1))).map((i) => [i.kind, itemName(i), itemValue(i)]);
    expect(loot('grey_wolf')).toEqual([['material', 'Wolf Pelt', 21], ['material', 'Wolf Fangs', 4]]);
    expect(loot('minotaur').map((i) => i[1])).toEqual(['Minotaur Horn', 'Minotaur Horn', 'Minotaur Hide', 'Brass Nose Ring']);
    // Goblin-Made, Rusted, Primitive and Cursed gear stays on the field; a hobgoblin's is Crude.
    for (const t of ['goblin', 'orc', 'skeleton', 'gnoll', 'lizardfolk', 'death_knight', 'kobold']) {
      expect(makeEnemy(t, 5, makeRng(1)).weapon, t).toBeTruthy();
      expect(enemyLoot(makeEnemy(t, 5, makeRng(1))).some((i) => i.kind === 'weapon' || i.kind === 'armor'), t).toBe(false);
    }
    expect(loot('hobgoblin')).toEqual([['weapon', expect.stringMatching(/^Crude /), 10], ['trophy', 'Hobgoblin Ear', 20]]);
    // Humans leave the weapon and armor they have, but nothing Shoddy.
    const bandit = { ...makeEnemy('bandit', 3, makeRng(4)), weapon: { type: 'spear', quality: 'common' }, offhand: null, armor: { type: 'leather', quality: 'shoddy' } };
    expect(enemyLoot(bandit)).toEqual([{ id: expect.any(String), kind: 'weapon', type: 'spear', quality: 'common' }]);
    expect(enemyLoot({ ...bandit, armor: { type: 'leather', quality: 'crude' } }).map(itemName)).toEqual(['Common Spear', 'Crude Leather']);
    expect(enemyLoot({ ...bandit, weapon: { type: 'spear', quality: 'shoddy' } })).toEqual([]);
    expect(enemyLoot({ ...bandit, weapon: { type: 'sword', quality: 'shoddy' }, offhand: { type: 'shield', quality: 'crude' } }).map(itemName)).toEqual(['Crude Shield']);
  });

  it('a win brings the drops of the dead and the captured; a defeat brings nothing', () => {
    const wolves = [makeEnemy('grey_wolf', 4, makeRng(1)), makeEnemy('grey_wolf', 4, makeRng(2))];
    const goblin = makeEnemy('goblin', 5, makeRng(5));
    const captive = { ...makeEnemy('bandit', 3, makeRng(3)), weapon: { type: 'spear', quality: 'crude' }, armor: null };
    const win = battleLoot([...wolves, goblin], [captive], 'victory');
    expect(win.map((i) => [i.kind, itemName(i)])).toEqual([
      ['material', 'Wolf Pelt'], ['material', 'Wolf Fangs'], ['material', 'Wolf Pelt'], ['material', 'Wolf Fangs'], ['trophy', 'Goblin Ear'], ['valuable', 'Stolen Trinkets'], ['weapon', 'Crude Spear'],
    ]);
    expect(battleLoot(wolves, [captive], 'defeat')).toEqual([]);
  });

  it('a won quest reports each kind of loot and puts it in the stash', () => {
    const s = start();
    acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
    s.quest!.days = 1;
    const reward = s.quest!.reward;
    const gold = s.gold;
    const killed = [
      makeEnemy('grey_wolf', 4, makeRng(1)), makeEnemy('grey_wolf', 4, makeRng(2)), makeEnemy('goblin', 5, makeRng(5)), makeEnemy('imp', 1, makeRng(6)),
      { ...makeEnemy('bandit', 3, makeRng(3)), weapon: { type: 'spear', quality: 'crude' }, armor: { type: 'leather', quality: 'common' } },
    ];
    const lines = resolveQuest(s, 'victory', makeRng(3), [], [], { killed, total: 5 }).join(' ');
    expect(s.gold).toBe(gold + reward);
    expect(lines).toContain('Trophies: Goblin Ear. Turn them in at the city gate (15 gold).');
    expect(lines).toContain('Materials: Wolf Pelt ×2, Wolf Fangs ×2, Imp Stinger (to sell at the Marketplace: 59 gold).');
    expect(lines).toContain('Essences: Hellfire Ember (to use on members in Equipment for 12 XP in all, or sell for 6 gold).');
    expect(lines).toContain('Valuables: Stolen Trinkets (to sell at the Marketplace: 5 gold).');
    expect(lines).toContain('Gear: Crude Spear, Common Leather (fits nobody in the party; to sell at the Marketplace: 60 gold).');
    expect(trophies(s)).toHaveLength(1);
    expect(s.inventory.filter((i) => i.kind === 'weapon' || i.kind === 'armor').map(itemName)).toEqual(['Crude Spear', 'Common Leather']);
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
  it('stacks identical loot; sorts gear, then materials, trophies, essences and valuables', () => {
    const s = start();
    for (const [t, seed] of [['wraith', 9], ['brown_bear', 1], ['brown_bear', 2], ['brown_bear', 3], ['orc', 4]] as const) s.inventory.push(...enemyLoot(makeEnemy(t, 6, makeRng(seed))));
    const sorted = sortItems(s.inventory);
    expect(sorted.map((i) => i.kind)).toEqual([...Array(10).fill('material'), 'trophy', 'essence', 'valuable']);
    expect(stacks(sorted).map((st) => [itemName(st.item), itemValue(st.item), st.count])).toEqual([
      ['Bear Pelt', 52, 3], ['Bear Gall', 24, 3], ['Ectoplasm', 18, 1], ['Bear Claws', 10, 3], ['Orc Tusk', 30, 1], ['Lesser Soul Gem', 30, 1], ['Iron Arm Ring', 14, 1],
    ]);
    expect(equipItem(s, s.party[0].id, sorted[0].id)).toMatch(/can't be equipped/);
  });

  it('trophies are turned in at the gate for their value; other loot stays', () => {
    const s = start();
    s.inventory.push(...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(1))), ...enemyLoot(makeEnemy('hill_giant', 27, makeRng(2))));
    const gold = s.gold;
    const worth = drop('hill_giant', "Giant's Tooth").value;
    expect(turnInTrophies(s)).toBe(worth);
    expect(s.gold).toBe(gold + worth);
    expect(trophies(s)).toHaveLength(0);
    expect(s.inventory.map(itemName)).toEqual(['Wolf Pelt', 'Wolf Fangs', "Giant's Sack of Plunder", "Giant's Belt"]);
    expect(turnInTrophies(s)).toBe(0);
  });

  it('essences are used on a member for XP (2 for each gold they are worth) and used up, or sold', () => {
    const s = start();
    const hearts = [1, 2, 3].flatMap((i) => enemyLoot(makeEnemy('demon', 26, makeRng(i)))).filter((i) => i.kind === 'essence');
    s.inventory.push(...hearts, ...enemyLoot(makeEnemy('grey_wolf', 4, makeRng(3))));
    const c = s.party[0];
    const { value } = drop('demon', 'Demon Heart');
    expect(LOOT.essenceXp).toBe(2);
    expect([itemXp(hearts[0]), itemXp(s.inventory.at(-1)!)]).toEqual([2 * value, 0]);
    const xp = 2 * 2 * value;
    let levels = 0;
    for (let left = xp, L = c.level, x = c.xp + left; x >= xpToNext(L); x -= xpToNext(L), L++) levels++;
    const two = hearts.slice(0, 2).map((i) => i.id);
    expect(useEssences(s, c.id, two)).toEqual({ xp, levels });
    expect(useEssences(s, c.id, two)).toMatch(/No essence/);
    expect(useEssences(s, 'nobody', [hearts[2].id])).toMatch(/No such/);
    // The third goes to the Marketplace.
    expect(listItems(s, [hearts[2].id])).toBeNull();
    const gold = s.gold;
    marketplaceDay(s, [c]);
    expect(s.gold).toBe(gold + value);
    expect(s.inventory.map((i) => i.kind)).toEqual(['material', 'material']);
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
