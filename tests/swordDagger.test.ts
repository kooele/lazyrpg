// The Sword's and the Dagger's skills: Parry, Lunge, Single Combat and Blade Dance; Sidestep, Poisoned Blade, In the Zone
// and Rhythm.
import { describe, expect, it } from 'vitest';
import { SKILLS, STATUSES, skillStatText } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { bestAction, runAiTurn } from '../src/game/ai';
import { Battle, makeUnit, type Team, type Unit } from '../src/game/battle';
import { createCharacter, makeRng, skillBarLayout } from '../src/game/character';
import type { BattleMap, Terrain } from '../src/game/grid';
import { learnBlock, learnSkill } from '../src/game/skillTree';

// No spacing, and no random resists.
STAT_CONFIG.spacing.attackPenalty = 0;
const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };

const openMap = (w = 10, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'sword', skillIds: string[] = [], level = 12): Character {
  const c = createCharacter('H', '#3d7be0', weapon);
  Object.assign(c, { skillIds, level, morale: 100 });
  return c;
}

function setup(specs: [Character, Team, number, number][], map = openMap()) {
  const units = specs.map(([c, team, x, y]) => makeUnit(c, team, { x, y }));
  for (const u of units) Object.assign(u.stats, { resist: 0, health: 5000 });
  for (const u of units) u.hp = 5000;
  return { battle: new Battle(map, units, makeRng(1), NO_FOG), units };
}

const has = (u: Unit, id: string) => u.statuses.find((s) => s.id === id);
const at = (u: Unit) => [u.x, u.y];
const lock = (a: Unit, b: Unit) => {
  a.engagedWith = b.uid;
  b.engagedWith = a.uid;
};
const costs = (id: string) => [SKILLS[id].ap, SKILLS[id].mana, SKILLS[id].cooldown, SKILLS[id].level];

describe('Sword', () => {
  it('costs and texts', () => {
    expect(['parry', 'blade_dance'].map(costs)).toEqual([[1, 20, 2, 3], [3, 60, 4, 7]]);
    expect(costs('lunge')).toEqual([2, 30, 2, 5]);
    expect(costs('execute')).toEqual([2, 30, 3, 5]);
    expect([SKILLS.execute.maxRank, SKILLS.single_combat.level]).toEqual([1, 9]);
    expect(skillStatText(SKILLS.lunge)).toContain('60% P.Atk, +30% P.Atk for each tile dashed, Dash up to 2 tiles to the target');
    expect(skillStatText(SKILLS.blade_dance)).toContain('Basic attack x3 (80% damage each)');
  });

  it('Parry: the first attack from your opponent does half, and you hit back at 50%', () => {
    const { battle, units: [u, e] } = setup([[hero('sword', ['parry']), 'player', 3, 3], [hero('greatsword'), 'enemy', 4, 3]]);
    lock(u, e);
    const full = battle.hitDamage(e, u, { pAtk: 1 });
    battle.perform(u, 'parry', u);
    expect([u.ap, has(u, 'parrying')?.turns]).toEqual([2, 1]);
    battle.endPhase();
    expect(battle.previewHits(e, battle.basicAttack(e), u)[0]).toBe(Math.round(full * 0.5));
    const back = battle.hitDamage(u, e, { pAtk: 0.5 });
    const events = battle.perform(e, 'basic_attack', u);
    expect([5000 - u.hp, 5000 - e.hp, has(u, 'parrying')]).toEqual([Math.round(full * 0.5), back, undefined]);
    expect(events.some((x) => x.type === 'counter' && x.name === 'Parry')).toBe(true);
    // The next one lands in full.
    e.ap = 3;
    e.cooldowns = {};
    battle.perform(e, 'basic_attack', u);
    expect(5000 - u.hp).toBe(Math.round(full * 0.5) + full);
  });

  it('Parry halves every blow of that one attack, and is over when your next turn starts', () => {
    const { battle, units: [u, e] } = setup([[hero('sword', ['parry']), 'player', 3, 3], [hero('sword', ['double_strike']), 'enemy', 4, 3]]);
    lock(u, e);
    battle.perform(u, 'parry', u);
    battle.endPhase();
    const want = battle.previewHits(e, SKILLS.double_strike, u);
    expect(want).toHaveLength(2);
    battle.perform(e, 'double_strike', u);
    expect(5000 - u.hp).toBe(want[0] + want[1]);
    const idle = setup([[hero('sword', ['parry']), 'player', 3, 3], [hero('sword'), 'enemy', 4, 3]]);
    lock(idle.units[0], idle.units[1]);
    idle.battle.perform(idle.units[0], 'parry', idle.units[0]);
    idle.battle.endPhase();
    idle.battle.endPhase();
    expect(has(idle.units[0], 'parrying')).toBeUndefined();
  });

  it('Parry is for your opponent only: an arrow, or the blow that starts a fight, lands in full', () => {
    const { battle, units: [u, e, archer] } = setup([[hero('sword', ['parry']), 'player', 3, 3], [hero('sword'), 'enemy', 4, 3], [hero('bow'), 'enemy', 7, 3]]);
    battle.perform(u, 'parry', u);
    battle.endPhase();
    for (const [x, id] of [[archer, 'bow_attack'], [e, 'basic_attack']] as const) {
      const before = u.hp;
      const want = battle.previewHits(x, battle.basicAttack(x), u)[0];
      battle.perform(x, id, u);
      expect(before - u.hp).toBe(want);
      expect(has(u, 'parrying')).toBeDefined();
    }
  });

  it('Lunge: 60% to an enemy next to you, and 30% more for each tile dashed, up to 2', () => {
    for (const [x, y, ran, to] of [[4, 3, 0, [3, 3]], [5, 3, 1, [4, 3]], [6, 3, 2, [5, 3]], [6, 6, 2, [5, 5]]] as const) {
      const { battle, units: [u, e] } = setup([[hero('sword', ['lunge']), 'player', 3, 3], [hero('spear'), 'enemy', x, y]]);
      expect(battle.canAim(u, SKILLS.lunge, e), `${x},${y}`).toBe(true);
      const want = battle.hitDamage(u, e, { pAtk: 0.6 + 0.3 * ran });
      expect(battle.previewHits(u, battle.asDashed(u, SKILLS.lunge, e), e)).toEqual([want]);
      battle.perform(u, 'lunge', e);
      expect([5000 - e.hp, at(u), u.engagedWith, u.ap], `${x},${y}`).toEqual([want, [...to], e.uid, 1]);
    }
    const { battle, units: [u, e] } = setup([[hero('sword', ['lunge']), 'player', 3, 3], [hero('spear'), 'enemy', 7, 3]]);
    expect(battle.canAim(u, SKILLS.lunge, e)).toBe(false); // a third tile
  });

  it('the AI lunges at whoever its blade can\'t reach', () => {
    const { battle, units: [u, e] } = setup([[hero('sword', ['lunge']), 'player', 3, 3], [hero('spear'), 'enemy', 6, 3]]);
    u.moved = true;
    u.ap = 2;
    expect(bestAction(battle, u)).toEqual({ id: 'lunge', target: { x: e.x, y: e.y } });
  });

  it('Single Combat: +15% to your opponent, unless another enemy is next to you', () => {
    const { battle, units: [u, e, other] } = setup([[hero('sword', ['single_combat']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'enemy', 8, 3]]);
    const hit = (t: Unit) => battle.hitDamage(u, t, { pAtk: 1 });
    const plain = hit(e);
    lock(u, e);
    expect(hit(e)).toBeGreaterThan(plain);
    expect(hit(e) / plain).toBeCloseTo(1.15, 1);
    expect(hit(other)).toBe(plain);
    [other.x, other.y] = [2, 2];
    expect(hit(e)).toBe(plain);
    other.alive = false;
    expect(hit(e)).toBeGreaterThan(plain);
    expect(skillBarLayout(u.character)).not.toContain('single_combat');
  });

  it('Blade Dance: three hits of 80%', () => {
    const { battle, units: [u, e] } = setup([[hero('sword', ['blade_dance']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    const one = battle.hitDamage(u, e, { pAtk: 0.8 });
    battle.perform(u, 'blade_dance', e);
    expect([5000 - e.hp, u.ap, e.engagedWith]).toEqual([3 * one, 0, u.uid]);
  });

  it('the AI attacks its opponent, then parries with the AP left', () => {
    const { battle, units: [u, e] } = setup([[hero('sword', ['parry']), 'player', 3, 3], [hero('greatsword'), 'enemy', 4, 3]]);
    lock(u, e);
    expect(bestAction(battle, u)?.id).toBe('basic_attack');
    runAiTurn(battle, u);
    expect([e.hp < 5000, !!has(u, 'parrying'), u.ap]).toEqual([true, true, 0]);
  });
});

describe('Dagger', () => {
  it('costs and choices', () => {
    expect(['sidestep', 'dagger_poisoned_blade'].map(costs)).toEqual([[1, 20, 3, 3], [2, 30, 2, 5]]);
    const c = hero('dagger');
    expect(learnSkill(c, 'dagger_poisoned_blade')).toBe(true);
    expect(learnBlock(c, 'life_risking_strike')).toBeTruthy();
  });

  it('Sidestep: to any free tile around an enemy next to you, past whoever stands there', () => {
    const { battle, units: [u, e] } = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'player', 4, 2], [hero('mace'), 'enemy', 4, 4]]);
    const tiles = battle.rangeTiles(u, SKILLS.sidestep).map((p) => `${p.x},${p.y}`).sort();
    // Around the enemy at 4,3 and the one at 4,4, but for the tiles someone stands on and its own.
    expect(tiles).toEqual(['3,2', '3,4', '3,5', '4,5', '5,2', '5,3', '5,4', '5,5'].sort());
    const events = battle.perform(u, 'sidestep', { x: 5, y: 3 });
    expect([at(u), u.ap, u.moved]).toEqual([[5, 3], 2, true]);
    expect([at(e), e.hp]).toEqual([[4, 3], 5000]);
    expect(events.some((x) => x.type === 'damage')).toBe(false);
    // With only the one enemy it runs around it, not through it.
    const one = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    const steps = one.battle.perform(one.units[0], 'sidestep', { x: 5, y: 3 }).flatMap((x) => (x.type === 'move' ? [x.to] : []));
    expect(steps).toHaveLength(4);
    expect(steps).not.toContainEqual({ x: 4, y: 3 });
  });

  it('Sidestep needs an enemy next to you, and ground to step on', () => {
    const { battle, units: [u] } = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 6, 3], [hero('mace'), 'player', 4, 3]]);
    expect(battle.rangeTiles(u, SKILLS.sidestep)).toEqual([]);
    const map = openMap();
    map.tiles[2][4] = 'rock';
    map.tiles[4][4] = 'rock';
    const walled = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]], map);
    expect(walled.battle.canAim(walled.units[0], SKILLS.sidestep, { x: 5, y: 3 })).toBe(false);
    expect(walled.battle.canAim(walled.units[0], SKILLS.sidestep, { x: 3, y: 2 })).toBe(true);
  });

  it('Sidestep while engaged goes around the opponent only, and the fight goes on', () => {
    const { battle, units: [u, e] } = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'enemy', 2, 3]]);
    lock(u, e);
    expect(battle.canAim(u, SKILLS.sidestep, { x: 1, y: 3 })).toBe(false);
    battle.perform(u, 'sidestep', { x: 5, y: 3 });
    expect([at(u), u.engagedWith, e.engagedWith]).toEqual([[5, 3], e.uid, u.uid]);
  });

  it('Sidestep is on foot: overwatch sees it, and Frozen units can\'t', () => {
    const { battle, units: [u, , archer] } = setup([[hero('dagger', ['sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('bow'), 'enemy', 8, 3]]);
    battle.endPhase();
    battle.perform(archer, 'overwatch', { x: 7, y: 3 });
    battle.endPhase();
    battle.perform(u, 'sidestep', { x: 5, y: 3 });
    expect(u.hp).toBeLessThan(5000);
    u.cooldowns = {};
    u.statuses.push({ id: 'frozen', name: 'Frozen', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'end' });
    expect(battle.canUseSkill(u, 'sidestep')).toBe(false);
  });

  it('Poisoned Blade: 100%, and 2 stacks of Poison', () => {
    const { battle, units: [u, e] } = setup([[hero('dagger', ['dagger_poisoned_blade']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    const want = battle.previewHits(u, battle.basicAttack(u), e)[0];
    battle.perform(u, 'dagger_poisoned_blade', e);
    expect([5000 - e.hp, has(e, 'poison')?.stacks]).toEqual([want, 2]);
    battle.endPhase();
    expect(5000 - e.hp).toBe(want + 5000 * 2 * STATUSES.poison.damagePctMaxHpPerStack!);
  });

  it('In the Zone with a dagger: every basic attack that turn can dash a tile to its target', () => {
    const { battle, units: [u, a, b, c] } = setup([[hero('dagger', ['in_the_zone', 'backstab']), 'player', 1, 3], [hero('spear'), 'enemy', 3, 3], [hero('spear'), 'enemy', 4, 5], [hero('spear'), 'enemy', 7, 5]]);
    const reach = (t: Unit) => battle.canAim(u, SKILLS.basic_attack, t);
    expect(reach(a)).toBe(false);
    battle.perform(u, 'in_the_zone', u);
    expect(reach(a)).toBe(false); // from the next turn
    battle.endPhase();
    battle.endPhase();
    expect([reach(a), reach(b), battle.canAim(u, SKILLS.backstab, a)]).toEqual([true, false, false]);
    expect(battle.strikesFrom(u, battle.def(u, 'basic_attack'), a)).toEqual({ x: 2, y: 3 });
    const want = battle.hitDamage(u, a, { pAtk: 1 });
    battle.perform(u, 'basic_attack', a);
    expect([at(u), 5000 - a.hp, u.ap, u.engagedWith]).toEqual([[2, 3], want, 3, a.uid]);
    // Engaged, it's the opponent or nobody.
    expect(reach(b)).toBe(false);
    for (const x of [u, a]) x.engagedWith = null;
    u.x = 3;
    u.y = 4; // next to both: no dash
    battle.perform(u, 'basic_attack', b);
    expect([at(u), u.ap, has(u, 'in_the_zone')]).toEqual([[3, 4], 3, undefined]);
    // The free ones are spent; one that's paid for dashes too, this turn.
    for (const x of [u, b]) x.engagedWith = null;
    u.x = 5;
    u.y = 5;
    u.cooldowns = {};
    battle.perform(u, 'basic_attack', c);
    expect([at(u), u.ap, c.hp < 5000]).toEqual([[6, 5], 1, true]);
    for (const x of [u, c]) x.engagedWith = null;
    battle.endPhase();
    battle.endPhase();
    u.x = 5;
    expect(reach(c)).toBe(false);
  });

  it('In the Zone with a bow, or held in place, has no dash', () => {
    const bow = setup([[hero('bow', ['in_the_zone']), 'player', 3, 3], [hero('spear'), 'enemy', 5, 3]]);
    bow.battle.perform(bow.units[0], 'in_the_zone', bow.units[0]);
    bow.battle.endPhase();
    bow.battle.endPhase();
    expect(bow.battle.apCost(bow.units[0], SKILLS.bow_attack)).toBe(0);
    expect(bow.battle.def(bow.units[0], 'bow_attack').charge).toBeUndefined();
    const { battle, units: [u, near, far] } = setup([[hero('dagger', ['in_the_zone']), 'player', 3, 3], [hero('spear'), 'enemy', 4, 3], [hero('spear'), 'enemy', 3, 5]]);
    battle.perform(u, 'in_the_zone', u);
    battle.endPhase();
    battle.endPhase();
    expect(battle.canAim(u, SKILLS.basic_attack, far)).toBe(true);
    u.statuses.push({ id: 'pinned', name: 'Pinned', debuff: true, stacks: 1, amount: 0, turns: 2, tick: 'end' });
    expect([battle.isUsable(u, 'basic_attack'), battle.canAim(u, SKILLS.basic_attack, near), battle.canAim(u, SKILLS.basic_attack, far)]).toEqual([true, true, false]);
  });

  it('Rhythm: 10% more with each attack on the same enemy in a turn, up to 30%', () => {
    const { battle, units: [u, e, other] } = setup([[hero('dagger', ['rhythm']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'enemy', 3, 4]]);
    const plain = battle.hitDamage(u, e, { pAtk: 1 });
    const dealt: number[] = [];
    for (let i = 0; i < 5; i++) {
      u.ap = 3;
      u.cooldowns = {};
      const before = e.hp;
      battle.perform(u, 'basic_attack', e);
      dealt.push(before - e.hp);
    }
    [1, 1.1, 1.2, 1.3, 1.3].forEach((k, i) => expect(Math.abs(dealt[i] - plain * k)).toBeLessThan(1.5));
    expect(battle.hitDamage(u, other, { pAtk: 1 })).toBe(plain);
    battle.endPhase();
    expect(battle.hitDamage(u, e, { pAtk: 1 })).toBe(plain);
  });

  it('a skill of several hits is one attack to Rhythm', () => {
    const { battle, units: [u, e] } = setup([[hero('dagger', ['rhythm', 'double_strike']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    const plain = battle.hitDamage(u, e, { pAtk: 1 });
    battle.perform(u, 'double_strike', e);
    expect(Math.abs(battle.hitDamage(u, e, { pAtk: 1 }) - plain * 1.1)).toBeLessThan(1.5);
  });

  it('the AI sidesteps behind an enemy busy with someone else, and stabs it in the back', () => {
    // It can't walk there: it's boxed in, and a friend is in the way.
    const map = openMap();
    for (const [x, y] of [[2, 2], [2, 3], [2, 4], [3, 2]]) map.tiles[y][x] = 'rock';
    const { battle, units: [u, e, ally] } = setup([
      [hero('dagger', ['backstab', 'sidestep']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'player', 4, 2], [hero('mace'), 'player', 3, 4],
    ], map);
    lock(ally, e);
    runAiTurn(battle, u);
    expect(battle.behindTiles(e)).toContainEqual({ x: u.x, y: u.y });
    expect([u.mp, u.ap]).toEqual([u.stats.mana - 40, 0]);
    expect(e.hp).toBeLessThan(5000);
  });
});
