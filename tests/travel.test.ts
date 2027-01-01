import { describe, expect, it } from 'vitest';
import { CITY_NODE, DAWN, DUSK, LAND_PX_PER_HOUR, PATH_PX_PER_HOUR, QUEST_SITES, REGION_EDGES, REGION_NODES, edgeBetween, edgeHours, hoursFromCity, regionNode, siteFromTitle, tripDays } from '../src/data/region';
import { QUEST_TYPES, type GameState } from '../src/data/types';
import { PLACES, groupMixes, makeQuest, mixOf } from '../src/game/board';
import { questSkulls } from '../src/game/power';
import { ENEMY_GROUPS, LOCATION_GROUPS } from '../src/data/enemies';
import { GUILD } from '../src/data/guild';
import { createCharacter, makeRng } from '../src/game/character';
import { acceptQuest, benchMember, buyDrinks, canTakeQuest, departBlock, drinkers, newCampaign, questFought, resolveQuest, setLineupSlot, toggleLineup } from '../src/game/city';
import { randomAdventurer } from '../src/game/people';
import { makeLoot } from '../src/game/inventory';
import { parseSave, serializeSave } from '../src/game/save';
import { arrival, attackBlock, destination, hourOf, makeCamp, questAhead, questSite, returnHome, routeTo, setOut, suppliesAhead, travelBlock, travelPoint, travelToward, travellers, waitFor, whereText } from '../src/game/travel';
import { pathSite } from '../src/game/encounters';

const start = (seed = 1): GameState => newCampaign(createCharacter('Main', '#3d7be0', 'sword_shield'), 'Testers', makeRng(seed));
const withQuest = (place: string): GameState => {
  const s = start();
  acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
  s.quest!.place = place;
  return s;
};

describe('the regional map', () => {
  it('every road joins two known places, and every place can be reached from the city', () => {
    const ids = new Set(REGION_NODES.map((n) => n.id));
    for (const e of REGION_EDGES) {
      expect(ids.has(e.a) && ids.has(e.b)).toBe(true);
      expect(edgeHours(e)).toBeGreaterThan(0);
    }
    for (const n of REGION_NODES) expect(hoursFromCity(n.id)).toBeLessThan(Infinity);
  });

  it('no quest site is on a road: each one on land is at the end of a path from the nearest road (shortcuts aside)', () => {
    const roads = REGION_EDGES.filter((e) => e.road);
    for (const n of QUEST_SITES) {
      expect(roads.some((e) => e.a === n.id || e.b === n.id), n.id).toBe(false);
      const ways = REGION_EDGES.filter((e) => !e.shortcut && (e.a === n.id || e.b === n.id));
      expect(ways, n.id).toHaveLength(1);
      if (n.inCity) expect(ways[0].streets).toBe(1);
      else if (n.habitat === 'island') expect(ways[0].sea).toBeGreaterThan(0);
      else {
        // The path runs from the road to the site: at least an hour of rough going.
        expect(ways[0], n.id).toMatchObject({ path: true, b: n.id });
        expect(roads.some((e) => e.a === ways[0].a || e.b === ways[0].a), n.id).toBe(true);
        expect(edgeHours(ways[0]), n.id).toBeGreaterThan(1);
      }
    }
    // Every road has its name, and nothing else does.
    for (const e of REGION_EDGES) expect(!!e.road).toBe(!e.path && e.sea === undefined && e.streets === undefined);
  });

  it('quest sites are 1 to 7 days there and back, Crossroad 3, and the quest board uses them', () => {
    expect(tripDays('crossroad')).toBe(3);
    expect(hoursFromCity('crossroad') / (DUSK - DAWN)).toBeCloseTo(1.4, 1); // about a day and a half each way
    const counts = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => QUEST_SITES.filter((n) => tripDays(n.id) === d).length);
    expect(counts).toEqual([1, 6, 2, 7, 2, 5, 3, 0]);
    expect(PLACES.map((p) => p.id).sort()).toEqual(QUEST_SITES.map((n) => n.id).sort());
    const s = start();
    for (const q of s.guild.board) {
      expect(q.place).toBeDefined();
      expect(tripDays(q.place!)).toBe(q.days);
      expect(q.title).toContain(regionNode(q.place!).name);
    }
  });

  it('every enemy group can turn up on the quest board: some rank fits both its strength and the trip to a place it lives', () => {
    const never = Object.keys(ENEMY_GROUPS).filter((g) => {
      const at = PLACES.filter((p) => g in (LOCATION_GROUPS[p.id] ?? {}));
      // Rated as the board would post it: as any of the quest types.
      const skulls = groupMixes(g).flatMap((c) => QUEST_TYPES.map((type) => questSkulls({ mix: mixOf(g, c), type })));
      return at.length > 0 && !Object.values(GUILD.quests).some((q) => at.some((p) => p.days >= q.days[0] && p.days <= q.days[1])
        && skulls.some((s) => s >= q.skulls[0] - 0.25 && s <= q.skulls[1] + 0.25));
    });
    expect(never).toEqual([]);
  });

  it('shortcuts join neighbouring places: slower going than a road, but far quicker than the long way round', () => {
    const hours = (a: string, b: string) => routeTo({ at: a, members: [] }, b)!.hours;
    // Down the Cliff Road, not back through the city and Crossroad (that would be some 50 hours).
    const cove = routeTo({ at: 'cuttersCove', members: [] }, 'merrow')!;
    expect(cove.hours).toBeLessThan(16);
    expect(cove.nodes).not.toContain(CITY_NODE);
    expect(hours('oldWatch', 'redstoneQuarry')).toBeLessThan(12);
    expect(hours('willowFord', 'northToll')).toBeLessThan(8);
    expect(hours('fallowCross', 'boneFields')).toBeLessThan(11);
    expect(hours('ashfordMine', 'ravenHollow')).toBeLessThan(8);
    // Off the roads is half as fast: the same distance takes twice as long.
    expect(PATH_PX_PER_HOUR).toBe(LAND_PX_PER_HOUR / 2);
    const tracks = REGION_EDGES.filter((e) => e.shortcut);
    expect(tracks.length).toBeGreaterThan(8);
    for (const e of tracks) expect(e, `${e.a} to ${e.b}`).toMatchObject({ path: true });
    // The way from the city to the towns, and to all but a few sites, keeps to the roads until the last path.
    const cut = REGION_NODES.filter((n) => {
      let at = CITY_NODE;
      return n.id !== CITY_NODE && n.kind !== 'junction' && routeTo({ at, members: [] }, n.id)!.nodes.some((id) => {
        const e = edgeBetween(at, id)!;
        at = id;
        return e.shortcut;
      });
    }).map((n) => n.id).sort();
    expect(cut).toEqual(['boneFields', 'redstoneQuarry', 'towerSeven']);
  });

  it('on a shortcut the party is on a track to where it leads, in the country of the nearer site', () => {
    const e = edgeBetween('ashfordMine', 'ravenHollow')!;
    const t = { at: 'ashfordMine', to: 'ravenHollow', along: 0.2, members: [] };
    expect(whereText(t)).toBe('on the track to Raven Hollow');
    expect(pathSite(t)).toBe('ashfordMine');
    expect(pathSite({ ...t, along: edgeHours(e) - 0.2 })).toBe('ravenHollow');
    // One that joins two roads goes by the site nearest the party.
    expect(QUEST_SITES.some((n) => n.id === pathSite({ at: 'westEnd', to: 'forestEnd', along: 1, members: [] }))).toBe(true);
  });

  it('a save on a road that has changed since still loads: the party is where that road began', () => {
    const s = withQuest('merrow');
    setOut(s);
    s.travel = { at: 'seaCliffs', to: 'merrow', along: 2, members: s.travel!.members }; // the old way to Merrow
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error('rejected');
    expect(r.state.travel).toMatchObject({ at: 'seaCliffs' });
    expect(r.state.travel!.to).toBeUndefined();
    expect(routeTo(r.state.travel!, 'merrow')!.hours).toBeLessThan(7);
  });

  it('the slums and the sewers are 0-day quests in the city, for D rank, with their own groups', () => {
    expect(tripDays('slums')).toBe(0);
    expect(tripDays('sewers')).toBe(0);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const q = makeQuest('D', 1, makeRng(i));
      if (q.days !== 0) continue;
      seen.add(q.place!);
      expect(q.type).not.toBe('collect');
      expect(q.type).not.toBe('defense');
      expect(Object.keys(LOCATION_GROUPS[q.place!])).toContain(q.group);
      expect(q.title).toContain(regionNode(q.place!).name);
    }
    expect([...seen].sort()).toEqual(['sewers', 'slums']);
    // Other ranks never post them.
    for (const rank of ['C', 'B', 'A', 'S'] as const) for (let i = 0; i < 100; i++) expect(makeQuest(rank, 1, makeRng(i)).days).toBeGreaterThan(0);
    // A quick trip: an hour through the streets each way and the battle, back the same day.
    const s = withQuest('sewers');
    setOut(s);
    expect(travelToward(s, 'sewers').hours).toBe(1);
    expect(attackBlock(s)).toBeNull();
  });

  it('a quest title names its site', () => {
    expect(siteFromTitle('Wolves at Thornfield')).toBe('thornfield');
    expect(siteFromTitle("Bandits at Saint Avel's Chapel")).toBe('saintAvel');
    expect(siteFromTitle('Promotion: Gather Herbs at Hollow Creek')).toBe('hollowCreek');
    expect(siteFromTitle('Goblin Raid at the Old Sewers')).toBeNull(); // a name from before the regional map
    expect(siteFromTitle('Nowhere')).toBeNull();
  });
});

describe('travel', () => {
  it('setting out puts the party at the city gate; travel stops at dusk, partway along the road', () => {
    const s = withQuest('fallowCross');
    expect(setOut(s).ok).toBe(true);
    expect(departBlock(s)).toMatch(/already out/);
    expect(s.travel!.at).toBe(CITY_NODE);
    const r = travelToward(s, 'fallowCross');
    expect(r.arrived).toBe(false);
    expect(hourOf(s)).toBe(DUSK);
    expect(r.hours).toBeCloseTo(DUSK - DAWN);
    // On the road, between two places.
    expect(s.travel!.to).toBeDefined();
    const left = routeTo(s.travel!, 'fallowCross')!.hours;
    expect(left).toBeCloseTo(hoursFromCity('fallowCross') - (DUSK - DAWN));
    expect(travelToward(s, 'fallowCross').arrived).toBe(false);
    expect(travelBlock(s)).toMatch(/Night has fallen/);
    // Camp: the next day starts at dawn, and the party carries on.
    const day = s.day;
    makeCamp(s, makeRng(1));
    expect(s.day).toBe(day + 1);
    expect(hourOf(s)).toBe(DAWN);
    expect(travelToward(s, 'fallowCross').arrived).toBe(true);
    expect(hourOf(s)).toBeCloseTo(DAWN + left);
    expect(attackBlock(s)).toBeNull();
  });

  it('sets out without a quest, goes anywhere, and comes back; a quest accepted meanwhile waits for the next journey', () => {
    const s = start();
    expect(departBlock(s)).toBeNull();
    const r = setOut(s);
    if (!r.ok) throw new Error(r.reason);
    expect(r.lines[0]).toMatch(/without a quest/);
    expect(s.travel).toMatchObject({ at: CITY_NODE, members: [s.mainId], roaming: true });
    expect(destination(s).id).toBe(CITY_NODE);
    expect(travelToward(s, 'holm').arrived).toBe(true);
    expect(suppliesAhead(s).nights).toBe(0); // home by dusk
    // A quest accepted now, even one right here, isn't this journey's.
    acceptQuest(s, s.guild.board.find((x) => canTakeQuest(s, x))!.id);
    s.quest!.place = 'holm';
    expect(questAhead(s)).toBeNull();
    expect(attackBlock(s)).toMatch(/without a quest/);
    const saved = parseSave(serializeSave(s));
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.state.travel).toMatchObject({ at: 'holm', roaming: true });
    // Back: no quest was done, so no drinks, and the party can set out on it at once.
    expect(travelToward(s, CITY_NODE).arrived).toBe(true);
    expect(s.travel).toBeUndefined();
    expect(drinkers(s)).toEqual([]);
    expect(s.quest).not.toBeNull();
    expect(setOut(s).ok).toBe(true);
    expect(s.travel!.roaming).toBeUndefined();
    expect(questAhead(s)).toBe(s.quest);
    // Changed their mind at the gate: straight back in.
    returnHome(s);
    expect(s.travel).toBeUndefined();
    s.lineup = [];
    expect(departBlock(s)).toMatch(/No adventurers in the lineup/);
  });

  it('travels a little at a time, stopping at dusk or on arrival', () => {
    const s = withQuest('fallowCross');
    setOut(s);
    const total = hoursFromCity('fallowCross');
    // Small steps, as the map plays them: no messages until dusk.
    let steps = 0;
    let r = travelToward(s, 'fallowCross', 0.25);
    while (!r.lines.length && steps++ < 1000) r = travelToward(s, 'fallowCross', 0.25);
    expect(hourOf(s)).toBe(DUSK);
    expect(r.lines[0]).toMatch(/Dusk falls/);
    expect(routeTo(s.travel!, 'fallowCross')!.hours).toBeCloseTo(total - (DUSK - DAWN));
    makeCamp(s, makeRng(1));
    r = travelToward(s, 'fallowCross', 0.25);
    while (!r.arrived && steps++ < 2000) r = travelToward(s, 'fallowCross', 0.25);
    expect(r.arrived).toBe(true);
    expect(hourOf(s)).toBeCloseTo(DAWN + total - (DUSK - DAWN));
  });

  it('waiting passes the time where the party is, until dusk', () => {
    const s = withQuest('gallowsGap');
    setOut(s);
    const at = { ...s.travel! };
    expect(waitFor(s, 2)).toEqual([]);
    expect(hourOf(s)).toBe(DAWN + 2);
    expect(s.travel).toEqual(at);
    expect(waitFor(s, 100)[0]).toMatch(/Dusk falls/);
    expect(hourOf(s)).toBe(DUSK);
    expect(waitFor(s, 1)[0]).toMatch(/Night has fallen/);
  });

  it('the party can turn back partway along a road', () => {
    const s = withQuest('thornfield');
    setOut(s);
    s.hour = DUSK - 3;
    travelToward(s, 'thornfield');
    const mid = travelPoint(s.travel!);
    makeCamp(s, makeRng(1));
    // Back home the way it came: 3 hours.
    expect(routeTo(s.travel!, CITY_NODE)!.hours).toBeCloseTo(3);
    expect(travelPoint(s.travel!)).toEqual(mid);
    const r = travelToward(s, CITY_NODE);
    expect(r.arrived).toBe(true);
    expect(r.hours).toBeCloseTo(3);
    expect(s.travel).toBeUndefined();
    // The quest wasn't fought: it's still waiting.
    expect(s.quest).not.toBeNull();
  });

  it('only at the quest site, and once: the battle takes two hours, then the party heads home', () => {
    const s = withQuest('holm');
    setOut(s);
    expect(attackBlock(s)).toMatch(/Holm/);
    travelToward(s, questSite(s.quest!));
    expect(attackBlock(s)).toBeNull();
    const hour = hourOf(s);
    resolveQuest(s, 'victory', makeRng(3));
    expect(hourOf(s)).toBeCloseTo(hour + 2);
    expect(s.travel!.fought).toBe(true);
    expect(attackBlock(s)).toMatch(/fought/);
    expect(travelToward(s, CITY_NODE).arrived).toBe(true);
    expect(s.lastQuestDay).toBe(s.day);
    // Back through the gate: a round of drinks for those who went.
    expect(drinkers(s).map((c) => c.id)).toEqual([s.mainId]);
    expect(buyDrinks(s, 'standard')).toBeNull();
    expect(drinkers(s)).toEqual([]);
  });

  it('a quest is completed, and pays, only once the party is back; until then no other can be accepted', () => {
    const s = withQuest('holm');
    const q = s.quest!;
    const other = s.guild.board.find((x) => canTakeQuest(s, x))!;
    setOut(s);
    travelToward(s, questSite(q));
    const { gold, renown } = s;
    const xp = s.party[0].xp;
    const level = s.party[0].level;
    resolveQuest(s, 'victory', makeRng(3), [], [], { killed: [], total: 0 }, 2, 1);
    // The battle gives its XP; the rest waits.
    expect(s.party[0].level > level || s.party[0].xp > xp).toBe(true);
    expect([s.gold, s.renown, s.progress.victories]).toEqual([gold, renown, 0]);
    expect(s.quest).toBe(q);
    expect(s.questReport).toMatchObject({ pending: true, success: true, gold: q.reward });
    expect(questFought(s)).toBe(true);
    expect(acceptQuest(s, other.id)).toMatch(/isn't completed until the party is back/);
    expect(resolveQuest(s, 'victory', makeRng(3))).toEqual([]); // not twice
    // It survives a save.
    const saved = parseSave(serializeSave(s));
    if (!saved.ok) throw new Error(saved.error);
    expect(questFought(saved.state)).toBe(true);
    for (const x of [saved.state, s]) {
      const r = travelToward(x, CITY_NODE);
      expect(r.arrived).toBe(true);
      expect(r.lines.join(' ')).toMatch(/Reward: /);
      expect(x.gold).toBe(gold + q.reward);
      expect(x.renown).toBeGreaterThan(renown);
      expect(x.progress.victories).toBe(1);
      expect(x.quest).toBeNull();
      expect(x.questReport!.pending).toBeUndefined();
      expect(acceptQuest(x, other.id)).toBeNull();
    }
  });

  it('a quest nobody comes back from fails and pays nothing', () => {
    const s = withQuest('holm');
    s.renown = 50;
    const c = randomAdventurer(3, makeRng(5));
    c.traits = [];
    s.party.push(c);
    s.lineup = [c.id];
    setOut(s);
    travelToward(s, questSite(s.quest!));
    const gold = s.gold;
    resolveQuest(s, 'defeat', makeRng(3), [{ id: c.id, lowestHp: 0, fell: true, fate: 'bledOut' }], [], undefined, 2, 1);
    expect(travellers(s)).toEqual([]);
    expect(s.gold).toBe(gold);
    expect(returnHome(s).join(' ')).toMatch(/Nobody came back/);
    expect(s.gold).toBe(gold);
    expect(s.renown).toBeLessThan(50);
    expect(s.quest).toBeNull();
    expect(s.progress).toMatchObject({ victories: 0, defeats: 1 });
    expect(s.questReport).toMatchObject({ success: false, gold: 0 });
  });

  it('a wiped-out party loses its loot and prisoners; one with anybody left brings them home', () => {
    for (const wiped of [true, false]) {
      const s = start();
      setOut(s);
      const pelt = makeLoot('material', 'Wolf Pelt', 21, 'grey_wolf');
      const kept = makeLoot('material', 'Bear Pelt', 52, 'brown_bear');
      s.inventory = [kept];
      s.pack = { supplies: 2, loot: [pelt] };
      s.prisoners = [{ character: randomAdventurer(3, makeRng(4)), price: 80, wanted: 4 }];
      if (wiped) s.travel!.members = [];
      const lines = returnHome(s).join(' ');
      expect(s.inventory).toEqual(wiped ? [kept] : [kept, pelt]);
      expect(s.pack).toEqual({ supplies: 2 });
      expect(s.prisoners).toHaveLength(wiped ? 0 : 1);
      expect(lines).toMatch(wiped ? /Nobody came back from the road\. Their loot and prisoners are lost/ : /Back in Arch City/);
    }
  });

  it('a save from before quests were completed at the gate: already paid, and a quest accepted since is kept', () => {
    const s = withQuest('holm');
    s.travel = { at: 'holm', members: [s.mainId], fought: true };
    const gold = s.gold;
    returnHome(s);
    expect(s.gold).toBe(gold);
    expect(s.quest).not.toBeNull();
    expect(s.lastQuestDay).toBe(s.day);
  });

  it('the lineup is fixed on the road; schedules are not', () => {
    const s = withQuest('thornfield');
    setOut(s);
    expect(benchMember(s, s.mainId)).toMatch(/on the road/);
    expect(toggleLineup(s, s.mainId)).toMatch(/on the road/);
    expect(setLineupSlot(s, s.mainId, 1)).toMatch(/on the road/);
    expect(s.lineup).toEqual([s.mainId]);
    s.schedule[s.mainId] = 'training';
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.schedule[s.mainId]).toBe('training');
  });

  it('quests saved before the enemy rework load with a group found at their site, the same each time', () => {
    const s = withQuest('thornfield');
    const old = JSON.parse(serializeSave(s));
    for (const q of [old.quest, ...old.guild.board]) {
      delete q.group;
      delete q.mix;
      q.foes = ['wolf'];
      q.stage = 4;
      q.count = 5;
    }
    const a = parseSave(JSON.stringify(old)), b = parseSave(JSON.stringify(old));
    if (!a.ok || !b.ok) throw new Error('did not load');
    for (const q of [a.state.quest!, ...a.state.guild.board]) {
      expect(Object.keys(LOCATION_GROUPS[q.place!])).toContain(q.group);
      expect(Object.keys(q.mix).length).toBeGreaterThan(0);
      expect(q.foes).toEqual(Object.keys(q.mix));
    }
    expect(a.state.quest!.mix).toEqual(b.state.quest!.mix);
  });

  it('arrival estimates count the nights on the road', () => {
    const s = start();
    s.hour = 18;
    expect(arrival(s, 1)).toEqual({ days: 0, hour: 19 });
    expect(arrival(s, 5)).toEqual({ days: 1, hour: 9 });
    expect(arrival(s, 2 + 14 + 1)).toEqual({ days: 2, hour: 7 });
  });

  it('travel and the hour survive a save', () => {
    const s = withQuest('thornfield');
    setOut(s);
    s.hour = 15;
    travelToward(s, 'thornfield');
    const r = parseSave(serializeSave(s));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.travel).toEqual(s.travel);
    expect(r.state.hour).toBe(s.hour);
    expect(r.state.quest!.place).toBe('thornfield');
    // A quest whose site is no longer on the map gets the one its title names.
    const moved = JSON.parse(serializeSave(s));
    moved.quest.place = 'nowhere';
    moved.quest.title = "Wolves at Saint Avel's Chapel";
    const r2 = parseSave(JSON.stringify(moved));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.quest!.place).toBe('saintAvel');
  });

  it('a party at a place no longer on the map is back at the city gate', () => {
    const s = withQuest('gallowsGap');
    setOut(s);
    travelToward(s, 'gallowsGap', 3);
    const gone = JSON.parse(serializeSave(s));
    gone.travel.at = 'greywaterBridge';
    const r = parseSave(JSON.stringify(gone));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.travel!.at).toBe(CITY_NODE);
    expect(r.state.travel!.to).toBeUndefined();
    // On a road between two quest sites, from when the roads ran through them: at the one it was coming from.
    const moved = JSON.parse(serializeSave(s));
    Object.assign(moved.travel, { at: 'millbrook', to: 'thornfield', along: 1 });
    const r3 = parseSave(JSON.stringify(moved));
    if (!r3.ok) throw new Error(r3.error);
    expect(r3.state.travel).toMatchObject({ at: 'millbrook' });
    expect(r3.state.travel!.to).toBeUndefined();
    expect(travelToward(r3.state, 'gallowsGap', 1).hours).toBe(1);
    // Further along a road than it is long (roads change length between versions): at its end.
    const long = JSON.parse(serializeSave(s));
    long.travel.along = 999;
    const r2 = parseSave(JSON.stringify(long));
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.travel!.along).toBeCloseTo(edgeHours(REGION_EDGES.find((e) => e.a === CITY_NODE && e.b === s.travel!.to)!));
  });
});
