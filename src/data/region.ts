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
/** Map pixels a party walks in an hour on a road. */
export const LAND_PX_PER_HOUR = 48;
/** Map pixels a party walks in an hour on a path into the wild (rougher going than a road). */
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
export const REGION_NODES: readonly RegionNode[] = [
  N(CITY_NODE, 'Arch City', 893, 360, 'city', 'The Commonwealth\'s great trade port on the Grey.', 'above'),
  N('roads', 'the Cold Roads', 1045, 350, 'sea', 'The anchorage off the harbour, where the pilots wait.'),
  N('bastion', 'Crossroad', 648, 762, 'fort', 'The fortress holding the only pass through the Southern Range.', 'right'),
  // Small towns on the roads (nothing to do there yet).
  N('crowhaven', 'Crowhaven', 862, 122, 'town', 'A fishing and market town up the Coast Road.', 'right'),
  N('kestrel', 'Kestrel', 428, 167, 'town', 'A river town on the Assembly Road, where the grain barges load.', 'above'),
  N('arlenn', 'Arlenn', 315, 474, 'town', 'A hill town of shepherds and miners on the Hill Road.', 'above'),
  // A fork in the road (nothing to see).
  N('se1', 'the Cliff Road fork', 925, 430, 'junction'),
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
  S('millbrook', 'Millbrook', 790, 352, 'farmland', 'Watermills and granaries on the Assembly Road, a morning from the gate.', 'left'),
  S('northToll', 'the North Toll', 880, 240, 'road', 'The toll house on the Coast Road north.', 'left'),
  S('kestrelFord', 'Willow Ford', 680, 300, 'road', 'The old ford on the Assembly Road, upriver of the city.'),
  S('thornfield', 'Thornfield', 780, 450, 'farmland', 'Hedged fields where the South Road leaves the farms.', 'right'),
  S('fallowCross', 'Fallow Cross', 650, 588, 'road', 'Where the Arlenn road meets the South Road, out in the open March.', 'right'),
  S('saintAvel', "Saint Avel's Chapel", 500, 462, 'graveyard', 'A pilgrim chapel and its graveyard on the Arlenn road.'),
  S('lanternHill', 'Lantern Hill', 650, 72, 'road', 'A beacon hill on the North Road, between Crowhaven and Kestrel.'),
  S('waystone', 'the Waystone', 378, 320, 'road', 'A standing stone on the Hill Road, where the drovers camp.', 'right'),
  S('gallowsGap', "Gallow's Gap", 165, 412, 'hills', 'A wooded gap between the western hills, on the road west.'),
  S('highPass', 'the High Pass', 648, 905, 'mountains', 'The road through the Southern Range, beyond Crossroad\'s gate.', 'right'),
  // Down paths into the wild.
  S('saltings', 'the Saltings', 935, 262, 'coast', 'Tidal flats and salt pans north of the harbour.', 'right'),
  S('cuttersCove', "Cutter's Cove", 1015, 505, 'coast', 'A smugglers\' inlet below the cliffs south of the harbour.', 'right'),
  S('merrow', 'Merrow', 1035, 700, 'ruin', 'A ruined port on the coast, abandoned to the sea.', 'left'),
  S('hollowCreek', 'Hollow Creek', 600, 165, 'forest', 'A wooded creek across the river from Willow Ford.'),
  S('towerSeven', 'Tower Seven', 780, 610, 'ruin', 'A fallen signal tower of the old southern chain, out in the March.', 'right'),
  S('greymoorKeep', 'Greymoor Keep', 895, 662, 'ruin', 'An abandoned keep on the moor east of Crossroad.', 'left'),
  S('boneFields', 'the Bone Fields', 470, 745, 'graveyard', 'The old battlefield below the mountains, west of Crossroad.', 'above'),
  S('oldWatch', 'the Old Watch', 160, 125, 'ruin', 'A hill fort above the Grey, empty since the last war.', 'right'),
  S('ravenHollow', 'Raven Hollow', 190, 625, 'forest', 'A dark valley of old forest beyond Arlenn.', 'right'),
  S('redstoneQuarry', 'Redstone Quarry', 135, 245, 'hills', 'The quarry that built the city walls, far in the western hills.', 'right'),
  S('ashfordMine', 'Ashford Mine', 130, 492, 'hills', 'Silver workings in the western hills, dug too deep and left.'),
  S('highcairn', 'Highcairn', 420, 862, 'mountains', 'Cairns and old barrows high on the peaks west of the pass.', 'right'),
  S('eagleCrag', 'Eagle Crag', 860, 880, 'mountains', 'A crag east of the pass where great beasts nest.', 'right'),
  S('dragonsTooth', "the Dragon's Tooth", 235, 925, 'mountains', 'The tallest peak of the Southern Range.', 'right'),
  // Islands, by sea.
  S('holm', 'the Holm', 1148, 400, 'island', 'The quarantine island off the harbour mouth.'),
  S('blackHolms', 'the Black Holms', 1195, 652, 'island', 'Corsair islands out past the shipping lanes.', 'left'),
];

export const REGION_EDGES: readonly RegionEdge[] = [
  { a: CITY_NODE, b: 'slums', streets: 1 },
  { a: CITY_NODE, b: 'sewers', streets: 1 },
  // The Coast Road north, to Crowhaven; the North Road over Lantern Hill to Kestrel.
  { a: CITY_NODE, b: 'northToll' },
  { a: 'northToll', b: 'crowhaven' },
  { a: 'crowhaven', b: 'lanternHill' },
  { a: 'lanternHill', b: 'kestrel' },
  // The Assembly Road west, by Millbrook and Willow Ford to Kestrel.
  { a: CITY_NODE, b: 'millbrook' },
  { a: 'millbrook', b: 'kestrelFord' },
  { a: 'kestrelFord', b: 'kestrel' },
  // The Hill Road from Kestrel to Arlenn, and on west through Gallow's Gap; the forest road to Raven Hollow.
  { a: 'kestrel', b: 'waystone' },
  { a: 'waystone', b: 'arlenn' },
  { a: 'arlenn', b: 'gallowsGap' },
  { a: 'arlenn', b: 'ravenHollow' },
  // The Arlenn road east past Saint Avel's to Fallow Cross; the South Road from the city to Crossroad and the pass.
  { a: 'arlenn', b: 'saintAvel' },
  { a: 'saintAvel', b: 'fallowCross' },
  { a: CITY_NODE, b: 'thornfield' },
  { a: 'thornfield', b: 'fallowCross' },
  { a: 'fallowCross', b: 'bastion' },
  { a: 'bastion', b: 'highPass' },
  { a: 'bastion', b: 'boneFields' },
  { a: 'bastion', b: 'greymoorKeep' },
  // The Cliff Road south of the harbour.
  { a: CITY_NODE, b: 'se1' },
  { a: 'se1', b: 'cuttersCove' },
  // Paths into the wild.
  { a: CITY_NODE, b: 'saltings', path: true },
  { a: 'kestrelFord', b: 'hollowCreek', path: true },
  { a: 'kestrel', b: 'oldWatch', path: true },
  { a: 'waystone', b: 'redstoneQuarry', path: true },
  { a: 'gallowsGap', b: 'ashfordMine', path: true },
  { a: 'thornfield', b: 'towerSeven', path: true },
  { a: 'cuttersCove', b: 'merrow', path: true },
  { a: 'greymoorKeep', b: 'merrow', path: true },
  { a: 'boneFields', b: 'highcairn', path: true },
  { a: 'highcairn', b: 'dragonsTooth', path: true },
  { a: 'highPass', b: 'eagleCrag', path: true },
  // Sea lanes from the harbour, by way of the Roads.
  { a: CITY_NODE, b: 'roads', sea: 2 },
  { a: 'roads', b: 'holm', sea: 3 },
  { a: 'roads', b: 'blackHolms', sea: 18 },
];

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

/** Hours to travel an edge. */
export function edgeHours(e: RegionEdge): number {
  if (e.sea !== undefined) return e.sea;
  if (e.streets !== undefined) return e.streets;
  const a = regionNode(e.a);
  const b = regionNode(e.b);
  return Math.hypot(a.x - b.x, a.y - b.y) / (e.path ? PATH_PX_PER_HOUR : LAND_PX_PER_HOUR);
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
