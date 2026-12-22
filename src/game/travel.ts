// Regional travel: the party walks (or sails) the Grey Coast map to its quest site and back, by the hour.
// Pure logic (no Phaser). The map and its roads are in src/data/region.ts.
import { GUILD } from '../data/guild';
import { BATTLE_HOURS, CITY_NODE, DAWN, DUSK, edgeBetween, edgeHours, edgePoints, hoursFromCity, pointAlong, regionNode, shortestPaths, tripDays, type RegionNode } from '../data/region';
import type { Character, GameState, Quest, Travel, TravelEncounter } from '../data/types';
import { cargoOver, packOf, unloadCargo } from './cargo';
import { collectGear } from './smithy';
import type { Rng } from './character';
import { completeQuest, departBlock, endDay, innCost, lineupMembers, note, tidyLineup } from './city';
import { settleSponsors } from './sponsors';
import { isSettlement, nightlySupplies } from './supplies';
import { asKnown, revealAll, takeReveals, traitMult, traitsWith } from './traits';
import { carriageAtHand, carriageBonus } from './workshop';

/** The hour of the day (dawn if not set). */
export const hourOf = (state: GameState) => state.hour ?? DAWN;

/** "14:30" for an hour of the day. */
export function clock(hour: number): string {
  const m = Math.round(hour * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "5 h", "1 h 30 min", "45 min" for a span of hours. */
export function duration(hours: number): string {
  const m = Math.round(hours * 60);
  const h = Math.floor(m / 60);
  const min = m % 60;
  return h && min ? `${h} h ${min} min` : h ? `${h} h` : `${min} min`;
}

/** The quest site a quest is at. */
export const questSite = (q: Quest): string => q.place;

/** The members out on the road (those still in the party). */
export function travellers(state: GameState): Character[] {
  const t = state.travel;
  return t ? t.members.map((id) => state.party.find((c) => c.id === id)).filter((c): c is Character => !!c) : [];
}

/**
 * How fast the party travels: 1 on foot, faster with its carriage (1.5 as built), times a Wayfinder's speed (x1.15)
 * with one among the travellers (several don't add up).
 * `known`: only traits the party knows about (for estimates shown to the player).
 */
export function travelSpeed(state: GameState, known = false): number {
  const who = state.travel ? travellers(state) : lineupMembers(state);
  const carriage = 1 + carriageBonus(carriageAtHand(state)).speed / 100;
  return carriage * Math.max(1, ...who.map((c) => traitMult(known ? asKnown(c) : c, 'travelSpeed')));
}

/** Whether the party is at a node (not partway along a road). */
export const atNode = (t: Travel): string | null => (t.to === undefined ? t.at : null);

/** Where the party is on the map, in image pixels (partway along a road, on the road as drawn). */
export function travelPoint(t: Travel): { x: number; y: number } {
  const a = regionNode(t.at);
  if (t.to === undefined) return { x: a.x, y: a.y };
  const e = edgeBetween(t.at, t.to)!;
  return pointAlong(e, t.at, (t.along ?? 0) / edgeHours(e));
}

/**
 * The line of a route on the map, from where the party is along the roads to the destination (image pixels): what
 * the map draws for it.
 */
export function routeLine(t: Travel, route: Route): [number, number][] {
  const p = travelPoint(t);
  const out: [number, number][] = [[p.x, p.y]];
  let from = t.at;
  let rest = route.nodes;
  if (t.to !== undefined && rest.length) {
    // Partway along a road: the rest of it, toward the end the route goes on from.
    const e = edgeBetween(t.at, t.to)!;
    const ahead = rest[0];
    const share = (t.along ?? 0) / edgeHours(e);
    const pts = edgePoints(e, ahead === t.to ? t.at : t.to);
    const f = ahead === t.to ? share : 1 - share;
    // The points past the party's place on the line.
    let left = f * pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (left < seg) out.push(...pts.slice(i));
      if (left < seg) break;
      left -= seg;
    }
    from = ahead;
    rest = rest.slice(1);
  }
  for (const id of rest) {
    out.push(...edgePoints(edgeBetween(from, id)!, from).slice(1));
    from = id;
  }
  return out;
}

/** Whether the party is out at sea (partway along a sea lane). */
export function atSea(t: Travel): boolean {
  return t.to !== undefined && edgeBetween(t.at, t.to)?.sea !== undefined;
}

/**
 * A short description of where the party is: "at Millbrook", "on the South Road near Crossroad", "on the path to
 * Thornfield" (or "back from" it), "on the track to Willow Ford" (a shortcut), "at sea between the Cold Roads and the Holm".
 */
export function whereText(t: Travel): string {
  if (t.to === undefined) return `at ${regionNode(t.at).name}`;
  const to = regionNode(t.to);
  const from = regionNode(t.at);
  const e = edgeBetween(t.at, t.to)!;
  if (e.sea !== undefined) return `at sea between ${from.name} and ${to.name}`;
  if (e.streets !== undefined) return `in the streets of ${GUILD.city}`;
  if (e.shortcut) return `on the track to ${to.name}`;
  if (e.path) return t.to === e.b ? `on the path to ${to.name}` : `on the path back from ${from.name}`;
  return `on ${e.road ?? 'the road'} near ${((t.along ?? 0) <= edgeHours(e) / 2 ? from : to).name}`;
}

/** Where the party met a group: "on the road near Crossroad", "on the path to Thornfield". */
export const encounterWhere = (e: Pick<TravelEncounter, 'site' | 'path'>) => `on the ${e.path ? 'path to' : 'road near'} ${regionNode(e.site).name}`;

export interface Route {
  /** Hours to the destination. */
  hours: number;
  /** The nodes on the way, in order, ending at the destination (the first is the next one reached). */
  nodes: string[];
}

/** The quickest route from where the party is to a node (null if it's unreachable). */
export function routeTo(t: Travel, target: string): Route | null {
  const starts = t.to === undefined
    ? [{ id: t.at, hours: 0 }]
    : [{ id: t.at, hours: t.along ?? 0 }, { id: t.to, hours: edgeHours(edgeBetween(t.at, t.to)!) - (t.along ?? 0) }];
  const { hours, prev } = shortestPaths(starts);
  const h = hours.get(target);
  if (h === undefined) return null;
  const nodes: string[] = [];
  for (let n: string | null = target; n !== null; n = prev.get(n) ?? null) nodes.unshift(n);
  // At a node, the first node of the route is where the party stands: drop it.
  if (t.to === undefined && nodes[0] === t.at) nodes.shift();
  return { hours: h, nodes };
}

/** Why the party can't travel right now (null if it can). */
export function travelBlock(state: GameState): string | null {
  if (!state.travel) return 'The party is in the city.';
  if (hourOf(state) >= DUSK) return 'Night has fallen. Make camp and travel on at dawn.';
  if (cargoOver(state)) return 'The party has more with it than it can carry. Leave something behind first.';
  return null;
}

/** Set out from the city gate (the lineup goes), on the accepted quest or without one. Returns messages, or a reason it can't. */
export function setOut(state: GameState): { ok: true; lines: string[] } | { ok: false; reason: string } {
  const block = departBlock(state);
  if (block) return { ok: false, reason: block };
  const members = lineupMembers(state);
  const q = state.quest;
  state.travel = { at: CITY_NODE, members: members.map((c) => c.id), ...(q ? {} : { roaming: true }), ...(state.carriage ? { carriage: { ...state.carriage } } : {}) };
  // A Strong Back shows as they shoulder the load.
  for (const c of members) revealAll(c, traitsWith(c, 'cargo'));
  const lines = [note(state, `Set out from ${GUILD.city} at ${clock(hourOf(state))} ${q ? `for "${q.title}" at ${regionNode(questSite(q)).name}` : 'without a quest'}.`)];
  return { ok: true, lines: [...lines, ...takeReveals().map((x) => note(state, x))] };
}

export interface MoveResult {
  /** Reached the destination. */
  arrived: boolean;
  /** Hours spent on the way. */
  hours: number;
  lines: string[];
  /** Of those, hours on roads and on paths into the wild (not at sea or in the streets), for encounters. */
  road?: number;
  path?: number;
}

/**
 * Travel toward a node along the quickest route until the party gets there, dusk falls, or `limit` hours have passed
 * (it stops wherever it is, partway along a road if need be). Arriving at the city ends the journey (see returnHome).
 * A step cut short by `limit` alone (the map shows the party moving a little at a time) gives no messages.
 */
export function travelToward(state: GameState, target: string, limit = Infinity): MoveResult {
  const t = state.travel;
  const block = travelBlock(state);
  if (!t || block) return { arrived: false, hours: 0, lines: [block ?? 'The party is in the city.'] };
  const route = routeTo(t, target);
  if (!route) return { arrived: false, hours: 0, lines: [`There is no way to ${regionNode(target).name} from here.`] };
  const start = hourOf(state);
  const span = Math.min(DUSK - start, limit);
  // Road lengths are in hours at the usual pace: a carriage or a Wayfinder covers more of them in an hour.
  const speed = travelSpeed(state);
  let left = span * speed;
  let road = 0;
  let path = 0;
  /** Count `h` hours of the road from `t.at` to `t.to` (at the usual pace) by its kind, as hours on the clock. */
  const spend = (h: number) => {
    const e = edgeBetween(t.at, t.to!)!;
    if (e.path) path += h / speed;
    else if (!e.sea && !e.streets) road += h / speed;
  };
  for (const next of route.nodes) {
    // Partway along a road: carry on to `next` (one of its ends), turning back if it's the end we came from.
    if (t.to !== undefined && next === t.at) {
      const len = edgeHours(edgeBetween(t.at, t.to)!);
      t.along = len - (t.along ?? 0);
      [t.at, t.to] = [t.to, t.at];
    } else if (t.to === undefined) {
      t.to = next;
      t.along = 0;
    }
    const len = edgeHours(edgeBetween(t.at, t.to!)!);
    const need = len - (t.along ?? 0);
    if (need > left + 1e-9) {
      spend(left);
      t.along = (t.along ?? 0) + left;
      left = 0;
      break;
    }
    spend(need);
    left -= need;
    t.at = t.to!;
    delete t.to;
    delete t.along;
  }
  const spent = span - left / speed;
  if (speed > 1 && spent > 0) for (const c of travellers(state)) revealAll(c, traitsWith(c, 'travelSpeed'));
  // Dusk exactly, not a hair short of it after many small steps.
  state.hour = start + spent >= DUSK - 1e-6 ? DUSK : start + spent;
  const arrived = t.to === undefined && t.at === target;
  const lines: string[] = takeReveals().map((x) => note(state, x));
  if (arrived && target === CITY_NODE) lines.push(...returnHome(state));
  else if (arrived) lines.push(`Reached ${regionNode(target).name} at ${clock(hourOf(state))}${Number.isFinite(limit) ? '' : ` (${duration(spent)} on the way)`}.`);
  else if (hourOf(state) < DUSK) return { arrived, hours: spent, lines, road, path };
  else lines.push(`Dusk falls ${whereText(t)}: ${duration(routeTo(t, target)!.hours / travelSpeed(state, true))} still to go. Make camp for the night.`);
  return { arrived, hours: spent, lines, road, path };
}

/**
 * Pass time where the party is, `hours` at most, no later than dusk (Travel with no destination: the map plays it a
 * little at a time). A message only once dusk falls.
 */
export function waitFor(state: GameState, hours: number): string[] {
  const t = state.travel;
  const block = travelBlock(state);
  if (!t || block) return [block ?? 'The party is in the city.'];
  const h = hourOf(state) + hours;
  state.hour = h >= DUSK - 1e-6 ? DUSK : h;
  return hourOf(state) < DUSK ? [] : [`Dusk falls ${whereText(t)}. Make camp for the night.`];
}

/**
 * End the day out on the road: a night camped (or aboard ship) wherever the party is. It's End Day as in the city
 * (see endDay): everything due is paid on the spot. The members away sleep on the road for free while everyone in the
 * city lives the day as usual. The next day starts at dawn.
 */
export function makeCamp(state: GameState, rng: Rng, opts: { inn?: boolean } = {}): string[] {
  const t = state.travel;
  if (!t) return [];
  t.members = travellers(state).map((c) => c.id);
  const inn = !!opts.inn && !innBlock(state);
  const lines = [note(state, `${inn ? 'A night at the inn' : atSea(t) ? 'A night aboard ship' : 'A night camped'} ${whereText(t)}.`)];
  lines.push(...endDay(state, rng, { inn }));
  return lines;
}

/** Why the party can't spend the night at an inn here (null if it can): only at a settlement, for its price. */
export function innBlock(state: GameState): string | null {
  const t = state.travel;
  if (!t || t.to !== undefined || !isSettlement(t.at)) return 'There is no inn here: inns are at the settlements on the map.';
  const cost = innCost(state, t.members);
  if (state.gold < cost) return `Not enough gold for the inn (${cost} needed).`;
  return null;
}

/** Back through the city gate: the journey ends, and the quest fought on it is completed (completeQuest). */
export function returnHome(state: GameState): string[] {
  const t = state.travel;
  if (!t) return [];
  const back = travellers(state);
  const members = back.map((c) => c.id);
  const wiped = !back.length;
  if (wiped) {
    // Nobody to bring them home: the party's loot and prisoners are lost.
    state.pack = { supplies: packOf(state).supplies };
    state.prisoners = [];
  } else unloadCargo(state);
  delete state.travel;
  if (t.fought) {
    state.lastQuestDay = state.day;
    state.questMembers = members;
  }
  const lines = [note(state, wiped ? 'Nobody came back from the road. Their loot and prisoners are lost.' : `Back in ${GUILD.city} at ${clock(hourOf(state))} on day ${state.day}.`)];
  if (t.fought) lines.push(...completeQuest(state, back));
  // What sponsors owe for the journey's kills and prisoners (nothing if nobody came back to claim it).
  const paid = back.length ? settleSponsors(state, t.sponsorOwed) : [];
  lines.push(...paid);
  if (t.fought) state.questReport?.lines.push(...paid);
  tidyLineup(state);
  // What the Smithy finished for them meanwhile.
  for (const t of collectGear(state)) lines.push(note(state, t));
  lines.push(hourOf(state) >= DUSK ? 'Night has fallen. End the day when you\'re ready: everyone sleeps where they lodge.' : 'End the day when you\'re ready: everyone sleeps where they lodge.');
  return lines;
}

/**
 * The quest the party out on the road still has to fight: the one it set out on, until it's fought. Not one accepted
 * since (it waits until the party is back and sets out again). Null in the city.
 */
export function questAhead(state: GameState): Quest | null {
  const t = state.travel;
  return t && !t.fought && !t.roaming ? state.quest : null;
}

/** Whether the party can attack its quest now: at the quest site, not yet fought, before dusk. */
export function attackBlock(state: GameState): string | null {
  const t = state.travel;
  if (t?.fought) return 'The quest is fought. Head back to the city to complete it.';
  if (t?.roaming) return 'The party set out without a quest.';
  if (!t || !state.quest) return 'No quest to attack.';
  if (atNode(t) !== questSite(state.quest)) return `The quest is at ${regionNode(questSite(state.quest)).name}.`;
  if (hourOf(state) >= DUSK) return 'Night has fallen. Make camp and attack at dawn.';
  if (travellers(state).length === 0) return 'Nobody is left to fight.';
  return null;
}

/** The place the party is heading for: the quest site, or home once it's fought (or without a quest). */
export function destination(state: GameState): RegionNode {
  const q = questAhead(state);
  return regionNode(q ? questSite(q) : CITY_NODE);
}

/** When the party would arrive after `hours` of travel from now (or from hour `from` of a day), camping each night at dusk: days from today, and the hour. */
export function arrival(state: GameState, hours: number, from = hourOf(state)): { days: number; hour: number } {
  let h = from;
  let left = hours;
  let days = 0;
  if (h >= DUSK && left > 0) {
    days += 1;
    h = DAWN;
  }
  while (left > DUSK - h + 1e-9) {
    left -= DUSK - h;
    days += 1;
    h = DAWN;
  }
  return { days, hour: h + left };
}

/**
 * Nights the accepted quest's round trip takes at the party's pace, as far as it knows (its days less one), the supplies
 * the lineup eats a night (nightlySupplies) and on the whole trip: what to buy before setting out.
 */
export function tripSupplies(state: GameState, members: Character[]): { nights: number; perNight: number; needed: number } {
  const q = state.quest;
  const nights = q ? Math.max(0, tripDays(q.place, travelSpeed(state, true)) - 1) : 0;
  const perNight = nightlySupplies(members);
  return { nights, perNight, needed: nights * perNight };
}

/**
 * The same for the road still ahead of the party: on to its quest if it isn't fought yet (and the battle), then home,
 * from where it is now.
 */
export function suppliesAhead(state: GameState): { nights: number; perNight: number; needed: number } {
  const t = state.travel;
  const perNight = nightlySupplies(travellers(state));
  if (!t) return { nights: 0, perNight, needed: 0 };
  const speed = travelSpeed(state, true);
  const q = questAhead(state);
  const legs = q ? [routeTo(t, questSite(q))?.hours ?? 0, hoursFromCity(questSite(q))] : [routeTo(t, CITY_NODE)?.hours ?? 0];
  let nights = 0;
  let hour = hourOf(state);
  legs.forEach((leg, i) => {
    // The battle between the way there and the way home.
    if (i) hour += BATTLE_HOURS;
    const a = arrival(state, leg / speed, hour);
    nights += a.days;
    hour = a.hour;
  });
  return { nights, perNight, needed: nights * perNight };
}
