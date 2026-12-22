// Encounters on the regional map: rolls by the hour on roads and paths, the group (a road's own common enemies, or
// those of the quest site a path leads to), the threat check (wants a fight or not), slipping away, fighting, passing by or the getaway roll (and the ambush when it
// fails), and saving a group met.
import { afterEach, describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { ENEMY_GROUPS, LAIR_GROUPS, LOCATION_GROUPS, ROAD_GROUPS } from '../src/data/enemies';
import { CITY_NODE, REGION_EDGES, edgeBetween, edgeHours, pointAlong, regionNode } from '../src/data/region';
import type { GameState } from '../src/data/types';
import { Battle, ambushSpots, ambushTiles, deploymentTiles, makeEnemy, makeUnit } from '../src/game/battle';
import { carriedLoot } from '../src/game/cargo';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveEncounter } from '../src/game/city';
import { slaveContract } from '../src/game/contracts';
import { REGIONS, checkEncounters, encounterText, getawayChance, passEncounter, pathSite, regionThreat, roadThreat, rollGroup, rollRoadGroup, tryGetaway, wantsFight } from '../src/game/encounters';
import { questSkulls, questUnits } from '../src/game/power';
import { generateMap, key, passable, type Point } from '../src/game/grid';
import { parseSave, serializeSave } from '../src/game/save';
import { setOut, travelToward, whereText } from '../src/game/travel';

const E = GUILD.travel.encounters;
const saved = { ...E };
afterEach(() => Object.assign(E, saved));

/** A campaign on the road between `a` and `b` (a quest accepted, the party set out), `along` hours from `a`. */
function onRoad(a = CITY_NODE, b = 'millbrookTurn', along = 1, seed = 1): GameState {
  const s = newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(seed));
  acceptQuest(s, s.guild.board.find((q) => canTakeQuest(s, q))!.id);
  setOut(s);
  s.travel!.at = a;
  s.travel!.to = b;
  s.travel!.along = along;
  return s;
}

/** Dice that roll `xs` in turn (then 0.99). */
const dice = (...xs: number[]) => () => (xs.length ? xs.shift()! : 0.99);

describe('encounters on the regional map', () => {
  it('roll once an hour of travel: 1% on roads, 2.5% on paths, none at sea; part hours carry over', () => {
    expect([E.roadChancePerHour, E.pathChancePerHour, E.evadeChance, E.engageBelow]).toEqual([0.01, 0.025, 0.5, 0.5]);
    const s = onRoad();
    // Half an hour: no roll yet. Another half: one roll, which misses (0.5 > 1%).
    expect(checkEncounters(s, dice(0.5), 0.5, 0)).toBeNull();
    expect(s.travel!.encounterHours).toEqual({ road: 0.5, path: 0 });
    expect(checkEncounters(s, dice(0.5), 0.5, 0)).toBeNull();
    expect(s.travel!.encounterHours!.road).toBeCloseTo(0, 9);
    // 2% misses on a road but hits on a path.
    expect(checkEncounters(s, dice(0.02), 1, 0)).toBeNull();
    const met = checkEncounters(s, dice(0.02, 0.1, 0.1, 0.9), 0, 1);
    expect(met).not.toBeNull();
    expect(met!.path).toBe(true);
    expect(s.travel!.encounter).toEqual(met);
    // travelToward counts road and path hours apart, and nothing at sea.
    const t = onRoad();
    const r = travelToward(t, 'millbrook', 0.5);
    expect(r.road).toBeCloseTo(0.5, 6);
    expect(r.path).toBe(0);
  });

  it('on a path, the group is one of those found at the quest site it leads to', () => {
    E.pathChancePerHour = 1;
    E.evadeChance = 0;
    // Going there, coming back, and just back on the road at the turn-off.
    const there = onRoad('fallowCrossTurn', 'fallowCross', 0.5);
    const back = onRoad('fallowCross', 'fallowCrossTurn', 0.5);
    const off = onRoad('fallowCrossTurn', 'bastion', 0);
    expect([there, back, off].map((s) => pathSite(s.travel!))).toEqual(['fallowCross', 'fallowCross', 'fallowCross']);
    for (let i = 0; i < 30; i++) {
      delete there.travel!.encounter;
      const met = checkEncounters(there, makeRng(i), 0, 1)!;
      expect(met).toMatchObject({ site: 'fallowCross', path: true });
      expect(Object.keys(LOCATION_GROUPS.fallowCross)).toContain(met.group);
      expect(Object.keys(met.mix).every((t) => ENEMY_GROUPS[met.group].members.some((m) => m.type === t))).toBe(true);
    }
    expect(encounterText(there, there.travel!.encounter!)).toMatch(/^On the path to Fallow Cross, the party runs into /);
    expect(whereText(back.travel!)).toBe('on the path back from Fallow Cross');
  });

  it("on a road, it is one of the roads' own: common enemies, few of them", () => {
    E.roadChancePerHour = 1;
    E.evadeChance = 0;
    const s = onRoad('marchFork', 'fallowCrossTurn', 0.1);
    for (let i = 0; i < 60; i++) {
      delete s.travel!.encounter;
      const met = checkEncounters(s, makeRng(i), 1, 0)!;
      expect(met.path).toBeUndefined();
      expect(met.site).toBe('fallowCross'); // the nearest place, to say where it was
      expect(Object.keys(ROAD_GROUPS)).toContain(met.group);
    }
    expect(encounterText(s, s.travel!.encounter!)).toMatch(/^On the South Road near the March fork, the party runs into /);
    // Every road group is small, and none is posted as a quest.
    for (const gid of Object.keys(ROAD_GROUPS)) {
      expect(ENEMY_GROUPS[gid].members.reduce((n, m) => n + m.max, 0), gid).toBeLessThanOrEqual(7);
      expect(Object.values(LOCATION_GROUPS).some((w) => w[gid]), gid).toBe(false);
    }
  });

  it('a road is about a skull safer than the regions around it, all along it', () => {
    expect([E.roadNeighbours, E.roadBelow, E.roadSpread]).toEqual([3, 1, 1]);
    // The regions are the quest sites by land; a region's threat is the average of what its path rolls.
    expect(REGIONS).toHaveLength(24);
    for (const id of ['slums', 'sewers', 'holm', 'blackHolms']) expect(REGIONS.some((n) => n.id === id)).toBe(false);
    const rng = makeRng(3);
    const met = [...Array(4000)].map(() => questSkulls(rollGroup('greymoorKeep', rng)));
    expect(met.reduce((a, b) => a + b, 0) / met.length).toBeCloseTo(regionThreat('greymoorKeep'), 0);
    let foes = 0, rolls = 0;
    for (const e of REGION_EDGES.filter((x) => x.road)) {
      for (const f of [0.1, 0.5, 0.9]) {
        const p = pointAlong(e, e.a, f);
        const around = [...REGIONS].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 3);
        const country = around.reduce((t, n) => t + regionThreat(n.id), 0) / 3;
        expect(roadThreat(p)).toBeCloseTo(country - 1, 9);
        const groups = [...Array(200)].map(() => rollRoadGroup(p, rng));
        const skulls = groups.map((g) => questSkulls(g));
        const at = `${e.road} at ${Math.round(p.x)}, ${Math.round(p.y)}`;
        expect(Math.abs(skulls.reduce((a, b) => a + b, 0) / skulls.length - (country - 1)), at).toBeLessThan(0.25);
        // At its worst, no more than about as dangerous as the country around.
        expect(Math.max(...skulls), at).toBeLessThan(country + 0.6);
        foes += groups.reduce((t, g) => t + questUnits(g), 0);
        rolls += groups.length;
      }
    }
    expect(foes / rolls).toBeLessThan(5.5);
  });

  it('the strongest enemies stay in their lairs: never met on the road, even by the Dragon\'s Tooth', () => {
    expect(Object.keys(LOCATION_GROUPS.dragonsTooth).filter((g) => LAIR_GROUPS.has(g)).length).toBeGreaterThan(3);
    const rng = makeRng(4);
    const met = new Set(Object.keys(LOCATION_GROUPS).flatMap((site) => Array.from({ length: 60 }, () => rollGroup(site, rng).group)));
    expect([...met, ...Object.keys(ROAD_GROUPS)].filter((g) => LAIR_GROUPS.has(g))).toEqual([]);
  });

  it('a group the party would likely beat doesn\'t want a fight, and slips away half the time; a strong one always comes on', () => {
    const s = onRoad();
    expect(wantsFight(s, { giant_rat: 1 })).toBe(false);
    expect(wantsFight(s, { hill_giant: 4 })).toBe(true);
    // A party far too strong for anything near the city (five level-40 adventurers): every group would rather avoid it.
    for (let i = 0; i < 4; i++) {
      const c = createCharacter(`Hero ${i}`, '#3d7be0', i % 2 ? 'staff' : 'greatsword');
      s.party.push(c);
      s.travel!.members.push(c.id);
    }
    for (const c of s.party) {
      c.level = 40;
      c.health = 100;
      c.morale = 100;
    }
    E.roadChancePerHour = 1;
    let met = 0;
    for (let i = 0; i < 400; i++) {
      delete s.travel!.encounter;
      const e = checkEncounters(s, makeRng(1000 + i), 1, 0);
      if (e) {
        met++;
        expect(e.hostile).toBe(false);
      }
    }
    expect(met / 400).toBeGreaterThan(0.4);
    expect(met / 400).toBeLessThan(0.6);
    // A lone level-1 recruit deep in the hills meets groups that want a fight: they never slip away.
    const weak = onRoad('hillEnd', 'redstoneQuarry', edgeHours(edgeBetween('hillEnd', 'redstoneQuarry')!) - 0.1);
    E.pathChancePerHour = 1;
    let hostile = 0;
    for (let i = 0; i < 200; i++) {
      delete weak.travel!.encounter;
      const e = checkEncounters(weak, makeRng(i), 0, 1);
      if (e?.hostile) hostile++;
    }
    expect(hostile).toBeGreaterThan(150);
  });

  it('a wary group is passed by freely; one that wants a fight takes a getaway roll, and failing it means an ambush', () => {
    const s = onRoad();
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: false };
    expect(passEncounter(s)[0]).toMatch(/Wolf Pack/);
    expect(s.travel!.encounter).toBeUndefined();
    // A flat coin flip, whoever is met.
    expect(getawayChance()).toBe(E.getawayChance);
    expect(E.getawayChance).toBe(0.5);
    const wolves = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: true };
    // A hostile group can't be passed by for free.
    s.travel!.encounter = { ...wolves };
    expect(passEncounter(s)).toEqual([]);
    expect(s.travel!.encounter).toBeDefined();
    // Caught (the roll fails): an ambush, and trying again changes nothing.
    const caught = tryGetaway(s, () => 0.5);
    expect(caught.escaped).toBe(false);
    expect(caught.lines[0]).toMatch(/ambush/);
    expect(s.travel!.encounter!.caught).toBe(true);
    expect(tryGetaway(s, () => 0).escaped).toBe(false);
    // Got away (the roll succeeds): travel on.
    s.travel!.encounter = { ...wolves };
    const r = tryGetaway(s, () => 0.49);
    expect(r.escaped).toBe(true);
    expect(r.lines[0]).toMatch(/slips away/);
    expect(s.travel!.encounter).toBeUndefined();
  });

  it('an ambush puts the foes right next to the party, every member beset, and spills further out only when full', () => {
    const next = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    for (let seed = 1; seed <= 20; seed++) {
      const map = generateMap(makeRng(seed));
      const party = deploymentTiles(map, 'player', 4);
      const foes = ambushTiles(map, party, 6, makeRng(seed + 100));
      expect(foes).toHaveLength(6);
      const keys = new Set(foes.map((p) => key(p.x, p.y)));
      expect(keys.size).toBe(6);
      for (const p of foes) {
        expect(passable(map, p.x, p.y)).toBe(true);
        expect(party.some((m) => m.x === p.x && m.y === p.y)).toBe(false);
        expect(Math.min(...party.map((m) => next(m, p)))).toBe(1);
      }
      // Shared out: each member has a foe beside it.
      for (const m of party) expect(foes.some((p) => next(m, p) === 1)).toBe(true);
      // A big group fills every free tile next to the party before any foe stands further out.
      const many = ambushTiles(map, party, 40, makeRng(seed));
      const ring1 = new Set<string>();
      for (const m of party) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const p = { x: m.x + dx, y: m.y + dy };
            if (passable(map, p.x, p.y) && !party.some((q) => q.x === p.x && q.y === p.y)) ring1.add(key(p.x, p.y));
          }
        }
      }
      const placed = new Set(many.map((p) => key(p.x, p.y)));
      expect(placed.size).toBe(many.length);
      for (const k of ring1) expect(placed.has(k)).toBe(true);
    }
  });

  it('only the fastest share of an ambushing group starts next to the party; the rest come on from their edge', () => {
    const next = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    const besides = (p: Point, party: Point[]) => Math.min(...party.map((m) => next(m, p))) === 1;
    expect(E.ambushShare).toBe(0.5);
    for (let seed = 1; seed <= 10; seed++) {
      const map = generateMap(makeRng(seed));
      const party = deploymentTiles(map, 'player', 3);
      // Zombies first in the list: the wolves are faster, so they're the ones that caught the party.
      const foes = [...Array(3)].map(() => makeEnemy('zombie', 1, makeRng(seed))).concat([...Array(3)].map(() => makeEnemy('grey_wolf', 1, makeRng(seed))));
      const spots = ambushSpots(map, party, foes, E.ambushShare, makeRng(seed + 50));
      expect(spots.every((p) => p)).toBe(true);
      expect(new Set(spots.map((p) => key(p!.x, p!.y))).size).toBe(6);
      spots.forEach((p, i) => expect(besides(p!, party), `${foes[i].enemyType} ${i}`).toBe(foes[i].enemyType === 'grey_wolf'));
      // However small the share, at least one foe is on top of the party; all of them at a share of 1.
      expect(ambushSpots(map, party, foes, 0, makeRng(seed)).filter((p) => besides(p!, party))).toHaveLength(1);
      expect(ambushSpots(map, party, foes, 1, makeRng(seed)).every((p) => besides(p!, party))).toBe(true);
    }
  });

  it('an ambushed battle opens on the enemy turn, and a round runs from it to the end of the party turn', () => {
    const map = generateMap(makeRng(4));
    const party = deploymentTiles(map, 'player', 2);
    const spots = ambushTiles(map, party, 2, makeRng(5));
    const units = () => [
      ...party.map((p, i) => makeUnit(createCharacter(`H${i}`, '#3d7be0', 'sword_shield'), 'player', p)),
      ...spots.map((p) => makeUnit(makeEnemy('grey_wolf', 1, makeRng(6)), 'enemy', p)),
    ];
    const ambush = new Battle(map, units(), makeRng(7), undefined, { enemyFirst: true });
    expect(ambush.phase).toBe('enemy');
    expect(ambush.readyUnits().every((u) => u.team === 'enemy')).toBe(true);
    ambush.endPhase();
    expect([ambush.phase, ambush.round]).toEqual(['player', 1]);
    ambush.endPhase();
    expect([ambush.phase, ambush.round]).toEqual(['enemy', 2]);
    // Otherwise the party goes first, as ever.
    const plain = new Battle(map, units(), makeRng(7));
    expect(plain.phase).toBe('player');
    plain.endPhase();
    expect([plain.phase, plain.round]).toEqual(['enemy', 1]);
    plain.endPhase();
    expect([plain.phase, plain.round]).toEqual(['player', 2]);
  });

  it('fighting resolves an encounter on the spot and the quest carries on', () => {
    const s = onRoad();
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: true };
    const quest = s.quest;
    const hour = s.hour ?? 6;
    const xp = s.party[0].xp;
    const wolves = [1, 2, 3].map((i) => makeEnemy('grey_wolf', 2, makeRng(i)));
    // A slave on the journey fights too: 1 Obedience. One left in the city doesn't.
    const [slave, home] = s.guild.pool.slice(0, 2).map((a) => ({ ...a.character, contract: slaveContract('market', 100, 60) }));
    s.party.push(slave, home);
    s.travel!.members.push(slave.id);
    const lines = resolveEncounter(s, 'victory', makeRng(1), [{ id: s.mainId, lowestHp: 0.8, fell: false }], [], { killed: wolves, total: 3 }, 6);
    expect(lines.join(' ')).toMatch(/Wolf Pelt/);
    expect([slave.contract.obedience, home.contract.obedience]).toEqual([59, 60]);
    // Carried home as cargo: it reaches the stash once the party is back in the city.
    expect(carriedLoot(s).map((i) => i.kind).sort()).toEqual(Array(6).fill('material'));
    expect(s.inventory).toHaveLength(0);
    expect(s.party[0].xp + s.party[0].level * 1000).toBeGreaterThan(xp + 1000 - 1);
    expect(s.hour).toBe(hour + 2);
    expect(s.travel!.encounter).toBeUndefined();
    expect(s.travel!.fought).toBeUndefined();
    expect(s.quest).toBe(quest);
    expect(s.gold).toBeGreaterThanOrEqual(0);
    // Breaking away: no loot.
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: false };
    const before = carriedLoot(s).length;
    resolveEncounter(s, 'left', makeRng(2), [], [], { killed: wolves.slice(0, 1), total: 3 }, 3);
    expect(carriedLoot(s).length).toBe(before);
  });

  it('a group met survives a save and load (and is dropped if its group is no longer known)', () => {
    const s = onRoad();
    s.travel!.encounter = { site: 'millbrook', group: 'bandit_gang', mix: { bandit: 4 }, hostile: true, caught: true };
    s.travel!.encounterHours = { road: 0.4, path: 0.2 };
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.travel!.encounter).toEqual(s.travel!.encounter);
    expect(r.state.travel!.encounterHours).toEqual({ road: 0.4, path: 0.2 });
    const old = JSON.parse(serializeSave(s));
    old.travel.encounter.group = 'no_such_group';
    const r2 = parseSave(JSON.stringify(old));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.travel!.encounter).toBeUndefined();
    expect(regionNode('millbrook').name).toBeTruthy();
  });
});
