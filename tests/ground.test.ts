// What a battle does to the ground: things break, fire spreads and burns down what it finds, water freezes and thaws.
import { describe, expect, it } from 'vitest';
import { CONTENT, SKILLS, STATUSES, TAGS, WILDFIRE } from '../src/data/content';
import { COVERS, PROPS } from '../src/data/lands';
import { STAT_CONFIG, parseStatConfig } from '../src/data/stats';
import statsJson from '../src/data/stats.json';
import type { Character, ZoneDef } from '../src/data/types';
import { planTurn } from '../src/game/ai';
import { Battle, makeEnemy, makeUnit, type BattleEvent, type Team, type Unit } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { TERRAIN, coverBetween, hasLineOfSight, key, passable, setCover, terrainName, type BattleMap, type CoverKind, type Point, type PropKind, type Terrain } from '../src/game/grid';
import { generateMap } from '../src/game/maps';
import { breakSpot, burnDown, burnsFor, forceOf, spotKey, struckOver, toughness, type Spot } from '../src/game/ground';

const openMap = (w = 12, h = 9): BattleMap => ({ width: w, height: h, tiles: Array.from({ length: h }, () => Array<Terrain>(w).fill('grass')) });
const paint = (map: BattleMap, t: Terrain, ...at: [number, number][]) => {
  for (const [x, y] of at) map.tiles[y][x] = t;
};
const prop = (map: BattleMap, kind: PropKind, x: number, y: number) => {
  map.tiles[y][x] = 'prop';
  (map.props ??= {})[key(x, y)] = kind;
};
const hero = (weapon = 'sword_shield', skills: string[] = []): Character => {
  const c = createCharacter('Hero', '#ffffff', weapon, undefined);
  c.skillIds = [...c.skillIds, ...skills];
  return c;
};
/** Crowding and fog aren't the subject here. */
const RULES = { ...STAT_CONFIG, spacing: { ...STAT_CONFIG.spacing, attackPenalty: 0 }, vision: { enabled: false } };

/** A fight where nothing is resisted and nobody dies of a scratch. `rng`: what fire spreads by (0.99: never, 0: always). */
function fight(map: BattleMap, specs: { c?: Character; team?: Team; at: [number, number] }[], rng: () => number = () => 0.99) {
  const units = specs.map((s, i) => makeUnit(s.c ?? hero(), s.team ?? (i ? 'enemy' : 'player'), { x: s.at[0], y: s.at[1] }));
  const battle = new Battle(map, units, rng, RULES);
  for (const u of units) {
    u.stats.resist = 0;
    u.stats.mana = u.mp = 500;
    u.hp = u.stats.health = 5000;
  }
  return { battle, units };
}
/** Set what's on a tile on fire, or lay Burning or Frozen Ground on tiles, as if `u` had. */
const light = (b: Battle, u: Unit, ...at: Point[]): BattleEvent[] => (b as unknown as { catchFire: (s: Spot[], by: string) => BattleEvent[] }).catchFire(at.map((p) => ({ at: p })), u.uid);
const lay = (b: Battle, u: Unit, id: 'burning_ground' | 'frozen_ground', ...at: Point[]): void => {
  const def = CONTENT.grounds[id];
  (b as unknown as { addZone: (id: string, name: string, u: Unit, def: ZoneDef, tiles: Point[]) => unknown }).addZone('test', def.name!, u, def, at);
};
const again = (u: Unit): void => {
  u.cooldowns = {};
  [u.ap, u.acted] = [2, false];
};
const round = (b: Battle): BattleEvent[] => [...b.endPhase(), ...b.endPhase()];
const ground = (events: BattleEvent[]) => events.flatMap((e) => (e.type === 'ground' ? [`${e.what} ${e.change}`] : []));
const burn = (u: Unit) => u.statuses.find((s) => s.id === 'burn')?.stacks ?? 0;
const here = (x: number, y: number): Point => ({ x, y });

describe('what breaks', () => {
  it('goes by what it is made of', () => {
    const map = openMap();
    const line = (kind: CoverKind): Spot => {
      setCover(map, here(2, 2), here(3, 2), kind);
      return { at: here(2, 2), to: here(3, 2) };
    };
    expect([line('fence'), line('hedge')].map((s) => toughness(map, s))).toEqual([1, 1]);
    expect(toughness(map, line('barricade'))).toBe(2);
    expect(toughness(map, line('stoneWall'))).toBe(3);
    expect(toughness(map, line('boulders'))).toBeUndefined();
    for (const [kind, tough] of [['haystack', 1], ['cart', 2], ['tomb', 3], ['well', undefined], ['stump', undefined]] as const) {
      prop(map, kind, 5, 5);
      expect([kind, toughness(map, { at: here(5, 5) })]).toEqual([kind, tough]);
    }
    paint(map, 'tree', [6, 6]);
    paint(map, 'rock', [7, 6]);
    paint(map, 'wall', [8, 6]);
    expect([6, 7, 8].map((x) => toughness(map, { at: here(x, 6) }))).toEqual([3, undefined, undefined]);
    expect(toughness({ ...map, look: 'ruins' }, { at: here(8, 6) })).toBe(3); // what's left of a ruin comes down
    // Wood burns, stone doesn't; whatever breaks or burns has a name to say so.
    for (const c of [...Object.values(COVERS), ...Object.values(PROPS)]) expect(c.name).toBeTruthy();
    expect(COVERS.stoneWall.burns ?? false).toBe(false);
  });

  it('needs a skill with the force for it: Smashing for wood, Shattering for stone and trees', () => {
    expect([SKILLS.basic_attack, SKILLS.smash, SKILLS.hurl_boulder].map(forceOf)).toEqual([0, 2, 3]);
    const barricaded = (skill: string, kind: CoverKind) => {
      const map = openMap();
      setCover(map, here(4, 4), here(5, 4), kind);
      const { battle, units: [u, t] } = fight(map, [{ c: hero('sword_shield', [skill]), at: [4, 4] }, { at: [5, 4] }]);
      const sheltered = battle.previewHits(u, SKILLS[skill], t);
      const events = battle.perform(u, skill, here(5, 4));
      return { map, events, t, sheltered, dealt: events.flatMap((e) => (e.type === 'damage' && e.cause === 'skill' ? [e.amount] : [])) };
    };
    const smashed = barricaded('smash', 'barricade');
    expect(coverBetween(smashed.map, here(4, 4), here(5, 4))).toBeUndefined();
    expect(ground(smashed.events)).toEqual(['Barricade breaks']);
    expect(smashed.dealt).toEqual(smashed.sheltered); // the blow that breaks it is still softened by it
    expect(coverBetween(barricaded('smash', 'stoneWall').map, here(4, 4), here(5, 4))).toBe('stoneWall');
    expect(coverBetween(barricaded('basic_attack', 'fence').map, here(4, 4), here(5, 4))).toBe('fence');
  });

  it('only breaks what the blow comes over', () => {
    const map = openMap();
    setCover(map, here(5, 4), here(6, 4), 'barricade'); // behind the target
    setCover(map, here(5, 4), here(5, 5), 'barricade'); // beside it
    const { battle, units: [u] } = fight(map, [{ c: hero('sword_shield', ['smash']), at: [4, 4] }, { at: [5, 4] }]);
    expect(struckOver(map, here(4, 4), here(5, 4))).toEqual([]);
    expect(ground(battle.perform(u, 'smash', here(5, 4)))).toEqual([]);
    expect(struckOver(map, here(5, 7), here(5, 4)).map(spotKey)).toEqual(['5,4|5,5']);
    expect(struckOver(map, here(8, 7), here(5, 4))).toHaveLength(2); // exactly over the corner: both sides
  });

  it('takes the whole of what stands in the area with a Shattering blast', () => {
    const map = openMap();
    paint(map, 'tree', [6, 4]);
    prop(map, 'tomb', 5, 3);
    prop(map, 'well', 5, 5);
    setCover(map, here(5, 4), here(4, 4), 'stoneWall');
    setCover(map, here(3, 4), here(4, 4), 'stoneWall'); // on the edge of the area: only half of it is hit
    const { battle, units: [u] } = fight(map, [{ c: hero('sword_shield', ['hurl_boulder']), at: [1, 4] }, { at: [5, 4] }]);
    expect(battle.groundPreview(u, SKILLS.hurl_boulder, here(5, 4)).map((c) => `${c.what} ${c.change}`).sort()).toEqual(['Stone Wall breaks', 'Tomb breaks', 'Tree breaks']);
    battle.perform(u, 'hurl_boulder', here(5, 4));
    expect(terrainName(map, here(6, 4))).toBe('Tree Stump');
    expect(hasLineOfSight(map, here(5, 4), here(8, 4))).toBe(true); // it hid what's behind it
    expect(map.tiles[3][5]).toBe('rubble');
    expect(terrainName(map, here(5, 5))).toBe('Well');
    expect(coverBetween(map, here(5, 4), here(4, 4))).toBeUndefined();
    expect(coverBetween(map, here(3, 4), here(4, 4))).toBe('stoneWall');
  });

  it('breaks what is frail with a thrown body, and lets a charge through', () => {
    const map = openMap();
    setCover(map, here(5, 4), here(6, 4), 'fence');
    const { battle, units: [u, foe] } = fight(map, [{ c: hero('staff', ['arcane_pulse']), at: [3, 4] }, { at: [4, 4] }]);
    const end = battle.pushEnd(foe, here(1, 0), 2, u);
    const events = battle.perform(u, 'arcane_pulse', here(4, 4));
    expect(foe).toMatchObject(end.path[end.path.length - 1]);
    expect(events.some((e) => e.type === 'damage' && e.cause === 'collision')).toBe(true);
    expect(ground(events)).toEqual(['Fence breaks']);

    const lane = (kind: CoverKind, skill: string) => {
      const m = openMap(8, 1);
      setCover(m, here(1, 0), here(2, 0), kind);
      const f = fight(m, [{ c: hero('sword_shield', [skill]), at: [0, 0] }, { at: [4, 0] }]);
      f.units[0].stats.movement = 40;
      return { m, ...f, lands: f.battle.chargeDestination(f.units[0], here(4, 0), f.units[0], SKILLS[skill]) };
    };
    const charge = lane('fence', 'charge');
    expect(charge.lands).toEqual(here(3, 0));
    expect(ground(charge.battle.perform(charge.units[0], 'charge', here(4, 0)))).toEqual(['Fence breaks']);
    expect(charge.units[0]).toMatchObject({ x: 3, y: 0 });
    expect(lane('barricade', 'charge').lands).toBeNull();
    expect(lane('barricade', 'ride_down').lands).toEqual(here(3, 0));
    expect(lane('stoneWall', 'ride_down').lands).toBeNull();
  });

  it('can be aimed at with nobody there, by a skill that would do something to it', () => {
    const map = openMap();
    prop(map, 'crates', 5, 4);
    const { battle, units: [u] } = fight(map, [{ c: hero('sword_shield', ['smash']), at: [4, 4] }, { at: [9, 4] }]);
    expect(battle.canAim(u, SKILLS.smash, here(5, 4))).toBe(true);
    expect(battle.canAim(u, SKILLS.smash, here(3, 4))).toBe(false);
    expect(battle.canAim(u, SKILLS.basic_attack, here(5, 4))).toBe(false);
    battle.perform(u, 'smash', here(5, 4));
    expect(map.tiles[4][5]).toBe('grass');
    expect(passable(map, 5, 4)).toBe(true);
  });

  it('leaves every map walkable: a broken bridge is shallow water, without its railings', () => {
    const map = openMap();
    paint(map, 'bridge', [5, 4]);
    setCover(map, here(5, 4), here(5, 3), 'railing');
    breakSpot(map, { at: here(5, 4) });
    expect(map.tiles[4][5]).toBe('river');
    expect(coverBetween(map, here(5, 4), here(5, 3))).toBeUndefined();
    paint(map, 'tree', [2, 2]);
    burnDown(map, { at: here(2, 2) });
    expect(terrainName(map, here(2, 2))).toBe('Charred Trunk');
    expect(TERRAIN.ash.moveCost).toBe(TERRAIN.grass.moveCost);
  });
});

describe('fire', () => {
  /** A strip of undergrowth from (4,4) to (8,4), with someone in the near end of it. */
  const thicket = (t: Terrain = 'undergrowth', skills = ['ignite'], rng?: () => number) => {
    const map = openMap();
    paint(map, t, [4, 4], [5, 4], [6, 4], [7, 4], [8, 4]);
    const f = fight(map, [{ c: hero('staff', [...skills, 'rain']), at: [2, 4] }, { at: [4, 4] }], rng);
    return { map, ...f, m: f.units[0], e: f.units[1] };
  };
  const lit = (b: Battle) => [...new Set(b.zones.filter((z) => z.element === 'fire').flatMap((z) => [...z.tiles]))].sort();

  it("isn't lit by a direct hit, only by fire lying there for long enough: 3 stacks, as on a unit", () => {
    const hit = thicket();
    expect(hit.battle.groundPreview(hit.m, SKILLS.ignite, here(4, 4))).toEqual([]);
    expect(hit.battle.canAim(hit.m, SKILLS.ignite, here(5, 4))).toBe(false); // nothing there for it
    expect(ground(hit.battle.perform(hit.m, 'ignite', here(4, 4)))).toEqual([]);
    expect(lit(hit.battle)).toEqual([]);

    // An Explosion's Burning Ground: 2 stacks at the end of the first round, one lost and 2 more at the end of the second.
    const { battle, m, e } = thicket();
    e.statuses.push({ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    battle.perform(m, 'ignite', here(4, 4));
    expect(battle.zones.map((z) => z.name)).toEqual(['Burning Ground']);
    [e.x, e.y] = [11, 8];
    expect(battle.stacksOn(here(4, 4))).toEqual({ element: 'fire', n: 0, soon: false });
    expect(ground(round(battle))).toEqual([]);
    expect(battle.stacksOn(here(4, 4))).toEqual({ element: 'fire', n: 2, soon: true });
    expect([...battle.nextFires()]).toEqual([['4,4', 1]]);
    expect(ground(round(battle))).toEqual(['Undergrowth catches']);
    expect(battle.isAlight(here(4, 4))).toBe(true);
    expect(battle.zones.map((z) => z.name)).toEqual([WILDFIRE.name]);
  });

  it('a Firestorm does it by the end of its second round, and says so', () => {
    const { battle, m, e } = thicket('undergrowth', ['firestorm']);
    [e.x, e.y] = [11, 8];
    expect(battle.groundPreview(m, SKILLS.firestorm, here(6, 4))).toEqual([{ change: 'catches', what: 'Undergrowth', rounds: 2 }]);
    expect(ground(battle.perform(m, 'firestorm', here(6, 4)))).toEqual([]);
    expect(battle.stacksOn(here(6, 4))).toEqual({ element: 'fire', n: 1, soon: false });
    expect(ground(round(battle))).toEqual([]);
    expect(ground(round(battle))).toEqual(['Undergrowth catches']);
    expect([5, 6, 7].map((x) => battle.isAlight(here(x, 4)))).toEqual([true, true, true]);
    expect(battle.isAlight(here(4, 4))).toBe(false); // outside the storm
  });

  it('forgets its stacks when nothing burns there any more, a round each, or at once under rain', () => {
    const { battle, m } = thicket();
    lay(battle, m, 'burning_ground', here(6, 4));
    round(battle);
    battle.zones = [];
    expect(battle.stacksOn(here(6, 4))).toMatchObject({ n: 2, soon: false });
    round(battle);
    expect(battle.stacksOn(here(6, 4))).toMatchObject({ n: 1 });
    battle.perform(m, 'rain', here(6, 4));
    expect(battle.stacksOn(here(6, 4))).toBeUndefined();
  });

  it('burns whoever stays in it, may spread a tile a round, and leaves burnt ground', () => {
    const { map, battle, m, e } = thicket('undergrowth', [], () => 0);
    expect(ground(light(battle, m, here(4, 4)))).toEqual(['Undergrowth catches']);
    expect(lit(battle)).toEqual(['4,4']);
    expect([...battle.nextFires()]).toEqual([['5,4', STAT_CONFIG.burning.spread]]);
    expect(battle.groundPcts(m, e, 'shot')).toEqual([]); // a burning bush hides nobody
    battle.endPhase();
    const over = battle.endPhase();
    expect(over.filter((x) => x.type === 'zoneHit' && x.name === WILDFIRE.name)).toHaveLength(1);
    expect(ground(over)).toEqual(['Undergrowth catches']);
    expect(lit(battle)).toEqual(['4,4', '5,4']);
    expect(ground(round(battle))).toEqual(['Undergrowth burns', 'Undergrowth catches']);
    expect(map.tiles[4][4]).toBe('ash');
    expect(lit(battle)).toEqual(['5,4', '6,4']);
    for (let i = 0; i < 6; i++) round(battle);
    expect(battle.zones).toEqual([]);
    expect(map.tiles[4].slice(4, 9)).toEqual(['ash', 'ash', 'ash', 'ash', 'ash']);
    expect(map.tiles[3].every((t) => t === 'grass')).toBe(true); // it doesn't run over plain grass
  });

  it('spreads by a 50% chance, to each thing on its own', () => {
    expect(STAT_CONFIG.burning.spread).toBe(0.5);
    const tries = 400;
    const rng = makeRng(5);
    let [one, both] = [0, 0];
    for (let i = 0; i < tries; i++) {
      const { battle, m } = thicket('undergrowth', [], rng);
      light(battle, m, here(6, 4));
      round(battle);
      const caught = [5, 7].filter((x) => battle.isAlight(here(x, 4))).length;
      one += caught / 2;
      both += caught === 2 ? 1 : 0;
    }
    expect(one / tries).toBeGreaterThan(0.43);
    expect(one / tries).toBeLessThan(0.57);
    expect(both / tries).toBeGreaterThan(0.18);
    expect(both / tries).toBeLessThan(0.32);
    const calm = thicket('undergrowth', [], () => 0.5);
    light(calm.battle, calm.m, here(6, 4));
    round(calm.battle);
    expect(lit(calm.battle)).toEqual(['6,4']);
  });

  it('burns what is wooden: fences around it and trees, but not what stands on snow or under ground', () => {
    const map = openMap();
    setCover(map, here(4, 4), here(5, 4), 'fence');
    paint(map, 'tree', [5, 3]);
    const { battle, units: [m] } = fight(map, [{ c: hero('staff'), at: [2, 4] }, { at: [10, 4] }], () => 0);
    lay(battle, m, 'burning_ground', here(5, 4)); // on plain grass, beside the fence
    round(battle);
    expect(ground(round(battle))).toEqual(['Fence catches']);
    expect(battle.burningLines()).toHaveLength(1);
    round(battle);
    expect(coverBetween(map, here(4, 4), here(5, 4))).toBeUndefined();
    light(battle, m, here(5, 3));
    for (let i = 0; i < 3; i++) round(battle);
    expect(terrainName(map, here(5, 3))).toBe('Charred Trunk');
    paint(map, 'undergrowth', [5, 4]);
    expect(burnsFor({ ...map, look: 'cave' }, { at: here(5, 4) })).toBeUndefined();
    const peaks = openMap();
    paint(peaks, 'tree', [1, 1]);
    expect(burnsFor({ ...peaks, look: 'peaks' }, { at: here(1, 1) })).toBeUndefined();
    expect(burnsFor(peaks, { at: here(1, 1) })).toBe(STAT_CONFIG.burning.tree);
  });

  it('is stopped by a stone wall, and put out by rain and Frozen Ground', () => {
    const walled = thicket('undergrowth', [], () => 0);
    setCover(walled.map, here(4, 4), here(5, 4), 'stoneWall');
    light(walled.battle, walled.m, here(4, 4));
    expect([...walled.battle.nextFires()]).toEqual([]);

    const wet = thicket('undergrowth', [], () => 0);
    light(wet.battle, wet.m, here(4, 4));
    expect(wet.battle.groundPreview(wet.m, SKILLS.rain, here(4, 4))).toEqual([{ change: 'quenched', what: 'Fire' }]);
    expect(ground(wet.battle.perform(wet.m, 'rain', here(4, 4)))).toEqual(['Fire quenched']);
    expect(lit(wet.battle)).toEqual([]);
    expect(ground(light(wet.battle, wet.m, here(4, 4)))).toEqual([]); // too wet to catch again
    round(wet.battle);
    expect(wet.map.tiles[4][4]).toBe('undergrowth');

    const cold = thicket('undergrowth', ['freeze']);
    light(cold.battle, cold.m, here(4, 4));
    expect(ground(cold.battle.perform(cold.m, 'freeze', here(4, 4)))).toEqual([]); // a hit doesn't put it out
    cold.e.statuses = [{ id: 'chilled', name: 'Chilled', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' }];
    again(cold.m);
    expect(ground(cold.battle.perform(cold.m, 'freeze', here(4, 4)))).toEqual(['Fire quenched']);
    expect(lit(cold.battle)).toEqual([]);
  });

  it('goes on burning after the storm that lit it is over', () => {
    const { map, battle, m } = thicket('tree', ['firestorm'], () => 0);
    paint(map, 'grass', [4, 4]);
    battle.perform(m, 'firestorm', here(4, 4));
    expect(lit(battle)).toContain('5,4'); // the tree is in the storm too
    round(battle);
    expect(ground(round(battle))).toEqual(['Tree catches']);
    round(battle);
    expect(battle.zones.some((z) => z.name === WILDFIRE.name && z.tiles.has('6,4'))).toBe(true);
    for (let i = 0; i < 12; i++) round(battle);
    expect(battle.zones).toEqual([]);
    expect([5, 6, 7, 8].map((x) => terrainName(map, here(x, 4)))).toEqual(Array(4).fill('Charred Trunk'));
  });

  it('Draft always drives it into what burns around it', () => {
    const { battle, m } = thicket('undergrowth', ['draft'], () => 0.99); // it wouldn't spread on its own
    light(battle, m, here(6, 4));
    battle.perform(m, 'draft', here(6, 4));
    expect(lit(battle)).toEqual(['5,4', '6,4', '7,4']);
    round(battle);
    expect(lit(battle)).toEqual(['5,4', '6,4', '7,4']);
  });
});

describe('ice', () => {
  const ford = (skills: string[], look: Terrain = 'river') => {
    const map = openMap();
    for (let y = 0; y < 9; y++) paint(map, look, [5, y], [6, y]);
    const f = fight(map, [{ c: hero('staff', skills), at: [2, 4] }, { at: [6, 4] }]);
    return { map, ...f, m: f.units[0], e: f.units[1] };
  };

  it('a Blizzard freezes shallow water and mud by the end of its second round, for good', () => {
    const { map, battle, m, e } = ford(['blizzard', 'freeze']);
    [e.x, e.y] = [11, 8];
    expect(battle.groundPreview(m, SKILLS.freeze, here(5, 4))).toEqual([]); // a hit doesn't
    expect(battle.groundPreview(m, SKILLS.blizzard, here(5, 4))).toEqual([{ change: 'freezes', what: 'Shallows', rounds: 2 }]);
    expect(ground(battle.perform(m, 'blizzard', here(5, 4)))).toEqual([]);
    expect(ground(round(battle))).toEqual([]);
    expect(battle.stacksOn(here(5, 4))).toEqual({ element: 'ice', n: 2, soon: true });
    expect(ground(round(battle))).toEqual(['Shallows freezes']);
    expect([3, 4, 5].map((y) => map.tiles[y][5])).toEqual(['ice', 'ice', 'ice']);
    expect(map.tiles[6][5]).toBe('river');
    expect(TERRAIN.ice.moveCost).toBe(TERRAIN.grass.moveCost);
    for (let i = 0; i < 20; i++) expect(ground(round(battle))).toEqual([]);
    expect(battle.zones).toEqual([]);
    expect(map.tiles[4][5]).toBe('ice');

    const bog = ford([], 'mud');
    lay(bog.battle, bog.m, 'frozen_ground', here(6, 4));
    round(bog.battle);
    round(bog.battle);
    expect(terrainName(bog.map, here(6, 4))).toBe('Frozen Mud');
  });

  it('melts when fire comes to lie on it, which then goes out; not from a hit', () => {
    const frozen = (skill: string) => {
      const f = ford([skill]);
      lay(f.battle, f.m, 'frozen_ground', here(6, 4));
      round(f.battle);
      round(f.battle);
      round(f.battle);
      expect(f.map.tiles[4][6]).toBe('ice');
      f.e.statuses = [];
      again(f.m);
      return f;
    };
    const hit = frozen('ignite');
    expect(ground(hit.battle.perform(hit.m, 'ignite', here(6, 4)))).toEqual([]);
    expect(hit.map.tiles[4][6]).toBe('ice');
    hit.e.statuses = [{ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' }];
    again(hit.m);
    expect(ground(hit.battle.perform(hit.m, 'ignite', here(6, 4)))).toEqual(['Ice melts']); // an Explosion's fire does
    expect(hit.map.tiles[4][6]).toBe('river');
    expect(hit.battle.zones).toEqual([]);

    const storm = frozen('firestorm');
    expect(storm.battle.groundPreview(storm.m, SKILLS.firestorm, here(6, 4))).toEqual([{ change: 'melts', what: 'Ice' }]);
    expect(ground(storm.battle.perform(storm.m, 'firestorm', here(6, 4)))).toEqual(['Ice melts']);
    expect(storm.battle.zones.map((z) => z.name)).toEqual(['Firestorm']);
  });

  it("Chilled's 3rd stack leaves Frozen Ground, as Burn's leaves Burning Ground", () => {
    const [fire, ice] = [STATUSES.explosion.zone!, STATUSES.frozen.zone!];
    expect({ ...ice, name: '', element: 'fire', applyStatus: [] }).toEqual({ ...fire, name: '', applyStatus: [] });
    expect(ice.applyStatus[0].status).toBe('chilled');
    const { map, battle, m, e } = ford(['freeze']);
    e.statuses.push({ id: 'chilled', name: 'Chilled', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' });
    battle.perform(m, 'freeze', here(6, 4));
    expect(battle.isFrozen(e)).toBe(true);
    expect(battle.zonesAt(here(6, 4))).toMatchObject([{ name: 'Frozen Ground', element: 'ice', turnsLeft: ice.turns }]);
    battle.endPhase();
    expect(battle.endPhase().filter((x) => x.type === 'zoneHit')).toHaveLength(ice.endTurnHits);
    expect(map.tiles[4][6]).toBe('river');
    round(battle);
    expect(map.tiles[4][6]).toBe('ice'); // in water it freezes the water as well
  });

  it('lets a thrown unit slide on, and holds under any blow', () => {
    const map = openMap();
    paint(map, 'ice', [5, 4], [6, 4], [7, 4]);
    const { battle, units: [u, foe] } = fight(map, [{ c: hero('staff', ['arcane_pulse']), at: [3, 4] }, { at: [4, 4] }]);
    const dir = here(1, 0);
    const dry = battle.pushEnd(foe, dir, 1, u);
    expect(dry.path).toHaveLength(4); // over the ice and one tile past it
    battle.perform(u, 'arcane_pulse', here(4, 4));
    expect(foe).toMatchObject(battle.unit(foe.uid));
    expect(foe.x).toBeGreaterThanOrEqual(8);

    const river = ford(['smash']);
    lay(river.battle, river.m, 'frozen_ground', here(6, 4));
    round(river.battle);
    round(river.battle);
    river.m.x = 7;
    again(river.m);
    expect(ground(river.battle.perform(river.m, 'smash', here(6, 4)))).toEqual([]);
    expect(river.map.tiles[4][6]).toBe('ice');
  });

  it('Lightning Strike runs through shallow water', () => {
    const { battle, m, e } = ford(['lightning_strike']);
    e.x = 6;
    const def = SKILLS.lightning_strike;
    expect(battle.zoneOf(def, here(5, 4))!.tiles.length).toBeGreaterThan(5);
    expect(battle.zoneOf(def, here(4, 4))!.tiles).toHaveLength(1);
    battle.perform(m, 'lightning_strike', here(5, 4));
    battle.endPhase();
    const hit = battle.endPhase().filter((x) => x.type === 'damage' && x.target === e.uid);
    expect(hit).toHaveLength(1);
  });
});

describe('storms and the ground they leave', () => {
  const [fire, ice] = [STATUSES.explosion.zone!, STATUSES.frozen.zone!];
  const storm = (skill: 'firestorm' | 'blizzard', map = openMap()) => {
    const f = fight(map, [{ c: hero('staff', [skill, 'ignite']), at: [2, 4] }, { at: [6, 4] }]);
    return { map, ...f, m: f.units[0], e: f.units[1] };
  };

  it('the storm does the damage, the ground only adds stacks', () => {
    expect([SKILLS.firestorm.zone!.leaves, SKILLS.blizzard.zone!.leaves]).toEqual([fire, ice]);
    expect([fire.hit, ice.hit]).toEqual([undefined, undefined]);
    const { battle, m, e } = storm('blizzard');
    battle.perform(m, 'blizzard', here(6, 4));
    const zoneDamage = (events: BattleEvent[]) => events.filter((x) => x.type === 'damage' && x.cause === 'zone').length;
    for (let i = 1; i <= SKILLS.blizzard.zone!.turns; i++) {
      e.statuses = [];
      expect(zoneDamage(round(battle)), `storm, turn ${i}`).toBe(2);
    }
    for (let i = 1; i <= ice.turns; i++) {
      e.statuses = [];
      const [hp, over] = [e.hp, round(battle)];
      expect(over.filter((x) => x.type === 'zoneHit'), `ground, turn ${i}`).toHaveLength(ice.endTurnHits);
      expect(zoneDamage(over)).toBe(0);
      expect(e.hp).toBe(hp);
      expect(e.statuses.find((s) => s.id === 'chilled')?.stacks).toBe(2);
    }
    expect(battle.zones).toEqual([]);
  });

  it("lies where the storm still was as it ran out, for the ground's own turns, and fire not on water", () => {
    const map = openMap();
    paint(map, 'river', [5, 3], [5, 4], [5, 5]);
    paint(map, 'rock', [7, 4]);
    const { battle, m, e } = storm('firestorm', map);
    [e.x, e.y] = [11, 8];
    battle.perform(m, 'firestorm', here(6, 4));
    for (let i = 1; i < SKILLS.firestorm.zone!.turns; i++) round(battle);
    expect(battle.zones.map((z) => z.name)).toEqual(['Firestorm']);
    const over = round(battle);
    expect(over).toContainEqual(expect.objectContaining({ type: 'zone', name: 'Burning Ground', after: 'Firestorm' }));
    expect(battle.zones).toHaveLength(1);
    expect(battle.zones[0]).toMatchObject({ name: 'Burning Ground', turnsLeft: fire.turns, casterUid: m.uid, team: 'player' });
    expect([...battle.zones[0].tiles].sort()).toEqual(['6,3', '6,4', '6,5', '7,3', '7,5']);
    for (let i = 0; i < fire.turns; i++) round(battle);
    expect(battle.zones).toEqual([]);
  });

  it('an Explosion inside a Firestorm leaves the storm as it is', () => {
    const { battle, m, e } = storm('firestorm');
    battle.perform(m, 'firestorm', here(6, 4));
    e.statuses = [{ id: 'burn', name: 'Burn', debuff: true, stacks: 2, amount: 0, turns: Infinity, tick: 'end' }];
    m.cooldowns = {};
    [m.ap, m.acted] = [2, false];
    expect(battle.perform(m, 'ignite', here(6, 4)).some((x) => x.type === 'status' && x.name === 'Explosion')).toBe(true);
    expect(battle.zonesAt(here(6, 4)).map((z) => z.name)).toEqual(['Firestorm']);
  });

  it('counts the stacks it would add into the danger of a path: a turn of Burn each, or the Explosion', () => {
    const { battle, m, e } = storm('firestorm');
    (battle as unknown as { paintZone: (z: unknown, tiles: Point[]) => void }).paintZone({ skillId: 'test', name: 'Burning Ground', element: 'fire', casterUid: m.uid, team: 'player', tiles: new Set(), turnsLeft: 2, def: fire }, [here(6, 4), here(6, 5)]);
    const share = e.stats.health * battle.statusDamageShare(e, true);
    const [tick, blast] = [STATUSES.burn.damagePctMaxHpPerStack!, STATUSES.explosion.instantDamagePctMaxHp!];
    expect(battle.resistChance(e, m)).toBe(0);
    expect(battle.zoneDanger(e, [here(6, 5), here(7, 5)])).toBeCloseTo(tick * share); // through it
    expect(battle.zoneDanger(e, [here(6, 5)])).toBeCloseTo(3 * tick * share); // in, and the turn's end there
    const land = () => {
      [e.x, e.y] = [6, 5];
      battle.endPhase();
      return battle.endPhase();
    };
    // It's right about that: the first turn's end adds 2 stacks, the second, with one gone, makes it 3.
    expect(land().some((x) => x.type === 'status' && x.name === 'Explosion')).toBe(false);
    expect(burn(e)).toBe(2);
    expect(battle.zoneDanger(e, [])).toBeCloseTo(blast * share);
    expect(battle.zoneDanger(e, [here(6, 4)])).toBeCloseTo(blast * share);
    battle.zones[0].turnsLeft = 2;
    expect(land().some((x) => x.type === 'status' && x.name === 'Explosion')).toBe(true);
  });
});

describe('previews', () => {
  it('say what a skill then does to the ground, on any map', () => {
    const skills = Object.values(SKILLS).filter((s) => s.target !== 'passive' && !s.charge && !s.zone?.delayed && (forceOf(s) || s.zone?.element)).map((s) => s.id);
    expect(skills.length).toBeGreaterThan(10);
    let seen = 0;
    for (const land of ['farmland', 'forest', 'river', 'moor', 'peaks', 'ruins'] as const) {
      const rng = makeRng(11);
      const map = generateMap(rng, 16, 14, 'W', land, true);
      const open = map.tiles.flatMap((row, y) => row.flatMap((_, x) => (passable(map, x, y) ? [[x, y] as [number, number]] : [])));
      const { battle, units: [u, foe] } = fight(map, [{ c: hero('staff', skills), at: open[0] }, { at: open[open.length - 1] }], makeRng(3));
      for (let i = 0; i < 160; i++) {
        const [at, there] = [open[Math.floor(rng() * open.length)], open[Math.floor(rng() * open.length)]];
        if (at === there) continue;
        [u.x, u.y] = at;
        [foe.x, foe.y] = there;
        u.engagedWith = foe.engagedWith = null;
        u.cooldowns = {};
        Object.assign(u, { ap: 2, acted: false, moved: false, mp: 500, hp: 5000, statuses: [] });
        Object.assign(foe, { hp: 5000, statuses: [] });
        const skill = SKILLS[skills[Math.floor(rng() * skills.length)]];
        const aim = battle.rangeTiles(u, skill, u).find((p) => battle.canAim(u, skill, p) && battle.groundPreview(u, skill, p).length);
        if (!aim || !battle.canUseSkill(u, skill.id)) continue;
        const said = battle.groundPreview(u, skill, aim).filter((c) => !c.rounds).map((c) => `${c.what} ${c.change}`).sort();
        const thrown = !!(skill.knockback || skill.push);
        const did = [...new Set(ground(battle.perform(u, skill.id, aim)))].sort();
        seen++;
        // (A unit thrown by it may break something more.)
        if (thrown) expect(did, `${land} ${i} ${skill.id}`).toEqual(expect.arrayContaining(said));
        else expect(did, `${land} ${i} ${skill.id}`).toEqual(said);
        if (i % 6 === 0) round(battle);
      }
      // Whatever burnt, broke and froze: everywhere a unit could stand, it still can.
      for (const [x, y] of open) expect(passable(map, x, y), `${land} ${x},${y}`).toBe(true);
    }
    expect(seen).toBeGreaterThan(200);
  });
});

describe('the AI and the ground', () => {
  it('leaves burning ground, and what is about to burn', () => {
    const map = openMap(16, 9);
    paint(map, 'undergrowth', [10, 4], [11, 4]);
    const { battle, units: [m, e] } = fight(map, [{ c: hero('staff', ['ignite']), at: [7, 4] }, { c: makeEnemy('bandit', 5, makeRng(1)), at: [10, 4] }]);
    light(battle, m, here(10, 4));
    battle.endPhase();
    const plan = planTurn(battle, e);
    expect(plan.moveTo).toBeTruthy();
    expect(['10,4', '11,4']).not.toContain(key(plan.moveTo!.x, plan.moveTo!.y));
  });
});

describe('the data', () => {
  it('describes the tags and reads the numbers', () => {
    for (const t of ['lightning', 'smashing', 'shattering']) expect(TAGS[t].description).toBeTruthy();
    expect(() => parseStatConfig({ ...statsJson, burning: { ...statsJson.burning, tree: 0 } })).toThrow(/burning\.tree/);
    expect(() => parseStatConfig({ ...statsJson, burning: { ...statsJson.burning, spread: 1.5 } })).toThrow(/burning\.spread/);
    expect(() => parseStatConfig({ ...statsJson, tileStacks: { needed: 1.5 } })).toThrow(/tileStacks\.needed/);
  });
});
