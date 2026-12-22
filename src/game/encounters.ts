// Encounters on the regional map: enemy groups met on the way (travel.encounters in guild.json). Each hour travelled
// a group may turn up, one of those found at the nearest quest site. The threat model decides whether it wants a
// fight: if not, it may slip away unseen; otherwise the party can fight it (a battle of its own, see BattleScene and
// resolveEncounter in city.ts) or pass it by. Pure logic (no Phaser).
import { ENEMY_GROUPS, LAIR_GROUPS, LOCATION_GROUPS, POSTING } from '../data/enemies';
import { GUILD } from '../data/guild';
import { QUEST_SITES, edgeBetween, edgeHours, regionNode } from '../data/region';
import type { GameState, Travel, TravelEncounter } from '../data/types';
import type { Rng } from './character';
import { describeMix, groupMixes, isEliteMix, mixOf } from './board';
import { partyFighters, powerRatio, questFighters, winChance } from './power';
import { travelPoint, travellers, whereText } from './travel';
import { asKnown, revealAll, takeReveals, traitValueOf, traitsWith } from './traits';
import { note } from './city';

const E = () => GUILD.travel.encounters;

/** Quest sites whose groups roam the roads: every site on the map but those in the city (the slums and the sewers). */
const ROAMING = () => QUEST_SITES.filter((n) => !n.inCity && LOCATION_GROUPS[n.id]);

/**
 * The quest site whose groups the party might meet where it is: an end of the road it is on that is a site (the
 * nearer one), else the site nearest it on the map.
 */
export function encounterSite(t: Travel): string {
  const roaming = new Set(ROAMING().map((n) => n.id));
  const ends = [t.at, ...(t.to !== undefined ? [t.to] : [])].filter((id) => roaming.has(id));
  if (ends.length === 2) {
    const len = edgeHours(edgeBetween(t.at, t.to!)!);
    return (t.along ?? 0) <= len / 2 ? t.at : t.to!;
  }
  if (ends.length === 1) return ends[0];
  const p = travelPoint(t);
  return ROAMING().reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a)).id;
}

/** The party's expected score against a group (strength.winCurve), the travellers as they are now (injuries, Morale). */
export function encounterOdds(state: GameState, mix: Record<string, number>): number {
  const members = travellers(state);
  if (!members.length) return 0;
  return winChance(powerRatio(partyFighters(members), questFighters({ mix })));
}

/** Does a group want a fight with the party? When the party's expected score against it is below engageBelow. */
export const wantsFight = (state: GameState, mix: Record<string, number>) => encounterOdds(state, mix) < E().engageBelow;

/**
 * A group the party could meet near `site`: one of the groups found there by its weight (elite humans at
 * posting.eliteWeight of theirs, as on the board outside Bounty Hunts), at any of its sizes alike. Never one that keeps
 * to its lair.
 */
export function rollGroup(site: string, rng: Rng): { group: string; mix: Record<string, number> } {
  // Groups led by elite humans are mostly for Bounty Hunts: their weight is cut as on the board.
  const weighted = Object.entries(LOCATION_GROUPS[site] ?? {}).filter(([gid]) => !LAIR_GROUPS.has(gid)).map(([gid, w]) => ({
    gid, w: w * (groupMixes(gid).every((c) => isEliteMix(mixOf(gid, c))) ? POSTING.eliteWeight : 1),
  }));
  let x = rng() * weighted.reduce((t, o) => t + o.w, 0);
  const pick = weighted.find((o) => (x -= o.w) < 0) ?? weighted[weighted.length - 1];
  const mixes = groupMixes(pick.gid);
  return { group: pick.gid, mix: mixOf(pick.gid, mixes[Math.floor(rng() * mixes.length)]) };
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
      const site = encounterSite(t);
      const { group, mix } = rollGroup(site, rng);
      const hostile = wantsFight(state, mix);
      // Not looking for a fight: half the time it gets away before the party ever sees it.
      if (!hostile && rng() < E().evadeChance) continue;
      t.encounter = { site, group, mix, hostile, ...(kind === 'path' ? { path: true } : {}) };
      return t.encounter;
    }
  }
  return null;
}

/** "the Wolf Pack", "the Feral Dogs" (group names are collective nouns or plurals: "the" fits both). */
export function encounterName(e: TravelEncounter): string {
  return `the ${ENEMY_GROUPS[e.group]?.name ?? 'band of enemies'}`;
}

/** What the party sees: who it has met, where, and whether they mean to fight. */
export function encounterText(state: GameState, e: TravelEncounter): string {
  const t = state.travel;
  const where = !t ? `near ${regionNode(e.site).name}` : e.path && t.to !== undefined ? `on the path between ${regionNode(t.at).name} and ${regionNode(t.to).name}` : whereText(t);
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
