// Terrain rules and maps: cover between tiles, high ground, rough ground and water, the landscapes, and which quest
// site has which.
import { describe, expect, it } from 'vitest';
import { LANDS, type LandId } from '../src/data/lands';
import { ENEMIES, lairOf } from '../src/data/enemies';
import { QUEST_SITES, landsAround, regionNode } from '../src/data/region';
import statsJson from '../src/data/stats.json';
import { SKILLS } from '../src/data/content';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import type { Character } from '../src/data/types';
import { planTurn, runAiTurn, threatAt } from '../src/game/ai';
import { Battle, deploymentTiles, hitKind, makeEnemy, makeUnit, type Team } from '../src/game/battle';
import { makeRng } from '../src/game/character';
import { DEMO_LANDS, demoLand, newDemo, stepDemoLand } from '../src/game/demo';
import { encounterMap } from '../src/game/encounters';
import {
  DIRS, SIDES, TERRAIN, coverAgainst, coverBetween, crossingCost, depthOf, fromSide, hasLineOfSight, heightAt, inBounds, key, passable, reachableTiles, setCover, terrainName, walkField,
  type BattleMap, type Point, type Terrain,
} from '../src/game/grid';
import { END_LINES, generateHideoutMap, generateMap, generateVillageMap } from '../src/game/maps';
import { questLooks, questMap, terrainText } from '../src/game/objective';
import { createCharacter } from '../src/game/character';

const openMap = (w = 12, h = 9): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });
const hero = (weapon = 'sword', skills: string[] = []): Character => {
  const c = createCharacter('Hero', '#ffffff', weapon, undefined);
  c.skillIds = [...c.skillIds, ...skills];
  return c;
};
const LAND_IDS = Object.keys(LANDS).filter((l) => !['crypt', 'keep', 'camp', 'arena'].includes(l)) as LandId[];
/** Crowding and fog aren't the subject here. */
const RULES = { ...STAT_CONFIG, spacing: { ...STAT_CONFIG.spacing, attackPenalty: 0 }, vision: { enabled: false } };

function fight(map: BattleMap, specs: { c?: Character; team?: Team; at: [number, number] }[], rules = RULES) {
  const units = specs.map((s, i) => makeUnit(s.c ?? hero(), s.team ?? (i ? 'enemy' : 'player'), { x: s.at[0], y: s.at[1] }));
  return { battle: new Battle(map, units, makeRng(1), rules), units };
}

describe('cover between tiles', () => {
  const { light, heavy } = STAT_CONFIG.cover;

  it('shelters a unit only from the side it stands on', () => {
    const map = openMap();
    setCover(map, { x: 5, y: 4 }, { x: 6, y: 4 }, 'stoneWall'); // east of (5,4)
    const { battle, units: [a, t] } = fight(map, [{ c: hero('bow'), at: [9, 4] }, { at: [5, 4] }]);
    const from = (x: number, y: number) => {
      [a.x, a.y] = [x, y];
      return battle.hitDamage(a, t, { pAtk: 1 }, 'shot');
    };
    const open = from(1, 4); // from the west: nothing in between
    expect(from(9, 4)).toBe(Math.round(open * (1 - heavy.shots)));
    expect(from(9, 6)).toBe(Math.round(open * (1 - heavy.shots))); // still over the east side
    expect(from(8, 7)).toBe(Math.round(open * (1 - heavy.shots))); // exactly over the corner
    expect(from(7, 8)).toBe(open); // from the south: past its end
    expect(from(5, 0)).toBe(open);
    // The unit on the other side of the wall has it to its west.
    [t.x, t.y] = [6, 4];
    expect(from(2, 4)).toBe(Math.round(open * (1 - heavy.shots)));
    expect(from(9, 4)).toBe(open);
  });

  it('takes more off shots from further off than off blows, and nothing off what comes from above', () => {
    const map = openMap();
    setCover(map, { x: 5, y: 4 }, { x: 5, y: 3 }, 'fence');
    const { battle, units: [a, t] } = fight(map, [{ at: [5, 3] }, { at: [5, 4] }]);
    const hit = (how: Parameters<Battle['hitDamage']>[3]) => battle.hitDamage(a, t, { pAtk: 1 }, how);
    const open = hit('blast');
    expect(hit('blow')).toBe(Math.round(open * (1 - light.blows)));
    expect(hit('shot')).toBe(Math.round(open * (1 - light.blows))); // a shot from right across it
    expect(hit('arc')).toBe(open);
    a.y = 1;
    expect(hit('shot')).toBe(Math.round(open * (1 - light.shots)));
    expect(hit('arc')).toBe(open); // it drops behind the fence
    expect(battle.groundPcts(a, t, 'shot')).toEqual([{ kind: 'cover', what: 'Fence', pct: -light.shots }]);
  });

  it('a low obstacle on a tile is heavy cover for the units beside it, and can be seen over', () => {
    const map = openMap();
    map.tiles[4][6] = 'prop';
    map.props = { '6,4': 'haystack' };
    expect(coverAgainst(map, { x: 9, y: 4 }, { x: 5, y: 4 })).toEqual({ name: 'Haystack', grade: 'heavy' });
    expect(coverAgainst(map, { x: 1, y: 4 }, { x: 5, y: 4 })).toBeUndefined();
    expect(hasLineOfSight(map, { x: 9, y: 4 }, { x: 5, y: 4 })).toBe(true);
    expect(passable(map, 6, 4)).toBe(false);
    expect(terrainName(map, { x: 6, y: 4 })).toBe('Haystack');
  });

  it('costs extra to climb over, and its ends are in the way of diagonal steps; fliers and spiders don\'t mind', () => {
    const map = openMap(8, 5);
    for (let y = 0; y < 5; y++) setCover(map, { x: 2, y }, { x: 3, y }, y === 2 ? undefined : 'fence');
    const { battle, units: [u] } = fight(map, [{ at: [2, 1] }, { at: [7, 4] }]);
    const reach = battle.reachable(u);
    expect(reach.get('3,1')?.cost).toBe(4 + light.cross); // over it (as short as round through the gap)
    expect(reach.get('3,2')?.cost).toBe(8); // through the gap: down, then across, not diagonally past the end
    const wyvern = fight(map, [{ at: [7, 4] }, { c: makeEnemy('wyvern', 28, makeRng(1)), at: [2, 1] }]);
    expect(wyvern.battle.reachable(wyvern.units[1]).get('3,1')?.cost).toBe(4);
    expect(wyvern.battle.reachable(wyvern.units[1]).get('3,2')?.cost).toBeCloseTo(4 * 1.414);
  });

  it('charges run round it, and rough ground takes them twice as long', () => {
    const map = openMap(8, 1);
    const { battle, units: [u] } = fight(map, [{ c: hero('sword', ['charge']), at: [0, 0] }, { at: [4, 0] }]);
    const land = () => battle.chargeDestination(u, { x: 4, y: 0 }, u, SKILLS.charge);
    expect(battle.skillRange(u, SKILLS.charge)).toBe(3);
    expect(land()).toEqual({ x: 3, y: 0 });
    map.tiles[0][2] = 'mud';
    expect(land()).toBeNull(); // 3 tiles away, one of them counting for 2
    map.tiles[0][2] = 'grass';
    setCover(map, { x: 2, y: 0 }, { x: 3, y: 0 }, 'stoneWall');
    expect(land()).toBeNull();
    // With room beside the wall it goes round the end.
    const wide = openMap(8, 5);
    setCover(wide, { x: 2, y: 2 }, { x: 3, y: 2 }, 'stoneWall');
    const w = fight(wide, [{ c: hero('sword', ['charge']), at: [2, 2] }, { at: [4, 2] }]);
    const path = w.battle.chargePath(w.units[0], { x: 4, y: 2 }, w.units[0], SKILLS.charge)!;
    expect(path.length).toBeGreaterThan(1);
    let at: Point = w.units[0];
    for (const p of path) {
      if (at.x === p.x || at.y === p.y) expect(coverBetween(wide, at, p)).toBeUndefined();
      at = p;
    }
  });

  it('stops a unit thrown against it, and hurts it', () => {
    const map = openMap();
    setCover(map, { x: 5, y: 4 }, { x: 6, y: 4 }, 'barricade');
    const { battle, units: [u, foe] } = fight(map, [{ c: hero('staff', ['arcane_pulse']), at: [3, 4] }, { at: [4, 4] }]);
    const end = battle.pushEnd(foe, { x: 1, y: 0 }, 2, u);
    expect(end.path).toEqual([{ x: 5, y: 4 }]);
    expect(end.into).toBe('Barricade');
    expect(end.damage).toBe(battle.collisionDamage(foe, 1));
    const done = battle.perform(u, 'arcane_pulse', { x: 4, y: 4 });
    expect(foe).toMatchObject({ x: 5, y: 4 });
    expect(done.some((e) => e.type === 'damage' && e.cause === 'collision' && e.amount === end.damage)).toBe(true);
  });

  it('how skills get to their target: shots, arcs, blows and blasts', () => {
    expect(['direct_shot', 'magic_bolt', 'hurl_boulder'].map((id) => hitKind(SKILLS[id]))).toEqual(['shot', 'shot', 'shot']);
    expect(['indirect_shot', 'volley'].map((id) => hitKind(SKILLS[id]))).toEqual(['arc', 'arc']);
    expect(['basic_attack', 'charge', 'fire_breath_3', 'keening'].map((id) => hitKind(SKILLS[id]))).toEqual(['blow', 'blow', 'blow', 'blow']);
    expect(['smite', 'firestorm', 'lightning_strike'].map((id) => hitKind(SKILLS[id]))).toEqual(['blast', 'blast', 'blast']);
  });

  it('the file is checked: shares from 0 to 1, whole Movement points', () => {
    expect(() => parseStatConfig({ ...statsJson, cover: { ...statsJson.cover, light: { shots: 2, blows: 0, cross: 4 } } })).toThrow(/cover.light.shots/);
    expect(() => parseStatConfig({ ...statsJson, cover: { ...statsJson.cover, heavy: { shots: 0.3, blows: 0, cross: 1.5 } } })).toThrow(/cover.heavy.cross/);
    expect(() => parseStatConfig({ ...statsJson, highGround: { ...statsJson.highGround, climb: -1 } })).toThrow(/highGround.climb/);
    expect(() => parseStatConfig({ ...statsJson, movementCosts: { ...statsJson.movementCosts, mud: 0 } })).toThrow(/movementCosts.mud/);
  });
});

describe('high ground', () => {
  const { damage, climb, drop, vision } = STAT_CONFIG.highGround;
  /** A plateau from x = 6 on, with a slope up to it at (5, 2). */
  const plateau = () => {
    const map = openMap(12, 5);
    map.heights = map.tiles.map((row, y) => row.map((_, x) => (x >= 6 ? 1 : x === 5 && y === 2 ? 0.5 : 0)));
    return map;
  };

  it('hits harder downhill and softer uphill; a slope is neither', () => {
    const map = plateau();
    const { battle, units: [a, t] } = fight(map, [{ at: [6, 0] }, { at: [5, 0] }]);
    a.stats.defense = t.stats.defense = 0; // (nothing rounded off first)
    const down = battle.hitDamage(a, t, { pAtk: 1 });
    const up = battle.hitDamage(t, a, { pAtk: 1 });
    const open = battle.onOpenGround(() => battle.hitDamage(a, t, { pAtk: 1 }));
    expect(down).toBe(Math.round(open * (1 + damage)));
    expect(up).toBe(Math.round(open * (1 - damage)));
    [t.x, t.y] = [5, 2];
    expect(battle.hitDamage(a, t, { pAtk: 1 })).toBe(open);
  });

  it('takes a climb up its ledges, a step up its slopes', () => {
    const map = plateau();
    expect(crossingCost(map, { x: 5, y: 0 }, { x: 6, y: 0 })).toBe(climb);
    expect(crossingCost(map, { x: 6, y: 0 }, { x: 5, y: 0 })).toBe(drop);
    expect(crossingCost(map, { x: 5, y: 2 }, { x: 6, y: 2 })).toBe(0);
    const { battle, units: [u] } = fight(map, [{ at: [4, 2] }, { at: [11, 4] }]);
    const reach = battle.reachable(u);
    expect(reach.get('6,2')?.cost).toBe(8);
    u.y = 0;
    u.x = 5;
    expect(battle.reachable(u).get('6,0')?.cost).toBe(4 + climb);
    // A field for one that can't manage a climb goes by the slope.
    const field = walkField(map, [{ x: 6, y: 0 }], false, 10);
    expect(field.get('5,0')).toBeGreaterThan(3);
    expect(walkField(map, [{ x: 6, y: 0 }]).get('5,0')).toBe((4 + climb) / 4);
  });

  it('sees further, and hides what is behind it', () => {
    const map = plateau();
    const { battle, units: [a, b] } = fight(map, [{ at: [7, 0] }, { at: [2, 0] }], { ...RULES, vision: { enabled: true } });
    expect(battle.stat(a, 'vision')).toBe(battle.stat(b, 'vision') + vision);
    const ridge = openMap(9, 1);
    ridge.heights = [[0, 0, 0, 0, 1, 0, 0, 0, 0]];
    expect(hasLineOfSight(ridge, { x: 2, y: 0 }, { x: 6, y: 0 })).toBe(false);
    expect(hasLineOfSight(ridge, { x: 4, y: 0 }, { x: 8, y: 0 })).toBe(true);
    ridge.heights[0][2] = 1;
    expect(hasLineOfSight(ridge, { x: 2, y: 0 }, { x: 6, y: 0 })).toBe(true); // over it, from as high
  });

  it('a unit thrown off a ledge falls: hurt as by one tile, it stays where it lands; one thrown up against it crashes', () => {
    const map = plateau();
    const { battle, units: [u, foe] } = fight(map, [{ c: hero('staff', ['arcane_pulse']), at: [7, 0] }, { at: [6, 0] }]);
    const end = battle.pushEnd(foe, { x: -1, y: 0 }, 2, u);
    expect(end).toMatchObject({ path: [{ x: 5, y: 0 }], falls: true, damage: battle.collisionDamage(foe, 1) });
    battle.perform(u, 'arcane_pulse', { x: 6, y: 0 });
    expect(foe).toMatchObject({ x: 5, y: 0 });
    expect(battle.pushEnd(foe, { x: 1, y: 0 }, 2, u)).toMatchObject({ path: [], into: 'Ledge' });
  });
});

describe('shallow water', () => {
  it('puts out Burn on whoever wades in, and on whoever ends a turn in it', () => {
    const map = openMap();
    map.tiles[4][4] = 'river';
    const { battle, units: [u] } = fight(map, [{ at: [3, 4] }, { at: [10, 4] }]);
    u.statuses = [{ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: 2, tick: 'end' }];
    battle.move(u, { x: 4, y: 4 });
    expect(u.statuses.some((s) => s.id === 'burn')).toBe(false);
    u.statuses = [{ id: 'burn', name: 'Burn', debuff: true, stacks: 1, amount: 0, turns: 1, tick: 'end' }];
    const hp = u.hp;
    battle.wait(u);
    battle.endPhase();
    expect(u.statuses.some((s) => s.id === 'burn')).toBe(false);
    expect(u.hp).toBe(hp);
  });
});

describe('the AI and the ground', () => {
  it('counts what cover takes off a shooter\'s threat, not a melee fighter\'s (it can come round)', () => {
    const map = openMap();
    setCover(map, { x: 3, y: 4 }, { x: 4, y: 4 }, 'stoneWall');
    const bow = fight(map, [{ at: [3, 4] }, { c: hero('bow'), at: [8, 4] }]);
    const [u] = bow.units;
    expect(threatAt(bow.battle, u, { x: 3, y: 4 })).toBeCloseTo(threatAt(bow.battle, u, { x: 3, y: 5 }) * (1 - STAT_CONFIG.cover.heavy.shots), 0);
    const sword = fight(map, [{ at: [3, 4] }, { at: [6, 4] }]);
    expect(threatAt(sword.battle, sword.units[0], { x: 3, y: 4 })).toBe(threatAt(sword.battle, sword.units[0], { x: 3, y: 5 }));
  });

  it('an archer shoots from behind a wall when it can', () => {
    const map = openMap(12, 5);
    setCover(map, { x: 4, y: 3 }, { x: 3, y: 3 }, 'stoneWall');
    const bandit = makeEnemy('poacher', 8, makeRng(2));
    const { battle, units: [, foe] } = fight(map, [{ c: hero('bow'), at: [0, 3] }, { c: bandit, at: [6, 2] }]);
    battle.endPhase();
    foe.cooldowns = { snare: 3 }; // (standing still, it would set a snare and shoot)
    expect(planTurn(battle, foe).moveTo).toEqual({ x: 4, y: 3 });
  });

  it('battles in every landscape finish, on ledges, over fences and through water', () => {
    for (const [i, land] of LAND_IDS.entries()) {
      const rng = makeRng(i + 3);
      const map = generateMap(rng, 18, 18, SIDES[i % 4], land);
      const foes = ['bandit', 'zombie', 'grey_wolf', 'goblin'].map((t) => makeEnemy(t, ENEMIES[t].level, rng));
      const mine = [hero(), hero('bow'), hero('staff', ['fireball'])];
      const ps = deploymentTiles(map, 'player', 3);
      const es = deploymentTiles(map, 'enemy', 4);
      const battle = new Battle(map, [...mine.map((c, j) => makeUnit(c, 'player', ps[j])), ...foes.map((c, j) => makeUnit(c, 'enemy', es[j]))], rng);
      while (!battle.outcome() && battle.round < 120) {
        for (const u of battle.readyUnits()) if (u.alive && !battle.outcome()) runAiTurn(battle, u);
        if (!battle.outcome()) battle.endPhase();
      }
      expect(battle.outcome(), land).not.toBeNull();
    }
  }, 30000);
});

describe('landscapes', () => {
  const every = (map: BattleMap, fn: (p: Point, t: Terrain) => void) => map.tiles.forEach((row, y) => row.forEach((t, x) => fn({ x, y }, t)));

  it.each(LAND_IDS)('%s: every tile can be reached, both sides have room, and nothing is left leaning on a rock', (land) => {
    for (let seed = 1; seed <= 12; seed++) {
      const entry = SIDES[seed % 4];
      const size = seed % 3 ? 20 : 25;
      const map = generateMap(makeRng(seed), size, size, entry, land, seed % 5 === 0);
      expect(map.look).toBe(land);
      expect(map.entry).toBe(entry);
      let open = 0;
      let first: Point | undefined;
      every(map, (p) => {
        if (!passable(map, p.x, p.y)) return;
        open++;
        first ??= p;
      });
      expect(reachableTiles(map, first!).size).toBe(open);
      expect(open / (size * size)).toBeGreaterThan(0.5);
      for (const [team, n] of [['player', 5], ['enemy', 20]] as const) {
        const spots = deploymentTiles(map, team, n);
        expect(spots).toHaveLength(n);
        for (const p of spots) expect(passable(map, p.x, p.y)).toBe(true);
      }
      // Under the ground the walls may reach the ends of the map; in the open nothing solid does.
      if (!['cave', 'sewers'].includes(land)) every(map, (p) => {
        if (depthOf(map, entry, p) < END_LINES || depthOf(map, entry, p) >= size - END_LINES) expect(passable(map, p.x, p.y)).toBe(true);
      });
      every(map, (p) => {
        for (const d of DIRS) {
          const q = { x: p.x + d.x, y: p.y + d.y };
          const kind = inBounds(map, q.x, q.y) ? coverBetween(map, p, q) : undefined;
          if (kind && kind !== 'railing') expect(passable(map, p.x, p.y) && passable(map, q.x, q.y)).toBe(true);
        }
        expect((map.tiles[p.y][p.x] === 'prop')).toBe(map.props?.[key(p.x, p.y)] !== undefined);
      });
    }
  });

  it('each has what makes it that landscape', () => {
    const share = (land: LandId, test: (map: BattleMap, p: Point, t: Terrain) => boolean) => {
      let n = 0;
      let all = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const map = generateMap(makeRng(seed), 20, 20, 'W', land);
        every(map, (p, t) => {
          all++;
          if (test(map, p, t)) n++;
        });
      }
      return n / all;
    };
    const is = (...ts: Terrain[]) => (_: BattleMap, __: Point, t: Terrain) => ts.includes(t);
    const high = (map: BattleMap, p: Point) => heightAt(map, p) >= 1;
    const cover = (map: BattleMap, p: Point) => DIRS.some((d) => coverBetween(map, p, { x: p.x + d.x, y: p.y + d.y }));
    expect(share('forest', is('tree'))).toBeGreaterThan(0.1);
    expect(share('farmland', is('crops'))).toBeGreaterThan(0.15);
    expect(share('farmland', cover)).toBeGreaterThan(0.15);
    expect(share('river', is('river', 'water', 'bridge'))).toBeGreaterThan(0.08);
    expect(share('moor', is('mud', 'water'))).toBeGreaterThan(0.05);
    expect(share('hills', high)).toBeGreaterThan(0.08);
    expect(share('mountains', high)).toBeGreaterThan(0.15);
    expect(share('peaks', is('snow', 'snowdrift'))).toBeGreaterThan(0.6);
    expect(share('valley', high)).toBeGreaterThan(0.1);
    expect(share('cave', is('wall'))).toBeGreaterThan(0.15);
    expect(share('sewers', is('river'))).toBeGreaterThan(0.1);
    expect(share('slums', is('building'))).toBeGreaterThan(0.08);
    expect(share('ruins', cover)).toBeGreaterThan(0.1);
    expect(share('graveyard', cover)).toBeGreaterThan(0.1);
    expect(share('coast', is('sand'))).toBeGreaterThan(0.25);
  });

  it('a river always has a way over it that keeps feet dry, and a ford', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const map = generateMap(makeRng(seed), 20, 20, 'W', 'river');
      const dry: BattleMap = { ...map, tiles: map.tiles.map((row) => row.map((t) => (t === 'river' ? 'water' : t))) };
      const from = { x: 0, y: map.tiles.findIndex((row) => row[0] !== 'river') };
      const reach = reachableTiles(dry, from);
      expect([...reach].some((k) => k.startsWith('19,'))).toBe(true);
      const noBridge: BattleMap = { ...map, tiles: map.tiles.map((row) => row.map((t) => (t === 'bridge' ? 'water' : t))) };
      expect([...reachableTiles(noBridge, from)].some((k) => k.startsWith('19,'))).toBe(true);
    }
  });

  it('high ground can be walked up to: every hill has a slope, a full level or less from tile to tile where one leads', () => {
    for (const land of ['hills', 'mountains', 'peaks'] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        const map = generateMap(makeRng(seed), 20, 20, 'W', land);
        let slopes = 0;
        every(map, (p) => {
          if (heightAt(map, p) % 1) slopes++;
          for (const d of DIRS) expect(Math.abs(heightAt(map, p) - heightAt(map, { x: Math.max(0, Math.min(19, p.x + d.x)), y: Math.max(0, Math.min(19, p.y + d.y)) }))).toBeLessThan(2.1);
        });
        expect(slopes).toBeGreaterThan(0);
      }
    }
  });

  it('turning a map to face another side turns its cover, heights and obstacles with it', () => {
    const west = generateMap(makeRng(11), 20, 20, 'W', 'mountains');
    for (const entry of ['N', 'E', 'S'] as const) {
      const map = generateMap(makeRng(11), 20, 20, entry, 'mountains');
      const to = (p: Point) => fromSide(map, entry, p.x, p.y);
      every(west, (p, t) => {
        const q = to(p);
        expect(map.tiles[q.y][q.x]).toBe(t);
        expect(heightAt(map, q)).toBe(heightAt(west, p));
        expect(map.props?.[key(q.x, q.y)]).toBe(west.props?.[key(p.x, p.y)]);
        for (const d of DIRS) if (inBounds(west, p.x + d.x, p.y + d.y)) expect(coverBetween(map, q, to({ x: p.x + d.x, y: p.y + d.y }))).toBe(coverBetween(west, p, { x: p.x + d.x, y: p.y + d.y }));
      });
    }
  });

  it('a village stands in any country, with its fence, houses and road', () => {
    for (const land of ['farmland', 'forest', 'hills', 'mountains', 'peaks', 'coast', 'moor', 'river', 'valley'] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const map = generateVillageMap(makeRng(seed), 25, 9, undefined, 2, land);
        expect(map.look).toBe(land);
        expect(map.buildings!.length).toBeGreaterThanOrEqual(2);
        expect(map.village!.length).toBeGreaterThan(45);
        let open = 0;
        every(map, (p) => {
          if (passable(map, p.x, p.y)) open++;
        });
        expect(reachableTiles(map, map.village![0]).size).toBe(open);
      }
    }
  });

  it('a hideout has something to hold behind each wall across it', () => {
    for (const look of ['cave', 'crypt', 'keep', 'camp', 'sewers'] as const) {
      const { map } = generateHideoutMap(makeRng(5), 30, 10, 'W', look);
      expect(map.look).toBe(look);
      let cover = 0;
      every(map, (p) => {
        if (p.x && coverBetween(map, p, { x: p.x - 1, y: p.y })) cover++;
        if (p.y) expect(coverBetween(map, p, { x: p.x, y: p.y - 1 })).toBeUndefined(); // it faces the entrance
      });
      expect(cover).toBeGreaterThan(2);
    }
  });
});

describe('roads, bridges and water', () => {
  const at = (map: BattleMap, x: number, y: number) => map.tiles[y]?.[x];
  const maps = (land: LandId, count = 24) => Array.from({ length: count }, (_, s) => generateMap(makeRng(s + 100), 20, 20, SIDES[s % 4], land, true));

  it('roads go straight over water, not along it, and reach both sides', () => {
    for (const land of ['meadow', 'forest', 'valley', 'coast', 'moor'] as const) {
      let long = 0;
      for (const map of maps(land)) {
        const along = map.entry === 'W' || map.entry === 'E';
        for (const end of [0, 19]) {
          const edge = Array.from({ length: 20 }, (_, i) => (along ? at(map, end, i) : at(map, i, end)));
          expect(edge.some((t) => t === 'road' || t === 'bridge'), `${land}: a road at both ends`).toBe(true);
        }
        for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) for (const d of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
          let n = 0;
          while (at(map, x + d.x * n, y + d.y * n) === 'bridge') n++;
          if (n > 4) long++;
        }
      }
      expect(long, land).toBeLessThanOrEqual(1);
    }
  });

  it('a river has one bridge from bank to bank, and nothing lies across a bridge', () => {
    for (const map of maps('river')) {
      const across = map.entry === 'W' || map.entry === 'E';
      const deck: Point[] = [];
      for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) if (at(map, x, y) === 'bridge') deck.push({ x, y });
      expect(deck).toHaveLength(4);
      for (const p of deck) for (const d of DIRS) {
        const n = { x: p.x + d.x, y: p.y + d.y };
        const over = across ? !!d.x : !!d.y;
        // Along the way: more bridge, then dry land. To its sides: more bridge or water.
        if (over) expect(['river', 'water']).not.toContain(at(map, n.x, n.y));
        expect([undefined, 'railing']).toContain(coverBetween(map, p, n));
      }
    }
  });

  it('streams run along the bottom of a valley, and no slope dams them', () => {
    for (const map of maps('valley')) for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) if (at(map, x, y) === 'river') expect(heightAt(map, { x, y })).toBe(0);
  });
});

describe('which landscape where', () => {
  it('every quest site has its landscapes, and every place some country around it', () => {
    for (const n of QUEST_SITES) {
      expect(n.lands!.length, n.id).toBeGreaterThan(0);
      for (const l of [...n.lands!, ...n.around!]) expect(LANDS[l], `${n.id}: ${l}`).toBeDefined();
    }
    expect(landsAround('crowhaven').length).toBeGreaterThan(0);
    // Every landscape is somewhere.
    const used = new Set(QUEST_SITES.flatMap((n) => [...n.lands!, ...n.around!]));
    for (const l of LAND_IDS) expect(used.has(l), l).toBe(true);
  });

  it('a quest is fought where it is: the place itself, its village\'s country, or its enemies\' kind of hideout', () => {
    const quest = (type: 'subjugation' | 'defense' | 'assault', place: string, foe = 'bandit') => ({ type, place, mix: { [foe]: 3 } });
    expect(questLooks(quest('subjugation', 'willowFord'))).toEqual(['river']);
    expect(terrainText(quest('subjugation', 'millbrook'))).toBe('Farmland or River Crossing');
    expect(questLooks(quest('defense', 'ashfordMine'))).toEqual(regionNode('ashfordMine').around);
    expect(questLooks(quest('assault', 'sewers'))).toEqual(['sewers']);
    expect(lairOf({ skeleton: 3 })).toBe('Crypt');
    expect(questLooks(quest('assault', 'thornfield', 'skeleton'))).toEqual(['crypt']);
    expect(questLooks(quest('assault', 'thornfield', 'grey_wolf'))).toEqual(['cave']);
    expect(questLooks(quest('assault', 'thornfield'))).toEqual(['camp']);
    expect(questLooks(quest('assault', 'greymoorKeep'))).toEqual(['keep']);
    for (let seed = 1; seed <= 6; seed++) {
      expect(questMap(quest('subjugation', 'ravenHollow'), makeRng(seed), 'W').look).toMatch(/^(forest|valley)$/);
      expect(questMap(quest('assault', 'greymoorKeep'), makeRng(seed), 'N')).toMatchObject({ look: 'keep', width: 10, height: 30 });
    }
  });

  it('a fight on the road has the road running through it, one on a path the country around the site', () => {
    const cross = (map: BattleMap) => map.tiles.every((row) => row.some((t) => t === 'road' || t === 'bridge')) || map.tiles[0].every((_, x) => map.tiles.some((row) => row[x] === 'road' || row[x] === 'bridge'));
    expect(cross(encounterMap({ site: 'lanternHill' }, makeRng(3), 'W'))).toBe(true);
    expect(encounterMap({ site: 'ashfordMine', path: true }, makeRng(3), 'W').look).toBe('hills');
  });

  it('Quick Battle: a random landscape, or the one picked, stepping through them all and round again', () => {
    const d = newDemo();
    delete d.land;
    const seen = new Set(Array.from({ length: 200 }, (_, i) => demoLand(d, makeRng(i))));
    expect(seen.size).toBe(DEMO_LANDS.length);
    stepDemoLand(d, 1);
    expect(d.land).toBe(DEMO_LANDS[0]);
    expect(demoLand(d, makeRng(1))).toBe(DEMO_LANDS[0]);
    stepDemoLand(d, -1);
    expect(d.land).toBeUndefined();
    stepDemoLand(d, -1);
    expect(d.land).toBe(DEMO_LANDS[DEMO_LANDS.length - 1]);
    expect(newDemo().land).toBe(d.land); // a restart keeps it
    delete newDemo().land;
  });

  it('every kind of ground has a name in every landscape, and costs what the file says', () => {
    for (const t of Object.keys(TERRAIN) as Terrain[]) expect(TERRAIN[t].name.length).toBeGreaterThan(2);
    expect(TERRAIN.undergrowth.moveCost).toBe(STAT_CONFIG.movementCosts.undergrowth);
    expect(TERRAIN.tree).toMatchObject({ moveCost: null, blocksSight: true });
    expect(TERRAIN.prop).toMatchObject({ moveCost: null, blocksSight: false });
  });
});
