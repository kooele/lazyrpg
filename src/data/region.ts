// The Grey Coast: the regional map around Arch City (public/art/region/region.webp, 1254x1040), its places, its roads
// and the paths from them into the wild. Pure data and graph helpers (no Phaser, no game state). Positions are in the
// map image's pixels.
import type { LandId } from './lands';
import type { QuestType } from './types';

/** The party travels from dawn to dusk (hours of the day). */
export const DAWN = 6;
export const DUSK = 20;
/** Hours a quest's battle takes. */
export const BATTLE_HOURS = 2;
/** Map pixels the party covers in an hour on a road (on foot: a carriage is faster, see travelSpeed in game/travel.ts). */
export const LAND_PX_PER_HOUR = 26;
/** Map pixels the party covers in an hour on a path into the wild or a shortcut: rough going, half as fast as a road. */
export const PATH_PX_PER_HOUR = LAND_PX_PER_HOUR / 2;

export type RegionNodeKind = 'city' | 'town' | 'site' | 'fort' | 'junction' | 'sea';

/** What kind of country a quest site is (the enemy rework's groups live by it: docs/plans/world-rework.md). */
export type Habitat = 'city' | 'moor' | 'farmland' | 'forest' | 'hills' | 'mountains' | 'ruin' | 'coast' | 'island' | 'graveyard';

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
  /** The landscapes quests at a quest site are fought in (one of them at random): what the place itself is like. */
  lands?: readonly LandId[];
  /** The country around it, where that's different: raids on its village, and what's met on the way there. */
  around?: readonly LandId[];
  /** A quest site inside Arch City: a 0-day quest (no journey, so no travel bonus). */
  inCity?: boolean;
  /** Only quests of these types are posted here (missing: any). */
  types?: readonly QuestType[];
}

export interface RegionEdge {
  a: string;
  b: string;
  /** The points a road bends at between its ends, from `a` to `b` (image pixels). */
  via?: readonly [number, number][];
  /** A road's name ("the Coast Road"). */
  road?: string;
  /**
   * Off the roads, and slower going (PATH_PX_PER_HOUR): a path into the wild, from a road (`a`) to the quest site at its
   * end (`b`), or a shortcut.
   */
  path?: boolean;
  /** A track across country from one place or road to another (see TRACKS); always a `path`. */
  shortcut?: boolean;
  /** A sea passage, `hours` long (land edges take their length / LAND_PX_PER_HOUR). */
  sea?: number;
  /** Through the city's streets, `hours` long. */
  streets?: number;
}

export const CITY_NODE = 'city';

const N = (id: string, name: string, x: number, y: number, kind: RegionNodeKind, about?: string, label?: RegionNode['label']): RegionNode => ({
  id, name, x, y, kind, ...(about ? { about } : {}), ...(label ? { label } : {}),
});
/** The country each kind of quest site stands in. */
const HABITAT_LANDS: Record<Habitat, readonly LandId[]> = {
  city: ['meadow'], moor: ['moor'], farmland: ['farmland', 'meadow'], forest: ['forest'], hills: ['hills'], mountains: ['mountains'],
  ruin: ['meadow'], coast: ['coast'], island: ['coast'], graveyard: ['moor'],
};
/** What a quest site itself is like, and the country around it, where its habitat doesn't say it all. */
const SITE_LANDS: Record<string, { lands: readonly LandId[]; around?: readonly LandId[] }> = {
  slums: { lands: ['slums'] },
  sewers: { lands: ['sewers'] },
  millbrook: { lands: ['farmland', 'river'] },
  northToll: { lands: ['ruins'] },
  kestrelFord: { lands: ['river'], around: ['river', 'meadow'] },
  thornfield: { lands: ['farmland'], around: ['farmland'] },
  saintAvel: { lands: ['graveyard'] },
  waystone: { lands: ['forest', 'hills'], around: ['forest', 'hills'] },
  gallowsGap: { lands: ['valley'], around: ['valley', 'forest'] },
  ravenHollow: { lands: ['forest', 'valley'], around: ['forest', 'valley'] },
  highPass: { lands: ['mountains', 'valley'], around: ['mountains', 'valley'] },
  boneFields: { lands: ['graveyard', 'moor'] },
  greymoorKeep: { lands: ['ruins'], around: ['moor'] },
  merrow: { lands: ['ruins', 'coast'], around: ['coast'] },
  hollowCreek: { lands: ['river', 'forest'], around: ['forest', 'river'] },
  towerSeven: { lands: ['ruins'], around: ['moor'] },
  oldWatch: { lands: ['ruins', 'hills'], around: ['hills'] },
  redstoneQuarry: { lands: ['mountains'], around: ['hills', 'mountains'] },
  ashfordMine: { lands: ['cave'], around: ['hills'] },
  highcairn: { lands: ['peaks'], around: ['peaks', 'mountains'] },
  eagleCrag: { lands: ['mountains', 'peaks'], around: ['mountains'] },
  dragonsTooth: { lands: ['peaks', 'cave'], around: ['peaks'] },
};
/** A quest site: off the roads, at the end of a path into the wild (or by sea, or in the city). */
const S = (id: string, name: string, x: number, y: number, habitat: Habitat, about: string, label?: RegionNode['label']): RegionNode => {
  const around = SITE_LANDS[id]?.around ?? HABITAT_LANDS[habitat];
  return { ...N(id, name, x, y, 'site', about, label), habitat, lands: SITE_LANDS[id]?.lands ?? HABITAT_LANDS[habitat], around };
};

// Some ids are from older names or places, kept so saves with a party or a quest there still load: bastion (Crossroad),
// kestrelFord (Willow Ford), se1 (the cliff top on the Cliff Road), eastEnd (where the Moor Track meets it).
const PLACES: RegionNode[] = [
  N(CITY_NODE, 'Arch City', 893, 360, 'city', 'The Commonwealth\'s great trade port on the Grey.', 'above'),
  N('roads', 'the Cold Roads', 1045, 350, 'sea', 'The anchorage off the harbour, where the pilots wait.'),
  N('bastion', 'Crossroad', 648, 762, 'fort', 'The fortress holding the only pass through the Southern Range.', 'right'),
  // Small towns on the roads (nothing to do there yet).
  N('crowhaven', 'Crowhaven', 863, 122, 'town', 'A fishing and market town up the Coast Road.', 'right'),
  N('kestrel', 'Kestrel', 428, 165, 'town', 'A river town on the Assembly Road, where the grain barges load.', 'above'),
  N('arlenn', 'Arlenn', 315, 474, 'town', 'A hill town of shepherds and miners on the Hill Road.', 'above'),
  // Where roads meet, and where the ones that lead off the map stop (nothing to see).
  N('hillFork', 'the fork below Kestrel', 421, 246, 'junction'),
  N('marchFork', 'the March fork', 664, 590, 'junction'),
  N('se1', 'the cliff top', 990, 519, 'junction'),
  N('hillEnd', 'the western hills', 167, 413, 'junction'),
  N('forestEnd', 'the old forest', 199, 630, 'junction'),
  N('passEnd', 'the top of the pass', 648, 905, 'junction'),
  N('westEnd', 'the foot of the mountains', 465, 753, 'junction'),
  N('eastEnd', 'the sea cliffs', 952, 645, 'junction'),
  N('cliffEnd', 'the southern cliffs', 990, 684, 'junction'),
  // Quest sites in the city: no journey (0 days). Low-level bandits in the slums; rats and slimes in the sewers.
  {
    ...S('slums', 'the Arch City Slums', 850, 398, 'city', 'Shanties outside the outer wall, where bandits hide among the poor.', 'left'),
    mapName: 'Slums', inCity: true, types: ['subjugation', 'explore', 'assault'],
  },
  {
    ...S('sewers', 'the Arch City Sewers', 936, 372, 'city', 'The tunnels under the streets, full of rats and worse.', 'right'),
    mapName: 'Sewers', inCity: true, types: ['subjugation', 'explore', 'assault'],
  },
  // Quest sites by land: none on a road, each down a path from the nearest one (the last leg of the way).
  S('millbrook', 'Millbrook', 796, 322, 'farmland', 'Watermills and granaries on the river bank, a morning from the gate.', 'left'),
  S('northToll', 'the North Toll', 820, 222, 'ruin', 'An old toll house on a lane the Coast Road left behind.', 'left'),
  S('kestrelFord', 'Willow Ford', 742, 283, 'farmland', 'The old ford on the river, upstream of the city.', 'left'),
  S('thornfield', 'Thornfield', 726, 420, 'farmland', 'Hedged fields where the farms give way to the March.', 'left'),
  S('fallowCross', 'Fallow Cross', 590, 640, 'moor', "Where the old drovers' tracks cross, out in the open March.", 'left'),
  S('saintAvel', "Saint Avel's Chapel", 545, 530, 'graveyard', 'A pilgrim chapel and its graveyard on a rise south of the Arlenn road.'),
  S('lanternHill', 'Lantern Hill', 692, 24, 'hills', 'A beacon hill above the North Road, its lantern long dark.'),
  S('waystone', 'the Waystone', 448, 330, 'hills', 'A standing stone in the woods east of the Hill Road.', 'right'),
  S('gallowsGap', "Gallow's Gap", 232, 383, 'hills', 'A wooded gap between the western hills, north of the road.', 'right'),
  S('ravenHollow', 'Raven Hollow', 203, 552, 'forest', 'A dark valley of old forest south-west of Arlenn.', 'left'),
  S('highPass', 'the High Pass', 604, 812, 'mountains', 'The old way over the Southern Range, above the road through the pass.', 'left'),
  S('boneFields', 'the Bone Fields', 500, 686, 'graveyard', 'The old battlefield below the mountains, west of Crossroad.', 'left'),
  S('greymoorKeep', 'Greymoor Keep', 868, 726, 'ruin', 'An abandoned keep on the moor east of Crossroad.', 'left'),
  S('cuttersCove', "Cutter's Cove", 1035, 537, 'coast', 'A smugglers\' inlet below the cliffs south of the harbour.', 'right'),
  S('saltings', 'the Saltings', 935, 262, 'coast', 'Tidal flats and salt pans north of the harbour.', 'right'),
  S('merrow', 'Merrow', 1035, 700, 'ruin', 'A ruined port on the coast, abandoned to the sea.', 'left'),
  S('hollowCreek', 'Hollow Creek', 622, 148, 'forest', 'A wooded creek north of the river.'),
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
 * The roads, traced from the map image: each runs from one place to the next through `via`, the points it bends at
 * (image pixels, from `a` to `b`; straight through a town or the city). No quest site is on one: see WILD.
 */
const ROADS: { road: string; a: string; b: string; via: Pt[] }[] = [
  { road: 'the Coast Road', a: CITY_NODE, b: 'crowhaven', via: [[909, 300], [903, 280], [877, 219], [875, 204], [878, 185], [878, 169], [867, 143]] },
  {
    road: 'the North Road', a: 'crowhaven', b: 'kestrel', via: [
      [840, 119], [808, 110], [701, 74], [630, 35], [599, 21], [581, 19], [533, 24],
      [538, 40], [533, 50], [523, 56], [508, 61], [435, 116], [433, 123], [433, 143],
    ],
  },
  // The Assembly Road joins the Hill Road just south of Kestrel.
  {
    road: 'the Assembly Road', a: CITY_NODE, b: 'hillFork', via: [
      [828, 368], [702, 357], [649, 335], [569, 295], [496, 250], [485, 234], [473, 228], [467, 228], [455, 235], [439, 249],
    ],
  },
  { road: 'the Hill Road', a: 'kestrel', b: 'hillFork', via: [[420, 182], [423, 214]] },
  {
    road: 'the Hill Road', a: 'hillFork', b: 'arlenn', via: [
      [412, 260], [391, 287], [380, 298], [374, 310], [375, 325], [387, 343], [389, 352], [388, 364], [379, 386], [366, 401], [350, 413], [342, 422],
    ],
  },
  { road: 'the Hill Road', a: 'arlenn', b: 'hillEnd', via: [[294, 475], [274, 473], [248, 467], [230, 454], [219, 438], [203, 425], [189, 418]] },
  { road: 'the Forest Road', a: 'arlenn', b: 'forestEnd', via: [[313, 517], [306, 532], [292, 543], [267, 552], [250, 564], [240, 576], [236, 589], [228, 596], [218, 612]] },
  {
    road: 'the Arlenn road', a: 'arlenn', b: 'marchFork', via: [
      [335, 476], [362, 475], [404, 467], [450, 461], [507, 459], [538, 470], [570, 490], [579, 493], [601, 513], [612, 528], [617, 540],
    ],
  },
  {
    road: 'the South Road', a: CITY_NODE, b: 'marchFork', via: [
      [851, 405], [815, 430], [797, 447], [771, 460], [756, 474], [740, 482], [730, 491], [723, 501], [717, 528], [706, 548],
    ],
  },
  { road: 'the South Road', a: 'marchFork', b: 'bastion', via: [[661, 611], [665, 647], [654, 683], [652, 739]] },
  { road: 'the Pass Road', a: 'bastion', b: 'passEnd', via: [[654, 798], [654, 824], [648, 841]] },
  { road: 'the West Track', a: 'bastion', b: 'westEnd', via: [[611, 761], [580, 764], [562, 760], [537, 761], [511, 755], [485, 752]] },
  { road: 'the Moor Track', a: 'bastion', b: 'eastEnd', via: [[684, 747], [714, 729], [744, 716], [754, 703], [769, 694], [781, 681], [796, 673], [808, 668], [830, 665], [839, 661], [881, 656], [905, 650], [916, 648], [940, 649]] },
  // The Cliff Road goes on down the coast, past the end of the Moor Track, to the headland Merrow stands on.
  { road: 'the Cliff Road', a: CITY_NODE, b: 'se1', via: [[902, 427], [925, 461], [931, 466], [956, 477], [961, 485], [978, 499]] },
  { road: 'the Cliff Road', a: 'se1', b: 'eastEnd', via: [[992, 528], [989, 545], [991, 550], [995, 567], [993, 578], [995, 590], [1000, 600], [1000, 614], [998, 621], [985, 634], [962, 644]] },
  { road: 'the Cliff Road', a: 'eastEnd', b: 'cliffEnd', via: [[962, 649], [983, 659], [991, 675]] },
];

/** Where a track leaves a road between two places: a turn-off of its own (its name, and about where on the map). */
interface TurnOff { id: string; name: string; at: Pt }

/**
 * Shortcuts: tracks across country between places the roads only join the long way round, traced from the fainter
 * tracks on the map image where it has one. They are paths (rough going), so the roads stay the quicker way between
 * the city and the towns. Each end is a place, a junction (`<site>Turn`: the turn-off for a site) or a new turn-off.
 */
const TRACKS: { a: string | TurnOff; b: string | TurnOff; via?: Pt[] }[] = [
  // Along the river's south bank, and over the old ford to the country north of it.
  { a: 'millbrook', b: 'kestrelFord', via: [[790, 318], [775, 311], [759, 303], [746, 300]] },
  { a: 'kestrelFord', b: 'northToll', via: [[750, 272], [772, 258], [800, 243]] },
  { a: 'kestrelFord', b: 'hollowCreek', via: [[731, 275], [705, 262], [690, 248], [672, 236], [655, 213], [641, 183]] },
  // Field lanes from the Assembly Road to the edge of the March.
  { a: 'thornfield', b: 'kestrelFordTurn', via: [[744, 404], [741, 381]] },
  {
    a: { id: 'marchTrack', name: 'the turn-off for the March', at: [510, 460] }, b: { id: 'droversTurn', name: "the drovers' turn-off", at: [684, 351] },
    via: [[540, 452], [575, 438], [600, 428], [612, 421], [628, 425], [640, 417], [650, 412], [660, 400], [672, 377]],
  },
  // The old drovers' tracks across the March, which meet at Fallow Cross, and the one to the signal tower.
  { a: 'fallowCross', b: 'saintAvel', via: [[572, 618], [560, 585], [552, 558]] },
  { a: 'fallowCross', b: 'boneFields', via: [[578, 668], [562, 695], [545, 711], [527, 702]] },
  { a: 'marchFork', b: 'towerSeven', via: [[674, 594], [698, 588], [715, 590], [732, 601]] },
  // The West Track goes on along the foot of the mountains to the Forest Road.
  { a: 'westEnd', b: 'forestEnd', via: [[440, 751], [420, 752], [410, 757], [398, 747], [385, 741], [350, 726], [330, 714], [310, 704], [298, 698], [278, 694], [258, 690], [240, 679], [228, 678], [212, 662]] },
  // The western hills: over the ridge from the mine, and from Kestrel's fields and the hill fort to the quarry.
  { a: 'ashfordMine', b: 'ravenHollow', via: [[150, 498], [172, 515], [190, 533]] },
  { a: 'oldWatch', b: 'redstoneQuarry', via: [[140, 150], [118, 181], [104, 187], [107, 200], [116, 213], [128, 224]] },
  { a: 'oldWatchTurn', b: 'redstoneQuarry', via: [[400, 183], [365, 212], [347, 228], [300, 238], [245, 237], [213, 250], [183, 252], [160, 238]] },
];

/** The quest sites by land: each is reached by a path from the nearest point of a road (a turn-off there). */
const WILD = PLACES.filter((n) => n.kind === 'site' && !n.inCity && n.habitat !== 'island').map((n) => n.id);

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
 * places off the roads, the shortcuts across country, the sea lanes and the city's streets.
 */
function buildMap(): { nodes: RegionNode[]; edges: RegionEdge[] } {
  const nodes = [...PLACES];
  const at = (id: string): Pt => {
    const n = nodes.find((x) => x.id === id);
    if (!n) throw new Error(`region.ts: unknown place "${id}"`);
    return [n.x, n.y];
  };
  const roads: RegionEdge[] = ROADS.map((r) => ({ a: r.a, b: r.b, via: r.via, road: r.road }));
  /** The junction on the road nearest `p`: the end of a road if it's right there, else a new turn-off, which splits the road in two. */
  const turnOff = (p: Pt, id: string, name: string): string => {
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
    if (near >= 0) return near === 0 ? e.a : e.b;
    nodes.push({ id, name, x: Math.round(best.at[0]), y: Math.round(best.at[1]), kind: 'junction' });
    const before = pts.slice(1, seg), after = pts.slice(seg, pts.length - 1);
    roads.splice(roads.indexOf(e), 1, { a: e.a, b: id, via: before, road: e.road }, { a: id, b: e.b, via: after, road: e.road });
    return id;
  };
  const paths: RegionEdge[] = WILD.map((site) => ({
    a: turnOff(at(site), `${site}Turn`, `the turn-off for ${nodes.find((x) => x.id === site)!.name}`), b: site, path: true,
  }));
  const end = (x: string | TurnOff) => (typeof x === 'string' ? x : turnOff(x.at, x.id, x.name));
  const tracks: RegionEdge[] = TRACKS.map((t) => ({ a: end(t.a), b: end(t.b), via: t.via, path: true, shortcut: true }));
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
  return { nodes, edges: [...streets, ...roads, ...paths, ...tracks, ...sea] };
}

const MAP = buildMap();
export const REGION_NODES: readonly RegionNode[] = MAP.nodes;
export const REGION_EDGES: readonly RegionEdge[] = MAP.edges;

/** Roads leaving the map (labels only), and which edge of the map they leave by. */
export const REGION_EXITS: readonly { name: string; x: number; y: number; edge: 'top' | 'left' | 'bottom' }[] = [
  { name: 'Coast Road to the North', x: 875, y: 0, edge: 'top' },
  { name: 'Assembly Road to Concord', x: 487, y: 0, edge: 'top' },
  { name: 'Hill Road to the West', x: 0, y: 340, edge: 'left' },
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
 * Sites inside the city are 0 days: there's no journey. `speed`: how much faster than usual the party travels.
 */
export function tripDays(id: string, speed = 1): number {
  if (regionNode(id).inCity) return 0;
  const h = hoursFromCity(id) / speed;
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

/** Quest sites, nearest first (see hoursFromCity). */
export const QUEST_SITES: readonly RegionNode[] = REGION_NODES.filter((n) => n.kind === 'site').sort((a, b) => hoursFromCity(a.id) - hoursFromCity(b.id));

/** The country around a place: a quest site's own, or for a town or a stretch of road that of the nearest site by land. */
export function landsAround(id: string): readonly LandId[] {
  const n = regionNode(id);
  if (n.around) return n.around;
  const sites = QUEST_SITES.filter((s) => !s.inCity && s.habitat !== 'island');
  return sites.reduce((a, b) => (Math.hypot(b.x - n.x, b.y - n.y) < Math.hypot(a.x - n.x, a.y - n.y) ? b : a)).around!;
}

/** The quest site a quest title names ("... at <place>", or "Survey <place>"); null if none. */
export function siteFromTitle(title: string): string | null {
  const t = title.replace(/^Promotion: /, '');
  const at = t.lastIndexOf(' at ');
  const name = (at >= 0 ? t.slice(at + 4) : t.startsWith('Survey ') ? t.slice(7) : '').trim();
  if (!name) return null;
  const site = QUEST_SITES.find((n) => n.name === name);
  return site?.id ?? null;
}
