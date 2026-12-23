import { STAT_CONFIG } from '../data/stats';
import type { Rng } from './character';

/**
 * Field terrain, a hideout's (Assault: ground to walk on, costing what grass does, and walls), a village's (Defense:
 * buildings, which block like rock, and barricades, fences and palisades that are slow to climb and give cover) and a
 * tournament ground's (showmatches: sand, costing what grass does, inside walls, with barricades and pillars).
 */
export type Terrain = 'grass' | 'forest' | 'river' | 'rock' | 'water' | 'floor' | 'wall' | 'building' | 'barricade' | 'road' | 'sand';

const COSTS = STAT_CONFIG.movementCosts;

/** A barricade's damage reduction for a unit standing on it: from projectiles, and from every other hit. */
export const BARRICADE_COVER = { projectile: 0.3, melee: 0.15 };

/**
 * moveCost = Movement points to enter the tile (null = impassable). Costs come from stats.json.
 * projectileCover = damage reduction (0-1) from projectiles for a unit standing there (forest, barricade);
 * meleeCover = the same from every other hit (barricade).
 */
export const TERRAIN: Record<Terrain, { name: string; moveCost: number | null; projectileCover: number; meleeCover: number; blocksSight: boolean; color: number }> = {
  grass: { name: 'Grass', moveCost: COSTS.grass, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0x4f7a3a },
  forest: { name: 'Forest', moveCost: COSTS.forest, projectileCover: STAT_CONFIG.forestProjectileReduction, meleeCover: 0, blocksSight: false, color: 0x2f5a2c },
  river: { name: 'River', moveCost: COSTS.river, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0x3f7fb8 },
  rock: { name: 'Rock', moveCost: null, projectileCover: 0, meleeCover: 0, blocksSight: true, color: 0x6b6b72 },
  water: { name: 'Deep Water', moveCost: null, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0x24508a },
  floor: { name: 'Ground', moveCost: COSTS.grass, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0x6e5c45 },
  wall: { name: 'Wall', moveCost: null, projectileCover: 0, meleeCover: 0, blocksSight: true, color: 0x2e2a26 },
  building: { name: 'Building', moveCost: null, projectileCover: 0, meleeCover: 0, blocksSight: true, color: 0x8a5a3c },
  road: { name: 'Road', moveCost: COSTS.road, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0x9a8160 },
  barricade: { name: 'Barricade', moveCost: COSTS.barricade, projectileCover: BARRICADE_COVER.projectile, meleeCover: BARRICADE_COVER.melee, blocksSight: false, color: 0xa08050 },
  sand: { name: 'Sand', moveCost: COSTS.grass, projectileCover: 0, meleeCover: 0, blocksSight: false, color: 0xc2a36b },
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
  /** Defense: the village's tiles (its yard and fields, inside the fence), which raiders plunder. */
  village?: Point[];
  /** Defense: the village's buildings (rectangles of `building` tiles), drawn as whole houses. */
  buildings?: Rect[];
  /** Defense: the side the village's road comes in from (the raiders come down it and from the two sides next to it). */
  road?: Side;
  /** A showmatch's tournament ground (barricades stand on sand). */
  arena?: boolean;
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
  const blocks = (x: number, y: number) => inBounds(map, x, y) && (TERRAIN[map.tiles[y][x]].blocksSight || !!blocker?.({ x, y }));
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

/** Tiles of open yard a village house keeps from the fence and from other houses. */
export const BUILDING_SPACE = 1;

/**
 * A village (Defense) on a `size`-square map: a fence ring round a `yard`-square yard, with a 2-tile gap near the
 * middle of each side and the odd broken stretch, and 2-4 houses (2x2, 3x2 or 2x3) standing at least `space` tiles of
 * yard (default `BUILDING_SPACE`) from the fence and from each other. A 2-tile dirt road comes in from one random side,
 * from the map edge through that side's gap to the middle of the yard. The yard sits in the middle of the map, moved
 * `shift` tiles away from the road (toward the side the raiders don't come from). The village is the yard's open
 * tiles (road included). Woods and rocks dot the countryside, kept 2 tiles clear of the fence. Every passable tile is
 * reachable.
 */
export function generateVillageMap(rng: Rng, size: number, yard = 10, space = BUILDING_SPACE, shift = 0): BattleMap {
  const base = Math.floor((size - yard) / 2) - 1; // the fence, before the shift
  for (let attempt = 0; attempt < 200; attempt++) {
    // The road's side first: the yard moves away from it.
    const road = SIDES[Math.floor(rng() * 4)];
    const dx = road === 'W' ? shift : road === 'E' ? -shift : 0;
    const dy = road === 'N' ? shift : road === 'S' ? -shift : 0;
    const lx = base + dx;
    const ly = base + dy;
    const hx = lx + yard + 1;
    const hy = ly + yard + 1;
    const inYard = (x: number, y: number) => x > lx && x < hx && y > ly && y < hy;
    const nearRing = (x: number, y: number) => x >= lx - 2 && x <= hx + 2 && y >= ly - 2 && y <= hy + 2;
    const tiles: Terrain[][] = Array.from({ length: size }, () => Array<Terrain>(size).fill('grass'));
    // The countryside: woods and rocks, kept clear of the village and its approaches.
    const density = (size * size) / (12 * 9);
    const place = (terrain: Terrain, clusters: number, len: number) => {
      for (let c = 0; c < clusters; c++) {
        let x = Math.floor(rng() * size);
        let y = Math.floor(rng() * size);
        for (let i = 0; i < len; i++) {
          if (x >= 0 && y >= 0 && x < size && y < size && !nearRing(x, y)) tiles[y][x] = terrain;
          const d = DIRS[Math.floor(rng() * 4)];
          x += d.x;
          y += d.y;
        }
      }
    };
    place('forest', Math.max(1, Math.round(4 * density)), 5);
    place('rock', Math.max(1, Math.round(2 * density)), 3);
    // The fence, with a gap near the middle of each side (shifted a little) and the odd broken stretch.
    const gaps = new Set<string>();
    const gapOn: Record<Side, number> = { N: 0, S: 0, E: 0, W: 0 };
    for (const side of ['N', 'S', 'W', 'E'] as const) {
      const along = side === 'N' || side === 'S' ? lx : ly; // the gap runs along x on N/S, along y on W/E
      const at = along + Math.floor((yard - 2) / 2) + Math.floor(rng() * 3);
      gapOn[side] = at;
      for (const t of [at, at + 1]) {
        const p = side === 'N' ? { x: t, y: ly } : side === 'S' ? { x: t, y: hy } : side === 'W' ? { x: lx, y: t } : { x: hx, y: t };
        gaps.add(key(p.x, p.y));
      }
    }
    // The road: from the map edge on its side, through its gap, to the middle of the yard.
    const mid = Math.floor(size / 2) + (road === 'N' || road === 'S' ? dy : dx);
    const len = road === 'N' || road === 'W' ? mid : size - 1 - mid;
    for (const lane of [gapOn[road], gapOn[road] + 1]) {
      for (let d = 0; d <= len; d++) {
        const p = road === 'N' ? { x: lane, y: d } : road === 'S' ? { x: lane, y: size - 1 - d } : road === 'W' ? { x: d, y: lane } : { x: size - 1 - d, y: lane };
        tiles[p.y][p.x] = 'road';
        gaps.add(key(p.x, p.y));
      }
    }
    for (let y = ly; y <= hy; y++) for (let x = lx; x <= hx; x++) {
      const ring = x === lx || x === hx || y === ly || y === hy;
      if (ring && !gaps.has(key(x, y)) && rng() > 0.1) tiles[y][x] = 'barricade';
    }
    // Houses: 2-4 of them, with BUILDING_SPACE tiles of yard between them and the fence, and between each other.
    const want = 2 + Math.floor(rng() * 3);
    const inner = { x: lx + 1 + space, y: ly + 1 + space, span: yard - 2 * space }; // where a house may stand
    const built: Rect[] = [];
    for (let tries = 0; tries < 120 && built.length < want; tries++) {
      const shape = [{ w: 2, h: 2 }, { w: 3, h: 2 }, { w: 2, h: 3 }][Math.floor(rng() * 3)];
      const { w, h } = shape;
      const span = inner.span;
      if (w > span || h > span) continue;
      const x = inner.x + Math.floor(rng() * (span - w + 1));
      const y = inner.y + Math.floor(rng() * (span - h + 1));
      const gap = space;
      if (built.some((b) => x < b.x + b.w + gap && b.x < x + w + gap && y < b.y + b.h + gap && b.y < y + h + gap)) continue;
      let onRoad = false; // a house keeps the road clear, with a tile of yard beside it
      for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) if (tiles[yy]?.[xx] === 'road') onRoad = true;
      if (onRoad) continue;
      built.push({ x, y, w, h });
    }
    if (built.length < 2) continue;
    for (const b of built) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) tiles[y][x] = 'building';
    const map: BattleMap = { width: size, height: size, tiles };
    let total = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (passable(map, x, y)) total++;
    if (!passable(map, 0, 0) || reachableTiles(map, { x: 0, y: 0 }).size !== total) continue;
    const village: Point[] = [];
    for (let y = ly + 1; y < hy; y++) for (let x = lx + 1; x < hx; x++) if (inYard(x, y) && (tiles[y][x] === 'grass' || tiles[y][x] === 'road')) village.push({ x, y });
    return { ...map, village, buildings: built, road };
  }
  // Fallback: an open field with an unfenced yard in the middle.
  const tiles = Array.from({ length: size }, () => Array<Terrain>(size).fill('grass'));
  const village: Point[] = [];
  for (let y = base + 1; y <= base + yard; y++) for (let x = base + 1; x <= base + yard; x++) village.push({ x, y });
  return { width: size, height: size, tiles, village, buildings: [] };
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

/**
 * A showmatch's tournament ground, `width` x `height` tiles: an oval of sand inside the stands (walls), with a gate in
 * the middle of each end, where the party (from `entry`) and its rivals (from the opposite end) come in. The cover is
 * the same on both halves (mirrored), so neither side has the better ground; one of a few layouts, picked at random:
 * stone pillars on the flanks with a stack of barricades in the middle, a plinth in the middle with barricades on the
 * flanks, or barricades only.
 */
export function generateArenaMap(rng: Rng, width: number, height: number, entry: Side = 'W'): BattleMap {
  const across = entry === 'N' || entry === 'S';
  // Laid out with depth d from the party's gate and lane l across, then placed with fromSide.
  const L = across ? height : width;
  const A = across ? width : height;
  const t: Terrain[][] = Array.from({ length: L }, () => Array<Terrain>(A).fill('wall'));
  const rx = L / 2 - 1;
  const ry = A / 2 - 1;
  for (let d = 0; d < L; d++) {
    for (let l = 0; l < A; l++) {
      const u = (d + 0.5 - L / 2) / rx;
      const v = (l + 0.5 - A / 2) / ry;
      if (u * u + v * v <= 1) t[d][l] = 'sand';
    }
  }
  // The middle lanes (two when the width is even), and the middle depths (two when the length is even).
  const midLanes = A % 2 ? [(A - 1) / 2] : [A / 2 - 1, A / 2];
  const midDepths = L % 2 ? [(L - 1) / 2] : [L / 2 - 1, L / 2];
  // The gates: through the stands at both ends.
  for (const l of midLanes) {
    for (let d = 0; d < L / 2 && t[d][l] === 'wall'; d++) t[d][l] = t[L - 1 - d][l] = 'sand';
  }
  // Cover on the party's half, mirrored onto the rivals' (only on sand, never in the gates' lanes near the ends).
  const put = (d: number, l: number, terrain: Terrain) => {
    for (const dd of [d, L - 1 - d]) if (t[dd]?.[l] === 'sand') t[dd][l] = terrain;
  };
  const flankD = Math.max(3, Math.floor(L * 0.3));
  const flankL = Math.max(1, Math.floor(A * 0.25));
  const layout = Math.floor(rng() * 3);
  if (layout === 0) {
    // Pillars on the flanks, a stack of barricades in the middle.
    put(flankD, flankL, 'wall');
    put(flankD, A - 1 - flankL, 'wall');
    for (const d of midDepths) for (const l of midLanes) put(d, l, 'barricade');
  } else if (layout === 1) {
    // A plinth in the middle, barricades on the flanks.
    for (const d of midDepths) for (const l of midLanes) put(d, l, 'wall');
    for (const l of [flankL, flankL + 1, A - 2 - flankL, A - 1 - flankL]) put(flankD, l, 'barricade');
  } else {
    // Barricades only: lines on the flanks, and a pair across the middle lanes further in.
    for (const l of [flankL, flankL + 1, A - 2 - flankL, A - 1 - flankL]) put(flankD, l, 'barricade');
    for (const l of midLanes) put(Math.min(midDepths[0], flankD + 2), l, 'barricade');
  }
  const map: BattleMap = { width, height, tiles: Array.from({ length: height }, () => Array<Terrain>(width).fill('wall')), entry, arena: true };
  for (let d = 0; d < L; d++) {
    for (let l = 0; l < A; l++) {
      const p = fromSide(map, entry, d, l);
      map.tiles[p.y][p.x] = t[d][l];
    }
  }
  return map;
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
