// The Grey Coast: the regional map around Arch City (public/art/region/region.webp, 1536x1024), its places and roads.
// Pure data and graph helpers (no Phaser, no game state). Positions are in the map image's pixels.
import type { QuestType } from './types';

export const REGION_MAP_W = 1536;
export const REGION_MAP_H = 1024;

/** The party travels from dawn to dusk (hours of the day). */
export const DAWN = 6;
export const DUSK = 20;
/** Hours a quest's battle takes. */
export const BATTLE_HOURS = 2;
/** Map pixels a party walks in an hour (roads and tracks alike). */
export const LAND_PX_PER_HOUR = 12;

export type RegionNodeKind = 'city' | 'town' | 'site' | 'fort' | 'junction' | 'sea';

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
  /** A sea passage, `hours` long (land edges take their length / LAND_PX_PER_HOUR). */
  sea?: number;
  /** Through the city's streets, `hours` long. */
  streets?: number;
}

export const CITY_NODE = 'city';

const N = (id: string, name: string, x: number, y: number, kind: RegionNodeKind, about?: string, label?: RegionNode['label']): RegionNode => ({
  id, name, x, y, kind, ...(about ? { about } : {}), ...(label ? { label } : {}),
});

export const REGION_NODES: readonly RegionNode[] = [
  N(CITY_NODE, 'Arch City', 958, 318, 'city', 'The Commonwealth\'s great trade port on the Grey.', 'above'),
  N('roads', 'the Cold Roads', 1110, 330, 'sea', 'The anchorage behind Cold Point, where the pilots wait.'),
  // Its id is from its old name (Bastion), kept so saves with a party there still load.
  N('bastion', 'Crossroad', 822, 780, 'fort', 'The fortress holding the only pass through the Southern Range.'),
  // Small towns on the roads out of the region (nothing to do there yet).
  N('crowhaven', 'Crowhaven', 948, 95, 'town', 'A fishing and market town up the Coast Road.', 'right'),
  N('kestrel', 'Kestrel', 530, 150, 'town', 'A river town on the Assembly Road, where the grain barges load.', 'above'),
  N('arlenn', 'Arlenn', 530, 590, 'town', 'A hill town of shepherds and miners on the Hill Road.', 'above'),
  // Junctions (forks in the road; nothing to see).
  N('nw1', 'the Ferry Road fork', 790, 260, 'junction'),
  N('w1', 'the Hill Road fork', 810, 350, 'junction'),
  N('s1', 'the South Road fork', 948, 420, 'junction'),
  N('se1', 'the Cliff Road fork', 1005, 370, 'junction'),
  N('e1', 'the Coast Track fork', 1050, 490, 'junction'),
  // Quest sites in the city: no journey (0 days). Low-level bandits in the slums; rats and slimes in the sewers.
  {
    ...N('slums', 'the Arch City Slums', 934, 346, 'site', 'Shanties outside the outer wall, where bandits hide among the poor.', 'left'),
    mapName: 'Slums', inCity: true, foes: ['bandit'], types: ['subjugation', 'explore', 'assault'],
  },
  {
    ...N('sewers', 'the Arch City Sewers', 984, 346, 'site', 'The tunnels under the streets, full of rats and worse.', 'right'),
    mapName: 'Sewers', inCity: true, foes: ['rat', 'slime'], types: ['subjugation', 'explore', 'assault'],
  },
  // One day there and back.
  N('saltings', 'the Saltings', 978, 252, 'site', 'Tidal flats and salt pans north of the harbour.', 'right'),
  N('northToll', 'the North Toll', 938, 252, 'site', 'The toll house on the Coast Road north.', 'above'),
  // Its id is from its old name (Kestrel Ford), kept so saves load.
  N('kestrelFord', 'Willow Ford', 890, 302, 'site', 'The old ford on the Grey, upriver of the city.', 'left'),
  N('millbrook', 'Millbrook', 910, 365, 'site', 'Watermills and granaries feeding the city.'),
  N('holm', 'the Holm', 1215, 250, 'site', 'The quarantine island off the harbour mouth.'),
  // Two days.
  N('lanternHill', 'Lantern Hill', 960, 170, 'site', 'A beacon hill above the northern farms.'),
  N('hollowCreek', 'Hollow Creek', 845, 225, 'site', 'A wooded creek north of the river.'),
  N('saintAvel', "Saint Avel's Chapel", 830, 400, 'site', 'A pilgrim chapel among the western fields.'),
  N('thornfield', 'Thornfield', 930, 475, 'site', 'Hedged farmland along the South Road.'),
  N('cuttersCove', "Cutter's Cove", 1080, 395, 'site', 'A smugglers\' inlet below Cold Point.'),
  // Three days.
  N('greywaterBridge', 'Greywater Bridge', 736, 242, 'site', 'The stone bridge where the Assembly Road crosses the Grey.'),
  N('redstoneQuarry', 'Redstone Quarry', 746, 345, 'site', 'The quarry that built the city walls.'),
  N('gallowsGap', "Gallow's Gap", 765, 455, 'site', 'A wooded gap between the western hills.'),
  N('towerSeven', 'Tower Seven', 905, 540, 'site', 'A signal tower of the old southern chain.'),
  N('blackHolms', 'the Black Holms', 1355, 440, 'site', 'Corsair islands out past the shipping lanes.'),
  // Four days.
  N('ashfordMine', 'Ashford Mine', 655, 320, 'site', 'Silver workings in the western hills.'),
  N('fallowCross', 'Fallow Cross', 870, 610, 'site', 'A crossroads in the burned March.'),
  N('ravenHollow', 'Raven Hollow', 760, 545, 'site', 'A dark valley of old forest.'),
  // Five days.
  N('boneFields', 'the Bone Fields', 845, 690, 'site', 'The old battlefield below the mountains.'),
  N('merrow', 'Merrow', 1250, 548, 'site', 'A ruined port on the Three Capes Coast.'),
];

export const REGION_EDGES: readonly RegionEdge[] = [
  { a: CITY_NODE, b: 'slums', streets: 1 },
  { a: CITY_NODE, b: 'sewers', streets: 1 },
  { a: CITY_NODE, b: 'saltings' },
  { a: CITY_NODE, b: 'northToll' },
  { a: 'northToll', b: 'lanternHill' },
  { a: 'lanternHill', b: 'crowhaven' },
  { a: CITY_NODE, b: 'kestrelFord' },
  { a: 'kestrelFord', b: 'hollowCreek' },
  { a: 'kestrelFord', b: 'nw1' },
  { a: 'nw1', b: 'greywaterBridge' },
  { a: 'greywaterBridge', b: 'kestrel' },
  { a: CITY_NODE, b: 'millbrook' },
  { a: 'millbrook', b: 'saintAvel' },
  { a: 'millbrook', b: 'w1' },
  { a: 'w1', b: 'redstoneQuarry' },
  { a: 'redstoneQuarry', b: 'ashfordMine' },
  { a: 'ashfordMine', b: 'arlenn' },
  { a: 'saintAvel', b: 'gallowsGap' },
  { a: 'gallowsGap', b: 'ravenHollow' },
  { a: CITY_NODE, b: 's1' },
  { a: 's1', b: 'thornfield' },
  { a: 'thornfield', b: 'towerSeven' },
  { a: 'towerSeven', b: 'fallowCross' },
  { a: 'fallowCross', b: 'boneFields' },
  { a: 'boneFields', b: 'bastion' },
  { a: CITY_NODE, b: 'se1' },
  { a: 'se1', b: 'cuttersCove' },
  { a: 'se1', b: 'e1' },
  { a: 'e1', b: 'merrow' },
  // Sea lanes from the harbour, by way of the Roads.
  { a: CITY_NODE, b: 'roads', sea: 2 },
  { a: 'roads', b: 'holm', sea: 3 },
  { a: 'roads', b: 'blackHolms', sea: 18 },
];

/** Roads leaving the map (labels only). */
export const REGION_EXITS: readonly { name: string; x: number; y: number }[] = [
  { name: 'Coast Road to the North', x: 900, y: 40 },
  { name: 'Assembly Road to Concord', x: 150, y: 70 },
  { name: 'Hill Road to the West', x: 70, y: 640 },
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
  return Math.hypot(a.x - b.x, a.y - b.y) / LAND_PX_PER_HOUR;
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

/**
 * Place names used before the regional map, and where those quests are now (older saves name their place only in the
 * quest's title: "... at the Old Sewers").
 */
export const OLD_PLACE_NAMES: Readonly<Record<string, string>> = {
  'the Old Sewers': 'sewers', 'Mill Road': 'millbrook', 'Briar Farm': 'holm', 'the North Gate': 'northToll', 'Kestrel Ford': 'kestrelFord',
  'the Eastern Woods': 'cuttersCove', 'Hollow Creek': 'hollowCreek', Thornfield: 'thornfield', 'Lantern Hill': 'lanternHill',
  'the Ruined Chapel': 'saintAvel', "Gallow's Pass": 'gallowsGap', 'the Salt Marsh': 'blackHolms', 'the Quarry': 'redstoneQuarry',
  'the Old Watchtower': 'towerSeven', 'Greywater Bridge': 'greywaterBridge', 'Ashford Mine': 'ashfordMine', 'the Sunken Road': 'fallowCross',
  'Raven Hollow': 'ravenHollow', 'the Bone Fields': 'boneFields', 'the High Moor': 'merrow',
};

/** The quest site a quest title names ("... at <place>", or "Survey <place>"), today's names or older ones; null if none. */
export function siteFromTitle(title: string): string | null {
  const t = title.replace(/^Promotion: /, '');
  const at = t.lastIndexOf(' at ');
  const name = (at >= 0 ? t.slice(at + 4) : t.startsWith('Survey ') ? t.slice(7) : '').trim();
  if (!name) return null;
  const site = QUEST_SITES.find((n) => n.name === name);
  return site?.id ?? OLD_PLACE_NAMES[name] ?? null;
}
