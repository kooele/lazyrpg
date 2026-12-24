import { COVERS, LANDS, PROPS, type Look } from '../data/lands';
import { STAT_CONFIG, type StatConfig } from '../data/stats';

/**
 * What a tile is, for the rules (how it looks and what it's called goes by the map's landscape: LANDS):
 *  open ground   – grass, floor (inside, and trodden earth), stone (a mountainside), snow, sand; road and bridge are quicker;
 *                  ash (what a fire leaves), ice (frozen shallows: a thrown unit slides on) and frozenMud only come about in battle
 *  rough ground  – undergrowth and crops (they hide a unit too), rubble (and scree), snowdrift, mud, river (shallow water)
 *  in the way    – tree, rock, wall and building block sight as well; water (deep) and prop (a low obstacle, see PROPS) don't
 */
export type Terrain =
  | 'grass' | 'floor' | 'stone' | 'snow' | 'sand' | 'ash' | 'ice' | 'frozenMud' | 'road' | 'bridge' | 'undergrowth' | 'crops' | 'rubble' | 'snowdrift' | 'mud' | 'river'
  | 'tree' | 'rock' | 'wall' | 'building' | 'water' | 'prop';

/** What can stand between two tiles for units to shelter behind (see COVERS). */
export type CoverKind = 'fence' | 'hedge' | 'log' | 'driftwood' | 'graves' | 'railing' | 'stoneWall' | 'boulders' | 'barricade';

/** Low obstacles that take up a whole tile (terrain 'prop'; see PROPS). */
export type PropKind = 'haystack' | 'cart' | 'well' | 'crates' | 'stump' | 'charredTrunk' | 'boulder' | 'stalagmites' | 'tomb' | 'column' | 'boat';

const COSTS = STAT_CONFIG.movementCosts;

interface TerrainDef {
  name: string;
  /** Movement points to enter the tile (null = impassable). Costs come from stats.json. */
  moveCost: number | null;
  /** Damage reduction (0-1) from projectiles, from any side, for a unit standing there (undergrowth, crops). */
  conceals: number;
  blocksSight: boolean;
  /** Its color on the minimap. */
  color: number;
}

const open = (name: string, color: number, moveCost = COSTS.grass, conceals = 0): TerrainDef => ({ name, moveCost, conceals, blocksSight: false, color });
const solid = (name: string, color: number, blocksSight = true): TerrainDef => ({ name, moveCost: null, conceals: 0, blocksSight, color });

export const TERRAIN: Record<Terrain, TerrainDef> = {
  grass: open('Grass', 0x4f7a3a),
  floor: open('Ground', 0x6e5c45),
  stone: open('Rocky Ground', 0x7d766a),
  snow: open('Snow', 0xc9d6e2),
  sand: open('Sand', 0xc2a36b),
  ash: open('Burnt Ground', 0x3a352e),
  ice: open('Ice', 0xa9d3e6),
  frozenMud: open('Frozen Mud', 0x8a8578),
  road: open('Road', 0x9a8160, COSTS.road),
  bridge: open('Bridge', 0x9a7444, COSTS.road),
  undergrowth: open('Undergrowth', 0x37642f, COSTS.undergrowth, STAT_CONFIG.concealment.undergrowth),
  crops: open('Tall Crops', 0xb59a45, COSTS.crops, STAT_CONFIG.concealment.crops),
  rubble: open('Rubble', 0x8d857a, COSTS.rubble),
  snowdrift: open('Snowdrift', 0xe8f0f7, COSTS.snowdrift),
  mud: open('Mud', 0x5a4a32, COSTS.mud),
  river: open('Shallows', 0x3f7fb8, COSTS.river),
  tree: solid('Tree', 0x1f4a1f),
  rock: solid('Rock', 0x55555c),
  wall: solid('Wall', 0x2e2a26),
  building: solid('Building', 0x8a5a3c),
  water: solid('Deep Water', 0x24508a, false),
  prop: solid('Obstacle', 0x6a5636, false),
};

/** Movement points that make one "tile" of reach (the grass cost). */
export const MOVEMENT_PER_TILE = COSTS.grass;

export interface Point {
  x: number;
  y: number;
}

/** A side of the map: north (top), south, east (right) or west (left). */
export type Side = 'N' | 'S' | 'E' | 'W';
export const SIDES: readonly Side[] = ['N', 'S', 'E', 'W'];
export const OPPOSITE: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/**
 * Cover on the lines between tiles: `north[y][x]` stands between (x, y) and the tile above it, `west[y][x]` between it
 * and the tile to its left. Use coverBetween and setCover.
 */
export interface CoverLines {
  north: (CoverKind | undefined)[][];
  west: (CoverKind | undefined)[][];
}

export interface BattleMap {
  width: number;
  height: number;
  /** tiles[y][x] */
  tiles: Terrain[][];
  /** Fences, walls and the like between tiles (missing: none). */
  cover?: CoverLines;
  /** How high each tile is, in levels: 1 a hill or terrace, 0.5 a slope up to one (missing: all flat). */
  heights?: number[][];
  /** What stands on each 'prop' tile, by tile key. */
  props?: Record<string, PropKind>;
  /** The landscape or place it is (missing: open country). */
  look?: Look;
  /** What broke or burnt during the battle, for the picture: on a tile, or on the line to its north or west. */
  scars?: { x: number; y: number; on: 'tile' | 'north' | 'west'; kind: 'wood' | 'stone' | 'ash' }[];
  /** The side the party came in from; the enemy starts on the opposite one. Missing = W (the left edge). */
  entry?: Side;
  /** Defense: the village's tiles (its yard and fields, inside the fence), which raiders plunder. */
  village?: Point[];
  /** The buildings of a village, the slums or a graveyard (rectangles of `building` tiles), drawn whole. */
  buildings?: Rect[];
  /** Defense: the side the village's road comes in from (the raiders come down it and from the two sides next to it). */
  road?: Side;
}

/** A rectangle of tiles: its top-left corner and size. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The side the party came in from (W on maps made before sides existed). */
export const entrySide = (map: BattleMap): Side => map.entry ?? 'W';

/** The side a team starts on: the party on the map's entry side, the enemy on the opposite one. */
export const teamSide = (map: BattleMap, team: 'player' | 'enemy'): Side => (team === 'player' ? entrySide(map) : OPPOSITE[entrySide(map)]);

/** How many tiles deep the map is seen from `side` (its width from W or E, its height from N or S). */
export const depthFrom = (map: Pick<BattleMap, 'width' | 'height'>, side: Side) => (side === 'W' || side === 'E' ? map.width : map.height);

/** How many tiles in from `side` a tile is (0 = on that edge): the inverse of fromSide's depth. */
export function depthOf(map: Pick<BattleMap, 'width' | 'height'>, side: Side, p: Point): number {
  switch (side) {
    case 'W': return p.x;
    case 'E': return map.width - 1 - p.x;
    case 'N': return p.y;
    case 'S': return map.height - 1 - p.y;
  }
}

/**
 * The tile `depth` tiles in from `side` (0 = on that edge) and `lateral` tiles along it (from the top for W and E,
 * from the left for N and S).
 */
export function fromSide(map: Pick<BattleMap, 'width' | 'height'>, side: Side, depth: number, lateral: number): Point {
  switch (side) {
    case 'W': return { x: depth, y: lateral };
    case 'E': return { x: map.width - 1 - depth, y: lateral };
    case 'N': return { x: lateral, y: depth };
    case 'S': return { x: lateral, y: map.height - 1 - depth };
  }
}

/** The passable tiles in the line `depth` tiles in from `side` (0 = the edge itself). */
export function sideLine(map: BattleMap, side: Side, depth: number): Point[] {
  const across = side === 'W' || side === 'E' ? map.height : map.width;
  return Array.from({ length: across }, (_, i) => fromSide(map, side, depth, i)).filter((p) => passable(map, p.x, p.y));
}

export const key = (x: number, y: number) => `${x},${y}`;
/** The tile a key stands for. */
export const tileOf = (k: string): Point => {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
};
/** Euclidean distance; all skill ranges use this (1.5 reaches diagonal neighbours). */
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const EPS = 1e-6;

/**
 * Is a tile at distance `d` within `range`? Ranges of `rangeRounding.fromRange` (2) and up
 * round the distance to the nearest whole tile, giving rounder, roomier shapes; smaller
 * ranges (1, 1.5) compare exactly so melee reach stays precise.
 */
export function withinRange(d: number, range: number): boolean {
  if (range >= STAT_CONFIG.rangeRounding.fromRange) return Math.round(d) <= range;
  return d <= range + EPS;
}
export const DIRS: Point[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
export const DIRS8: Point[] = [...DIRS, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }];

/** Tiles strictly between two tiles along the straight line joining their centers. */
export function tilesBetween(a: Point, b: Point): Point[] {
  const out: Point[] = [];
  const seen = new Set<string>();
  const n = Math.ceil(dist(a, b) * 8);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = Math.round(a.x + (b.x - a.x) * t);
    const y = Math.round(a.y + (b.y - a.y) * t);
    if ((x === a.x && y === a.y) || (x === b.x && y === b.y) || seen.has(key(x, y))) continue;
    seen.add(key(x, y));
    out.push({ x, y });
  }
  return out;
}

/**
 * Line of sight: nothing that blocks sight (a rock, a tree, a hill higher than both ends) lies strictly between the two
 * tiles. Pass `blocker` to also treat other tiles as blocking (used for line of fire).
 */
export function hasLineOfSight(map: BattleMap, a: Point, b: Point, blocker?: (p: Point) => boolean): boolean {
  const heights = map.heights;
  const over = heights ? Math.max(heightAt(map, a), heightAt(map, b)) + 1 - EPS : 0;
  const blocks = (x: number, y: number) => inBounds(map, x, y)
    && (TERRAIN[map.tiles[y][x]].blocksSight || (heights !== undefined && heights[y][x] >= over) || !!blocker?.({ x, y }));
  const n = Math.ceil(dist(a, b) * 8);
  let lastX = a.x;
  let lastY = a.y;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const fx = a.x + (b.x - a.x) * t;
    const fy = a.y + (b.y - a.y) * t;
    // Where the line runs exactly along a tile edge or through a corner, it slips between the tiles on either side:
    // it's blocked only if every one of them blocks (so a single rock at a diagonal corner doesn't cut the view).
    const edgeX = onEdge(fx);
    const edgeY = onEdge(fy);
    const x0 = edgeX ? Math.floor(fx) : Math.round(fx);
    const y0 = edgeY ? Math.floor(fy) : Math.round(fy);
    if (!edgeX && !edgeY) {
      if (x0 === lastX && y0 === lastY) continue; // still on the tile just looked at
      lastX = x0;
      lastY = y0;
    }
    // (Called for every tile in sight of everyone, so nothing is allocated here.)
    let any = false;
    let open = false;
    for (let x = x0; x <= (edgeX ? x0 + 1 : x0) && !open; x++) {
      for (let y = y0; y <= (edgeY ? y0 + 1 : y0) && !open; y++) {
        if ((x === a.x && y === a.y) || (x === b.x && y === b.y)) continue;
        any = true;
        open = !blocks(x, y);
      }
    }
    if (any && !open) return false;
  }
  return true;
}

/** Is `v` (a sample along a line) exactly halfway between two tile centers? */
function onEdge(v: number): boolean {
  return Math.abs(v - Math.floor(v) - 0.5) < 1e-9;
}

/** Tiles inside a cone of `angleDeg` width pointing from `from` toward `toward`. */
export function coneTiles(map: BattleMap, from: Point, toward: Point, angleDeg: number, radius: number): Point[] {
  const dir = Math.atan2(toward.y - from.y, toward.x - from.x);
  const half = (angleDeg / 2) * (Math.PI / 180) + EPS;
  const out: Point[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (x === from.x && y === from.y) continue;
      if (!withinRange(dist(from, { x, y }), radius)) continue;
      let diff = Math.atan2(y - from.y, x - from.x) - dir;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) <= half) out.push({ x, y });
    }
  }
  return out;
}

export function inBounds(map: BattleMap, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function passable(map: BattleMap, x: number, y: number): boolean {
  return inBounds(map, x, y) && TERRAIN[map.tiles[y][x]].moveCost !== null;
}

/** Passable tiles reachable from `from` (itself included, if passable), ignoring units, as tile keys. */
export function reachableTiles(map: BattleMap, from: Point): Set<string> {
  if (!passable(map, from.x, from.y)) return new Set();
  const seen = new Set([key(from.x, from.y)]);
  const queue: Point[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const d of DIRS) {
      const nx = p.x + d.x;
      const ny = p.y + d.y;
      if (passable(map, nx, ny) && !seen.has(key(nx, ny))) {
        seen.add(key(nx, ny));
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return seen;
}

// ---- heights and cover ----------------------------------------------------------------------

/** How high a tile is, in levels (0 on flat maps and off the map). */
export const heightAt = (map: BattleMap, p: Point): number => map.heights?.[p.y]?.[p.x] ?? 0;

/** The cover standing on the line between two tiles side by side. */
export function coverBetween(map: BattleMap, a: Point, b: Point): CoverKind | undefined {
  const c = map.cover;
  if (!c) return undefined;
  if (a.x === b.x) return c.north[Math.max(a.y, b.y)]?.[a.x];
  return c.west[a.y]?.[Math.max(a.x, b.x)];
}

export const noCover = (width: number, height: number): CoverLines => {
  const lines = () => Array.from({ length: height }, () => Array<CoverKind | undefined>(width).fill(undefined));
  return { north: lines(), west: lines() };
};

/** Put cover on the line between two tiles side by side (undefined: take it away). */
export function setCover(map: BattleMap, a: Point, b: Point, kind: CoverKind | undefined): void {
  map.cover ??= noCover(map.width, map.height);
  if (a.x === b.x) map.cover.north[Math.max(a.y, b.y)][a.x] = kind;
  else map.cover.west[a.y][Math.max(a.x, b.x)] = kind;
}

/** Is there a ledge between two tiles side by side (a full level or more; a slope is half of one)? */
export const ledgeBetween = (map: BattleMap, a: Point, b: Point) => map.heights !== undefined && Math.abs(heightAt(map, a) - heightAt(map, b)) >= 1;

/** Extra Movement to step from `a` to `b` (side by side): climbing over the cover between them, up a ledge or down one. */
export function crossingCost(map: BattleMap, a: Point, b: Point, rules: Pick<StatConfig, 'cover' | 'highGround'> = STAT_CONFIG): number {
  const kind = map.cover && coverBetween(map, a, b);
  const rise = map.heights ? heightAt(map, b) - heightAt(map, a) : 0;
  return (kind ? rules.cover[COVERS[kind].grade].cross : 0) + (rise >= 1 ? rules.highGround.climb : rise <= -1 ? rules.highGround.drop : 0);
}

/** Does cover or a ledge stand between two tiles side by side? Charges stop there, and thrown units hit it (or fall off it). */
export const lineBetween = (map: BattleMap, a: Point, b: Point) => (map.cover !== undefined && coverBetween(map, a, b) !== undefined) || ledgeBetween(map, a, b);

/**
 * Can't a unit step diagonally from `a` to `b` because of cover or a ledge at the corner between them? Any that ends
 * there is in the way, as the corner of a rock would be.
 */
export function cornerInTheWay(map: BattleMap, a: Point, b: Point): boolean {
  if (!map.cover && !map.heights) return false;
  const s = { x: b.x, y: a.y };
  const t = { x: a.x, y: b.y };
  return lineBetween(map, a, s) || lineBetween(map, a, t) || lineBetween(map, s, b) || lineBetween(map, t, b);
}

/** The cover on one side of a tile (a fence on that edge, or a low obstacle on the tile beyond it), if any. */
export function coverOn(map: BattleMap, p: Point, dir: Point): { name: string; grade: 'light' | 'heavy' } | undefined {
  const n = { x: p.x + dir.x, y: p.y + dir.y };
  const kind = coverBetween(map, p, n);
  if (kind) return COVERS[kind];
  const prop = map.tiles[n.y]?.[n.x] === 'prop' ? map.props?.[key(n.x, n.y)] ?? 'boulder' : undefined;
  return prop && { name: PROPS[prop].name, grade: 'heavy' };
}

/**
 * The cover a unit on `to` has against what comes from `from`: what stands on the side of its tile the straight line
 * comes in over, or the better of two when it comes in exactly over the corner.
 */
export function coverAgainst(map: BattleMap, from: Point, to: Point): { name: string; grade: 'light' | 'heavy' } | undefined {
  if (!map.cover && !map.props) return undefined;
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (!dx && !dy) return undefined;
  const across = Math.abs(dx) >= Math.abs(dy) ? coverOn(map, to, { x: Math.sign(dx), y: 0 }) : undefined;
  const along = Math.abs(dy) >= Math.abs(dx) ? coverOn(map, to, { x: 0, y: Math.sign(dy) }) : undefined;
  return across?.grade === 'heavy' || !along ? across : along;
}

/** What a tile's ground is called on this map ("Forest Floor", "Scree", "Haystack"). */
export function terrainName(map: BattleMap, p: Point): string {
  const t = map.tiles[p.y][p.x];
  const prop = t === 'prop' ? map.props?.[key(p.x, p.y)] : undefined;
  return prop ? PROPS[prop].name : LANDS[map.look ?? 'meadow'].ground?.[t] ?? TERRAIN[t].name;
}

/** Movement points to enter a tile of this kind for a unit with these costs of its own (99: it can't). */
export const enterCost = (t: Terrain, costs: Partial<Record<string, number>> = {}) => costs[t] ?? TERRAIN[t].moveCost ?? 99;

/**
 * Walking distance from every passable tile to the nearest of `goals`, in tiles of grass, ignoring units: rough ground,
 * cover and ledges count for what they cost (`light`: for one that all ground is alike to, see Flight), and a step that
 * costs over `most` can't be taken (more than its Movement for a turn). Tiles that can't get there are left out.
 */
export function walkField(map: BattleMap, goals: Iterable<Point>, light = false, most = Infinity): Map<string, number> {
  const { width: W, height: H } = map;
  const best = new Array<number>(W * H).fill(Infinity);
  // Whole numbers of points: a list of tiles for each distance, taken in order.
  const at: number[][] = [];
  const put = (x: number, y: number, c: number) => {
    if (c >= best[y * W + x]) return;
    best[y * W + x] = c;
    (at[c] ??= []).push(y * W + x);
  };
  for (const g of goals) if (passable(map, g.x, g.y)) put(g.x, g.y, 0);
  for (let c = 0; c < at.length; c++) {
    for (const i of at[c] ?? []) {
      if (best[i] < c) continue;
      const p = { x: i % W, y: Math.floor(i / W) };
      // Coming from a neighbour to here costs what this tile does to enter, and what stands between.
      const enter = light ? MOVEMENT_PER_TILE : TERRAIN[map.tiles[p.y][p.x]].moveCost!;
      for (const d of DIRS) {
        const n = { x: p.x + d.x, y: p.y + d.y };
        if (!passable(map, n.x, n.y)) continue;
        const step = enter + (light ? 0 : crossingCost(map, n, p));
        if (step <= most) put(n.x, n.y, c + step);
      }
    }
  }
  const out = new Map<string, number>();
  best.forEach((c, i) => {
    if (c < Infinity) out.set(key(i % W, Math.floor(i / W)), c / MOVEMENT_PER_TILE);
  });
  return out;
}
