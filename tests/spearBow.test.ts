// The Spear's and the Bow's skills: Butt Strike, Set Spear, Hook, Keep Away and Impale; Snap Shot, Scatter, Piercing Shot,
// Light Feet and Steady.
import { describe, expect, it } from 'vitest';
import { SKILLS, skillStatText } from '../src/data/content';
import { STAT_CONFIG } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { bestAction, planTurn, runAiTurn } from '../src/game/ai';
import { Battle, hitKind, makeUnit, type Team, type Unit } from '../src/game/battle';
import { allSkills, createCharacter, makeRng, skillBarLayout } from '../src/game/character';
import { setCover, type BattleMap, type Terrain } from '../src/game/grid';
import { learnBlock, learnSkill } from '../src/game/skillTree';

// No spacing, and no random resists.
STAT_CONFIG.spacing.attackPenalty = 0;
const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };

const openMap = (w = 14, h = 7): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'spear', skillIds: string[] = [], level = 12): Character {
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

const hits = (events: ReturnType<Battle['perform']>) => events.flatMap((e) => (e.type === 'damage' ? [e.target] : []));
const has = (u: Unit, id: string) => u.statuses.find((s) => s.id === id);
const at = (u: Unit) => [u.x, u.y];
const lock = (a: Unit, b: Unit) => {
  a.engagedWith = b.uid;
  b.engagedWith = a.uid;
};
const costs = (id: string) => [SKILLS[id].ap, SKILLS[id].mana, SKILLS[id].cooldown, SKILLS[id].level];

describe('Spear', () => {
  it('costs and choices', () => {
    expect(['butt_strike', 'spear_set_spear', 'hook', 'impale'].map(costs)).toEqual([[1, 20, 3, 3], [2, 30, 2, 5], [1, 25, 3, 5], [3, 60, 4, 7]]);
    expect(costs('circle_swing_spear')).toEqual([2, 50, 4, 5]);
    const c = hero('spear');
    expect(allSkills(c)).not.toContain('circle_swing_spear'); // no longer the spear's own
    expect(learnSkill(c, 'hook')).toBe(true);
    expect([learnBlock(c, 'spear_set_spear'), learnBlock(c, 'circle_swing_spear')].every(Boolean)).toBe(true);
  });

  it('Butt Strike: 40% on an adjacent enemy only, pushed a tile, and never engaged', () => {
    const { battle, units: [u, e] } = setup([[hero('spear', ['butt_strike']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    expect(battle.skillRange(u, SKILLS.butt_strike)).toBe(1.5);
    expect(battle.canAim(u, SKILLS.butt_strike, { x: 4, y: 3 })).toBe(true);
    const want = battle.hitDamage(u, e, { pAtk: 0.4 });
    const events = battle.perform(u, 'butt_strike', e);
    expect(5000 - e.hp).toBe(want);
    expect([at(e), u.engagedWith, e.engagedWith, u.ap]).toEqual([[5, 3], null, null, 2]);
    expect(events.some((x) => x.type === 'engage')).toBe(false);
    expect(battle.canAim(u, SKILLS.butt_strike, e)).toBe(false);
  });

  it('Butt Strike on your opponent ends the engagement, with the free attack every push out of one gives', () => {
    const { battle, units: [u, e] } = setup([[hero('spear', ['butt_strike']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    lock(u, e);
    const want = battle.hitDamage(u, e, { pAtk: 0.4 }) + battle.hitDamage(u, e, { pAtk: 1 });
    battle.perform(u, 'butt_strike', e);
    expect([at(e), u.engagedWith, e.engagedWith, 5000 - e.hp]).toEqual([[5, 3], null, null, want]);
    // Free, and out of its reach: a strike from 2 tiles doesn't engage.
    battle.perform(u, 'basic_attack', e);
    expect(u.engagedWith).toBeNull();
  });

  it('Set Spear stops the first enemy to come in and throws it back', () => {
    const { battle, units: [u, e] } = setup([[hero('spear', ['spear_set_spear']), 'player', 3, 3], [hero('mace'), 'enemy', 8, 3]]);
    battle.perform(u, 'spear_set_spear', { x: 4, y: 3 });
    expect([u.ap, u.overwatch?.skillId]).toEqual([1, 'spear_set_spear']);
    battle.endPhase();
    const walk = battle.move(e, { x: 4, y: 3 });
    expect([walk.interrupted, at(e)]).toEqual([true, [6, 3]]);
    expect(e.hp).toBeLessThan(5000);
  });

  it('Set Spear: 20% more for each tile the enemy has come', () => {
    // It reaches 2 tiles, so it strikes on the first tile the enemy comes onto within those.
    for (const [from, walked] of [[5, 1], [7, 2], [8, 3]]) {
      const { battle, units: [u, e] } = setup([[hero('spear', ['spear_set_spear']), 'player', 3, 3], [hero('mace'), 'enemy', from, 3]]);
      battle.perform(u, 'spear_set_spear', { x: 4, y: 3 });
      battle.endPhase();
      const want = battle.hitDamage(u, e, { pAtk: 1 + 0.2 * walked });
      const path = Array.from({ length: from - 4 }, (_, i) => ({ x: from - 1 - i, y: 3 }));
      expect(battle.overwatchDanger(e, path), `from ${from}`).toBe(want); // what the AI weighs
      battle.move(e, { x: 4, y: 3 });
      expect(5000 - e.hp, `from ${from}`).toBe(want);
    }
    expect(skillStatText(SKILLS.spear_set_spear)).toContain('takes your basic attack (+20% for each tile it has moved), is stopped and');
  });

  it('Hook: 40% at up to 3 tiles, and pulls the enemy next to you from any angle', () => {
    for (const [x, y, to] of [[6, 3, [4, 3]], [5, 5, [4, 4]], [5, 3, [4, 3]], [4, 5, [3, 4]]] as const) {
      const { battle, units: [u, e] } = setup([[hero('spear', ['hook']), 'player', 3, 3], [hero('mace'), 'enemy', x, y]]);
      const want = battle.hitDamage(u, e, { pAtk: 0.4 });
      battle.perform(u, 'hook', e);
      expect([at(e), 5000 - e.hp, u.ap], `${x},${y}`).toEqual([[...to], want, 2]);
    }
    const { battle, units: [u] } = setup([[hero('spear', ['hook']), 'player', 3, 3], [hero('mace'), 'enemy', 7, 3]]);
    expect(battle.canAim(u, SKILLS.hook, { x: 7, y: 3 })).toBe(false);
  });

  it('Hook needs to see its target', () => {
    const map = openMap();
    map.tiles[3][4] = 'rock';
    const { battle, units: [u, e] } = setup([[hero('spear', ['hook']), 'player', 3, 3], [hero('mace'), 'enemy', 5, 3]], map);
    expect(battle.canAim(u, SKILLS.hook, e)).toBe(false);
  });

  it('Keep Away: the first enemy to step next to you each turn takes a free 50% basic attack', () => {
    const { battle, units: [u, a, b] } = setup([[hero('spear', ['keep_away']), 'player', 3, 3], [hero('mace'), 'enemy', 7, 3], [hero('mace'), 'enemy', 7, 4]]);
    battle.endPhase();
    const want = battle.hitDamage(u, a, { pAtk: 0.5 });
    const walk = battle.move(a, { x: 4, y: 3 });
    expect([5000 - a.hp, walk.interrupted, at(a)]).toEqual([want, false, [4, 3]]);
    expect(walk.triggers.flatMap((t) => t.events).some((e) => e.type === 'counter' && e.name === 'Keep Away')).toBe(true);
    battle.move(b, { x: 4, y: 4 });
    expect(b.hp).toBe(5000); // the second one that turn
    battle.endPhase();
    battle.endPhase();
    battle.move(a, { x: 4, y: 2 });
    expect(5000 - a.hp).toBe(want); // it was next to you already
    battle.endPhase();
    battle.endPhase();
    battle.move(b, { x: 6, y: 4 });
    battle.endPhase();
    battle.endPhase();
    battle.move(b, { x: 4, y: 4 });
    expect(5000 - b.hp).toBe(want); // a new turn
  });

  it('Keep Away catches charges and leaps, not pushes, and nobody while engaged', () => {
    const charge = setup([[hero('spear', ['keep_away']), 'player', 3, 3], [hero('mace', ['charge']), 'enemy', 6, 3]]);
    charge.battle.endPhase();
    charge.battle.perform(charge.units[1], 'charge', charge.units[0]);
    expect(charge.units[1].hp).toBeLessThan(5000);
    const pulled = setup([[hero('spear', ['keep_away', 'hook']), 'player', 3, 3], [hero('mace'), 'enemy', 6, 3]]);
    const want = pulled.battle.hitDamage(pulled.units[0], pulled.units[1], { pAtk: 0.4 });
    pulled.battle.perform(pulled.units[0], 'hook', pulled.units[1]);
    expect(5000 - pulled.units[1].hp).toBe(want);
    const busy = setup([[hero('spear', ['keep_away']), 'player', 3, 3], [hero('mace'), 'enemy', 2, 3], [hero('mace'), 'enemy', 7, 3]]);
    lock(busy.units[0], busy.units[1]);
    busy.battle.endPhase();
    busy.battle.move(busy.units[2], { x: 4, y: 3 });
    expect(busy.units[2].hp).toBe(5000);
  });

  it('Impale: 200% from 2 tiles, and the target can\'t move on its next turn', () => {
    const { battle, units: [u, e] } = setup([[hero('spear', ['impale']), 'player', 3, 3], [hero('mace'), 'enemy', 5, 3]]);
    const want = battle.hitDamage(u, e, { pAtk: 2 });
    battle.perform(u, 'impale', e);
    expect([5000 - e.hp, u.ap, u.engagedWith]).toEqual([want, 0, null]);
    expect(has(e, 'pinned')).toBeDefined();
    battle.endPhase();
    expect([e.ap, battle.canMove(e)]).toEqual([2, false]);
    battle.endPhase();
    expect(has(e, 'pinned')).toBeUndefined();
    battle.endPhase();
    expect([e.ap, battle.canMove(e)]).toEqual([3, true]);
  });

  it('Impale goes through both tiles in front, whichever of them is aimed at, and pins who stands there, allies too', () => {
    for (const aim of [{ x: 4, y: 3 }, { x: 5, y: 3 }]) {
      const { battle, units: [u, a, ally, beyond] } = setup([[hero('spear', ['impale']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'player', 5, 3], [hero('mace'), 'enemy', 6, 3]]);
      const events = battle.perform(u, 'impale', aim);
      expect(new Set(hits(events))).toEqual(new Set([a.uid, ally.uid]));
      expect([a, ally, beyond].map((x) => !!has(x, 'pinned'))).toEqual([true, true, false]);
      expect([u.engagedWith, a.engagedWith]).toEqual([a.uid, u.uid]); // next to you, like any blow of the spear's
    }
    // Cornerwise too, and at your opponent with someone behind it.
    const { battle, units: [u, a, b] } = setup([[hero('spear', ['impale']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 4], [hero('mace'), 'enemy', 5, 5]]);
    lock(u, a);
    expect(battle.canAim(u, SKILLS.impale, a)).toBe(true);
    expect(battle.canAim(u, SKILLS.impale, { x: 2, y: 3 })).toBe(false);
    battle.perform(u, 'impale', a);
    expect([a.hp < 5000, b.hp < 5000]).toEqual([true, true]);
  });

  it('the AI pushes its opponent off and strikes it from where it stands', () => {
    const { battle, units: [u, e] } = setup([[hero('spear', ['power_strike', 'butt_strike']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    lock(u, e);
    u.moved = true;
    expect(bestAction(battle, u)?.id).toBe('butt_strike');
    runAiTurn(battle, u);
    expect([at(e), u.ap, u.engagedWith]).toEqual([[5, 3], 0, null]);
  });
});

describe('Bow', () => {
  it('costs and choices', () => {
    expect(['snap_shot', 'aim', 'scatter', 'piercing_shot'].map(costs)).toEqual([[1, 20, 2, 3], [1, 20, 2, 3], [2, 40, 3, 5], [2, 40, 3, 5]]);
    const c = hero('bow');
    expect([learnSkill(c, 'scatter'), learnSkill(c, 'steady')]).toEqual([true, true]);
    expect([learnBlock(c, 'piercing_shot'), learnBlock(c, 'light_feet')].every(Boolean)).toBe(true);
    expect(skillBarLayout(c)).not.toContain('steady');
  });

  it('a bow skill is a shot like the basic attack: straight, arcing or a blow by its mode', () => {
    const { battle, units: [u, e] } = setup([[hero('bow', ['snap_shot', 'double_strike']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3]]);
    const kinds = () => ['snap_shot', 'double_strike'].map((id) => hitKind(battle.skillFor(u, SKILLS[id])));
    u.weaponMode = 0;
    expect(kinds()).toEqual(['shot', 'shot']);
    u.weaponMode = 1;
    expect(kinds()).toEqual(['arc', 'arc']);
    lock(u, e);
    expect(kinds()).toEqual(['blow', 'blow']);
  });

  it('Snap Shot: a 60% shot for 1 AP, at up to 3 tiles', () => {
    const { battle, units: [u, e, far] } = setup([[hero('bow', ['snap_shot', 'steady']), 'player', 3, 3], [hero('mace'), 'enemy', 6, 3], [hero('mace'), 'enemy', 3, 7]], openMap(10, 9));
    expect([battle.skillRange(u, SKILLS.snap_shot), battle.canAim(u, SKILLS.snap_shot, far), battle.canAim(u, SKILLS.bow_attack, far)]).toEqual([3, false, true]);
    u.weaponMode = 1;
    expect(battle.skillRange(u, SKILLS.snap_shot)).toBe(3);
    u.weaponMode = 0;
    const want = battle.hitDamage(u, e, { pAtk: 0.8 * 0.6 }, 'shot');
    battle.perform(u, 'snap_shot', e);
    expect([5000 - e.hp, u.ap, u.moved]).toEqual([want, 2, true]);
  });

  it('Aim: the next attack reaches a tile further and ignores 25% of the Armor, then it is gone', () => {
    const { battle, units: [u, e] } = setup([[hero('bow', ['aim', 'double_strike', 'piercing_shot']), 'player', 1, 3], [hero('mace'), 'enemy', 7, 3]]);
    const range = battle.skillRange(u, SKILLS.bow_attack);
    expect(battle.canAim(u, SKILLS.bow_attack, e)).toBe(false);
    battle.perform(u, 'aim', u);
    expect([u.ap, battle.skillRange(u, SKILLS.bow_attack), battle.skillRange(u, SKILLS.piercing_shot)]).toEqual([2, range + 1, 6]);
    const plain = battle.hitDamage(u, e, { pAtk: 0.8 }, 'shot');
    const want = battle.hitDamage(u, e, { pAtk: 0.8, pen: 25 }, 'shot');
    expect(want).toBeGreaterThan(plain);
    expect(battle.previewHits(u, battle.basicAttack(u), e)).toEqual([want]);
    battle.perform(u, 'bow_attack', e);
    expect([5000 - e.hp, has(u, 'aiming'), battle.skillRange(u, SKILLS.bow_attack)]).toEqual([want, undefined, range]);
    // Unused, it's lost with the turn; with Overwatch, it goes into the watch.
    const watch = setup([[hero('bow', ['aim']), 'player', 1, 3], [hero('mace'), 'enemy', 8, 3]]);
    const [w, foe] = watch.units;
    watch.battle.perform(w, 'aim', w);
    watch.battle.perform(w, 'overwatch', { x: 2, y: 3 });
    expect([has(w, 'aiming'), w.overwatch!.tiles.has('7,3')]).toEqual([undefined, true]);
    watch.battle.endPhase();
    watch.battle.move(foe, { x: 7, y: 3 });
    expect(5000 - foe.hp).toBe(watch.battle.hitDamage(w, foe, { pAtk: 0.8, pen: 25 }, 'shot'));
  });

  it('Scatter: 75% to the target and the two nearest others it could shoot', () => {
    const map = openMap();
    map.tiles[1][3] = 'rock';
    const { battle, units: [u, far, near, mid, last, hidden] } = setup([
      [hero('bow', ['scatter']), 'player', 3, 3], [hero('mace'), 'enemy', 8, 3], [hero('mace'), 'enemy', 5, 3], [hero('mace'), 'enemy', 6, 4], [hero('mace'), 'enemy', 7, 5], [hero('mace'), 'enemy', 3, 0],
    ], map);
    const want = battle.hitDamage(u, far, { pAtk: 0.8 * 0.75 }, 'shot');
    const events = battle.perform(u, 'scatter', far);
    expect(new Set(hits(events))).toEqual(new Set([far.uid, near.uid, mid.uid]));
    expect([far, near, mid, last, hidden].map((x) => 5000 - x.hp)).toEqual([want, want, want, 0, 0]);
    expect(skillStatText(SKILLS.scatter)).toContain('Also hits up to 2 more enemies in range');
  });

  it('Scatter in an engagement strikes the opponent alone', () => {
    const { battle, units: [u, e, other] } = setup([[hero('bow', ['scatter']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'enemy', 3, 4]]);
    lock(u, e);
    battle.perform(u, 'scatter', e);
    expect([e.hp < 5000, other.hp]).toEqual([true, 5000]);
  });

  it('Piercing Shot: 130% to everyone up to the tile aimed at, allies too, past 40% of their Defense, and always straight', () => {
    const { battle, units: [u, a, ally, b, beyond] } = setup([
      [hero('bow', ['piercing_shot']), 'player', 2, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'player', 5, 3], [hero('mace'), 'enemy', 6, 3], [hero('mace'), 'enemy', 7, 3],
    ]);
    u.weaponMode = 1; // Indirect: it goes straight all the same
    expect(battle.skillRange(u, SKILLS.piercing_shot)).toBe(5);
    const want = battle.hitDamage(u, a, { pAtk: 0.8 * 1.3 }, 'shot', 40);
    expect(want).toBeGreaterThan(battle.hitDamage(u, a, { pAtk: 0.8 * 1.3 }, 'shot'));
    const events = battle.perform(u, 'piercing_shot', b);
    expect(new Set(hits(events))).toEqual(new Set([a.uid, ally.uid, b.uid]));
    expect([5000 - a.hp, beyond.hp]).toEqual([want, 5000]);
  });

  it('Piercing Shot can\'t be used while engaged, and stops at rock', () => {
    const map = openMap();
    map.tiles[3][5] = 'rock';
    const { battle, units: [u, e, behind] } = setup([[hero('bow', ['piercing_shot']), 'player', 3, 3], [hero('mace'), 'enemy', 4, 3], [hero('mace'), 'enemy', 6, 3]], map);
    expect(battle.targetsOf(u, SKILLS.piercing_shot, behind)).toEqual([e]);
    lock(u, e);
    expect(battle.engagementBlock(u, SKILLS.piercing_shot, e)).toMatch(/only Melee/);
  });

  it('Light Feet: a shot leaves the movement AP for last', () => {
    const { battle, units: [u, e] } = setup([[hero('bow', ['snap_shot', 'light_feet']), 'player', 5, 3], [hero('mace'), 'enemy', 9, 3]]);
    battle.perform(u, 'bow_attack', e);
    expect([u.ap, u.moved, battle.canMove(u), battle.canDoMore(u)]).toEqual([1, false, true, true]);
    battle.move(u, { x: 3, y: 3 });
    expect([u.ap, u.moved, at(u)]).toEqual([0, true, [3, 3]]);
    // Spending the last AP on a shot leaves nothing to move with.
    const all = setup([[hero('bow', ['snap_shot', 'light_feet']), 'player', 5, 3], [hero('mace'), 'enemy', 8, 3]]);
    all.battle.perform(all.units[0], 'snap_shot', all.units[1]);
    expect([all.units[0].ap, all.units[0].moved]).toEqual([2, false]);
    all.battle.perform(all.units[0], 'bow_attack', all.units[1]);
    expect([all.units[0].ap, all.battle.canMove(all.units[0])]).toEqual([0, false]);
  });

  it('Light Feet is for shots: Overwatch, a blow with the bow and other skills take the movement AP first', () => {
    const fresh = () => setup([[hero('bow', ['light_feet', 'kick']), 'player', 5, 3], [hero('mace'), 'enemy', 6, 3]]);
    const watch = fresh();
    watch.battle.perform(watch.units[0], 'overwatch', { x: 6, y: 3 });
    expect(watch.units[0].moved).toBe(true);
    const kick = fresh();
    kick.battle.perform(kick.units[0], 'kick', kick.units[1]);
    expect(kick.units[0].moved).toBe(true);
    const melee = fresh();
    melee.units[0].weaponMode = 2;
    melee.battle.perform(melee.units[0], 'bow_attack', melee.units[1]);
    expect(melee.units[0].moved).toBe(true);
  });

  it('the AI with Light Feet shoots and then steps back; without, it stays or moves first', () => {
    const play = (skills: string[]) => {
      const { battle, units: [u, e] } = setup([[hero('bow', skills), 'player', 7, 3], [hero('greatsword'), 'enemy', 11, 3]]);
      u.hp = 1500; // hurt, so it minds the danger
      runAiTurn(battle, u);
      return { moved: at(u), hurt: e.hp < 5000, far: Math.hypot(u.x - e.x, u.y - e.y) };
    };
    const light = play(['light_feet']);
    expect(light.hurt).toBe(true);
    expect(light.far).toBeGreaterThan(5); // further off than it could have shot from
  });

  it('Steady: +1 range and no cover against its shots, until it moves', () => {
    const { battle, units: [u, e] } = setup([[hero('bow', ['snap_shot', 'steady']), 'player', 3, 3], [hero('mace'), 'enemy', 9, 3]]);
    const range = (id: string) => battle.skillRange(u, SKILLS[id]);
    expect([range('bow_attack'), range('snap_shot'), range('overwatch')]).toEqual([6, 3, 6]);
    expect(battle.canAim(u, SKILLS.bow_attack, e)).toBe(true);
    expect(battle.canAim(u, SKILLS.bow_attack, { x: 9, y: 3 }, { x: 4, y: 3 })).toBe(true); // 5 tiles, from a tile it would walk to
    expect(battle.canAim(u, SKILLS.bow_attack, e, { x: 3, y: 2 })).toBe(false); // over 6, and it would have moved
    u.weaponMode = 1;
    expect(range('bow_attack')).toBe(8.5);
    u.weaponMode = 2;
    expect(range('bow_attack')).toBe(1.5);
    u.weaponMode = 0;
    battle.move(u, { x: 3, y: 2 });
    expect(range('bow_attack')).toBe(5);
    battle.undoMove(u);
    expect(range('bow_attack')).toBe(6);
    battle.move(u, { x: 3, y: 2 });
    battle.endPhase();
    battle.endPhase();
    expect(range('bow_attack')).toBe(6); // a new turn
  });

  it('Steady ignores cover but not undergrowth', () => {
    const fight = (skills: string[], tile: Terrain = 'grass', fence = true) => {
      const map = openMap();
      map.tiles[3][7] = tile;
      if (fence) setCover(map, { x: 6, y: 3 }, { x: 7, y: 3 }, 'fence');
      return setup([[hero('bow', skills), 'player', 3, 3], [hero('mace'), 'enemy', 7, 3]], map);
    };
    const shot = ({ battle, units: [u, e] }: ReturnType<typeof setup>) => battle.previewHits(u, battle.basicAttack(u), e)[0];
    expect(shot(fight([]))).toBeLessThan(shot(fight([], 'grass', false)));
    expect(shot(fight(['steady']))).toBe(shot(fight([], 'grass', false)));
    expect(shot(fight(['steady'], 'undergrowth', false))).toBe(shot(fight([], 'undergrowth', false)));
  });

  it('the AI plans with what it would have where it stands: Steady shoots from 6 tiles without a step', () => {
    const { battle, units: [u] } = setup([[hero('bow', ['steady']), 'player', 3, 3], [hero('mace'), 'enemy', 9, 3]]);
    expect(planTurn(battle, u).moveTo).toMatchObject({ x: 3, y: 3 });
  });
});
