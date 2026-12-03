import { STAT_CONFIG } from '../data/stats';
import type { Rng } from './character';

/** Field terrain, and a hideout's (Assault): ground to walk on (it costs what grass does) and walls. */
export type Terrain = 'grass' | 'forest' | 'river' | 'rock' | 'water' | 'floor' | 'wall';

const COSTS = STAT_CONFIG.movementCosts;

/**
 * moveCost = Movement points to enter the tile (null = impassable). Costs come from stats.json.
 * projectileCover = damage reduction (0-1) from projectiles for a unit standing there (forest).
 */
export const TERRAIN: Record<Terrain, { name: string; moveCost: number | null; projectileCover: number; blocksSight: boolean; color: number }> = {
  grass: { name: 'Grass', moveCost: COSTS.grass, projectileCover: 0, blocksSight: false, color: 0x4f7a3a },
  forest: { name: 'Forest', moveCost: COSTS.forest, projectileCover: STAT_CONFIG.forestProjectileReduction, blocksSight: false, color: 0x2f5a2c },
  river: { name: 'River', moveCost: COSTS.river, projectileCover: 0, blocksSight: false, color: 0x3f7fb8 },
  rock: { name: 'Rock', moveCost: null, projectileCover: 0, blocksSight: true, color: 0x6b6b72 },
  water: { name: 'Deep Water', moveCost: null, projectileCover: 0, blocksSight: false, color: 0x24508a },
  floor: { name: 'Ground', moveCost: COSTS.grass, projectileCover: 0, blocksSight: false, color: 0x6e5c45 },
  wall: { name: 'Wall', moveCost: null, projectileCover: 0, blocksSight: true, color: 0x2e2a26 },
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

export interface BattleMap {
  width: number;
  height: number;
  /** tiles[y][x] */
  tiles: Terrain[][];
  /** The side the party came in from; the enemy starts on the opposite one. Missing = W (the left edge). */
  entry?: Side;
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
 * Line of sight: nothing that blocks sight (rock) lies strictly between the two tiles.
 * Pass `blocker` to also treat other tiles as blocking (used for line of fire).
 */
export function hasLineOfSight(map: BattleMap, a: Point, b: Point, blocker?: (p: Point) => boolean): boolean {
  const blocks = (p: Point) => inBounds(map, p.x, p.y) && (TERRAIN[map.tiles[p.y][p.x]].blocksSight || !!blocker?.(p));
  const isEnd = (p: Point) => (p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y);
  const n = Math.ceil(dist(a, b) * 8);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const fx = a.x + (b.x - a.x) * t;
    const fy = a.y + (b.y - a.y) * t;
    // Where the line runs exactly along a tile edge or through a corner, it slips between the tiles on either side:
    // it's blocked only if every one of them blocks (so a single rock at a diagonal corner doesn't cut the view).
    const xs = onEdge(fx) ? [Math.floor(fx), Math.ceil(fx)] : [Math.round(fx)];
    const ys = onEdge(fy) ? [Math.floor(fy), Math.ceil(fy)] : [Math.round(fy)];
    const cells: Point[] = [];
    for (const x of xs) for (const y of ys) if (!isEnd({ x, y })) cells.push({ x, y });
    if (cells.length && cells.every(blocks)) return false;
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

/**
 * Random battlefield, with the party coming in from `entry` (W, the left edge, by default) and the enemy from the
 * opposite side. The 3 lines of tiles along both of those edges never contain impassable terrain so both teams always
 * have room to deploy, a river (most of the time) winds across the way between them, and every passable tile is
 * guaranteed to be connected. Laid out as if the party came from the west, then turned to face `entry`.
 */
export function generateMap(rng: Rng, width = STAT_CONFIG.map.width, height = STAT_CONFIG.map.height, entry: Side = 'W'): BattleMap {
  const across = entry === 'N' || entry === 'S';
  const west = generateWestMap(rng, across ? height : width, across ? width : height);
  if (entry === 'W') return { ...west, entry };
  // Turn the west-facing layout: its x runs from the party's side to the enemy's, its y along the party's edge.
  const tiles: Terrain[][] = Array.from({ length: height }, () => Array<Terrain>(width).fill('grass'));
  for (let d = 0; d < west.width; d++) {
    for (let l = 0; l < west.height; l++) {
      const p = fromSide({ width, height }, entry, d, l);
      tiles[p.y][p.x] = west.tiles[l][d];
    }
  }
  return { width, height, tiles, entry };
}

/**
 * A hideout (Assault): long and thin, `length` tiles deep from the entrance on side `entry` and `width` across.
 * Walled all round but for the entrance, a 3-tile gap in the middle of the `entry` end (the only way in or out:
 * `exits`). Inside, 2-3 walls run across with a 2-tile chokepoint each, cutting it into chambers, and the cave walls
 * are ragged, with the odd pillar. Every floor tile is reachable from the entrance.
 */
export function generateHideoutMap(rng: Rng, length: number, width: number, entry: Side): { map: BattleMap; exits: Set<string> } {
  const across = entry === 'N' || entry === 'S';
  const W = across ? width : length;
  const H = across ? length : width;
  const mid = Math.floor(width / 2);
  const gate = [mid - 1, mid, mid + 1];
  for (let attempt = 0; attempt < 200; attempt++) {
    // Laid out with depth d from the entrance and lane l across, then placed with fromSide.
    const t: Terrain[][] = Array.from({ length }, () => Array<Terrain>(width).fill('wall'));
    for (let d = 1; d < length - 1; d++) for (let l = 1; l < width - 1; l++) t[d][l] = 'floor';
    for (const l of gate) t[0][l] = 'floor';
    // Ragged cave walls: the odd floor tile along the sides walled in (never near the entrance).
    for (let d = 4; d < length - 1; d++) {
      for (const l of [1, width - 2]) if (rng() < 0.3) t[d][l] = 'wall';
    }
    // Walls across, each with a 2-tile gap (the chokepoints), spread along the length.
    const cuts = 2 + Math.floor(rng() * 2);
    const keep = new Set<string>();
    for (let c = 0; c < cuts; c++) {
      const d = Math.round(length * (0.25 + (0.6 * (c + 0.5)) / cuts + (rng() - 0.5) * 0.08));
      const gap = 1 + Math.floor(rng() * (width - 3));
      for (let l = 1; l < width - 1; l++) t[d][l] = l === gap || l === gap + 1 ? 'floor' : 'wall';
      for (const l of [gap, gap + 1]) for (const dd of [d - 1, d, d + 1]) keep.add(key(dd, l));
    }
    // Pillars: a few single wall tiles in the chambers, never in front of a chokepoint or near the entrance.
    const pillars = Math.round((length * width) / 60);
    for (let i = 0; i < pillars; i++) {
      const d = 5 + Math.floor(rng() * (length - 7));
      const l = 2 + Math.floor(rng() * (width - 4));
      if (!keep.has(key(d, l))) t[d][l] = 'wall';
    }
    const map: BattleMap = { width: W, height: H, tiles: Array.from({ length: H }, () => Array<Terrain>(W).fill('wall')), entry };
    for (let d = 0; d < length; d++) for (let l = 0; l < width; l++) {
      const p = fromSide(map, entry, d, l);
      map.tiles[p.y][p.x] = t[d][l];
    }
    const exits = new Set(gate.map((l) => fromSide(map, entry, 0, l)).map((p) => key(p.x, p.y)));
    let floor = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (passable(map, x, y)) floor++;
    if (reachableTiles(map, fromSide(map, entry, 0, mid)).size === floor) return { map, exits };
  }
  // Fallback: one long hall.
  const map: BattleMap = { width: W, height: H, tiles: Array.from({ length: H }, () => Array<Terrain>(W).fill('floor')), entry };
  return { map, exits: new Set(gate.map((l) => fromSide(map, entry, 0, l)).map((p) => key(p.x, p.y))) };
}

/** generateMap's layout with the party in the west: the 3 leftmost and rightmost columns stay open. */
function generateWestMap(rng: Rng, width: number, height: number): BattleMap {
  // Terrain density was tuned on a 12x9 map; scale the number of clusters with the area.
  const density = (width * height) / (12 * 9);
  const n = (base: number) => Math.max(1, Math.round(base * density));
  for (let attempt = 0; attempt < 200; attempt++) {
    const tiles: Terrain[][] = Array.from({ length: height }, () => Array<Terrain>(width).fill('grass'));
    const place = (terrain: Terrain, clusters: number, size: number, allowEdges: boolean) => {
      for (let c = 0; c < clusters; c++) {
        let x = Math.floor(rng() * width);
        let y = Math.floor(rng() * height);
        for (let i = 0; i < size; i++) {
          const edge = x < 3 || x >= width - 3;
          if (inBounds({ width, height, tiles }, x, y) && (allowEdges || !edge)) tiles[y][x] = terrain;
          const d = DIRS[Math.floor(rng() * 4)];
          x += d.x;
          y += d.y;
        }
      }
    };
    place('forest', n(4), 5, true);
    // A river winding from top to bottom through the middle of the map (most of the time).
    if (rng() < 0.75) {
      let x = Math.floor(width * 0.35 + rng() * width * 0.3);
      for (let y = 0; y < height; y++) {
        tiles[y][x] = 'river';
        const r = rng();
        const nx = r < 0.25 ? x - 1 : r > 0.75 ? x + 1 : x;
        if (nx !== x && nx >= 4 && nx < width - 4) {
          x = nx;
          tiles[y][x] = 'river'; // keep the river connected when it bends
        }
      }
    }
    place('rock', n(3), 3, false);
    if (rng() < 0.4) place('water', n(1), 5, false);

    const map: BattleMap = { width, height, tiles };
    let total = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (passable(map, x, y)) total++;
    if (reachableTiles(map, { x: 0, y: 0 }).size === total) return map;
  }
  // Fallback: open field.
  return { width, height, tiles: Array.from({ length: height }, () => Array<Terrain>(width).fill('grass')) };
}
