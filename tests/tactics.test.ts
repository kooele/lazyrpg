// Where units stand in battle: Spacing, Circling, Collisions, all-round Overwatch and the Danger Readout.
import { describe, expect, it } from 'vitest';
import { ARMORS, SKILLS, WEAPONS } from '../src/data/content';
import statsJson from '../src/data/stats.json';
import { ENEMIES } from '../src/data/enemies';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { bestAction, planTurn, runAiTurn, shouldDisengage, turnOrder, watchesForOverwatch } from '../src/game/ai';
import { Battle, makeEnemy, makeUnit, type BattleEvent, type Team, type Unit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { dist, type BattleMap, type Terrain } from '../src/game/grid';

// Round numbers: 500 Health, 100 P.Atk and M.Atk, no Defense or Resist, and gear that adds nothing.
STAT_CONFIG.base.defense = 0;
STAT_CONFIG.base.resist = 0;
STAT_CONFIG.growthPerLevel.defense = 0;
STAT_CONFIG.growthPerLevel.resist = 0;
for (const w of Object.values(WEAPONS)) {
  w.base = {};
  w.modifiers = {};
}
ARMORS.none.modifiers = {};

const NO_FOG = { ...STAT_CONFIG, vision: { enabled: false } };
const openMap = (w = 12, h = 9): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });

function hero(weapon = 'sword_shield', skillIds: string[] = [], level = 1): Character {
  const c = createCharacter('H', '#3d7be0', weapon, undefined, undefined, '');
  c.skillIds = skillIds;
  c.level = level;
  c.morale = 100;
  return c;
}

type Spec = { c?: Character; team?: Team; at: [number, number] };
function setup(specs: Spec[], map = openMap(), rules = NO_FOG) {
  const units = specs.map((s) => makeUnit(s.c ?? hero(), s.team ?? 'enemy', { x: s.at[0], y: s.at[1] }));
  return { battle: new Battle(map, units, makeRng(1), rules), units };
}

const lost = (events: BattleEvent[], u: Unit) => events.reduce((n, e) => n + (e.type === 'damage' && e.target === u.uid ? e.amount : 0), 0);
function engage(a: Unit, b: Unit) {
  a.engagedWith = b.uid;
  b.engagedWith = a.uid;
}

describe('Spacing', () => {
  it('stats.json: 10% a neighbour, 70% of that diagonally', () => {
    expect(parseStatConfig(statsJson).spacing).toEqual({ attackPenalty: 0.1, diagonal: 0.7 });
    expect(() => parseStatConfig({ ...statsJson, spacing: { attackPenalty: 2 } })).toThrow(/spacing.attackPenalty/);
  });

  it('every neighbour, friend or foe, takes its share of what is left of P.Atk and M.Atk', () => {
    const attack = (around: Spec[]) => {
      const { battle, units: [u] } = setup([{ team: 'player', at: [5, 4] }, ...around]);
      expect(battle.stat(u, 'mAtk')).toBe(battle.stat(u, 'pAtk'));
      expect(battle.stat(u, 'defense')).toBe(0);
      return battle.stat(u, 'pAtk');
    };
    expect(attack([])).toBe(100);
    expect(attack([{ at: [7, 4] }])).toBe(100); // two tiles away
    expect(attack([{ at: [6, 4] }])).toBe(90); // a foe straight beside it
    expect(attack([{ team: 'player', at: [4, 4] }])).toBe(90); // a friend is no different
    expect(attack([{ at: [6, 5] }])).toBe(93); // diagonal
    expect(attack([{ at: [6, 4] }, { team: 'player', at: [4, 4] }])).toBe(81);
    const ring: Spec[] = [[4, 3], [5, 3], [6, 3], [4, 4], [6, 4], [4, 5], [5, 5], [6, 5]].map((at) => ({ at: at as [number, number] }));
    expect(attack(ring)).toBe(Math.round(100 * 0.9 ** 4 * 0.93 ** 4)); // about half
  });

  it('walls, rocks and buildings leave no room either; deep water, fences and the edge of the map do', () => {
    const attack = (tiles: [number, number, Terrain][], at: [number, number] = [5, 4], foe: [number, number] = [9, 7]) => {
      const map = openMap();
      for (const [x, y, t] of tiles) map.tiles[y][x] = t;
      const { battle, units: [u] } = setup([{ team: 'player', at }, { at: foe }], map);
      expect(battle.stat(u, 'mAtk')).toBe(battle.stat(u, 'pAtk'));
      return battle.stat(u, 'pAtk');
    };
    for (const solid of ['wall', 'rock', 'tree', 'building'] as const) {
      expect(attack([[6, 4, solid]]), solid).toBe(90);
      expect(attack([[6, 5, solid]]), solid).toBe(93);
    }
    for (const open of ['water', 'prop', 'river', 'undergrowth'] as const) expect(attack([[6, 4, open]]), open).toBe(100);
    expect(attack([], [0, 0], [9, 7])).toBe(100); // the corner of the map
    expect(attack([[4, 3, 'wall'], [5, 3, 'wall'], [6, 3, 'wall']])).toBe(78); // its back to a straight wall
    expect(attack([[5, 3, 'wall']], [5, 4], [6, 4])).toBe(81); // a wall and a foe, like two foes
  });

  it('a unit with a choice of tiles strikes from where the walls leave it room', () => {
    const map = openMap();
    for (let x = 3; x <= 7; x++) map.tiles[2][x] = 'wall';
    const { battle, units: [u, foe] } = setup([{ c: makeEnemy('bandit_chief', 10, makeRng(1)), at: [2, 4] }, { team: 'player', at: [5, 4] }], map);
    battle.endPhase();
    const { moveTo } = planTurn(battle, u);
    expect(dist(moveTo, foe)).toBeLessThanOrEqual(1.5);
    expect(moveTo.y).toBeGreaterThan(3); // not between the hero and the wall
  });

  it("leaves out the fallen, those who left, and Stealthed foes (it would give them away), but not one's own Stealthed friends", () => {
    const { battle, units: [u, foe, friend] } = setup([{ team: 'player', at: [5, 4] }, { at: [6, 4] }, { team: 'player', at: [4, 4] }]);
    const hide = (x: Unit) => x.statuses.push({ id: 'stealth', name: 'Stealthed', debuff: false, stacks: 1, amount: 0, turns: 2, tick: 'start' });
    hide(friend);
    expect(battle.stat(u, 'pAtk')).toBe(81);
    hide(foe);
    expect(battle.stat(u, 'pAtk')).toBe(90);
    expect(battle.stat(foe, 'pAtk')).toBe(90); // the Stealthed one is still crowded itself
    friend.exited = true;
    expect(battle.stat(u, 'pAtk')).toBe(100);
    friend.exited = undefined;
    friend.alive = false;
    expect(battle.stat(u, 'pAtk')).toBe(100);
  });

  it('weakens heals and shields too, which go by M.Atk', () => {
    const { battle, units: [cleric, ally] } = setup([{ c: hero('crystal', ['heal', 'barrier'], 5), team: 'player', at: [5, 4] }, { team: 'player', at: [8, 4] }]);
    const free = battle.healAmount(cleric, SKILLS.heal, ally);
    const shield = battle.shieldAmount(cleric, SKILLS.barrier, ally);
    ally.x = 6;
    expect(battle.healAmount(cleric, SKILLS.heal, ally)).toBeCloseTo(free * 0.9, -0.5);
    expect(battle.shieldAmount(cleric, SKILLS.barrier, ally)).toBeLessThan(shield);
  });

  it('previews a move or a charge as if the unit already stood there, and changes nothing', () => {
    const { battle, units: [u, foe] } = setup([{ c: hero('sword_shield', ['charge'], 5), team: 'player', at: [2, 4] }, { at: [5, 4] }, { at: [5, 5] }]);
    const free = battle.stat(u, 'pAtk');
    expect(battle.asIfAt(u, { x: 4, y: 4 }, () => battle.stat(u, 'pAtk'))).toBe(Math.round(free * 0.9 * 0.93));
    expect(battle.asIfAt(u, { x: 4, y: 4 }, () => battle.stat(foe, 'pAtk'))).toBe(81); // the foe it would stand next to
    expect(battle.stat(u, 'pAtk')).toBe(free);
    const land = battle.strikesFrom(u, SKILLS.charge, foe);
    expect(dist(land, foe)).toBeLessThanOrEqual(1.5);
    const [shown] = battle.asIfAt(u, land, () => battle.previewHits(u, SKILLS.charge, foe));
    expect(lost(battle.perform(u, 'charge', foe), foe)).toBe(shown);
  });

  it('a skill keeps the crowd it landed in for every hit, whoever falls', () => {
    const { battle, units: [u, a, b, c] } = setup([{ c: hero('greatsword'), team: 'player', at: [5, 4] }, { at: [6, 4] }, { at: [4, 4] }, { at: [5, 5] }]);
    a.hp = 1;
    const shown = [b, c].map((t) => battle.previewHits(u, SKILLS.circle_swing, t)[0]);
    const events = battle.perform(u, 'circle_swing', { x: 5, y: 4 });
    expect(a.alive).toBe(false);
    expect([b, c].map((t) => lost(events, t))).toEqual(shown);
    expect(shown).toEqual([73, 73]); // 100 x 0.9^3
    // Afterwards it goes by who is still there: the others were knocked back.
    expect(battle.stat(u, 'pAtk')).toBe(100);
  });

  it('the AI fights from where it is less crowded, given the choice', () => {
    // A bandit in reach of a hero: beside its friend, or on the open side.
    const { battle, units: [bandit, friend] } = setup([
      { c: makeEnemy('bandit_chief', 10, makeRng(1)), at: [8, 4] }, { c: makeEnemy('bandit_chief', 10, makeRng(2)), at: [6, 3] }, { team: 'player', at: [5, 3] },
    ]);
    battle.endPhase();
    const { moveTo } = planTurn(battle, bandit);
    expect(dist(moveTo, { x: 5, y: 3 })).toBeLessThanOrEqual(1.5);
    expect(dist(moveTo, friend)).toBeGreaterThan(1);
  });
});

describe('Circling', () => {
  const duel = (map = openMap(), c = hero()) => {
    const s = setup([{ c, team: 'player', at: [4, 4] }, { at: [5, 4] }, { at: [10, 8] }], map);
    engage(s.units[0], s.units[1]);
    return s;
  };
  const spots = (b: Battle, u: Unit) => [...b.reachable(u).keys()].sort();

  it('an engaged unit steps around its opponent with half its Movement: 2 steps on grass, never off the ring', () => {
    const { battle, units: [u, foe] } = duel();
    expect(battle.moveBudget(u)).toBe(8);
    expect(battle.canMove(u)).toBe(true);
    expect(spots(battle, u)).toEqual(['4,3', '4,4', '4,5', '5,3', '5,5']);
    const { path } = battle.move(u, { x: 5, y: 3 });
    expect(path).toEqual([{ x: 4, y: 3 }, { x: 5, y: 3 }]);
    expect(u).toMatchObject({ x: 5, y: 3, ap: 1, engagedWith: foe.uid });
    expect(u.hp).toBe(500); // no free attack for the opponent
    expect(foe.engagedWith).toBe(u.uid);
    // It turns both backs: Backstab's tiles are on the far side of the opponent from it.
    expect(battle.behindTiles(foe)).toEqual(expect.arrayContaining([{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 6, y: 5 }]));
    battle.undoMove(u);
    expect(u).toMatchObject({ x: 4, y: 4, ap: 2 });
  });

  it('rough ground and wounds slow it, other units block it, and Frozen holds it', () => {
    const map = openMap();
    map.tiles[3][4] = 'undergrowth';
    const woods = duel(map);
    expect(spots(woods.battle, woods.units[0])).toEqual(['4,3', '4,4', '4,5', '5,5']); // 6 of 8 spent on the undergrowth
    const hurt = duel();
    hurt.units[0].hp = 100;
    expect(spots(hurt.battle, hurt.units[0])).toEqual(['4,3', '4,4', '4,5']);
    const shut = duel();
    Object.assign(shut.units[2], { x: 4, y: 3 });
    expect(spots(shut.battle, shut.units[0])).toEqual(['4,4', '4,5', '5,5']);
    const ice = duel();
    ice.units[0].statuses.push({ id: 'frozen', name: 'Frozen', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'end' });
    expect(ice.battle.canMove(ice.units[0])).toBe(false);
  });

  it('Dash and Movement skills still need the engagement broken; breaking away gives the whole move back', () => {
    const { battle, units: [u, foe] } = duel(openMap(), hero('sword_shield', ['charge'], 5));
    expect(battle.engagementBlock(u, SKILLS.charge, { x: 10, y: 8 })).toBeTruthy();
    battle.move(u, { x: 4, y: 3 });
    expect(battle.canUseSkill(u, 'dash')).toBe(false);
    const again = duel();
    expect(again.battle.reachable(again.units[0], undefined, true).has('1,4')).toBe(true);
    again.battle.disengage(again.units[0]);
    expect(again.battle.reachable(again.units[0]).has('1,4')).toBe(true);
    void foe;
  });

  it('is a walk like any other: ground effects and overwatch catch it', () => {
    const { battle, units: [u, , watcher] } = duel();
    Object.assign(watcher, { x: 4, y: 1 });
    watcher.overwatch = { skillId: 'overwatch', tiles: new Set(['4,3']), interrupt: false, hits: [{ pAtk: 1 }] };
    const { triggers } = battle.move(u, { x: 5, y: 3 });
    expect(triggers.flatMap((t) => t.events)).toContainEqual(expect.objectContaining({ type: 'damage', cause: 'overwatch', target: u.uid }));
    expect(battle.canUndoMove(u)).toBe(false);
  });

  it('enemies circle out of a crowd, and one badly hurt still breaks away', () => {
    // The chief is engaged on the hero's left, with a friend straight above it: below, it has more room.
    const chief = makeEnemy('bandit_chief', 10, makeRng(1));
    const { battle, units: [u, foe] } = setup([{ c: chief, at: [4, 4] }, { team: 'player', at: [5, 4] }, { c: makeEnemy('bandit_chief', 10, makeRng(2)), at: [4, 3] }]);
    engage(u, foe);
    battle.endPhase();
    const { moveTo } = planTurn(battle, u);
    expect(dist(moveTo, foe)).toBeLessThanOrEqual(1.5);
    expect(battle.asIfAt(u, moveTo, () => battle.crowding(u))).toBeLessThan(battle.crowding(u));

    const wolf = setup([{ c: makeEnemy('poacher', 4, makeRng(1)), at: [4, 4] }, { team: 'player', at: [5, 4] }, { c: makeEnemy('poacher', 4, makeRng(2)), at: [1, 1] }]);
    engage(wolf.units[0], wolf.units[1]);
    wolf.battle.endPhase();
    expect(shouldDisengage(wolf.battle, wolf.units[0])).toBe(true); // an archer wants its distance back
  });

  it("the engaged take their turns first, so the others can use the room they make", () => {
    const { units: [a, b, c] } = duel();
    expect(turnOrder([c, a, b])).toEqual([a, b, c]);
  });
});

describe('Collisions', () => {
  const TILE = 25; // 5% of 500 Health, with no Defense
  /** A mage at (3,4) with Arcane Pulse (thrown 2 tiles) and an enemy beside it at (4,4). */
  const pulse = (more: Spec[] = [], map = openMap()) => {
    const s = setup([{ c: hero('staff', ['arcane_pulse'], 5), team: 'player', at: [3, 4] }, { at: [4, 4] }, ...more], map);
    const [u, foe] = s.units;
    return { ...s, u, foe, throwIt: () => {
      const end = s.battle.pushEnd(foe, { x: 1, y: 0 }, 2, u);
      const events = s.battle.perform(u, 'arcane_pulse', foe);
      const crash = events.filter((e) => e.type === 'damage' && e.cause === 'collision').reduce((n, e) => n + (e as { amount: number }).amount, 0);
      return { end, events, crash };
    } };
  };

  it('5% of max Health for each tile left, into rock, water, walls or another unit; the preview says so', () => {
    const at = (x: number, terrain: Terrain) => {
      const map = openMap();
      map.tiles[4][x] = terrain;
      return map;
    };
    for (const [terrain, name] of [['rock', 'Rock'], ['water', 'Deep Water'], ['wall', 'Wall'], ['building', 'Building'], ['tree', 'Tree']] as const) {
      const near = pulse([], at(5, terrain));
      const r = near.throwIt();
      expect([r.crash, near.foe.x]).toEqual([2 * TILE, 4]);
      expect(r.end).toMatchObject({ path: [], into: name, damage: 2 * TILE });
      const far = pulse([], at(6, terrain));
      expect([far.throwIt().crash, far.foe.x]).toEqual([TILE, 5]);
    }
    const open = pulse();
    expect(open.throwIt()).toMatchObject({ crash: 0, end: { damage: 0 } });
    expect(open.foe.x).toBe(6);
  });

  it('only the thrown unit is hurt, friend or foe of the one it lands on, and the kill is the thrower\'s', () => {
    for (const team of ['player', 'enemy'] as const) {
      const s = pulse([{ team, at: [5, 4] }]);
      const other = s.units[2];
      const r = s.throwIt();
      expect(r.crash).toBe(2 * TILE);
      expect(r.end.into).toBe(other);
      expect(other.hp).toBe(500);
    }
    const last = pulse([{ at: [5, 4] }]);
    last.foe.hp = last.battle.previewHits(last.u, SKILLS.arcane_pulse, last.foe)[0] + 10;
    last.throwIt();
    expect(last.foe.alive).toBe(false);
    expect(last.u.kills).toBe(1);
  });

  it('Defense and shields help, the map edge does nothing, and a pull never collides', () => {
    const armored = pulse([{ at: [5, 4] }]);
    armored.foe.stats.defense = 100;
    expect(armored.throwIt().crash).toBe(TILE); // halved
    const shielded = pulse([{ at: [5, 4] }]);
    shielded.foe.statuses.push({ id: 'shield', name: 'Shield', debuff: false, stacks: 1, amount: 9999, turns: 2, tick: 'start' });
    shielded.throwIt();
    expect(shielded.foe.hp).toBe(500);
    const edge = pulse([], openMap(5, 9));
    expect(edge.throwIt()).toMatchObject({ crash: 0, end: { path: [], damage: 0 } });
    expect(SKILLS.luring_song.pull).toBeGreaterThan(0);
    const { battle, units: [harpy, hero2] } = setup([{ c: makeEnemy('harpy', 1, makeRng(1)), at: [2, 4] }, { team: 'player', at: [5, 4] }, { at: [4, 4] }]);
    battle.endPhase();
    expect(battle.perform(harpy, 'luring_song', hero2).some((e) => e.type === 'damage' && e.cause === 'collision')).toBe(false);
  });

  it('a throw stopped at once leaves an engagement standing, and Set Spear throws too', () => {
    const s = pulse([{ at: [5, 4] }]);
    engage(s.u, s.foe);
    s.throwIt();
    expect(s.foe.engagedWith).toBe(s.u.uid);
    const { battle, units: [runner, spear] } = setup([{ team: 'player', at: [2, 4] }, { at: [6, 4] }, { at: [3, 3] }]);
    spear.overwatch = { skillId: 'set_spear', tiles: new Set(['4,4']), interrupt: true, hits: [{ pAtk: 0.1 }], knockback: 1 };
    const map = battle.map;
    map.tiles[4][3] = 'grass';
    const { triggers } = battle.move(runner, { x: 4, y: 4 });
    expect(triggers.flatMap((t) => t.events).some((e) => e.type === 'move' && e.kind === 'knockback')).toBe(true);
  });

  it('the AI throws someone into a wall rather than into the open', () => {
    // An ogre between two heroes: Smash sends the left one into rock, the right one across the grass.
    const map = openMap();
    map.tiles[4][3] = 'rock';
    const { battle, units: [ogre] } = setup([{ c: makeEnemy('ogre', 14, makeRng(1)), at: [5, 4] }, { team: 'player', at: [4, 4] }, { team: 'player', at: [6, 4] }], map);
    for (const u of battle.units) if (u !== ogre) u.stats.health = u.hp = 5000;
    battle.endPhase();
    expect(bestAction(battle, ogre)).toEqual({ id: 'smash', target: { x: 4, y: 4 } });
  });
});

describe('All-round Overwatch', () => {
  const RING = ['4,3', '4,4', '4,5', '5,3', '5,5', '6,3', '6,4', '6,5'];
  /** A watcher at (5,4) looking right, and an enemy at `from` that walks to `to`: was it shot? */
  const shot = (weapon: string, from: [number, number], to: [number, number]) => {
    const { battle, units: [w, e] } = setup([{ c: hero(weapon), team: 'player', at: [5, 4] }, { at: from }]);
    battle.perform(w, 'overwatch', { x: 6, y: 4 });
    battle.endPhase();
    battle.move(e, { x: to[0], y: to[1] });
    return !w.overwatch && e.hp < e.stats.health;
  };

  it('watches the 8 tiles around the unit with any weapon, and the arc beyond them', () => {
    const tiles = (weapon: string) => {
      const { battle, units: [w] } = setup([{ c: hero(weapon), team: 'player', at: [5, 4] }]);
      expect(battle.watchesAllAround(w, SKILLS.overwatch)).toBe(WEAPONS[weapon].range < 2);
      battle.perform(w, 'overwatch', { x: 6, y: 4 });
      return [...w.overwatch!.tiles].sort();
    };
    expect(tiles('sword_shield')).toEqual(RING);
    expect(tiles('spear')).toEqual([...RING, '7,3', '7,4', '7,5'].sort());
    expect(tiles('longbow')).toEqual(expect.arrayContaining([...RING, '10,4']));
  });

  it('catches whoever steps next to the unit, from behind too, but not one who stays or walks away', () => {
    expect(shot('sword_shield', [2, 4], [4, 4])).toBe(true);
    expect(shot('longbow', [2, 4], [4, 4])).toBe(true);
    expect(shot('sword_shield', [4, 4], [4, 5])).toBe(true); // already beside it, to another tile around it
    expect(shot('sword_shield', [4, 4], [2, 4])).toBe(false);
    expect(shot('sword_shield', [2, 4], [3, 4])).toBe(false);
  });

  it('is off the map nowhere, and Set Spear keeps its own arc', () => {
    const { battle, units: [w] } = setup([{ team: 'player', at: [0, 0] }]);
    battle.perform(w, 'overwatch', { x: 1, y: 0 });
    expect([...w.overwatch!.tiles].sort()).toEqual(['0,1', '1,0', '1,1']);
    expect(SKILLS.set_spear.cone?.around).toBeUndefined();
  });

  it("a careful enemy that wants to fight a watcher in melee still comes: it can't walk around the ring", () => {
    const { battle, units: [w, orc] } = setup([{ team: 'player', at: [5, 4] }, { c: makeEnemy('orc', 6, makeRng(1)), at: [8, 4] }]);
    battle.perform(w, 'overwatch', { x: 6, y: 4 });
    battle.endPhase();
    expect(watchesForOverwatch(orc)).toBe(true);
    runAiTurn(battle, orc);
    expect(w.hp).toBeLessThan(w.stats.health);
    expect(orc.hp).toBeLessThan(orc.stats.health);
  });
});

describe('Danger Readout', () => {
  const total = (d: { damage: number }[]) => d.reduce((n, x) => n + x.damage, 0);

  it('counts who could hit a tile next turn, with the attack that would hurt most', () => {
    const { battle, units: [u, near, far] } = setup([{ team: 'player', at: [1, 4] }, { at: [7, 4] }, { c: hero('longbow'), at: [11, 0] }]);
    // The swordsman walks 4 tiles and strikes 1.5; the archer walks 4 and shoots its bow's range, further still in its Indirect mode.
    expect(battle.dangerAt(u, { x: 1, y: 4 }).map((d) => d.foe)).toEqual([far]);
    expect(battle.dangerMap().get('1,4')).toBe(1);
    const close = battle.dangerAt(u, { x: 4, y: 4 });
    expect(close.map((d) => d.foe)).toEqual(expect.arrayContaining([near]));
    expect(close.find((d) => d.foe === near)).toMatchObject({ damage: 93 }); // from a diagonal, where its target crowds it least
    expect(u).toMatchObject({ x: 1, y: 4 }); // nothing moved
  });

  it('leaves out unaware, unseen, engaged and helpless enemies', () => {
    const { battle, units: [u, foe, friend] } = setup([{ team: 'player', at: [4, 4] }, { at: [6, 4] }, { team: 'player', at: [7, 4] }]);
    const here = { x: 4, y: 4 };
    expect(battle.dangerAt(u, here)).toHaveLength(1);
    foe.posture = 'wander';
    expect(battle.dangerAt(u, here)).toHaveLength(0);
    foe.posture = undefined;
    foe.statuses.push({ id: 'stealth', name: 'Stealthed', debuff: false, stacks: 1, amount: 0, turns: 2, tick: 'start' });
    expect(battle.dangerAt(u, here)).toHaveLength(0);
    foe.statuses = [];
    engage(foe, friend);
    expect(battle.dangerAt(u, here)).toHaveLength(0);
    expect(battle.dangerMap().size).toBe(0);
    expect(battle.dangerAt(friend, { x: 7, y: 4 })).toHaveLength(1);
    foe.engagedWith = friend.engagedWith = null;
    foe.statuses.push({ id: 'staggered', name: 'Staggered', debuff: true, stacks: 1, amount: 0, turns: 2, tick: 'end' });
    expect(battle.dangerAt(u, here)).toHaveLength(0); // no movement AP: it can't get here
    expect(battle.dangerAt(u, { x: 5, y: 4 })).toHaveLength(1);
    u.statuses.push({ id: 'stealth', name: 'Stealthed', debuff: false, stacks: 1, amount: 0, turns: 2, tick: 'start' });
    expect(battle.dangerAt(u, { x: 5, y: 4 })).toHaveLength(0);
    const fog = setup([{ team: 'player', at: [0, 0] }, { c: hero('longbow'), at: [11, 8] }], openMap(), { ...STAT_CONFIG, vision: { enabled: true } });
    expect(fog.battle.dangerAt(fog.units[0], { x: 3, y: 0 })).toHaveLength(0);
  });

  it('adds up with cover and the crowd on the tile, and every attack that is ready counts', () => {
    const map = openMap();
    map.tiles[4][3] = 'undergrowth';
    const { battle, units: [u] } = setup([{ team: 'player', at: [2, 4] }, { c: hero('longbow'), at: [8, 4] }], map);
    const open = total(battle.dangerAt(u, { x: 2, y: 4 }));
    expect(open).toBe(80); // Direct Shot
    expect(total(battle.dangerAt(u, { x: 3, y: 4 }))).toBe(68); // undergrowth: 15% less
    // An ogre's Smash on cooldown leaves its club and its rocks.
    const ogre = setup([{ team: 'player', at: [2, 4] }, { c: makeEnemy('ogre', 14, makeRng(1)), at: [4, 4] }]);
    const [d] = ogre.battle.dangerAt(ogre.units[0], { x: 2, y: 4 });
    expect(d.skill.id).toBe('smash');
    ogre.units[1].cooldowns.smash = 3;
    expect(ogre.battle.dangerAt(ogre.units[0], { x: 2, y: 4 })[0].damage).toBeLessThan(d.damage);
  });

  it('the map agrees with the tiles, for every kind of enemy, and foresees what the AI does', () => {
    const map = openMap(16, 12);
    for (const [x, y] of [[6, 5], [6, 6], [9, 3], [10, 8], [4, 9]]) map.tiles[y][x] = 'rock';
    map.tiles[5][8] = map.tiles[6][8] = 'river';
    let struck = 0;
    for (const [n, type] of Object.keys(ENEMIES).entries()) {
      const { battle, units: [u, foe] } = setup([{ team: 'player', at: [3, 6] }, { c: makeEnemy(type, 5, makeRng(3)), at: [8, 7] }], map);
      u.stats.health = u.hp = 1e6;
      foe.statuses = foe.statuses.filter((s) => s.id !== 'stealth');
      [u.x, u.y] = [0, 0]; // out of the way: the map goes by who stands in the way now
      const tiles = battle.dangerMap();
      [u.x, u.y] = [3, 6];
      for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
        if ((x * 5 + y * 3) % 7 !== n % 7) continue; // a different seventh of the tiles for each kind
        if (map.tiles[y][x] === 'rock' || (x === foe.x && y === foe.y)) continue;
        const one = battle.dangerAt(u, { x, y }).length;
        // The map can't know a tile would be taken (a charge has to land beside it), so it may show one more at the rim.
        if (one) expect(tiles.get(`${x},${y}`), `${type} at ${x},${y}`).toBe(one);
      }
      const seen = battle.dangerAt(u, u);
      battle.endPhase();
      runAiTurn(battle, foe);
      if (u.hp < 1e6) {
        struck++;
        expect(seen, type).toHaveLength(1);
      }
    }
    expect(struck).toBeGreaterThan(5);
  });

  it('is worked out quickly, and again only when something changes', () => {
    const foes = Array.from({ length: 20 }, (_, i): Spec => ({ c: makeEnemy(i % 4 ? 'goblin' : 'lich', 5, makeRng(i)), at: [10 + (i % 5) * 2, 4 + Math.floor(i / 5) * 4] }));
    const { battle, units: [u] } = setup([{ team: 'player', at: [2, 10] }, ...foes], openMap(25, 25));
    const start = performance.now();
    const first = battle.dangerMap();
    expect(performance.now() - start).toBeLessThan(1000);
    expect(battle.dangerMap()).toBe(first);
    u.x = 3;
    expect(battle.dangerMap()).not.toBe(first);
  });
});
