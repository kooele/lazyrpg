// Battle maps: how each landscape (data/lands.ts) is laid out, and the special grounds: a village (Defense), a hideout
// (Assault) and a tournament ground (showmatches). Pure logic (no Phaser); terrain and cover rules are in grid.ts.
//
// Open maps are laid out as if the party came from the west (x runs from its side to the enemy's), then turned to face
// the side it really comes in from.
import type { LandId, Look } from '../data/lands';
import { STAT_CONFIG } from '../data/stats';
import type { Rng } from './character';
import {
  DIRS, SIDES, coverBetween, fromSide, heightAt, inBounds, key, passable, reachableTiles, setCover, tileOf,
  type BattleMap, type CoverKind, type Point, type PropKind, type Rect, type Side, type Terrain,
} from './grid';

/** Lines of tiles along the party's and the enemy's edge kept free of anything impassable, so both have room to deploy. */
export const END_LINES = 3;

/** Terrain densities are given for a 12x9 map and scale with the area. */
const DENSITY_AREA = 12 * 9;

/** What plain ground is in each landscape. */
const GROUND: Record<LandId, Terrain> = {
  meadow: 'grass', farmland: 'grass', forest: 'grass', river: 'grass', moor: 'grass', hills: 'grass', mountains: 'stone', peaks: 'snow', valley: 'grass',
  cave: 'floor', sewers: 'floor', slums: 'floor', ruins: 'grass', graveyard: 'grass', coast: 'sand',
};

/** Plain ground on a map of this look. */
export const plainGround = (look: Look = 'meadow'): Terrain => (look === 'arena' ? 'sand' : GROUND[look as LandId] ?? 'floor');

/** What fills a pocket of ground nobody can get to. */
const FILL: Partial<Record<LandId, Terrain>> = { forest: 'tree', cave: 'wall', sewers: 'wall', slums: 'wall', ruins: 'wall' };

/**
 * What's strewn about each landscape, in patches of about `size` tiles: how many patches (per DENSITY_AREA tiles). A
 * village has the same around it.
 */
const SCATTER: Record<LandId, [terrain: Terrain, patches: number, size: number][]> = {
  meadow: [['undergrowth', 2.6, 4], ['tree', 4, 1.4], ['rock', 2, 2]],
  farmland: [['tree', 1.4, 1.2], ['undergrowth', 0.7, 3]],
  forest: [['undergrowth', 3.4, 5], ['rock', 0.7, 1.6]],
  river: [['tree', 2.6, 1.3], ['undergrowth', 1.8, 4], ['rock', 0.9, 1.6], ['mud', 0.6, 3]],
  moor: [['mud', 1.7, 5.5], ['undergrowth', 2.6, 4], ['tree', 1, 1], ['rock', 0.9, 1]],
  hills: [['undergrowth', 2.2, 4], ['tree', 2.4, 1.4], ['rock', 1.7, 2]],
  mountains: [['rock', 2.2, 4], ['rubble', 2.2, 4.5], ['tree', 0.8, 1.2]],
  peaks: [['rock', 2.1, 4], ['snowdrift', 2.4, 5], ['rubble', 0.7, 3], ['tree', 0.8, 1.2]],
  valley: [['tree', 2.4, 1.4], ['undergrowth', 1.8, 4], ['rock', 0.8, 1.6]],
  cave: [['wall', 1.5, 3], ['rubble', 1.5, 3.5], ['undergrowth', 0.9, 3]],
  sewers: [['rubble', 0.7, 2.5]],
  slums: [['mud', 1.6, 4], ['rubble', 0.7, 2.5]],
  ruins: [['undergrowth', 1.7, 4], ['tree', 1.6, 1.2], ['rubble', 1.2, 2.5]],
  graveyard: [['undergrowth', 1.2, 3], ['tree', 1.8, 1], ['mud', 0.5, 3]],
  coast: [['rock', 1.3, 2], ['undergrowth', 0.8, 3.5]],
};

/** Low obstacles strewn about each landscape (how many per DENSITY_AREA tiles). */
const PROP_SCATTER: Record<LandId, [prop: PropKind, count: number][]> = {
  meadow: [['boulder', 0.4], ['stump', 0.3]],
  farmland: [['haystack', 1.2], ['cart', 0.35]],
  forest: [['stump', 0.8], ['boulder', 0.3]],
  river: [['boulder', 0.5]],
  moor: [['boulder', 0.5]],
  hills: [['boulder', 0.8]],
  mountains: [['boulder', 0.8]],
  peaks: [['boulder', 0.8]],
  valley: [['boulder', 0.6], ['stump', 0.3]],
  cave: [['stalagmites', 1.6]],
  sewers: [['crates', 0.5]],
  slums: [['crates', 2.2], ['cart', 0.6]],
  ruins: [['column', 1.2]],
  graveyard: [['tomb', 1.3]],
  coast: [['boat', 0.4], ['boulder', 0.5]],
};

/** Loose cover strewn about each landscape: how many pieces (per DENSITY_AREA tiles), and how long. */
const COVER_SCATTER: Record<LandId, [cover: CoverKind, count: number, length: number][]> = {
  meadow: [['log', 0.5, 2], ['boulders', 0.6, 2]],
  farmland: [],
  forest: [['log', 1.8, 2], ['boulders', 0.3, 1]],
  river: [['log', 0.6, 2], ['boulders', 0.8, 2]],
  moor: [['boulders', 0.4, 2]],
  hills: [['boulders', 1.1, 2]],
  mountains: [['boulders', 1.6, 2]],
  peaks: [['boulders', 1.4, 2]],
  valley: [['log', 0.6, 2], ['boulders', 0.8, 2]],
  cave: [['boulders', 1.2, 2]],
  sewers: [['barricade', 0.6, 2]],
  slums: [['fence', 2.4, 3], ['barricade', 0.7, 2]],
  ruins: [['stoneWall', 0.6, 2]],
  graveyard: [['fence', 0.7, 3]],
  coast: [['driftwood', 1, 2], ['boulders', 0.8, 2]],
};

/** A map being laid out, the party coming from the west. */
class Draft {
  readonly map: BattleMap;
  readonly W: number;
  readonly H: number;
  /** Where nothing may be strewn (a village and its approaches). */
  keepOff: (x: number, y: number) => boolean = () => false;
  /** Lines at both ends kept free of what's impassable. */
  ends = END_LINES;

  constructor(readonly rng: Rng, W: number, H: number, readonly land: LandId) {
    this.W = W;
    this.H = H;
    this.map = { width: W, height: H, tiles: Array.from({ length: H }, () => Array<Terrain>(W).fill(GROUND[land])), look: land };
  }

  get ground(): Terrain {
    return GROUND[this.land];
  }

  /** A whole number from `a` to `b`. */
  int(a: number, b: number): number {
    return a + Math.floor(this.rng() * (b - a + 1));
  }

  /** How many of something there are on this map, given how many go on DENSITY_AREA tiles: rounded up or down at random. */
  count(per: number): number {
    return Math.floor((per * this.W * this.H) / DENSITY_AREA + this.rng());
  }

  inEnds(x: number): boolean {
    return x < this.ends || x >= this.W - this.ends;
  }

  at(x: number, y: number): Terrain | undefined {
    return this.map.tiles[y]?.[x];
  }

  /** Is this tile still plain ground, with nothing on it? */
  plain(x: number, y: number): boolean {
    return this.at(x, y) === this.ground && !this.keepOff(x, y);
  }

  /** Set a tile's terrain (not something impassable at the ends of the map). */
  put(x: number, y: number, t: Terrain): boolean {
    if (!inBounds(this.map, x, y)) return false;
    if (this.inEnds(x) && !walkable(t)) return false;
    this.map.tiles[y][x] = t;
    if (t !== 'prop' && this.map.props) delete this.map.props[key(x, y)];
    return true;
  }

  prop(x: number, y: number, kind: PropKind): boolean {
    if (!this.plain(x, y) || !this.put(x, y, 'prop')) return false;
    (this.map.props ??= {})[key(x, y)] = kind;
    return true;
  }

  /**
   * A patch of about `size` tiles grown from (x, y) over plain ground (or wherever `where` allows): compact, with a
   * ragged edge. Returns its tiles.
   */
  patch(t: Terrain, x: number, y: number, size: number, where = (px: number, py: number) => this.plain(px, py)): Point[] {
    const tiles: Point[] = [];
    const edge: Point[] = [{ x, y }];
    const seen = new Set([key(x, y)]);
    while (edge.length && tiles.length < size) {
      const [p] = edge.splice(Math.floor(this.rng() * edge.length), 1);
      if (!where(p.x, p.y) || !this.put(p.x, p.y, t)) continue;
      tiles.push(p);
      for (const d of DIRS) {
        const n = { x: p.x + d.x, y: p.y + d.y };
        if (!inBounds(this.map, n.x, n.y) || seen.has(key(n.x, n.y))) continue;
        seen.add(key(n.x, n.y));
        edge.push(n);
      }
    }
    return tiles;
  }

  /**
   * Cover along a straight line: on the north side of the tiles right of (x, y), or on the west side of those below it.
   * `strewn`: lying about, so not across a road or on a bridge.
   */
  line(kind: CoverKind, x: number, y: number, down: boolean, length: number, broken = 0, strewn = false): void {
    for (let i = 0; i < length; i++) {
      if (this.rng() < broken) continue;
      const p = down ? { x, y: y + i } : { x: x + i, y };
      const q = down ? { x: p.x - 1, y: p.y } : { x: p.x, y: p.y - 1 };
      const [a, b] = [this.at(p.x, p.y), this.at(q.x, q.y)];
      if (strewn && (a === 'bridge' || b === 'bridge' || (a === 'road' && b === 'road'))) continue;
      this.cover(kind, p, q);
    }
  }

  cover(kind: CoverKind, a: Point, b: Point): void {
    if (inBounds(this.map, a.x, a.y) && inBounds(this.map, b.x, b.y) && !this.keepOff(a.x, a.y) && !this.keepOff(b.x, b.y)) setCover(this.map, a, b, kind);
  }

  /** What's strewn about the landscape (see SCATTER, PROP_SCATTER, COVER_SCATTER). */
  strew(): void {
    for (const [t, patches, size] of SCATTER[this.land]) {
      for (let i = this.count(patches); i > 0; i--) {
        this.patch(t, this.int(0, this.W - 1), this.int(0, this.H - 1), Math.max(1, Math.round(size * (0.6 + this.rng() * 0.8))));
      }
    }
    for (const [kind, count] of PROP_SCATTER[this.land]) {
      for (let i = this.count(count), tries = 0; i > 0 && tries < 60; tries++) if (this.prop(this.int(0, this.W - 1), this.int(0, this.H - 1), kind)) i--;
    }
    for (const [kind, count, length] of COVER_SCATTER[this.land]) {
      for (let i = this.count(count); i > 0; i--) this.line(kind, this.int(1, this.W - 1), this.int(1, this.H - 1), this.rng() < 0.5, this.int(Math.max(1, length - 1), length + 1), 0, true);
    }
  }

  /**
   * A course from one side of the map to the other, one step at a time: the lane at each tile along it, wandering
   * between `lo` and `hi`.
   */
  course(length: number, start: number, lo: number, hi: number, bend: number): number[] {
    const out: number[] = [];
    let at = start;
    for (let i = 0; i < length; i++) {
      out.push(at);
      const r = this.rng();
      at = Math.max(lo, Math.min(hi, r < bend / 2 ? at - 1 : r > 1 - bend / 2 ? at + 1 : at));
    }
    return out;
  }

  /** A brook of shallow water, a tile wide, across the way between the two sides. */
  brook(): void {
    const xs = this.course(this.H, Math.floor(this.W * (0.35 + this.rng() * 0.3)), 4, this.W - 5, 0.5);
    xs.forEach((x, y) => {
      this.put(x, y, 'river');
      if (y && xs[y - 1] !== x) this.put(xs[y - 1], y, 'river'); // it stays connected when it bends
    });
  }

  /**
   * A road from the party's side to the enemy's, through `via` (default: somewhere across the middle), the way feet would
   * have worn it: around what's in the way, and over water where that's shortest, straight across, on a bridge.
   */
  road(via?: Point): void {
    const wet = (p: Point) => ['river', 'water', 'bridge'].includes(this.at(p.x, p.y) ?? '');
    // Across the middle: on dry, low ground if there is any there.
    const x = Math.floor(this.W / 2);
    const lanes = Array.from({ length: this.H }, (_, y) => ({ x, y })).slice(Math.floor(this.H * 0.25), Math.floor(this.H * 0.75) + 1);
    const good = lanes.filter((p) => !wet(p) && !wet({ x: x - 1, y: p.y }) && !wet({ x: x + 1, y: p.y }) && walkable(this.at(x, p.y)!) && !heightAt(this.map, p));
    const from = good.length ? good : lanes;
    const mid = via ?? from[Math.floor(this.rng() * from.length)];
    // How each tile suits: a little uneven, so it winds.
    const rough = Array.from({ length: this.H }, () => Array.from({ length: this.W }, () => 1 + this.rng() * 2.4));
    const path = [...this.wayFrom(mid, -1, rough, wet).reverse(), ...this.wayFrom(mid, 1, rough, wet).slice(1)];
    path.forEach((p, i) => {
      const t = this.at(p.x, p.y);
      if (t !== 'bridge') this.put(p.x, p.y, wet(p) ? 'bridge' : 'road');
      // The way is clear: nothing stands across it.
      for (const n of [path[i - 1], path[i + 1], { x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }]) if (n && coverBetween(this.map, p, n)) setCover(this.map, p, n, undefined);
    });
  }

  /** The easiest way from `mid` to the edge of the map on one side (`dir` along x), never back the other way. */
  private wayFrom(mid: Point, dir: 1 | -1, rough: number[][], wet: (p: Point) => boolean): Point[] {
    const steps = [{ x: dir, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
    interface Reached { p: Point; step: number; cost: number; from?: Reached }
    const best = new Map<string, number>();
    const open: Reached[] = [{ p: mid, step: 0, cost: 0 }];
    while (open.length) {
      open.sort((a, b) => b.cost - a.cost);
      const at = open.pop()!;
      if (at.p.x === (dir > 0 ? this.W - 1 : 0)) {
        const out: Point[] = [];
        for (let r: Reached | undefined = at; r; r = r.from) out.unshift(r.p);
        return out;
      }
      const id = `${key(at.p.x, at.p.y)}:${at.step}`;
      if ((best.get(id) ?? Infinity) <= at.cost) continue;
      best.set(id, at.cost);
      steps.forEach((d, step) => {
        const p = { x: at.p.x + d.x, y: at.p.y + d.y };
        if (!inBounds(this.map, p.x, p.y) || (step && (p.y < 1 || p.y >= this.H - 1)) || step + at.step === 3) return;
        const turns = step !== at.step;
        let cost = rough[p.y][p.x] + (turns ? 0.5 : 0);
        // A bridge is work, and one with a bend in it more: it goes straight over, from bank to bank.
        if (wet(p)) cost += 4;
        if (turns && (wet(p) || wet(at.p))) cost += 14;
        if (!walkable(this.at(p.x, p.y)!) && !wet(p)) cost += 3;
        // Up or down a ledge only if there's no other way.
        if (Math.abs(heightAt(this.map, p) - heightAt(this.map, at.p)) >= 1) cost += 12;
        // It runs straight through the middle (a river's bridge is there).
        if (step && Math.abs(p.x - mid.x) < 2) cost += 14;
        open.push({ p, step, cost: at.cost + cost, from: at });
      });
    }
    return [mid];
  }

  // ---- high ground ----

  /** Raise about `size` tiles around (x, y) one level above `from`, never at the ends of the map or its very edge. */
  knoll(x: number, y: number, size: number, from = 0): Point[] {
    const h = (this.map.heights ??= Array.from({ length: this.H }, () => Array<number>(this.W).fill(0)));
    const tiles: Point[] = [];
    const seen = new Set([key(x, y)]);
    const edge: Point[] = [{ x, y }];
    while (edge.length && tiles.length < size) {
      // The nearest to the middle first, with some luck: rounder than a patch.
      edge.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      const [p] = edge.splice(Math.floor(this.rng() * Math.min(3, edge.length)), 1);
      if (!inBounds(this.map, p.x, p.y) || p.x < this.ends + 1 || p.x >= this.W - this.ends - 1 || h[p.y][p.x] !== from || this.keepOff(p.x, p.y)) continue;
      // Only on ground of the level below all round, so levels rise one at a time.
      if (from && DIRS.some((d) => (h[p.y + d.y]?.[p.x + d.x] ?? from) < from)) continue;
      h[p.y][p.x] = from + 1;
      tiles.push(p);
      for (const d of DIRS) {
        const n = { x: p.x + d.x, y: p.y + d.y };
        if (!seen.has(key(n.x, n.y))) edge.push(n);
        seen.add(key(n.x, n.y));
      }
    }
    return tiles;
  }

  /** Up to `count` slopes up to raised ground (`tiles`), well apart: a tile beside it, halfway up, with level ground behind it. */
  slopes(tiles: Point[], count: number): void {
    const h = this.map.heights!;
    const spots: Point[] = [];
    // (Not in a stream: it would dam it.)
    const dry = (p: Point) => walkable(this.at(p.x, p.y)!) && this.at(p.x, p.y) !== 'river';
    for (const p of tiles) {
      const top = h[p.y][p.x];
      for (const d of DIRS) {
        const s = { x: p.x + d.x, y: p.y + d.y };
        const foot = { x: s.x + d.x, y: s.y + d.y };
        if (inBounds(this.map, foot.x, foot.y) && h[s.y][s.x] === top - 1 && h[foot.y][foot.x] === top - 1 && dry(s) && dry(foot)) spots.push(s);
      }
    }
    const made: Point[] = [];
    for (const s of shuffle(spots, this.rng)) {
      if (made.length >= count) break;
      if (made.some((m) => Math.hypot(m.x - s.x, m.y - s.y) < 4)) continue;
      h[s.y][s.x] += 0.5;
      made.push(s);
      // A slope is open ground, and nothing stands across it.
      if (this.at(s.x, s.y) !== 'road') this.put(s.x, s.y, this.ground);
      for (const d of DIRS) if (coverBetween(this.map, s, { x: s.x + d.x, y: s.y + d.y })) setCover(this.map, s, { x: s.x + d.x, y: s.y + d.y }, undefined);
    }
  }

  // ---- buildings ----

  /**
   * Buildings of 2x2, 3x2 or 2x3 tiles on plain ground, `gap` tiles apart and off everything else, up to `most` of
   * them, inside a rectangle.
   */
  buildings(most: number, gap: number, inside: Rect, tries = most * 30): void {
    const built = (this.map.buildings ??= []);
    for (let n = 0; tries > 0 && n < most; tries--) {
      const [w, h] = [[2, 2], [3, 2], [2, 3]][Math.floor(this.rng() * 3)];
      if (w > inside.w || h > inside.h) continue;
      const x = inside.x + this.int(0, inside.w - w);
      const y = inside.y + this.int(0, inside.h - h);
      let clear = !built.some((b) => x < b.x + b.w + gap && b.x < x + w + gap && y < b.y + b.h + gap && b.y < y + h + gap);
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) clear &&= this.at(xx, yy) === this.ground && !this.inEnds(xx);
      // A tile free all round it, off the roads.
      for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) clear &&= this.at(xx, yy) !== 'road';
      if (!clear) continue;
      built.push({ x, y, w, h });
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.put(xx, yy, 'building');
      n++;
    }
  }

  // ---- finishing ----

  /** Every passable tile gets a way to the party's side: small pockets are filled in, bigger ones opened up. */
  connect(from: Point): void {
    const { map } = this;
    for (let guard = 0; guard < 60; guard++) {
      const main = reachableTiles(map, from);
      let pocket: Set<string> | null = null;
      for (let y = 0; y < this.H && !pocket; y++) {
        for (let x = 0; x < this.W && !pocket; x++) if (passable(map, x, y) && !main.has(key(x, y))) pocket = reachableTiles(map, { x, y });
      }
      if (!pocket) return;
      const tiles = [...pocket].map(tileOf);
      if (tiles.length < 5 && !tiles.some((p) => this.inEnds(p.x))) {
        for (const p of tiles) this.put(p.x, p.y, FILL[this.land] ?? 'rock');
        continue;
      }
      // The shortest way through what's in between (never a building).
      const prev = new Map<string, Point | null>(tiles.map((p) => [key(p.x, p.y), null]));
      const queue = [...tiles];
      let end: Point | undefined;
      for (let i = 0; i < queue.length && !end; i++) {
        for (const d of shuffle([...DIRS], this.rng)) {
          const n = { x: queue[i].x + d.x, y: queue[i].y + d.y };
          if (!inBounds(map, n.x, n.y) || prev.has(key(n.x, n.y)) || map.tiles[n.y][n.x] === 'building') continue;
          prev.set(key(n.x, n.y), queue[i]);
          if (main.has(key(n.x, n.y))) {
            end = n;
            break;
          }
          queue.push(n);
        }
      }
      if (!end) {
        for (const p of tiles) map.tiles[p.y][p.x] = FILL[this.land] ?? 'rock';
        continue;
      }
      for (let p: Point | null = end; p; p = prev.get(key(p.x, p.y)) ?? null) {
        if (!passable(map, p.x, p.y)) this.put(p.x, p.y, map.tiles[p.y][p.x] === 'water' ? 'river' : this.ground);
      }
    }
  }

  /** Cover nobody could lean on or climb over (against a rock, say) is taken away, except a bridge's railings. */
  tidyCover(): void {
    tidyCover(this.map);
  }

  /** The finished map, turned so the party comes in from `entry`. */
  done(entry: Side): BattleMap {
    this.connect({ x: 0, y: this.firstOpen() });
    this.tidyCover();
    return turnMap(this.map, entry);
  }

  private firstOpen(): number {
    const y = this.map.tiles.findIndex((row) => row[0] !== undefined && walkable(row[0]));
    return Math.max(0, y);
  }
}

const BLOCKED: ReadonlySet<Terrain> = new Set<Terrain>(['tree', 'rock', 'wall', 'building', 'water', 'prop']);
const walkable = (t: Terrain) => !BLOCKED.has(t);

function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Every line between two tiles side by side, once. */
function eachLine(map: Pick<BattleMap, 'width' | 'height'>, fn: (a: Point, b: Point) => void): void {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (y) fn({ x, y }, { x, y: y - 1 });
      if (x) fn({ x, y }, { x: x - 1, y });
    }
  }
}

function tidyCover(map: BattleMap): void {
  if (!map.cover) return;
  eachLine(map, (a, b) => {
    const kind = coverBetween(map, a, b);
    if (!kind || kind === 'railing') return;
    // (A ledge is in the way as it is.)
    if (!passable(map, a.x, a.y) || !passable(map, b.x, b.y) || Math.abs(heightAt(map, a) - heightAt(map, b)) >= 1) setCover(map, a, b, undefined);
  });
}

/** Turn a map laid out with the party in the west so that it comes in from `entry`. */
function turnMap(west: BattleMap, entry: Side): BattleMap {
  if (entry === 'W') return { ...west, entry };
  const flip = entry === 'N' || entry === 'S';
  const size = { width: flip ? west.height : west.width, height: flip ? west.width : west.height };
  // x runs from the party's side to the enemy's, y along the party's edge.
  const to = (p: Point) => fromSide(size, entry, p.x, p.y);
  const grid = <T>(from: T[][]): T[][] => {
    const out: T[][] = Array.from({ length: size.height }, () => []);
    for (let y = 0; y < west.height; y++) for (let x = 0; x < west.width; x++) {
      const p = to({ x, y });
      out[p.y][p.x] = from[y][x];
    }
    return out;
  };
  const map: BattleMap = { ...west, ...size, tiles: grid(west.tiles), entry };
  if (west.heights) map.heights = grid(west.heights);
  if (west.props) {
    map.props = Object.fromEntries(Object.entries(west.props).map(([k, v]) => {
      const p = to(tileOf(k));
      return [key(p.x, p.y), v];
    }));
  }
  if (west.buildings) {
    map.buildings = west.buildings.map((b) => {
      const p = to(b);
      const q = to({ x: b.x + b.w - 1, y: b.y + b.h - 1 });
      return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x) + 1, h: Math.abs(p.y - q.y) + 1 };
    });
  }
  if (west.cover) {
    delete map.cover;
    eachLine(west, (a, b) => {
      const kind = coverBetween(west, a, b);
      if (kind) setCover(map, to(a), to(b), kind);
    });
  }
  return map;
}

// ---- the landscapes ---------------------------------------------------------------------------

const LAYOUTS: Record<LandId, (d: Draft) => void> = {
  meadow(d) {
    if (d.rng() < 0.7) d.brook();
    if (d.rng() < 0.3) d.patch('water', d.int(5, d.W - 6), d.int(2, d.H - 3), d.int(4, 7));
    d.strew();
  },

  // Fields side by side along a lane, each with its own crop and hedges, fences or walls round it, with gates.
  farmland(d) {
    const lane = Math.floor(d.H / 2) + d.int(-2, 1);
    d.road({ x: Math.floor(d.W / 2), y: lane });
    const cuts = [0];
    while (cuts[cuts.length - 1] < d.W - 9) cuts.push(cuts[cuts.length - 1] + d.int(5, 7));
    cuts.push(d.W);
    for (let i = 1; i < cuts.length; i++) {
      for (const [top, bottom] of [[0, lane - 1], [lane + 2, d.H]]) {
        const split = bottom - top >= 9 ? [top, Math.floor((top + bottom) / 2) + d.int(-1, 1), bottom] : [top, bottom];
        for (let j = 1; j < split.length; j++) field(d, { x: cuts[i - 1], y: split[j - 1], w: cuts[i] - cuts[i - 1], h: split[j] - split[j - 1] });
      }
    }
    if (d.rng() < 0.5) d.buildings(1, 1, { x: 4, y: 1, w: d.W - 8, h: d.H - 2 });
    d.strew();
  },

  // Trees all over but for a clearing or two, few of them touching.
  forest(d) {
    if (d.rng() < 0.4) d.brook();
    const glades = Array.from({ length: d.int(1, 2) }, () => ({ x: d.int(4, d.W - 5), y: d.int(2, d.H - 3), r: 1.8 + d.rng() * 1.4 }));
    const spots: Point[] = [];
    for (let y = 0; y < d.H; y++) for (let x = 0; x < d.W; x++) spots.push({ x, y });
    let left = Math.round(d.W * d.H * 0.15);
    for (const p of shuffle(spots, d.rng)) {
      if (!left) break;
      if (!d.plain(p.x, p.y) || glades.some((g) => Math.hypot(g.x - p.x, g.y - p.y) <= g.r)) continue;
      const near = [...DIRS, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }].filter((n) => d.at(p.x + n.x, p.y + n.y) === 'tree').length;
      if (near > 1 || (near === 1 && d.rng() < 0.6)) continue;
      if (d.put(p.x, p.y, 'tree')) left--;
    }
    d.strew();
  },

  // Two tiles of deep water across the way, shallow here and there along the banks, with a bridge and fords.
  river(d) {
    const xs = d.course(d.H, Math.floor(d.W / 2) - 1 + d.int(-1, 1), Math.floor(d.W * 0.3), Math.floor(d.W * 0.62), 0.45);
    const bridge = d.int(Math.floor(d.H * 0.25), Math.floor(d.H * 0.7));
    // The banks run straight at the bridge.
    for (const y of [bridge - 1, bridge + 1, bridge + 2]) if (y >= 0 && y < d.H) xs[y] = xs[bridge];
    xs.forEach((x, y) => {
      for (const w of [x, x + 1]) d.put(w, y, 'water');
      if (y) for (const w of [xs[y - 1], xs[y - 1] + 1]) if (d.at(w, y) !== 'water') d.put(w, y, 'river');
    });
    // Shallows along either bank, a few tiles at a time, but not at the bridge: it goes from bank to bank.
    const atBridge = (y: number) => y >= bridge - 1 && y <= bridge + 2;
    for (const side of [-1, 2]) {
      for (let y = d.int(0, 3); y < d.H; y += d.int(2, 4)) for (const end = y + d.int(2, 4); y < end; y++) if (xs[y] !== undefined && !atBridge(y) && d.at(xs[y] + side, y) !== 'water') d.put(xs[y] + side, y, 'river');
    }
    // Fords, well away from the bridge.
    const fords: number[] = [];
    for (let tries = 0; tries < 40 && fords.length < Math.max(2, Math.round(d.H / 9)); tries++) {
      const y = d.int(0, d.H - 2);
      if (Math.abs(y - bridge) < 4 || fords.some((f) => Math.abs(f - y) < 4)) continue;
      fords.push(y);
    }
    for (const f of fords) for (let y = f; y < Math.min(d.H, f + d.int(2, 3)); y++) for (let x = 0; x < d.W; x++) if (d.at(x, y) === 'water') d.put(x, y, 'river');
    d.road({ x: xs[bridge], y: bridge });
    // The bridge is 2 tiles wide, with railings.
    for (let x = 0; x < d.W; x++) {
      if (d.at(x, bridge) !== 'bridge') continue;
      d.put(x, bridge + 1, 'bridge');
      d.cover('railing', { x, y: bridge }, { x, y: bridge - 1 });
      d.cover('railing', { x, y: bridge + 1 }, { x, y: bridge + 2 });
    }
    d.strew();
  },

  // Bogs with open water in them, a ring of standing stones, and the stone walls of old sheepfolds.
  moor(d) {
    if (d.rng() < 0.6) {
      const c = { x: d.int(6, d.W - 7), y: d.int(4, d.H - 5) };
      for (let i = 0; i < 7; i++) {
        const a = ((i + 0.3) / 7) * Math.PI * 2;
        if (d.rng() < 0.85) d.put(c.x + Math.round(Math.cos(a) * 2.6), c.y + Math.round(Math.sin(a) * 2.6), 'rock');
      }
    }
    for (let i = d.count(0.9); i > 0; i--) d.line('stoneWall', d.int(2, d.W - 6), d.int(2, d.H - 6), d.rng() < 0.6, d.int(5, 9), 0.18);
    d.strew();
    for (let y = 1; y < d.H - 1; y++) for (let x = 1; x < d.W - 1; x++) {
      if (d.at(x, y) === 'mud' && DIRS.every((n) => ['mud', 'water'].includes(d.at(x + n.x, y + n.y)!)) && d.rng() < 0.7) d.put(x, y, 'water');
    }
  },

  hills(d) {
    knolls(d, d.int(2, 3) + (d.W > 21 ? 1 : 0), 0.055);
    if (d.rng() < 0.4) d.line('stoneWall', d.int(4, d.W - 9), d.int(3, d.H - 4), d.rng() < 0.5, d.int(4, 7), 0.15);
    d.strew();
    if (d.rng() < 0.35) d.road();
  },

  mountains: terraces,
  peaks: terraces,

  // Along the way between the two sides: cliffs at the edges, a shelf of high ground under them, a stream on the floor.
  valley(d) {
    const cliff = [d.course(d.W, d.int(1, 2), 1, 3, 0.7), d.course(d.W, d.int(1, 2), 1, 3, 0.7)];
    const shelf = [d.course(d.W, 2, 2, Math.max(2, Math.floor(d.H / 6)), 0.5), d.course(d.W, 2, 2, Math.max(2, Math.floor(d.H / 6)), 0.5)];
    const high: Point[][] = [[], []];
    const h = (d.map.heights = Array.from({ length: d.H }, () => Array<number>(d.W).fill(0)));
    for (let x = d.ends; x < d.W - d.ends; x++) {
      for (const s of [0, 1]) {
        const row = (i: number) => (s ? d.H - 1 - i : i);
        for (let i = 0; i < cliff[s][x]; i++) d.put(x, row(i), 'rock');
        // (The shelf starts a little further in than the cliffs, so the way up onto it is a slope or a climb.)
        if (x > d.ends && x < d.W - d.ends - 1) for (let i = cliff[s][x]; i < cliff[s][x] + shelf[s][x]; i++) {
          h[row(i)][x] = 1;
          high[s].push({ x, y: row(i) });
        }
      }
    }
    const lo = Math.floor(d.H * 0.4);
    const stream = d.course(d.W, d.int(lo, d.H - 1 - lo), lo, d.H - 1 - lo, 0.5);
    stream.forEach((y, x) => {
      for (const w of x && stream[x - 1] !== y ? [y, stream[x - 1]] : [y]) {
        d.put(x, w, 'river');
        h[w][x] = 0; // (it runs along the bottom, whatever the shelves do)
      }
    });
    for (const s of [0, 1]) high[s] = high[s].filter((p) => h[p.y][p.x]);
    d.strew();
    for (const tiles of high) d.slopes(tiles, d.int(2, 3) + (d.W > 21 ? 1 : 0));
  },

  // Caverns grown out of noise, rock all along both flanks.
  cave(d) {
    d.ends = 2;
    const want = 0.6;
    for (let share = 0.42; ; share -= 0.03) {
      let wall = Array.from({ length: d.H }, (_, y) => Array.from({ length: d.W }, (_, x) => y === 0 || y === d.H - 1 || (!d.inEnds(x) && d.rng() < share)));
      for (let pass = 0; pass < 4; pass++) {
        wall = wall.map((row, y) => row.map((_, x) => {
          if (d.inEnds(x)) return y === 0 || y === d.H - 1;
          let n = 0;
          for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (wall[yy]?.[xx] ?? true) n++;
          return n >= 5;
        }));
      }
      const openShare = wall.flat().filter((w) => !w).length / (d.W * d.H);
      if (openShare < want && share > 0.3) continue;
      wall.forEach((row, y) => row.forEach((w, x) => {
        if (w) d.map.tiles[y][x] = 'wall';
      }));
      break;
    }
    for (let i = d.int(1, 2); i > 0; i--) d.patch('water', d.int(4, d.W - 5), d.int(3, d.H - 4), d.int(3, 6));
    d.strew();
  },

  // Tunnels from side to side with a channel down the middle, joined by cross tunnels, and side rooms.
  sewers(d) {
    d.ends = 0;
    for (const row of d.map.tiles) row.fill('wall');
    const along = Math.max(2, Math.round(d.H / 9));
    const cross = Math.max(1, Math.round(d.W / 10));
    const rows = Array.from({ length: along }, (_, i) => Math.round((d.H * (i + 0.5)) / along) - 1 + d.int(-1, 0));
    const cols = Array.from({ length: cross }, (_, i) => Math.round((d.W * (i + 0.5)) / cross) - 1 + d.int(-1, 1));
    const dig = (x: number, y: number, t: Terrain) => {
      if (inBounds(d.map, x, y) && y > 0 && y < d.H - 1) d.map.tiles[y][x] = t;
    };
    for (const y of rows) for (let x = 0; x < d.W; x++) for (let o = -1; o <= 2; o++) dig(x, y + o, 'floor');
    for (const x of cols) for (let y = 1; y < d.H - 1; y++) for (let o = -1; o <= 1; o++) dig(x + o, y, 'floor');
    // Side rooms off the tunnels.
    for (let i = d.count(1.4); i > 0; i--) {
      const y = rows[d.int(0, along - 1)];
      const x = d.int(2, d.W - 6);
      const w = d.int(3, 4);
      const up = d.rng() < 0.5;
      for (let xx = x; xx < x + w; xx++) for (let o = 2; o <= 4; o++) dig(xx, up ? y + 1 - o : y + o, 'floor');
    }
    for (const y of rows) for (let x = 0; x < d.W; x++) for (const o of [0, 1]) dig(x, y + o, 'river');
    if (cross > 1 || d.rng() < 0.5) {
      const x = cols[d.int(0, cross - 1)];
      for (let y = 1; y < d.H - 1; y++) if (d.at(x, y) === 'floor') dig(x, y, 'river');
    }
    // Planks across the channels.
    for (const y of rows) for (let x = d.int(1, 4); x < d.W; x += d.int(4, 7)) for (const o of [0, 1]) dig(x, y + o, 'bridge');
    d.strew();
  },

  slums(d) {
    d.buildings(Math.round((d.W * d.H) / 24), d.W > 18 ? 2 : 1, { x: 3, y: 0, w: d.W - 6, h: d.H });
    d.strew();
  },

  // The rooms of old buildings: what's left of their walls is low enough to shelter behind, or still stands.
  ruins(d) {
    const rooms: Rect[] = [];
    const want = Math.max(2, Math.round((d.W * d.H) / 130));
    for (let tries = 0; tries < 80 && rooms.length < want; tries++) {
      const w = d.int(5, 7);
      const h = d.int(4, 6);
      const r = { x: d.int(3, d.W - 3 - w), y: d.int(1, d.H - 1 - h), w, h };
      if (rooms.some((o) => r.x < o.x + o.w + 1 && o.x < r.x + r.w + 1 && r.y < o.y + o.h + 1 && o.y < r.y + r.h + 1)) continue;
      rooms.push(r);
      ruinedRoom(d, r);
    }
    d.strew();
  },

  // Gravel paths, rows of graves between them, a mausoleum.
  graveyard(d) {
    const y0 = Math.floor(d.H / 2) + d.int(-2, 2);
    d.road({ x: Math.floor(d.W / 2), y: y0 });
    const x0 = Math.floor(d.W / 2) + d.int(-3, 3);
    for (let y = 1; y < d.H - 1; y++) if (d.at(x0, y) === 'grass') d.put(x0, y, 'road');
    d.buildings(d.W * d.H > 380 ? 2 : 1, 3, { x: 4, y: 1, w: d.W - 8, h: d.H - 2 });
    d.strew();
    for (let y = d.int(1, 2); y < d.H; y += 3) {
      for (let x = d.int(0, 1); x < d.W; x += 2) {
        if (d.rng() < 0.62 && d.plain(x, y) && d.plain(x, y - 1) && !coverBetween(d.map, { x, y }, { x, y: y - 1 })) d.cover('graves', { x, y }, { x, y: y - 1 });
      }
    }
  },

  // The sea along one flank, the beach, and grass beyond it, sometimes up on a low cliff.
  coast(d) {
    const flip = d.rng() < 0.5;
    const row = (i: number) => (flip ? d.H - 1 - i : i);
    const sea = d.course(d.W, d.int(2, 3), 1, Math.max(3, Math.floor(d.H / 5)), 0.6);
    const surf = d.course(d.W, 2, 1, 2, 0.6);
    // No teeth: a tile that would stick out of the beach on its own, or into it, falls in line.
    for (let x = 1; x < d.W - 1; x++) if (sea[x - 1] + surf[x - 1] === sea[x + 1] + surf[x + 1]) surf[x] = Math.max(1, sea[x - 1] + surf[x - 1] - sea[x]);
    const dune = d.course(d.W, Math.floor(d.H * 0.62), Math.floor(d.H * 0.52), Math.floor(d.H * 0.75), 0.6);
    const cliffs = d.rng() < 0.45;
    const high: Point[] = [];
    if (cliffs) d.map.heights = Array.from({ length: d.H }, () => Array<number>(d.W).fill(0));
    for (let x = 0; x < d.W; x++) {
      for (let i = 0; i < d.H; i++) {
        const y = row(i);
        if (i < sea[x]) d.map.tiles[y][x] = d.inEnds(x) ? 'river' : 'water';
        else if (i < sea[x] + surf[x]) d.map.tiles[y][x] = 'river';
        else if (i >= dune[x]) {
          d.map.tiles[y][x] = 'grass';
          if (cliffs && x > d.ends && x < d.W - d.ends - 1) {
            d.map.heights![y][x] = 1;
            high.push({ x, y });
          }
        }
      }
    }
    for (let i = d.count(0.5); i > 0; i--) d.patch('river', d.int(2, d.W - 3), row(d.int(Math.floor(d.H * 0.3), Math.floor(d.H * 0.6))), d.int(2, 3));
    const beach = (x: number, y: number) => d.at(x, y) === 'sand';
    for (let i = d.count(1.5); i > 0; i--) d.patch('undergrowth', d.int(0, d.W - 1), row(d.int(Math.floor(d.H * 0.55), d.H - 1)), d.int(2, 5), (x, y) => beach(x, y) || d.at(x, y) === 'grass');
    for (let i = d.count(0.8); i > 0; i--) d.patch('tree', d.int(3, d.W - 4), row(d.int(Math.floor(d.H * 0.72), d.H - 1)), 1, (x, y) => d.at(x, y) === 'grass');
    d.strew();
    if (cliffs) d.slopes(high, d.int(3, 4));
  },
};

/** One field of a farm: what grows on it, and what stands round it. */
function field(d: Draft, f: Rect): void {
  const roll = d.rng();
  const crop: Terrain = roll < 0.42 ? 'crops' : roll < 0.65 ? 'floor' : 'grass';
  for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) if (d.at(x, y) === 'grass') d.put(x, y, crop);
  const kind: CoverKind = (['hedge', 'hedge', 'fence', 'fence', 'stoneWall'] as const)[d.int(0, 4)];
  // Two sides of each field (the others belong to its neighbours), each with a gate 2 tiles wide and the odd gap.
  const sides: { down: boolean; x: number; y: number; length: number }[] = [
    { down: true, x: f.x + f.w, y: f.y, length: f.h }, { down: false, x: f.x, y: f.y + f.h, length: f.w },
    { down: false, x: f.x, y: f.y, length: f.w },
  ];
  for (const s of sides) {
    if (d.rng() < 0.22) continue;
    const gate = d.int(0, Math.max(0, s.length - 2));
    for (let i = 0; i < s.length; i++) {
      if (i === gate || i === gate + 1 || d.rng() < 0.08) continue;
      d.line(kind, s.down ? s.x : s.x + i, s.down ? s.y + i : s.y, s.down, 1);
    }
  }
}

/** Knolls of high ground, each about `share` of the map, with slopes up. */
function knolls(d: Draft, count: number, share: number): void {
  const spots = Array.from({ length: count }, (_, i) => ({ x: Math.round(d.ends + 2 + ((d.W - 2 * d.ends - 4) * (i + 0.2 + d.rng() * 0.6)) / count), y: d.int(2, d.H - 3) }));
  const made = spots.map((p) => d.knoll(p.x, p.y, Math.round(d.W * d.H * share * (0.7 + d.rng() * 0.6))));
  for (const tiles of made) d.slopes(tiles, d.int(2, 3));
}

/** Terraces: broad ground a level up, with a higher one on some of it, and slopes between. */
function terraces(d: Draft): void {
  const count = d.W > 21 ? 4 : 3;
  const made: Point[][] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round(d.ends + 1 + ((d.W - 2 * d.ends - 2) * (i + 0.15 + d.rng() * 0.7)) / count);
    made.push(d.knoll(x, Math.round((i % 2 ? 0.75 : 0.2) * d.H) + d.int(-2, 2), Math.round(d.W * d.H * 0.09 * (0.7 + d.rng() * 0.6))));
  }
  const tops = made.filter((m) => m.length > 14 && d.rng() < 0.7).map((m) => {
    const c = m.reduce((a, p) => ({ x: a.x + p.x / m.length, y: a.y + p.y / m.length }), { x: 0, y: 0 });
    const mid = m.reduce((a, b) => (Math.hypot(b.x - c.x, b.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? b : a));
    return d.knoll(mid.x, mid.y, d.int(3, 7), 1);
  });
  d.strew();
  for (const tiles of [...made.map((m) => m.filter((p) => heightAt(d.map, p) === 1)), ...tops]) d.slopes(tiles, d.int(2, 3));
}

/** What's left of a building: flagstones, with walls round them that are low, tall or gone in stretches. */
function ruinedRoom(d: Draft, r: Rect): void {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (d.at(x, y) === 'grass' && d.rng() > 0.06) d.put(x, y, d.rng() < 0.12 ? 'rubble' : 'floor');
  const ring: { p: Point; out: Point }[] = [
    ...Array.from({ length: r.w }, (_, i) => ({ p: { x: r.x + i, y: r.y }, out: { x: 0, y: -1 } })),
    ...Array.from({ length: r.h }, (_, i) => ({ p: { x: r.x + r.w - 1, y: r.y + i }, out: { x: 1, y: 0 } })),
    ...Array.from({ length: r.w }, (_, i) => ({ p: { x: r.x + r.w - 1 - i, y: r.y + r.h - 1 }, out: { x: 0, y: 1 } })),
    ...Array.from({ length: r.h }, (_, i) => ({ p: { x: r.x, y: r.y + r.h - 1 - i }, out: { x: -1, y: 0 } })),
  ];
  // In stretches: a wall crumbles a piece at a time.
  let state: 'low' | 'tall' | 'gone' = 'low';
  for (const { p, out } of ring) {
    if (d.rng() < 0.45) {
      const roll = d.rng();
      state = roll < 0.5 ? 'low' : roll < 0.72 ? 'tall' : 'gone';
    }
    if (state === 'tall') d.put(p.x, p.y, 'wall');
    else if (state === 'low' && d.at(p.x, p.y) !== 'wall') d.cover('stoneWall', p, { x: p.x + out.x, y: p.y + out.y });
  }
  // Pillars down the middle.
  if (r.w >= 6 && d.rng() < 0.6) for (const x of [r.x + 1, r.x + r.w - 2]) if (d.at(x, r.y + Math.floor(r.h / 2)) === 'floor') {
    d.put(x, r.y + Math.floor(r.h / 2), 'prop');
    (d.map.props ??= {})[key(x, r.y + Math.floor(r.h / 2))] = 'column';
  }
}

/** The landscapes there's no more sense in a road through. */
const NO_ROAD: ReadonlySet<LandId> = new Set<LandId>(['cave', 'sewers', 'slums', 'farmland', 'river', 'graveyard']);

/**
 * Random battlefield in a landscape (`land`), with the party coming in from `entry` (W, the left edge, by default) and
 * the enemy from the opposite side. The END_LINES lines of tiles along both of those edges never contain impassable
 * terrain, so both teams always have room to deploy (but under the ground: there the walls may reach them), and every
 * passable tile can be reached. `road`: with a road from the one side to the other (a fight met on the way).
 */
export function generateMap(rng: Rng, width = STAT_CONFIG.map.width, height = STAT_CONFIG.map.height, entry: Side = 'W', land: LandId = 'meadow', road = false): BattleMap {
  const across = entry === 'N' || entry === 'S';
  const d = new Draft(rng, across ? height : width, across ? width : height, land);
  LAYOUTS[land](d);
  if (road && !NO_ROAD.has(land)) d.road();
  return d.done(entry);
}

// ---- a village (Defense) ------------------------------------------------------------------------

/** Tiles of open yard a village house keeps from the fence and from other houses. */
export const BUILDING_SPACE = 1;

/** What a village's fence is reinforced with beside its gates. */
const VILLAGE_FENCE: CoverKind = 'fence';
const VILLAGE_GATE: CoverKind = 'barricade';

/**
 * A village (Defense) on a `size`-square map: a fence round a `yard`-square yard, with a 2-tile gap near the middle of
 * each side, barricades beside the gaps, and the odd broken stretch. 2-4 houses (2x2, 3x2 or 2x3) stand at least
 * `space` tiles of yard (default `BUILDING_SPACE`) from the fence and from each other, with a well and a few things to
 * shelter behind. A 2-tile dirt road comes in from one random side, from the map edge through that side's gap to the
 * middle of the yard. The yard sits in the middle of the map, moved `shift` tiles away from the road (toward the side
 * the raiders don't come from). The village is the yard's open tiles (road included). The country around is `land`,
 * kept 2 tiles clear of the fence. Every passable tile can be reached.
 */
export function generateVillageMap(rng: Rng, size: number, yard = 10, space = BUILDING_SPACE, shift = 0, land: LandId = 'meadow'): BattleMap {
  const base = Math.floor((size - yard) / 2); // the yard's first tile, before the shift
  for (let attempt = 0; attempt < 200; attempt++) {
    // The road's side first: the yard moves away from it.
    const road = SIDES[Math.floor(rng() * 4)];
    const dx = road === 'W' ? shift : road === 'E' ? -shift : 0;
    const dy = road === 'N' ? shift : road === 'S' ? -shift : 0;
    const x0 = base + dx;
    const y0 = base + dy;
    const x1 = x0 + yard - 1;
    const y1 = y0 + yard - 1;
    const inYard = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const d = new Draft(rng, size, size, land);
    d.keepOff = (x, y) => x >= x0 - 2 && x <= x1 + 2 && y >= y0 - 2 && y <= y1 + 2;
    d.ends = 0;
    // The countryside, kept clear of the village and its approaches.
    if (land === 'farmland') for (const [x, y] of [[0, 0], [size - 6, 0], [0, size - 6], [size - 6, size - 6]]) field(d, { x, y, w: 6, h: 6 });
    if (land === 'hills' || land === 'mountains' || land === 'peaks' || land === 'valley') {
      const corner = () => ({ x: rng() < 0.5 ? d.int(3, 4) : size - 1 - d.int(3, 4), y: rng() < 0.5 ? d.int(2, 4) : size - 1 - d.int(2, 4) });
      for (let i = 0; i < 2; i++) {
        const c = corner();
        d.slopes(d.knoll(c.x, c.y, d.int(7, 12)), 2);
      }
    }
    // (A forest's trees come with its own layout: here they're thinner, the village having cleared some.)
    if (land === 'forest') for (let i = d.count(6); i > 0; i--) d.patch('tree', d.int(0, size - 1), d.int(0, size - 1), 1);
    d.strew();
    const { map } = d;
    const grid = map.tiles;
    // The gaps, near the middle of each side (shifted a little).
    const gapOn: Record<Side, number> = { N: 0, S: 0, E: 0, W: 0 };
    for (const side of ['N', 'S', 'W', 'E'] as const) gapOn[side] = (side === 'N' || side === 'S' ? x0 : y0) + Math.floor((yard - 2) / 2) - 1 + Math.floor(rng() * 3);
    // The road: from the map edge on its side, through its gap, to the middle of the yard.
    const mid = Math.floor(size / 2) + (road === 'N' || road === 'S' ? dy : dx);
    const len = road === 'N' || road === 'W' ? mid : size - 1 - mid;
    for (const lane of [gapOn[road], gapOn[road] + 1]) {
      for (let i = 0; i <= len; i++) {
        const p = fromSide(map, road, i, lane);
        d.put(p.x, p.y, 'road');
        if (map.heights) map.heights[p.y][p.x] = 0;
        for (const n of DIRS) if (inBounds(map, p.x + n.x, p.y + n.y) && coverBetween(map, p, { x: p.x + n.x, y: p.y + n.y })) setCover(map, p, { x: p.x + n.x, y: p.y + n.y }, undefined);
      }
    }
    // The fence, on the edge of the yard: barricades beside the gates, where the villagers mean to hold.
    for (const side of SIDES) {
      for (let i = 0; i < yard; i++) {
        const lane = (side === 'N' || side === 'S' ? x0 : y0) + i;
        const off = lane - gapOn[side];
        if (off === 0 || off === 1) continue;
        const p = side === 'N' ? { x: lane, y: y0 } : side === 'S' ? { x: lane, y: y1 } : side === 'W' ? { x: x0, y: lane } : { x: x1, y: lane };
        const out = side === 'N' ? { x: p.x, y: p.y - 1 } : side === 'S' ? { x: p.x, y: p.y + 1 } : side === 'W' ? { x: p.x - 1, y: p.y } : { x: p.x + 1, y: p.y };
        if (rng() > 0.1) setCover(map, p, out, off === -1 || off === 2 ? VILLAGE_GATE : VILLAGE_FENCE);
      }
    }
    // Houses: 2-4 of them, with `space` tiles of yard between them and the fence, and between each other.
    d.keepOff = () => false;
    d.buildings(2 + Math.floor(rng() * 3), space, { x: x0 + space, y: y0 + space, w: yard - 2 * space, h: yard - 2 * space }, 120);
    const houses = map.buildings ?? [];
    if (houses.length < 2) continue;
    // A well, and a few things to shelter behind, never next to a house or on the way in.
    const clutter: PropKind[] = ['well', ...shuffle<PropKind>(['cart', 'haystack', 'crates', 'haystack'], rng).slice(0, 2)];
    for (const kind of clutter) {
      for (let tries = 0; tries < 30; tries++) {
        const x = d.int(x0 + 1, x1 - 1);
        const y = d.int(y0 + 1, y1 - 1);
        if (houses.some((b) => x >= b.x - 1 && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h) || DIRS.some((n) => grid[y + n.y][x + n.x] === 'road' || grid[y + n.y][x + n.x] === 'prop')) continue;
        if (d.prop(x, y, kind)) break;
      }
    }
    d.connect({ x: (road === 'W' ? 0 : road === 'E' ? size - 1 : gapOn[road]), y: (road === 'N' ? 0 : road === 'S' ? size - 1 : gapOn[road]) });
    d.tidyCover();
    const village: Point[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inYard(x, y) && passable(map, x, y)) village.push({ x, y });
    return { ...map, village, buildings: houses, road };
  }
  // Fallback: an open field with an unfenced yard in the middle.
  const d = new Draft(rng, size, size, land);
  const village: Point[] = [];
  for (let y = base; y < base + yard; y++) for (let x = base; x < base + yard; x++) village.push({ x, y });
  return { ...d.map, village, buildings: [] };
}

// ---- a hideout (Assault) --------------------------------------------------------------------------

/** What an Assault's hideout is: a cave, a crypt, an old keep's halls, a camp behind palisades, or the sewers. */
export type HideoutLook = 'cave' | 'crypt' | 'keep' | 'camp' | 'sewers';

/** What stands about in each kind of hideout, and what its defenders shelter behind. */
const HIDEOUT_FITTINGS: Record<HideoutLook, { props: PropKind[]; cover: CoverKind; rough?: Terrain }> = {
  cave: { props: ['stalagmites', 'stalagmites', 'boulder'], cover: 'boulders', rough: 'rubble' },
  crypt: { props: ['tomb', 'tomb', 'column'], cover: 'stoneWall', rough: 'rubble' },
  keep: { props: ['crates', 'column', 'crates'], cover: 'barricade', rough: 'rubble' },
  camp: { props: ['crates', 'cart', 'crates'], cover: 'barricade', rough: 'mud' },
  sewers: { props: ['crates'], cover: 'barricade', rough: 'river' },
};

/**
 * A hideout (Assault): long and thin, `length` tiles deep from the entrance on side `entry` and `width` across.
 * Walled all round but for the entrance, a 3-tile gap in the middle of the `entry` end (the only way in or out:
 * `exits`). Inside, 2-3 walls run across with a 2-tile chokepoint each, cutting it into chambers; the side walls are
 * ragged, with the odd pillar. In each chamber there's something low to shelter behind and a stretch of rough ground.
 * Every floor tile can be reached from the entrance.
 */
export function generateHideoutMap(rng: Rng, length: number, width: number, entry: Side, look: HideoutLook = 'cave'): { map: BattleMap; exits: Set<string> } {
  const across = entry === 'N' || entry === 'S';
  const W = across ? width : length;
  const H = across ? length : width;
  const mid = Math.floor(width / 2);
  const gate = [mid - 1, mid, mid + 1];
  const fit = HIDEOUT_FITTINGS[look];
  const exitsOf = (map: BattleMap) => new Set(gate.map((l) => fromSide(map, entry, 0, l)).map((p) => key(p.x, p.y)));
  for (let attempt = 0; attempt < 200; attempt++) {
    // Laid out with depth d from the entrance and lane l across, then placed with fromSide.
    const t: Terrain[][] = Array.from({ length }, () => Array<Terrain>(width).fill('wall'));
    for (let d = 1; d < length - 1; d++) for (let l = 1; l < width - 1; l++) t[d][l] = 'floor';
    for (const l of gate) t[0][l] = 'floor';
    // Ragged walls: the odd floor tile along the sides walled in (never near the entrance).
    for (let d = 4; d < length - 1; d++) {
      for (const l of [1, width - 2]) if (rng() < 0.3) t[d][l] = 'wall';
    }
    // Walls across, each with a 2-tile gap (the chokepoints), spread along the length.
    const cuts = 2 + Math.floor(rng() * 2);
    const keep = new Set<string>();
    const walls: number[] = [];
    for (let c = 0; c < cuts; c++) {
      const d = Math.round(length * (0.25 + (0.6 * (c + 0.5)) / cuts + (rng() - 0.5) * 0.08));
      const gap = 1 + Math.floor(rng() * (width - 3));
      for (let l = 1; l < width - 1; l++) t[d][l] = l === gap || l === gap + 1 ? 'floor' : 'wall';
      for (const l of [gap, gap + 1]) for (const dd of [d - 1, d, d + 1]) keep.add(key(dd, l));
      walls.push(d);
    }
    const spot = () => ({ d: 5 + Math.floor(rng() * (length - 7)), l: 2 + Math.floor(rng() * (width - 4)) });
    const free = (d: number, l: number) => t[d]?.[l] === 'floor' && !keep.has(key(d, l));
    // Pillars: a few single wall tiles in the chambers, never in front of a chokepoint or near the entrance.
    for (let i = Math.round((length * width) / 100); i > 0; i--) {
      const s = spot();
      if (free(s.d, s.l)) t[s.d][s.l] = 'wall';
    }
    const props: { d: number; l: number; kind: PropKind }[] = [];
    for (let i = Math.round((length * width) / 75); i > 0; i--) {
      const s = spot();
      if (!free(s.d, s.l)) continue;
      t[s.d][s.l] = 'prop';
      props.push({ ...s, kind: fit.props[Math.floor(rng() * fit.props.length)] });
    }
    if (fit.rough) {
      for (let i = 2 + Math.floor(rng() * 2); i > 0; i--) {
        const s = spot();
        for (let k = 0; k < 4; k++) {
          const [d, l] = [s.d + Math.floor(rng() * 3) - 1, s.l + Math.floor(rng() * 3) - 1];
          if (free(d, l)) t[d][l] = fit.rough;
        }
      }
    }
    const map: BattleMap = { width: W, height: H, tiles: Array.from({ length: H }, () => Array<Terrain>(W).fill('wall')), entry, look };
    for (let d = 0; d < length; d++) for (let l = 0; l < width; l++) {
      const p = fromSide(map, entry, d, l);
      map.tiles[p.y][p.x] = t[d][l];
    }
    map.props = Object.fromEntries(props.map((x) => {
      const p = fromSide(map, entry, x.d, x.l);
      return [key(p.x, p.y), x.kind];
    }));
    // Something to hold behind each wall: cover across a few lanes, a tile or two past it, facing the entrance.
    for (const w of walls) {
      const d = w + 2 + Math.floor(rng() * 2);
      const from = 1 + Math.floor(rng() * (width - 5));
      for (let l = from; l < from + 3; l++) if (d + 1 < length) setCover(map, fromSide(map, entry, d, l), fromSide(map, entry, d - 1, l), fit.cover);
    }
    tidyCover(map);
    const exits = exitsOf(map);
    let floor = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (passable(map, x, y)) floor++;
    if (reachableTiles(map, fromSide(map, entry, 0, mid)).size === floor) return { map, exits };
  }
  // Fallback: one long hall.
  const map: BattleMap = { width: W, height: H, tiles: Array.from({ length: H }, () => Array<Terrain>(W).fill('floor')), entry, look };
  return { map, exits: exitsOf(map) };
}

// ---- a tournament ground (showmatches) --------------------------------------------------------------

/**
 * A showmatch's tournament ground, `width` x `height` tiles: an oval of sand inside the stands (walls), with a gate in
 * the middle of each end, where the party (from `entry`) and its rivals (from the opposite end) come in. The cover is
 * the same on both halves (mirrored), so neither side has the better ground; one of a few layouts, picked at random:
 * stone pillars on the flanks with a barricade each side of the middle, a plinth in the middle with barricades on the
 * flanks, or barricades only. Each side's barricades face the other's gate.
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
  const flankD = Math.max(3, Math.floor(L * 0.3));
  const flankL = Math.max(1, Math.floor(A * 0.25));
  const flanks = [flankL, flankL + 1, A - 2 - flankL, A - 1 - flankL];
  const map: BattleMap = { width, height, tiles: Array.from({ length: height }, () => Array<Terrain>(width).fill('wall')), entry, look: 'arena' };
  // Barricades in front of the tiles at depth d on the party's half (toward the middle), mirrored onto the rivals'.
  const lines: { d: number; l: number }[] = [];
  const barricade = (d: number, lanes: number[]) => {
    for (const l of lanes) lines.push({ d, l }, { d: L - 2 - d, l });
  };
  const layout = Math.floor(rng() * 3);
  if (layout === 0) {
    for (const d of [flankD, L - 1 - flankD]) for (const l of [flankL, A - 1 - flankL]) if (t[d][l] === 'sand') t[d][l] = 'rock';
    barricade(midDepths[0] - 1, midLanes);
  } else if (layout === 1) {
    for (const d of midDepths) for (const l of midLanes) t[d][l] = 'rock';
    barricade(flankD, flanks);
  } else {
    barricade(flankD, flanks);
    barricade(Math.min(midDepths[0] - 1, flankD + 1), midLanes);
  }
  for (let d = 0; d < L; d++) {
    for (let l = 0; l < A; l++) {
      const p = fromSide(map, entry, d, l);
      map.tiles[p.y][p.x] = t[d][l];
    }
  }
  for (const { d, l } of lines) setCover(map, fromSide(map, entry, d, l), fromSide(map, entry, d + 1, l), 'barricade');
  tidyCover(map);
  return map;
}
