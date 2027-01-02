// Encounters on the regional map: enemy groups met on the way (travel.encounters in guild.json). Each hour travelled
// a group may turn up. On a path into the wild it's one of those found at the quest site the path leads to, however
// strong. The roads are safer: they have groups of their own (enemies.json roads), common enemies and few of them,
// about a skull less dangerous than the country around. The threat model decides whether a group wants a fight: if
// not, it may slip away unseen; otherwise the party can fight it (a battle of its own, see BattleScene and
// resolveEncounter in city.ts) or pass it by. Pure logic (no Phaser).
import { ENEMY_GROUPS, LOCATION_GROUPS, POSTING, ROAD_GROUPS } from '../data/enemies';
import { GUILD } from '../data/guild';
import { QUEST_SITES, REGION_EDGES, REGION_NODES, edgeBetween, landsAround, regionNode, type RegionNode } from '../data/region';
import type { GameState, Travel, TravelEncounter } from '../data/types';
import type { Rng } from './character';
import type { BattleMap, Side } from './grid';
import { generateMap } from './maps';
import { describeMix, groupMixes, isEliteMix, mixOf, mixesWithin } from './board';
import { partyFighters, powerRatio, questFighters, questSkulls, winChance } from './power';
import { encounterWhere, travelPoint, travellers, whereText } from './travel';
import { asKnown, revealAll, takeReveals, traitValueOf, traitsWith } from './traits';
import { note } from './city';

const E = () => GUILD.travel.encounters;

type Place = { x: number; y: number };

/** The regions of the map: the quest sites by land (not those in the city, nor the islands). */
export const REGIONS: readonly RegionNode[] = QUEST_SITES.filter((n) => !n.inCity && n.habitat !== 'island');

/** Of some places, the `count` nearest a point on the map, nearest first. */
const nearest = (places: readonly RegionNode[], p: Place, count = 1) =>
  [...places].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, count);

/** The groups found at a quest site and how likely each is met: its weight, cut for groups led by elite humans (posting.eliteWeight), which are mostly for Bounty Hunts. */
const siteWeights = (site: string) => Object.entries(LOCATION_GROUPS[site] ?? {}).map(([gid, w]) => ({
  gid, w: w * (groupMixes(gid).every((c) => isEliteMix(mixOf(gid, c))) ? POSTING.eliteWeight : 1),
}));

/** One of a list by its weight. */
function pickWeighted<T extends { w: number }>(list: T[], rng: Rng): T {
  let x = rng() * list.reduce((t, o) => t + o.w, 0);
  return list.find((o) => (x -= o.w) < 0) ?? list[list.length - 1];
}

const threats = new Map<string, number>();
/** How dangerous a region is, in skulls: the average of the groups met there (as rollGroup rolls them). */
export function regionThreat(site: string): number {
  let t = threats.get(site);
  if (t === undefined) {
    const groups = siteWeights(site).map(({ gid, w }) => {
      const mixes = groupMixes(gid);
      return { w, skulls: mixes.reduce((sum, c) => sum + questSkulls({ mix: mixOf(gid, c) }), 0) / mixes.length };
    });
    t = groups.reduce((sum, g) => sum + g.w * g.skulls, 0) / groups.reduce((sum, g) => sum + g.w, 0);
    threats.set(site, t);
  }
  return t;
}

/**
 * How dangerous the road is at a point of the map, in skulls: the average of the regions around it (the
 * roadNeighbours nearest), less roadBelow.
 */
export function roadThreat(p: Place): number {
  const around = nearest(REGIONS, p, E().roadNeighbours);
  return around.reduce((sum, n) => sum + regionThreat(n.id), 0) / around.length - E().roadBelow;
}

/**
 * The quest site at the end of the path the party is on, or has just come off (the nearest region if neither). On a
 * shortcut, the nearer of the sites it joins; one that joins none goes through the country of the nearest.
 */
export function pathSite(t: Travel): string {
  const e = t.to === undefined ? undefined : edgeBetween(t.at, t.to);
  if (e?.shortcut) {
    const ends = REGIONS.filter((n) => n.id === e.a || n.id === e.b);
    return nearest(ends.length ? ends : REGIONS, travelPoint(t))[0].id;
  }
  if (e?.path) return e.b;
  const by = REGION_EDGES.filter((x) => x.path && !x.shortcut && [x.a, x.b].some((id) => id === t.at || id === t.to)).map((x) => regionNode(x.b));
  return nearest(by.length ? by : REGIONS, travelPoint(t))[0].id;
}

/** The place on land nearest a point on the map: what a group met on the road is said to be near. */
const placeNear = (p: Place) => nearest(REGION_NODES.filter((n) => n.kind !== 'junction' && n.kind !== 'sea' && !n.inCity && n.habitat !== 'island'), p)[0].id;

/** The party's expected score against a group (strength.winCurve), the travellers as they are now (injuries, Morale). */
export function encounterOdds(state: GameState, mix: Record<string, number>): number {
  const members = travellers(state);
  if (!members.length) return 0;
  return winChance(powerRatio(partyFighters(members), questFighters({ mix })));
}

/** Does a group want a fight with the party? When the party's expected score against it is below engageBelow. */
export const wantsFight = (state: GameState, mix: Record<string, number>) => encounterOdds(state, mix) < E().engageBelow;

/**
 * A group the party could meet on the path to `site`: one of the groups found there by its weight (elite humans at
 * posting.eliteWeight of theirs, as on the board outside Bounty Hunts), at any of its sizes alike.
 */
export function rollGroup(site: string, rng: Rng): { group: string; mix: Record<string, number> } {
  const { gid } = pickWeighted(siteWeights(site), rng);
  const mixes = groupMixes(gid);
  return { group: gid, mix: mixOf(gid, mixes[Math.floor(rng() * mixes.length)]) };
}

/**
 * A group the party could meet on the road at a point of the map: its skulls first, within roadSpread of the road's
 * threat there, then one of the road groups with a mix that dangerous by its weight, then one of those mixes.
 */
export function rollRoadGroup(p: Place, rng: Rng): { group: string; mix: Record<string, number> } {
  const skulls = roadThreat(p) + (rng() * 2 - 1) * E().roadSpread;
  for (let tol = 0.25; ; tol *= 2) {
    const fits = Object.entries(ROAD_GROUPS).map(([gid, w]) => ({ gid, w, mixes: mixesWithin(gid, undefined, skulls - tol, skulls + tol) })).filter((o) => o.mixes.length);
    if (!fits.length) continue;
    const { gid, mixes } = pickWeighted(fits, rng);
    return { group: gid, mix: { ...mixes[Math.floor(rng() * mixes.length)].mix } };
  }
}

/**
 * After a stretch of travel (`road` and `path` hours, see travelToward): roll for an encounter for each whole hour
 * travelled since the last roll. A group that turns up and doesn't want a fight slips away unseen evadeChance of the
 * time; any other is set on the party's travel (an encounter to fight or pass by) and the rolling stops. Returns the
 * encounter met, or null.
 */
export function checkEncounters(state: GameState, rng: Rng, road = 0, path = 0): TravelEncounter | null {
  const t = state.travel;
  if (!t || t.encounter || (!road && !path)) return null;
  const clock = t.encounterHours ?? { road: 0, path: 0 };
  clock.road += road;
  clock.path += path;
  t.encounterHours = clock;
  for (const kind of ['path', 'road'] as const) {
    const chance = kind === 'path' ? E().pathChancePerHour : E().roadChancePerHour;
    while (clock[kind] >= 1) {
      clock[kind] -= 1;
      if (rng() >= chance) continue;
      const site = kind === 'path' ? pathSite(t) : placeNear(travelPoint(t));
      const { group, mix } = kind === 'path' ? rollGroup(site, rng) : rollRoadGroup(travelPoint(t), rng);
      const hostile = wantsFight(state, mix);
      // Not looking for a fight: half the time it gets away before the party ever sees it.
      if (!hostile && rng() < E().evadeChance) continue;
      t.encounter = { site, group, mix, hostile, ...(kind === 'path' ? { path: true } : {}) };
      return t.encounter;
    }
  }
  return null;
}

/** Where the party fights a group it met: the country thereabouts, with the road running through it if it was on one. */
export function encounterMap(e: Pick<TravelEncounter, 'site' | 'path'>, rng: Rng, entry: Side): BattleMap {
  const lands = landsAround(e.site);
  return generateMap(rng, E().mapSize, E().mapSize, entry, lands[Math.floor(rng() * lands.length)], !e.path);
}

/** "the Wolf Pack", "the Feral Dogs" (group names are collective nouns or plurals: "the" fits both). */
export function encounterName(e: TravelEncounter): string {
  return `the ${ENEMY_GROUPS[e.group]?.name ?? 'band of enemies'}`;
}

/** What the party sees: who it has met, where, and whether they mean to fight. */
export function encounterText(state: GameState, e: TravelEncounter): string {
  const t = state.travel;
  const where = t ? whereText(t) : encounterWhere(e);
  const stance = e.hostile ? 'They come on, looking for a fight.' : 'They hang back, wary of the party, but can\'t slip away unseen.';
  return `${where[0].toUpperCase()}${where.slice(1)}, the party runs into ${describeMix(e.mix)}. ${stance}`;
}

/** Leave a group that doesn't want a fight be and travel on (one that does takes a getaway roll: see tryGetaway). */
export function passEncounter(state: GameState): string[] {
  const t = state.travel;
  const e = t?.encounter;
  if (!t || !e || e.hostile) return [];
  delete t.encounter;
  return [`The party gives ${encounterName(e)} a wide berth and travels on.`];
}

/**
 * The chance of getting away from a group that came looking for a fight (failing, it ambushes the party): better with a
 * Watchful traveller (the best one; `known`: only those the party knows about, for what the screen shows).
 */
export function getawayChance(state?: GameState, known = false): number {
  const who = state ? travellers(state) : [];
  return Math.max(E().getawayChance, ...who.map((c) => traitValueOf(known ? asKnown(c) : c, 'getaway')?.value ?? 0));
}

/**
 * Try to get away from a group that came looking for a fight: the party travels on, or the group catches it and the
 * fight starts as an ambush (the encounter is marked caught, so a reload doesn't undo it; see BattleScene).
 */
export function tryGetaway(state: GameState, rng: Rng): { escaped: boolean; lines: string[] } {
  const t = state.travel;
  const e = t?.encounter;
  if (!t || !e) return { escaped: false, lines: [] };
  if (!e.hostile) return { escaped: true, lines: passEncounter(state) };
  if (e.caught) return { escaped: false, lines: [] };
  const roll = rng();
  if (roll < getawayChance(state)) {
    delete t.encounter;
    // A Watchful traveller made the difference.
    if (roll >= E().getawayChance) for (const c of travellers(state)) revealAll(c, traitsWith(c, 'getaway'));
    return { escaped: true, lines: [`The party slips away from ${encounterName(e)} and travels on.`, ...takeReveals().map((x) => note(state, x))] };
  }
  e.caught = true;
  return { escaped: false, lines: [`The party can't shake ${encounterName(e)}: it's an ambush!`] };
}
