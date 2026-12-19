// The Grey Coast: the regional map around Arch City (public/art/region/region.webp, 1254x1040), its places, its roads
// and the paths from them into the wild. Pure data and graph helpers (no Phaser, no game state). Positions are in the
// map image's pixels.
import type { QuestType } from './types';

export const REGION_MAP_W = 1254;
export const REGION_MAP_H = 1040;

/** The party travels from dawn to dusk (hours of the day). */
export const DAWN = 6;
export const DUSK = 20;
/** Hours a quest's battle takes. */
export const BATTLE_HOURS = 2;
/** Map pixels the party covers in an hour on a road (travelling by carriage). */
export const LAND_PX_PER_HOUR = 48;
/** Map pixels the party covers in an hour on a path into the wild (rough going, even by carriage). */
export const PATH_PX_PER_HOUR = 32;

export type RegionNodeKind = 'city' | 'town' | 'site' | 'fort' | 'junction' | 'sea';

/** What kind of country a quest site is (the enemy rework's groups live by it: docs/plans/world-rework.md). */
export type Habitat = 'city' | 'road' | 'farmland' | 'forest' | 'hills' | 'mountains' | 'ruin' | 'coast' | 'island' | 'graveyard';

export interface RegionNode {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: RegionNodeKind;
  /** One line about the place (shown on the map). */
  about?: string;
  /** Where its name goes beside its pin on the map (default: below). */
  label?: 'left' | 'right' | 'above';
  /** A shorter name for its label on the map (missing: its name). */
  mapName?: string;
  /** A quest site's kind of country. */
  habitat?: Habitat;
  /** A quest site inside Arch City: a 0-day quest (no journey, so no travel bonus). */
  inCity?: boolean;
  /** Only quests whose main foe is one of these enemy types (enemies.json ids) are posted here (missing: any). */
  foes?: readonly string[];
  /** Only quests of these types are posted here (missing: any). */
  types?: readonly QuestType[];
}

export interface RegionEdge {
  a: string;
  b: string;
  /** The points a road bends at between its ends, from `a` to `b` (image pixels). */
  via?: readonly [number, number][];
  /** A path into the wild (slower than a road: PATH_PX_PER_HOUR). */
  path?: boolean;
  /** A sea passage, `hours` long (land edges take their length / LAND_PX_PER_HOUR). */
  sea?: number;
  /** Through the city's streets, `hours` long. */
  streets?: number;
}

export const CITY_NODE = 'city';

const N = (id: string, name: string, x: number, y: number, kind: RegionNodeKind, about?: string, label?: RegionNode['label']): RegionNode => ({
  id, name, x, y, kind, ...(about ? { about } : {}), ...(label ? { label } : {}),
});
/** A quest site: on a road, or at the end of a path into the wild. */
const S = (id: string, name: string, x: number, y: number, habitat: Habitat, about: string, label?: RegionNode['label']): RegionNode => ({
  ...N(id, name, x, y, 'site', about, label), habitat,
});

// Some ids are from older names or places, kept so saves with a party or a quest there still load: bastion (Crossroad),
// kestrelFord (Willow Ford), se1 (the Cliff Road fork).
const PLACES: RegionNode[] = [
  N(CITY_NODE, 'Arch City', 893, 360, 'city', 'The Commonwealth\'s great trade port on the Grey.', 'above'),
  N('roads', 'the Cold Roads', 1045, 350, 'sea', 'The anchorage off the harbour, where the pilots wait.'),
  N('bastion', 'Crossroad', 648, 762, 'fort', 'The fortress holding the only pass through the Southern Range.', 'right'),
  // Small towns on the roads (nothing to do there yet).
  N('crowhaven', 'Crowhaven', 862, 122, 'town', 'A fishing and market town up the Coast Road.', 'right'),
  N('kestrel', 'Kestrel', 428, 167, 'town', 'A river town on the Assembly Road, where the grain barges load.', 'above'),
  N('arlenn', 'Arlenn', 315, 474, 'town', 'A hill town of shepherds and miners on the Hill Road.', 'above'),
  // A fork in the road (nothing to see).
  N('se1', 'the Cliff Road fork', 912, 440, 'junction'),
  // Quest sites in the city: no journey (0 days). Low-level bandits in the slums; rats and slimes in the sewers.
  {
    ...S('slums', 'the Arch City Slums', 850, 398, 'city', 'Shanties outside the outer wall, where bandits hide among the poor.', 'left'),
    mapName: 'Slums', inCity: true, foes: ['bandit'], types: ['subjugation', 'explore', 'assault'],
  },
  {
    ...S('sewers', 'the Arch City Sewers', 936, 372, 'city', 'The tunnels under the streets, full of rats and worse.', 'right'),
    mapName: 'Sewers', inCity: true, foes: ['rat', 'slime'], types: ['subjugation', 'explore', 'assault'],
  },
  // On the roads.
  S('millbrook', 'Millbrook', 790, 358, 'farmland', 'Watermills and granaries on the Assembly Road, a morning from the gate.', 'left'),
  S('northToll', 'the North Toll', 880, 240, 'road', 'The toll house on the Coast Road north.', 'left'),
  S('kestrelFord', 'Willow Ford', 662, 336, 'road', 'The old ford on the Assembly Road, upriver of the city.', 'above'),
  S('thornfield', 'Thornfield', 776, 446, 'farmland', 'Hedged fields where the South Road leaves the farms.', 'right'),
  S('fallowCross', 'Fallow Cross', 660, 590, 'road', 'Where the Arlenn road meets the South Road, out in the open March.', 'right'),
  S('saintAvel', "Saint Avel's Chapel", 500, 459, 'graveyard', 'A pilgrim chapel and its graveyard on the Arlenn road.'),
  S('lanternHill', 'Lantern Hill', 655, 55, 'road', 'A beacon hill on the North Road, between Crowhaven and Kestrel.'),
  S('waystone', 'the Waystone', 390, 312, 'road', 'A standing stone on the Hill Road, where the drovers camp.', 'right'),
  S('gallowsGap', "Gallow's Gap", 165, 410, 'hills', 'A wooded gap between the western hills, on the road west.'),
  S('ravenHollow', 'Raven Hollow', 200, 630, 'forest', 'A dark valley of old forest on the road south-west of Arlenn.', 'right'),
  S('highPass', 'the High Pass', 648, 905, 'mountains', 'The road through the Southern Range, beyond Crossroad\'s gate.', 'right'),
  S('boneFields', 'the Bone Fields', 470, 745, 'graveyard', 'The old battlefield below the mountains, west of Crossroad.', 'above'),
  S('greymoorKeep', 'Greymoor Keep', 895, 660, 'ruin', 'An abandoned keep on the moor east of Crossroad.', 'left'),
  S('cuttersCove', "Cutter's Cove", 1015, 505, 'coast', 'A smugglers\' inlet below the cliffs south of the harbour.', 'right'),
  // Off the roads, down paths into the wild (each from the nearest road: see WILD).
  S('saltings', 'the Saltings', 935, 262, 'coast', 'Tidal flats and salt pans north of the harbour.', 'right'),
  S('merrow', 'Merrow', 1035, 700, 'ruin', 'A ruined port on the coast, abandoned to the sea.', 'left'),
  S('hollowCreek', 'Hollow Creek', 600, 165, 'forest', 'A wooded creek north of the river.'),
  S('towerSeven', 'Tower Seven', 780, 610, 'ruin', 'A fallen signal tower of the old southern chain, out in the March.', 'right'),
  S('oldWatch', 'the Old Watch', 160, 125, 'ruin', 'A hill fort above the Grey, empty since the last war.', 'right'),
  S('redstoneQuarry', 'Redstone Quarry', 135, 245, 'hills', 'The quarry that built the city walls, far in the western hills.', 'right'),
  S('ashfordMine', 'Ashford Mine', 130, 492, 'hills', 'Silver workings in the western hills, dug too deep and left.'),
  S('highcairn', 'Highcairn', 420, 862, 'mountains', 'Cairns and old barrows high on the peaks west of the pass.', 'right'),
  S('eagleCrag', 'Eagle Crag', 800, 900, 'mountains', 'A crag east of the pass where great beasts nest.', 'right'),
  S('dragonsTooth', "the Dragon's Tooth", 300, 905, 'mountains', 'The tallest peak of the Southern Range.', 'right'),
  // Islands, by sea.
  S('holm', 'the Holm', 1148, 400, 'island', 'The quarantine island off the harbour mouth.'),
  S('blackHolms', 'the Black Holms', 1195, 652, 'island', 'Corsair islands out past the shipping lanes.', 'left'),
];

type Pt = [number, number];

/**
 * The roads, as drawn on the map: each runs from one place to the next through `via`, the points it bends at (image
 * pixels, from `a` to `b`).
 */
const ROADS: { a: string; b: string; via: Pt[] }[] = [
  // The Coast Road north, to Crowhaven; the North Road over Lantern Hill and down to Kestrel.
  { a: CITY_NODE, b: 'northToll', via: [[888, 318], [884, 280]] },
  { a: 'northToll', b: 'crowhaven', via: [[874, 190], [866, 150]] },
  { a: 'crowhaven', b: 'lanternHill', via: [[810, 106], [760, 93], [705, 78]] },
  { a: 'lanternHill', b: 'kestrel', via: [[600, 30], [545, 14], [490, 8], [458, 35], [446, 85], [436, 135]] },
  // The Assembly Road west, by Millbrook and Willow Ford to Kestrel.
  { a: CITY_NODE, b: 'millbrook', via: [[842, 362]] },
  { a: 'millbrook', b: 'kestrelFord', via: [[740, 355], [700, 348]] },
  { a: 'kestrelFord', b: 'kestrel', via: [[620, 320], [570, 297], [520, 276], [470, 256], [432, 236], [424, 200]] },
  // The Hill Road from Kestrel to Arlenn, and on west through Gallow's Gap; the forest road south-west to Raven Hollow.
  { a: 'kestrel', b: 'waystone', via: [[422, 210], [414, 250], [402, 285]] },
  { a: 'waystone', b: 'arlenn', via: [[386, 345], [376, 372], [360, 398], [342, 428], [328, 452]] },
  { a: 'arlenn', b: 'gallowsGap', via: [[275, 468], [240, 458], [215, 440], [192, 422]] },
  { a: 'arlenn', b: 'ravenHollow', via: [[312, 505], [305, 535], [285, 553], [258, 567], [236, 585], [220, 607]] },
  // The Arlenn road east past Saint Avel's to Fallow Cross; the South Road from the city to Crossroad and the pass.
  { a: 'arlenn', b: 'saintAvel', via: [[350, 472], [400, 465], [450, 460]] },
  { a: 'saintAvel', b: 'fallowCross', via: [[530, 461], [558, 474], [585, 495], [605, 520], [625, 550], [645, 578]] },
  { a: CITY_NODE, b: 'thornfield', via: [[850, 400], [812, 420]] },
  { a: 'thornfield', b: 'fallowCross', via: [[758, 462], [742, 484], [727, 508], [712, 534], [696, 558], [678, 577]] },
  { a: 'fallowCross', b: 'bastion', via: [[657, 620], [654, 660], [651, 700], [649, 735]] },
  { a: 'bastion', b: 'highPass', via: [[648, 800], [647, 850]] },
  { a: 'bastion', b: 'boneFields', via: [[615, 755], [570, 750], [520, 747]] },
  { a: 'bastion', b: 'greymoorKeep', via: [[680, 738], [720, 715], [765, 696], [815, 678], [860, 666]] },
  // The Cliff Road south of the harbour.
  { a: CITY_NODE, b: 'se1', via: [[900, 405]] },
  { a: 'se1', b: 'cuttersCove', via: [[935, 470], [965, 492]] },
];

/** Places off the roads: each is reached by a path from the nearest point of a road (a turn-off there). */
const WILD = ['saltings', 'merrow', 'hollowCreek', 'towerSeven', 'oldWatch', 'redstoneQuarry', 'ashfordMine', 'highcairn', 'eagleCrag', 'dragonsTooth'];

/** The closest point to `p` on the segment from `a` to `b`, and how far along it is (0 to 1). */
function closestOnSegment(p: Pt, a: Pt, b: Pt): { at: Pt; t: number; d: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const at: Pt = [a[0] + dx * t, a[1] + dy * t];
  return { at, t, d: Math.hypot(p[0] - at[0], p[1] - at[1]) };
}

/**
 * The map's places and ways: the places, the roads (split at each turn-off), the paths from the turn-offs to the
 * places off the roads, the sea lanes and the city's streets.
 */
function buildMap(): { nodes: RegionNode[]; edges: RegionEdge[] } {
  const nodes = [...PLACES];
  const at = (id: string): Pt => {
    const n = nodes.find((x) => x.id === id);
    if (!n) throw new Error(`region.ts: unknown place "${id}"`);
    return [n.x, n.y];
  };
  const roads: RegionEdge[] = ROADS.map((r) => ({ a: r.a, b: r.b, via: r.via }));
  const paths: RegionEdge[] = [];
  for (const site of WILD) {
    const p = at(site);
    // The nearest point on any road: its edge, the segment it's on, and the point.
    let best: { e: RegionEdge; seg: number; at: Pt; d: number } | null = null;
    for (const e of roads) {
      const pts = [at(e.a), ...(e.via ?? []), at(e.b)];
      for (let i = 1; i < pts.length; i++) {
        const c = closestOnSegment(p, pts[i - 1], pts[i]);
        if (!best || c.d < best.d) best = { e, seg: i, at: c.at, d: c.d };
      }
    }
    if (!best) throw new Error('region.ts: no roads');
    const { e, seg } = best;
    const pts = [at(e.a), ...(e.via ?? []), at(e.b)];
    const ends = [pts[0], pts[pts.length - 1]];
    const near = ends.findIndex((q) => Math.hypot(q[0] - best!.at[0], q[1] - best!.at[1]) < 6);
    let from: string;
    if (near >= 0) from = near === 0 ? e.a : e.b;
    else {
      // A turn-off splits the road in two.
      const id = `${site}Turn`;
      const name = nodes.find((x) => x.id === site)!.name;
      nodes.push({ id, name: `the turn-off for ${name}`, x: Math.round(best.at[0]), y: Math.round(best.at[1]), kind: 'junction' });
      const before = pts.slice(1, seg), after = pts.slice(seg, pts.length - 1);
      roads.splice(roads.indexOf(e), 1, { a: e.a, b: id, via: before }, { a: id, b: e.b, via: after });
      from = id;
    }
    paths.push({ a: from, b: site, path: true });
  }
  const sea: RegionEdge[] = [
    // Sea lanes from the harbour, by way of the Roads.
    { a: CITY_NODE, b: 'roads', sea: 2 },
    { a: 'roads', b: 'holm', sea: 3 },
    { a: 'roads', b: 'blackHolms', sea: 18 },
  ];
  const streets: RegionEdge[] = [
    { a: CITY_NODE, b: 'slums', streets: 1 },
    { a: CITY_NODE, b: 'sewers', streets: 1 },
  ];
  return { nodes, edges: [...streets, ...roads, ...paths, ...sea] };
}

const MAP = buildMap();
export const REGION_NODES: readonly RegionNode[] = MAP.nodes;
export const REGION_EDGES: readonly RegionEdge[] = MAP.edges;

/** Roads leaving the map (labels only), and which edge of the map they leave by. */
export const REGION_EXITS: readonly { name: string; x: number; y: number; edge: 'top' | 'left' | 'bottom' }[] = [
  { name: 'Coast Road to the North', x: 875, y: 0, edge: 'top' },
  { name: 'Assembly Road to Concord', x: 445, y: 0, edge: 'top' },
  { name: 'Hill Road to the West', x: 0, y: 380, edge: 'left' },
  { name: 'Pass Road to the South', x: 648, y: 1040, edge: 'bottom' },
];

const BY_ID = new Map(REGION_NODES.map((n) => [n.id, n]));

export function regionNode(id: string): RegionNode {
  const n = BY_ID.get(id);
  if (!n) throw new Error(`Unknown region node "${id}"`);
  return n;
}

export const isRegionNode = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);

/** An edge's line on the map, from `from` (one of its ends) to the other: its ends and the points between. */
export function edgePoints(e: RegionEdge, from = e.a): [number, number][] {
  const a = regionNode(e.a), b = regionNode(e.b);
  const pts: [number, number][] = [[a.x, a.y], ...(e.via ?? []), [b.x, b.y]];
  return from === e.a ? pts : pts.reverse();
}

/** An edge's length on the map, in image pixels. */
export function edgeLength(e: RegionEdge): number {
  const pts = edgePoints(e);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}

/** The point a share `f` (0 to 1) of the way along an edge from `from`. */
export function pointAlong(e: RegionEdge, from: string, f: number): { x: number; y: number } {
  const pts = edgePoints(e, from);
  let left = Math.max(0, Math.min(1, f)) * edgeLength(e);
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (left <= seg || i === pts.length - 1) {
      const t = seg ? Math.min(1, left / seg) : 0;
      return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t };
    }
    left -= seg;
  }
  return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
}

/** Hours to travel an edge: a road or path by its length on the map, a sea lane or the streets as set. */
export function edgeHours(e: RegionEdge): number {
  if (e.sea !== undefined) return e.sea;
  if (e.streets !== undefined) return e.streets;
  return edgeLength(e) / (e.path ? PATH_PX_PER_HOUR : LAND_PX_PER_HOUR);
}

/** The edge between two nodes (either way round), if any. */
export function edgeBetween(a: string, b: string): RegionEdge | undefined {
  return REGION_EDGES.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
}

/** Each node's neighbours and the hours to them. */
const ADJ = new Map<string, { to: string; hours: number }[]>();
for (const e of REGION_EDGES) {
  const h = edgeHours(e);
  for (const [x, y] of [[e.a, e.b], [e.b, e.a]] as const) {
    if (!ADJ.has(x)) ADJ.set(x, []);
    ADJ.get(x)!.push({ to: y, hours: h });
  }
}
export const neighbours = (id: string) => ADJ.get(id) ?? [];

/**
 * Shortest travel hours from a set of starting nodes (each with hours already spent getting to it), with each node's
 * previous node on its route (null for a start).
 */
export function shortestPaths(starts: { id: string; hours: number }[]): { hours: Map<string, number>; prev: Map<string, string | null> } {
  const hours = new Map<string, number>();
  const prev = new Map<string, string | null>();
  for (const s of starts) {
    if ((hours.get(s.id) ?? Infinity) > s.hours) {
      hours.set(s.id, s.hours);
      prev.set(s.id, null);
    }
  }
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    for (const [id, h] of hours) if (!done.has(id) && (cur === null || h < hours.get(cur)!)) cur = id;
    if (cur === null) break;
    done.add(cur);
    for (const { to, hours: h } of neighbours(cur)) {
      const t = hours.get(cur)! + h;
      if (t < (hours.get(to) ?? Infinity)) {
        hours.set(to, t);
        prev.set(to, cur);
      }
    }
  }
  return { hours, prev };
}

/** Hours from Arch City to each node. */
const FROM_CITY = shortestPaths([{ id: CITY_NODE, hours: 0 }]).hours;
export const hoursFromCity = (id: string) => FROM_CITY.get(id) ?? Infinity;

/**
 * Days a quest at a place takes, travelling the quickest route at the usual pace: setting out at dawn, walking until
 * dusk each day, fighting on arrival (BATTLE_HOURS, starting before dusk, else at the next dawn), and walking home.
 * Sites inside the city are 0 days: there's no journey.
 */
export function tripDays(id: string): number {
  if (regionNode(id).inCity) return 0;
  const h = hoursFromCity(id);
  let day = 1;
  let hour = DAWN;
  const walk = (hours: number) => {
    let left = hours;
    while (left > DUSK - hour + 1e-9) {
      left -= DUSK - hour;
      day += 1;
      hour = DAWN;
    }
    hour += left;
  };
  walk(h);
  if (hour >= DUSK) {
    day += 1;
    hour = DAWN;
  }
  hour += BATTLE_HOURS;
  if (hour >= DUSK && h > 0) {
    day += 1;
    hour = DAWN;
  }
  walk(h);
  return day;
}

/** Quest sites, nearest first. */
export const QUEST_SITES: readonly RegionNode[] = REGION_NODES.filter((n) => n.kind === 'site').sort((a, b) => hoursFromCity(a.id) - hoursFromCity(b.id));

/** The quest site a quest title names ("... at <place>", or "Survey <place>"); null if none. */
export function siteFromTitle(title: string): string | null {
  const t = title.replace(/^Promotion: /, '');
  const at = t.lastIndexOf(' at ');
  const name = (at >= 0 ? t.slice(at + 4) : t.startsWith('Survey ') ? t.slice(7) : '').trim();
  if (!name) return null;
  const site = QUEST_SITES.find((n) => n.name === name);
  return site?.id ?? null;
}
