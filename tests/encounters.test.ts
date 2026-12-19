// Encounters on the regional map: rolls by the hour on roads and paths, the group from the nearest quest site, the
// threat check (wants a fight or not), slipping away, fighting or passing by, and saving a group met.
import { afterEach, describe, expect, it } from 'vitest';
import { GUILD } from '../src/data/guild';
import { ENEMY_GROUPS, LOCATION_GROUPS } from '../src/data/enemies';
import { CITY_NODE, edgeBetween, edgeHours, regionNode } from '../src/data/region';
import type { GameState } from '../src/data/types';
import { makeEnemy } from '../src/game/battle';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, canTakeQuest, newCampaign, resolveEncounter } from '../src/game/city';
import { checkEncounters, encounterSite, passEncounter, wantsFight } from '../src/game/encounters';
import { parseSave, serializeSave } from '../src/game/save';
import { setOut, travelToward } from '../src/game/travel';

const E = GUILD.travel.encounters;
const saved = { ...E };
afterEach(() => Object.assign(E, saved));

/** A campaign on the road between `a` and `b` (a quest accepted, the party set out), `along` hours from `a`. */
function onRoad(a = CITY_NODE, b = 'millbrook', along = 1, seed = 1): GameState {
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

  it("the group comes from the nearest quest site's groups, never the city's slums or sewers", () => {
    const s = onRoad(CITY_NODE, 'millbrook', 0.1);
    expect(encounterSite(s.travel!)).toBe('millbrook');
    s.travel!.at = 'millbrook';
    delete s.travel!.to;
    expect(encounterSite(s.travel!)).toBe('millbrook');
    s.travel!.at = CITY_NODE;
    expect(['slums', 'sewers']).not.toContain(encounterSite(s.travel!));
    E.roadChancePerHour = 1;
    E.evadeChance = 0;
    const r = onRoad(CITY_NODE, 'millbrook', 1.9);
    for (let i = 0; i < 30; i++) {
      delete r.travel!.encounter;
      const met = checkEncounters(r, makeRng(i), 1, 0)!;
      expect(Object.keys(LOCATION_GROUPS[met.site])).toContain(met.group);
      expect(Object.keys(met.mix).every((t) => ENEMY_GROUPS[met.group].members.some((m) => m.type === t))).toBe(true);
    }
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
    const weak = onRoad('gallowsGap', 'redstoneQuarry', edgeHours(edgeBetween('gallowsGap', 'redstoneQuarry')!) - 0.1);
    let hostile = 0;
    for (let i = 0; i < 200; i++) {
      delete weak.travel!.encounter;
      const e = checkEncounters(weak, makeRng(i), 0, 1) ?? checkEncounters(weak, makeRng(i + 5000), 1, 0);
      if (e?.hostile) hostile++;
    }
    expect(hostile).toBeGreaterThan(150);
  });

  it('passing by clears the encounter; fighting resolves it on the spot and the quest carries on', () => {
    const s = onRoad();
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: true };
    expect(passEncounter(s)[0]).toMatch(/Wolf Pack/);
    expect(s.travel!.encounter).toBeUndefined();
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: true };
    const quest = s.quest;
    const hour = s.hour ?? 6;
    const xp = s.party[0].xp;
    const wolves = [1, 2, 3].map((i) => makeEnemy('grey_wolf', 2, makeRng(i)));
    const lines = resolveEncounter(s, 'victory', makeRng(1), [{ id: s.mainId, lowestHp: 0.8, fell: false }], [], { killed: wolves, total: 3 }, 6);
    expect(lines.join(' ')).toMatch(/Wolf Pelt/);
    expect(s.inventory.filter((i) => i.kind === 'material')).toHaveLength(3);
    expect(s.party[0].xp + s.party[0].level * 1000).toBeGreaterThan(xp + 1000 - 1);
    expect(s.hour).toBe(hour + 2);
    expect(s.travel!.encounter).toBeUndefined();
    expect(s.travel!.fought).toBeUndefined();
    expect(s.quest).toBe(quest);
    expect(s.gold).toBeGreaterThanOrEqual(0);
    // Breaking away: no loot.
    s.travel!.encounter = { site: 'millbrook', group: 'wolf_pack', mix: { grey_wolf: 3 }, hostile: false };
    const before = s.inventory.length;
    resolveEncounter(s, 'left', makeRng(2), [], [], { killed: wolves.slice(0, 1), total: 3 }, 3);
    expect(s.inventory.length).toBe(before);
  });

  it('a group met survives a save and load (and is dropped if its group is no longer known)', () => {
    const s = onRoad();
    s.travel!.encounter = { site: 'millbrook', group: 'bandit_gang', mix: { bandit: 4 }, hostile: true };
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
