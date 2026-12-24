// The things that stand on a battle map, painted on a 2D canvas: trees, rocks, walls, low obstacles, and the cover
// between tiles. `S` is a tile's size in pixels and `k` = S / 56 the scale of sizes given for a 56-pixel tile. Light
// comes from the upper left. The ground under them and the map as a whole: terrainArt.ts.
import type { Look } from '../data/lands';
import type { CoverKind, PropKind } from '../game/grid';
import { between, css, curve, ellipse, fillShape, line, mix, pick, roughRing, shade, softSpot, stone, trace, type Ctx, type Rand } from './paint';

// ---- trees --------------------------------------------------------------------------------------

export type TreeKind = 'oak' | 'birch' | 'willow' | 'pine' | 'snowPine' | 'dead';

const LEAVES: Record<'oak' | 'birch' | 'willow', readonly (readonly [number, number, number])[]> = {
  oak: [[0x1f3d1a, 0x346029, 0x5b8a3c], [0x24421c, 0x3d6a2c, 0x6b9643], [0x2a4418, 0x4a6e2a, 0x7f9a45]],
  birch: [[0x35531f, 0x5b8232, 0x93ae52], [0x3f571e, 0x6d8734, 0xa9b358]],
  willow: [[0x2c4a28, 0x4b7340, 0x82a262]],
};

/** A tree standing with its trunk at (x, y). */
export function drawTree(c: Ctx, x: number, y: number, k: number, kind: TreeKind, r: Rand): void {
  if (kind === 'dead') return deadTree(c, x, y, k, r);
  if (kind === 'pine' || kind === 'snowPine') return pine(c, x, y, k, kind === 'snowPine', r);
  const [dark, mid, light] = pick(LEAVES[kind], r);
  const R = between(27, 32, r) * k;
  softSpot(c, x + 9 * k, y - 1 * k, R * 1.25, R * 0.62, 0x060a04, 0.55);
  // Trunk and the roots it stands on.
  const bark = kind === 'birch' ? 0xb9b2a2 : 0x59422c;
  const tw = between(4, 5.5, r) * k;
  fillShape(c, [[x - tw * 1.9, y + 2.5 * k], [x - tw, y - 5 * k], [x - tw * 0.7, y - 20 * k], [x + tw * 0.7, y - 20 * k], [x + tw, y - 5 * k], [x + tw * 2, y + 2 * k], [x, y + 0.5 * k]], css(shade(bark, -0.25)));
  fillShape(c, [[x - tw * 1.9, y + 2.5 * k], [x - tw, y - 5 * k], [x - tw * 0.7, y - 20 * k], [x, y - 20 * k], [x - tw * 0.1, y - 4 * k], [x - tw * 0.4, y + 1 * k]], css(bark));
  if (kind === 'birch') for (let i = 0; i < 4; i++) line(c, x - tw * 0.6, y - (4 + i * 4) * k, x + tw * between(-0.2, 0.5, r), y - (4 + i * 4) * k, css(0x3a362e, 0.7), k);
  // The crown: clumps of leaves, dark below, light where the sun falls.
  const cy = y - 26 * k;
  const clumps = (n: number, spread: number, size: number, dx: number, dy: number, col: number, jitter: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.8;
      const d = R * spread * Math.sqrt(r() * 0.7 + 0.3);
      const s = R * size * between(0.8, 1.2, r);
      fillShape(c, roughRing(x + dx * R + Math.cos(a) * d, cy + dy * R + Math.sin(a) * d * 0.82, s, s * 0.88, 0.3, r, 8), css(shade(col, (r() - 0.5) * jitter)), true);
    }
  };
  ellipse(c, x, cy, R * 0.8, R * 0.72, css(dark));
  clumps(11, 0.72, 0.4, 0.05, 0.08, dark, 0.12);
  clumps(12, 0.6, 0.34, -0.06, -0.06, mid, 0.16);
  clumps(9, 0.42, 0.25, -0.2, -0.26, mix(mid, light, 0.6), 0.14);
  // Single leaves catching the light, and dark gaps between the clumps.
  for (let i = 0; i < 64; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R * 0.98;
    const px = x + Math.cos(a) * d;
    const py = cy + Math.sin(a) * d * 0.84;
    const lit = (px - x) + (py - cy) < R * 0.25;
    ellipse(c, px, py, between(1, 2.1, r) * k, between(0.6, 1.2, r) * k, css(lit ? shade(light, between(-0.1, 0.18, r)) : shade(dark, between(-0.25, 0.1, r)), 0.85), r() * 3);
  }
  if (kind === 'willow') for (let i = 0; i < 26; i++) {
    const a = between(-1, 1, r);
    const px = x + a * R * 0.98;
    const py = cy + Math.sqrt(1 - a * a) * R * between(0.1, 0.5, r);
    curve(c, px, py, px + a * 3 * k, py + between(8, 17, r) * k, between(-2, 2, r) * k, css(shade(pick([mid, light], r), between(-0.15, 0.1, r)), 0.85), 1.1 * k);
  }
}

function pine(c: Ctx, x: number, y: number, k: number, snowy: boolean, r: Rand): void {
  const h = between(60, 72, r) * k;
  const w = between(23, 28, r) * k;
  const green = pick([0x2c4a30, 0x27452f, 0x34523a], r);
  softSpot(c, x + 8 * k, y - 1 * k, w * 1.2, w * 0.55, 0x060a08, 0.5);
  fillShape(c, [[x - 3 * k, y + 1 * k], [x - 2.2 * k, y - 12 * k], [x + 2.2 * k, y - 12 * k], [x + 3 * k, y + 1 * k]], css(0x4a3625));
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const base = y - 7 * k - h * 0.74 * t;
    const top = base - h * 0.36;
    const half = w * (1 - t * 0.78);
    // A ragged hem of hanging branches.
    const hem: [number, number][] = [];
    const n = 9;
    for (let j = 0; j <= n; j++) {
      const u = j / n;
      const sag = Math.sin(u * Math.PI) * 4.5 * k;
      hem.push([x - half + u * half * 2, base + sag + (j % 2 ? -3.4 : 1.2) * k * between(0.7, 1.3, r)]);
    }
    fillShape(c, [[x, top], ...hem.slice().reverse()], css(shade(green, -0.34 + t * 0.1)));
    fillShape(c, [[x, top], [x + half * 0.12, base - 2 * k], ...hem.slice(0, 5).reverse()], css(shade(green, -0.06 + t * 0.12)));
    for (let j = 0; j < 9; j++) {
      const u = between(-0.85, 0.6, r);
      const v = between(0.25, 0.95, r);
      const px = x + u * half * v;
      const py = top + (base - top) * v;
      line(c, px, py, px + u * 3 * k, py + between(2, 4, r) * k, css(shade(green, u < 0 ? between(0.12, 0.3, r) : between(-0.4, -0.1, r)), 0.8), 0.9 * k);
    }
    if (snowy) fillShape(c, [[x, top - 0.5 * k], [x + half * 0.3, base - 8 * k], [x + half * 0.05, base - 5 * k], [x - half * 0.3, base - 1.5 * k], [x - half * 0.82, base - 0.5 * k], [x - half * 0.45, base - 8 * k]], css(0xe9f1f8, 0.92), true);
  }
}

function deadTree(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  const bark = pick([0x6a5d4e, 0x5c5046, 0x75695a], r);
  softSpot(c, x + 7 * k, y, 17 * k, 7 * k, 0x080604, 0.42);
  const limb = (x0: number, y0: number, a: number, len: number, w: number, depth: number) => {
    const x1 = x0 + Math.cos(a) * len;
    const y1 = y0 + Math.sin(a) * len;
    curve(c, x0, y0, x1, y1, between(-3, 3, r) * k, css(shade(bark, -0.38)), w * 1.25);
    curve(c, x0 - w * 0.18, y0, x1 - w * 0.12, y1, between(-2, 2, r) * k, css(shade(bark, 0.06)), w * 0.62);
    if (depth) for (let i = 0; i < 2 + (r() < 0.5 ? 1 : 0); i++) limb(x1, y1, a + (i % 2 ? 1 : -1) * between(0.25, 0.95, r), len * between(0.6, 0.8, r), w * 0.6, depth - 1);
  };
  c.lineCap = 'round';
  fillShape(c, [[x - 8 * k, y + 2 * k], [x - 3 * k, y - 9 * k], [x + 3 * k, y - 9 * k], [x + 8 * k, y + 1 * k], [x, y - 1 * k]], css(shade(bark, -0.3)));
  limb(x, y - 3 * k, -Math.PI / 2 + between(-0.12, 0.12, r), 19 * k, 8 * k, 4);
  c.lineCap = 'butt';
}

// ---- rocks --------------------------------------------------------------------------------------

export interface RockStyle { color: number; tall: boolean; moss?: number; snow?: boolean; standing?: boolean }

/** A tile of rock or cliff at (x, y): crags that run together with the rock beside and below it. */
export function drawRock(c: Ctx, x: number, y: number, S: number, style: RockStyle, near: { e: boolean; s: boolean }, r: Rand): void {
  const k = S / 56;
  if (style.standing) return standingStone(c, x + S / 2, y + S * 0.86, k, style, r);
  const parts: [number, number, number, number][] = [];
  // Where it runs on, a crag over the line between the tiles hides it.
  if (near.e) parts.push([x + S, y + S * between(0.45, 0.6, r), S * 0.6, S * 0.72]);
  if (near.s) parts.push([x + S * between(0.42, 0.58, r), y + S, S * 0.74, S * 0.56]);
  parts.push([x + S / 2, y + S * 0.5, S * 0.99, S * 0.97]);
  if (!near.e && !near.s) parts.push([x + S * between(0.18, 0.32, r), y + S * 0.84, S * 0.36, S * 0.28], [x + S * between(0.68, 0.84, r), y + S * 0.86, S * 0.28, S * 0.24]);
  for (const [cx, cy, w, h] of parts) crag(c, cx, cy, w, h, k, style, r);
}

function crag(c: Ctx, cx: number, cy: number, w: number, h: number, k: number, style: RockStyle, r: Rand): void {
  const col = shade(style.color, (r() - 0.5) * 0.1);
  const lift = style.tall ? h * 0.14 : 0;
  ellipse(c, cx + w * 0.1, cy + h * 0.36, w * 0.53, h * 0.24, css(0x080706, 0.4));
  const ring = roughRing(cx, cy - lift * 0.4, w * 0.5, h * 0.48 + lift * 0.5, 0.16, r, 11);
  fillShape(c, ring, css(shade(col, -0.5)));
  // Facets: planes from the outline up to a crest left of the middle, each lit by the way it faces.
  const crest: [number, number] = [cx - w * between(0.04, 0.16, r), cy - lift * 0.5 - h * between(0.12, 0.24, r)];
  const ledge = ring.map(([px, py]) => [crest[0] + (px - crest[0]) * between(0.4, 0.58, r), crest[1] + (py - crest[1]) * between(0.36, 0.54, r)] as [number, number]);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const a = Math.atan2((p[1] + q[1]) / 2 - crest[1], (p[0] + q[0]) / 2 - crest[0]);
    const light = -0.02 + 0.3 * Math.cos(a + Math.PI * 0.75) - (Math.sin(a) > 0.3 ? 0.1 : 0);
    fillShape(c, [p, q, ledge[(i + 1) % ring.length], ledge[i]], css(shade(col, light - 0.12 + (r() - 0.5) * 0.08)));
    fillShape(c, [ledge[i], ledge[(i + 1) % ring.length], crest], css(shade(col, light + 0.06 + (r() - 0.5) * 0.08)));
  });
  // Cracks and strata.
  for (let i = 0; i < 4; i++) {
    const [px, py] = pick(ring, r);
    const t = between(0.35, 0.85, r);
    const ax = crest[0] + (px - crest[0]) * t;
    const ay = crest[1] + (py - crest[1]) * t;
    curve(c, ax, ay, ax + between(-8, 8, r) * k, ay + between(3, 11, r) * k, between(-3, 3, r) * k, css(shade(col, -0.6), 0.6), 1.1 * k);
  }
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.42;
    ellipse(c, cx + Math.cos(a) * w * d, cy + Math.sin(a) * h * d, between(0.5, 1.3, r) * k, between(0.4, 1, r) * k, css(shade(col, r() < 0.5 ? -0.35 : 0.3), 0.45));
  }
  if (style.moss !== undefined) for (let i = 0; i < 3; i++) {
    const [px, py] = pick(ledge, r);
    fillShape(c, roughRing(px, py, between(3, 7, r) * k, between(2, 4, r) * k, 0.45, r, 8), css(shade(style.moss, between(-0.15, 0.1, r)), 0.75), true);
  }
  if (style.snow) fillShape(c, ledge.map(([px, py]) => [crest[0] + (px - crest[0]) * 1.12, crest[1] + (py - crest[1]) * 0.95 - 1.5 * k] as [number, number]), css(0xeaf2f9, 0.93), true);
}

function standingStone(c: Ctx, x: number, y: number, k: number, style: RockStyle, r: Rand): void {
  const h = between(38, 48, r) * k;
  const w = between(11, 15, r) * k;
  const lean = between(-4, 4, r) * k;
  softSpot(c, x + 10 * k, y, 22 * k, 8 * k, 0x080706, 0.5);
  const col = style.color;
  const pts: [number, number][] = [[x - w, y + 2 * k], [x - w * 0.92 + lean * 0.5, y - h * 0.55], [x - w * 0.55 + lean, y - h * 0.95], [x + w * 0.2 + lean, y - h], [x + w * 0.8 + lean, y - h * 0.82], [x + w * 0.95 + lean * 0.4, y - h * 0.4], [x + w, y + 1 * k]];
  fillShape(c, pts, css(shade(col, -0.42)));
  fillShape(c, [pts[0], pts[1], pts[2], pts[3], [x + w * 0.25 + lean * 0.6, y - h * 0.5], [x + w * 0.15, y + 2 * k]], css(shade(col, 0.02)));
  fillShape(c, [pts[1], pts[2], pts[3], [x - w * 0.1 + lean, y - h * 0.8], [x - w * 0.45 + lean * 0.4, y - h * 0.5]], css(shade(col, 0.18)));
  for (let i = 0; i < 5; i++) curve(c, x + between(-0.7, 0.7, r) * w, y - h * between(0.15, 0.8, r), x + between(-0.7, 0.7, r) * w, y - h * between(0.05, 0.6, r), 3 * k, css(shade(col, -0.55), 0.5), k);
  for (let i = 0; i < 6; i++) ellipse(c, x + between(-0.7, 0.4, r) * w, y - h * between(0.05, 0.85, r), between(1.5, 3.5, r) * k, between(1, 2.4, r) * k, css(pick([0x7d8a4a, 0xb0a860, 0x9aa38a], r), 0.6));
  tufts(c, x, y + 2 * k, 13 * k, k, 0x4e5a35, 7, r);
}

/** A few blades of grass round the foot of something. */
export function tufts(c: Ctx, x: number, y: number, spread: number, k: number, color: number, n: number, r: Rand): void {
  for (let i = 0; i < n; i++) {
    const px = x + between(-1, 1, r) * spread;
    curve(c, px, y + between(-1, 2, r) * k, px + between(-3, 3, r) * k, y - between(3, 8, r) * k, between(-1.5, 1.5, r) * k, css(shade(color, between(-0.2, 0.3, r)), 0.9), 1.1 * k);
  }
}

// ---- walls ----------------------------------------------------------------------------------------

export type WallStyle = 'cave' | 'cliff' | 'masonry' | 'ruin' | 'brick' | 'palisade' | 'stands';

/** Which of a wall tile's neighbours are walls too (beyond the map counts as wall). */
export interface WallNear { n: boolean; s: boolean; e: boolean; w: boolean }

const WALL_COLOR: Record<WallStyle, number> = { cave: 0x5b5046, cliff: 0x857b6c, masonry: 0x6f6a62, ruin: 0x8a8375, brick: 0x6b4a3c, palisade: 0x7a5a38, stands: 0x7d5a36 };

/** How much of a wall tile its front takes up, where one shows (nothing solid south of it). */
export const FRONT = 0.54;

/** Natural rock: its walls end in rough edges and their tops run on from tile to tile. */
const natural = (style: WallStyle) => style === 'cave' || style === 'cliff';

export interface WallPaint { style: WallStyle; color?: number; moss?: number; snow?: boolean }

/**
 * The top of a tile of wall at (x, y). It may paint past the tile's edges (rock runs on into the next): the caller
 * keeps it within the walls' tops.
 */
export function drawWallTop(c: Ctx, x: number, y: number, S: number, paint: WallPaint, near: WallNear, ty: number, r: Rand): void {
  const { style } = paint;
  const k = S / 56;
  const col = paint.color ?? WALL_COLOR[style];
  const topH = near.s ? S : S * (1 - FRONT);
  if (style === 'stands') return crowd(c, x, y, S, topH, r);
  if (style === 'palisade') return bank(c, x, y, S, topH, near, r);
  if (natural(style)) {
    // Slabs of rock tilted every way, each with a lit edge and a dark one.
    const dim = style === 'cave' ? -0.5 : -0.12;
    for (let i = 0; i < 14; i++) {
      const px = x + between(-0.08, 1.08, r) * S;
      const py = y + between(-0.08, 1.08, r) * topH;
      const w = between(9, 19, r) * k;
      const ring = roughRing(px, py, w, w * between(0.6, 0.85, r), 0.3, r, 7);
      const t = dim + between(-0.2, 0.16, r);
      fillShape(c, ring.map(([a, b]) => [a + 1.6 * k, b + 2.2 * k] as [number, number]), css(shade(col, dim - 0.42)));
      fillShape(c, ring, css(shade(col, t)));
      fillShape(c, ring.map(([a, b]) => [px - w * 0.12 + (a - px) * 0.7, py - w * 0.12 + (b - py) * 0.62] as [number, number]), css(shade(col, t + between(0.05, 0.13, r))));
    }
    for (let i = 0; i < 2; i++) curve(c, x + r() * S, y + r() * topH, x + r() * S, y + r() * topH, between(-6, 6, r) * k, css(shade(col, -0.7), 0.5), 1.2 * k);
    if (paint.moss !== undefined) for (let i = 0; i < 3; i++) fillShape(c, roughRing(x + r() * S, y + r() * topH, between(5, 12, r) * k, between(3, 7, r) * k, 0.4, r, 9), css(shade(paint.moss, between(-0.2, 0.1, r)), 0.7), true);
    if (paint.snow) for (let i = 0; i < 5; i++) fillShape(c, roughRing(x + r() * S, y + r() * topH, between(9, 19, r) * k, between(6, 11, r) * k, 0.35, r, 10), css(mix(0xdde7f1, 0xffffff, r()), 0.94), true);
    return;
  }
  // The blocks of the wall's top course.
  const rows = Math.max(1, Math.round(topH / (S / 3)));
  for (let i = 0; i < rows; i++) {
    const by = y + (i * topH) / rows;
    const off = ((i + ty) % 2) * 0.25;
    for (let j = 0; j < 3; j++) {
      const from = Math.max(x, x + (j - off) * S * 0.5);
      const to = Math.min(x + S, x + (j - off + 1) * S * 0.5);
      if (to <= from) continue;
      c.fillStyle = css(shade(col, -0.4 + (r() - 0.5) * 0.14));
      c.fillRect(from + 0.8 * k, by + 0.8 * k, to - from - 1.6 * k, topH / rows - 1.6 * k);
    }
  }
}

/** What a wall's top is painted on: its darkest color. */
export const wallBase = (paint: WallPaint) => css(shade(paint.color ?? WALL_COLOR[paint.style], paint.style === 'cliff' ? -0.38 : paint.style === 'stands' ? -0.45 : -0.68));

/** The front of a tile of wall whose south side is open, and the light on its top's edges. */
export function drawWallFront(c: Ctx, x: number, y: number, S: number, paint: WallPaint, near: WallNear, tx: number, r: Rand): void {
  const { style } = paint;
  const k = S / 56;
  const col = paint.color ?? WALL_COLOR[style];
  const topH = near.s ? S : S * (1 - FRONT);
  if (!near.s) {
    c.save();
    c.beginPath();
    c.rect(x, y, S, S);
    c.clip();
    wallFront(c, x, y + topH, S, S - topH, style, col, tx, near, r);
    if (paint.snow) fillShape(c, [[x, y + topH - 4 * k], [x + S, y + topH - 4 * k], ...Array.from({ length: 8 }, (_, i) => [x + S - (i / 7) * S, y + topH + between(1, 7, r) * k] as [number, number])], css(0xf2f7fb));
    c.restore();
  }
  if (natural(style) || style === 'palisade' || style === 'stands') return;
  c.fillStyle = css(shade(col, 0.12), 0.75);
  if (!near.n) c.fillRect(x, y, S, 2 * k);
  if (!near.w) c.fillRect(x, y, 2 * k, topH);
  if (!near.s) c.fillRect(x, y + topH - 1.5 * k, S, 2 * k);
  c.fillStyle = css(0x000000, 0.35);
  if (!near.e) c.fillRect(x + S - 2.5 * k, y, 2.5 * k, S);
}

/** The sides of natural rock spill a little over the ground beside it, so it doesn't end in a straight line. */
export function wallSkirt(c: Ctx, x: number, y: number, S: number, paint: WallPaint, near: WallNear, r: Rand): void {
  if (!natural(paint.style)) return;
  const k = S / 56;
  const col = paint.color ?? WALL_COLOR[paint.style];
  const dim = paint.style === 'cave' ? -0.42 : -0.08;
  const lump = (cx: number, cy: number, w: number, h: number, t: number) => stone(c, cx, cy, w, h, shade(col, dim + t), r, paint.style === 'cliff');
  if (!near.w) for (let i = 0; i < 5; i++) lump(x + between(-3, 4, r) * k, y + ((i + r()) / 5) * S, between(10, 19, r) * k, between(12, 20, r) * k, between(-0.05, 0.1, r));
  if (!near.e) for (let i = 0; i < 5; i++) lump(x + S + between(-4, 3, r) * k, y + ((i + r()) / 5) * S, between(10, 19, r) * k, between(12, 20, r) * k, between(-0.22, -0.08, r));
  if (!near.n) for (let i = 0; i < 5; i++) lump(x + ((i + r()) / 5) * S, y + between(-2, 4, r) * k, between(13, 22, r) * k, between(9, 15, r) * k, between(-0.02, 0.1, r));
  if (!near.s) for (let i = 0; i < 4; i++) lump(x + ((i + r()) / 4) * S, y + S + between(-3, 2, r) * k, between(7, 15, r) * k, between(6, 10, r) * k, between(-0.2, 0, r));
}

function wallFront(c: Ctx, x: number, y: number, S: number, h: number, style: WallStyle, col: number, tx: number, near: WallNear, r: Rand): void {
  const k = S / 56;
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, css(shade(col, 0.02)));
  g.addColorStop(1, css(shade(col, -0.45)));
  c.fillStyle = g;
  c.fillRect(x, y, S, h);
  if (natural(style)) {
    // Columns of rough rock, each lit on its left.
    for (let i = 0; i < 6; i++) {
      const cx = x + ((i + r()) / 6) * S;
      const w = between(4, 9, r) * k;
      fillShape(c, [[cx - w, y + h], [cx - w * between(0.5, 1, r), y + between(-3, 5, r) * k], [cx + w * 0.3, y + between(-4, 2, r) * k], [cx + w, y + h]], css(shade(col, between(-0.3, 0.02, r)), 0.9));
      fillShape(c, [[cx - w, y + h], [cx - w * 0.8, y + between(-2, 5, r) * k], [cx - w * 0.2, y + between(0, 4, r) * k], [cx - w * 0.45, y + h]], css(shade(col, between(0.05, 0.2, r)), 0.55));
    }
    for (let i = 0; i < 4; i++) curve(c, x + r() * S, y + r() * h * 0.5, x + r() * S, y + h, between(-5, 5, r) * k, css(0x0c0906, 0.45), k);
    const lip = Array.from({ length: 8 }, (_, i) => [x + (i / 7) * S, y + between(-2.5, 1.5, r) * k] as [number, number]);
    lip.forEach((p, i) => i && line(c, lip[i - 1][0], lip[i - 1][1], p[0], p[1], css(shade(col, 0.32), 0.8), 1.6 * k));
  } else if (style === 'palisade' || style === 'stands') {
    const n = style === 'palisade' ? 6 : 7;
    for (let i = 0; i < n; i++) {
      const lx = x + (i * S) / n;
      const lw = S / n;
      const up = style === 'palisade' ? between(8, 13, r) * k : 0;
      const wood = shade(col, (r() - 0.5) * 0.22);
      c.fillStyle = css(shade(wood, -0.3));
      c.fillRect(lx, y - up, lw, h + up);
      c.fillStyle = css(wood);
      c.fillRect(lx + 0.6 * k, y - up, lw * 0.62, h + up);
      c.fillStyle = css(shade(wood, 0.2), 0.8);
      c.fillRect(lx + lw * 0.16, y - up, lw * 0.16, h + up);
      if (up) fillShape(c, [[lx, y - up + 0.5], [lx + lw / 2, y - up - 6 * k], [lx + lw, y - up + 0.5]], css(shade(wood, 0.12)));
      for (let j = 0; j < 2; j++) curve(c, lx + lw * between(0.2, 0.8, r), y + r() * h * 0.6, lx + lw * between(0.2, 0.8, r), y + h * between(0.5, 1, r), 1.5 * k, css(shade(wood, -0.5), 0.5), 0.8 * k);
    }
    for (const v of style === 'palisade' ? [0.25, 0.72] : [0.12, 0.88]) {
      c.fillStyle = css(shade(col, -0.5));
      c.fillRect(x, y + h * v, S, 3.4 * k);
      c.fillStyle = css(shade(col, 0.05));
      c.fillRect(x, y + h * v, S, 1.4 * k);
    }
    // Pennants hung along the stands.
    if (style === 'stands' && tx % 2) {
      const cloth = [0x9a2f2a, 0x2f4f8a, 0xb08a2c][tx % 3];
      fillShape(c, [[x + S * 0.3, y + h * 0.16], [x + S * 0.7, y + h * 0.16], [x + S * 0.7, y + h * 0.66], [x + S * 0.5, y + h * 0.86], [x + S * 0.3, y + h * 0.66]], css(cloth));
      fillShape(c, [[x + S * 0.3, y + h * 0.16], [x + S * 0.4, y + h * 0.16], [x + S * 0.4, y + h * 0.75], [x + S * 0.3, y + h * 0.66]], css(shade(cloth, 0.2)));
    }
  } else {
    // Courses of blocks or bricks that run on from tile to tile.
    const rows = style === 'brick' ? 5 : 3;
    const across = style === 'brick' ? 4 : 2;
    c.fillStyle = css(shade(col, -0.62));
    c.fillRect(x, y, S, h);
    for (let i = 0; i < rows; i++) {
      const off = i % 2 ? 0.5 / across : 0;
      for (let j = -1; j < across; j++) {
        const bx = x + (j / across + off) * S;
        const bw = S / across;
        const t = -0.08 - (i / rows) * 0.26 + (r() - 0.5) * 0.16;
        const face = r() < 0.08 ? shade(col, t - 0.2) : shade(col, t);
        const gap = (style === 'brick' ? 0.7 : 0.9) * k;
        c.fillStyle = css(face);
        c.fillRect(bx + gap, y + (i * h) / rows + gap, bw - gap * 2, h / rows - gap * 2);
        c.fillStyle = css(shade(face, 0.2), 0.8);
        c.fillRect(bx + gap, y + (i * h) / rows + gap, bw - gap * 2, 1.1 * k);
        if (r() < 0.2) curve(c, bx + bw * r(), y + (i * h) / rows, bx + bw * r(), y + ((i + 1) * h) / rows, 2 * k, css(0x120f0c, 0.5), 0.8 * k);
      }
    }
    const moss = style === 'brick' ? 0x4a5a2e : 0x5d6b38;
    if (style !== 'masonry') for (let i = 0; i < 4; i++) if (r() < 0.6) fillShape(c, roughRing(x + r() * S, y + h * between(0.55, 1, r), between(3, 8, r) * k, between(1.5, 4, r) * k, 0.4, r, 8), css(shade(moss, between(-0.2, 0.1, r)), 0.6), true);
    if (style === 'ruin' && r() < 0.5) for (let i = 0; i < 5; i++) {
      const vx = x + between(0.2, 0.8, r) * S;
      curve(c, vx, y, vx + between(-6, 6, r) * k, y + h * between(0.4, 0.9, r), between(-4, 4, r) * k, css(0x3f5c2a, 0.85), 1.4 * k);
      for (let j = 0; j < 4; j++) ellipse(c, vx + between(-5, 5, r) * k, y + h * r() * 0.8, 1.8 * k, 1.2 * k, css(shade(0x55783a, between(-0.2, 0.2, r))), r() * 3);
    }
  }
  // Darker toward the ground and at an outer corner.
  c.fillStyle = css(0x000000, 0.28);
  c.fillRect(x, y + h - 3 * k, S, 3 * k);
  if (!near.e) c.fillRect(x + S - 3 * k, y, 3 * k, h);
}

/** Rows of people on their benches. */
function crowd(c: Ctx, x: number, y: number, S: number, h: number, r: Rand): void {
  const k = S / 56;
  const rows = Math.max(1, Math.round(h / (14 * k)));
  for (let i = 0; i < rows; i++) {
    const by = y + ((i + 1) * h) / rows;
    c.fillStyle = css(shade(0x7d5a36, -0.25));
    c.fillRect(x, by - 3.5 * k, S, 3.5 * k);
    c.fillStyle = css(shade(0x7d5a36, 0.08));
    c.fillRect(x, by - 3.5 * k, S, 1.2 * k);
    for (let px = x + between(2, 6, r) * k; px < x + S - 2 * k; px += between(8, 13, r) * k) {
      if (r() < 0.22) continue;
      const coat = pick([0x7a3b32, 0x3d5575, 0x5b6b3a, 0x8a6b35, 0x5a4a6a, 0x6a6258, 0x9a8a68], r);
      ellipse(c, px, by - 4.5 * k, 3.8 * k, 4 * k, css(shade(coat, -0.15)));
      ellipse(c, px - 0.6 * k, by - 5.4 * k, 2.8 * k, 2.8 * k, css(shade(coat, 0.08)));
      ellipse(c, px, by - 9.5 * k, 2.5 * k, 2.7 * k, css(pick([0xd9a982, 0xc48f68, 0xe4bd98, 0x9a6a48], r)));
      ellipse(c, px, by - 10.8 * k, 2.6 * k, 1.8 * k, css(pick([0x3a2a1e, 0x6a4a2a, 0x8a7a5a, 0x2a2624], r)));
    }
  }
}

/** The bank of earth a palisade is set in, with scrub on it, and the sharpened logs along its open sides, seen from above. */
function bank(c: Ctx, x: number, y: number, S: number, h: number, near: WallNear, r: Rand): void {
  const k = S / 56;
  for (let i = 0; i < 12; i++) fillShape(c, roughRing(x + r() * S, y + r() * h, between(6, 14, r) * k, between(4, 9, r) * k, 0.35, r, 8), css(shade(pick([0x4f422e, 0x44522e, 0x4c5a32, 0x5a4a34], r), between(-0.3, 0, r)), 0.8), true);
  for (let i = 0; i < 9; i++) tufts(c, x + r() * S, y + r() * h, 4 * k, k, 0x55683a, 3, r);
  const wood = 0x8a6740;
  const log = (lx: number, ly: number) => {
    const s = 4.7 * k;
    ellipse(c, lx + 1.6 * k, ly + 2 * k, s, s, css(0x0c0906, 0.5));
    ellipse(c, lx, ly, s, s, css(shade(wood, -0.42)));
    ellipse(c, lx - 0.4 * k, ly - 0.6 * k, s * 0.8, s * 0.8, css(shade(wood, between(-0.1, 0.08, r))));
    ellipse(c, lx - 1 * k, ly - 1.4 * k, s * 0.36, s * 0.36, css(shade(wood, 0.45)));
  };
  const n = 6;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (!near.n) log(x + t * S, y + 4.5 * k);
    if (!near.w && t * S < h) log(x + 4.5 * k, y + t * S);
    if (!near.e && t * S < h) log(x + S - 4.5 * k, y + t * S);
  }
}

// ---- low obstacles --------------------------------------------------------------------------------------

/** A low obstacle in the middle of its tile, whose top left is (x, y). */
export function drawProp(c: Ctx, kind: PropKind, x: number, y: number, S: number, look: Look, r: Rand): void {
  const k = S / 56;
  const cx = x + S / 2;
  const cy = y + S * 0.62;
  const box = (bx: number, by: number, w: number, h: number, d: number, wood: number) => {
    // A crate: its top, and its front of planks.
    c.fillStyle = css(shade(wood, 0.16));
    c.fillRect(bx, by - h - d, w, d);
    c.fillStyle = css(shade(wood, -0.12));
    c.fillRect(bx, by - h, w, h);
    for (let i = 1; i < 4; i++) line(c, bx + (w * i) / 4, by - h, bx + (w * i) / 4, by, css(shade(wood, -0.45), 0.7), 0.9 * k);
    for (let i = 1; i < 3; i++) line(c, bx, by - h - (d * i) / 3, bx + w, by - h - (d * i) / 3, css(shade(wood, -0.2), 0.7), 0.8 * k);
    c.strokeStyle = css(shade(wood, -0.55));
    c.lineWidth = 1.8 * k;
    c.strokeRect(bx, by - h - d, w, h + d);
    line(c, bx, by - h, bx + w, by - h, css(shade(wood, 0.3), 0.8), 1.2 * k);
    line(c, bx + 1.5 * k, by - 1.5 * k, bx + w - 1.5 * k, by - h + 1.5 * k, css(shade(wood, -0.35)), 2.2 * k);
  };
  switch (kind) {
    case 'haystack': {
      softSpot(c, cx + 7 * k, cy + 9 * k, 27 * k, 12 * k, 0x0a0803, 0.5);
      const hay = pick([0xc9a24a, 0xbd9640, 0xd2ae58], r);
      fillShape(c, [[cx - 22 * k, cy + 13 * k], [cx - 20 * k, cy - 4 * k], [cx - 9 * k, cy - 22 * k], [cx + 3 * k, cy - 26 * k], [cx + 14 * k, cy - 17 * k], [cx + 21 * k, cy - 1 * k], [cx + 22 * k, cy + 13 * k], [cx, cy + 18 * k]], css(shade(hay, -0.3)), true);
      fillShape(c, [[cx - 20 * k, cy + 11 * k], [cx - 17 * k, cy - 5 * k], [cx - 7 * k, cy - 21 * k], [cx + 3 * k, cy - 24 * k], [cx + 5 * k, cy - 6 * k], [cx + 3 * k, cy + 14 * k]], css(hay), true);
      for (let i = 0; i < 70; i++) {
        const u = between(-1, 1, r);
        const v = r();
        const px = cx + u * 19 * k * (0.35 + v * 0.65);
        const py = cy - 24 * k + v * 38 * k;
        curve(c, px, py, px + between(-3, 3, r) * k + u * 3 * k, py + between(3, 9, r) * k, between(-2, 2, r) * k, css(shade(hay, u < 0.1 ? between(-0.1, 0.4, r) : between(-0.45, 0.05, r)), 0.8), 0.9 * k);
      }
      break;
    }
    case 'cart': {
      softSpot(c, cx + 4 * k, cy + 10 * k, 28 * k, 10 * k, 0x080604, 0.5);
      const wood = 0x84603a;
      const wheel = (wx: number) => {
        c.strokeStyle = css(0x3a2817);
        c.lineWidth = 3 * k;
        c.beginPath();
        c.ellipse(wx, cy + 7 * k, 9 * k, 9 * k, 0, 0, Math.PI * 2);
        c.stroke();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI + 0.2;
          line(c, wx - Math.cos(a) * 8 * k, cy + 7 * k - Math.sin(a) * 8 * k, wx + Math.cos(a) * 8 * k, cy + 7 * k + Math.sin(a) * 8 * k, css(0x5a4028), 1.8 * k);
        }
        ellipse(c, wx, cy + 7 * k, 2.4 * k, 2.4 * k, css(0x8a6a44));
      };
      line(c, cx + 18 * k, cy + 1 * k, cx + 27 * k, cy + 13 * k, css(0x5a4028), 3 * k);
      box(cx - 23 * k, cy + 4 * k, 43 * k, 11 * k, 13 * k, wood);
      // What it carries.
      for (let i = 0; i < 7; i++) {
        const sack = pick([0xb7a27a, 0xa58f68, 0xc4b08a], r);
        const sx = cx + between(-17, 14, r) * k;
        const sy = cy - 9 * k - between(0, 9, r) * k;
        ellipse(c, sx, sy, 6.5 * k, 5 * k, css(shade(sack, -0.25)));
        ellipse(c, sx - 1 * k, sy - 1 * k, 5 * k, 3.6 * k, css(sack));
      }
      wheel(cx - 12 * k);
      wheel(cx + 11 * k);
      break;
    }
    case 'well': {
      softSpot(c, cx + 6 * k, cy + 9 * k, 25 * k, 11 * k, 0x080604, 0.5);
      const rock = 0x8a857a;
      ellipse(c, cx, cy + 5 * k, 19 * k, 12 * k, css(shade(rock, -0.45)));
      c.fillStyle = css(shade(rock, -0.3));
      c.fillRect(cx - 19 * k, cy - 5 * k, 38 * k, 10 * k);
      for (let row = 0; row < 2; row++) for (let i = 0; i < 7; i++) {
        const px = cx - 17 * k + i * 5.4 * k + (row ? 2 * k : 0);
        const bend = Math.sqrt(Math.max(0, 1 - ((px - cx + 2 * k) / (20 * k)) ** 2)) * 9 * k;
        stone(c, px + 1 * k, cy - 3 * k + bend * 0.75 + row * 5.5 * k, 6.6 * k, 5.6 * k, shade(rock, (r() - 0.5) * 0.2), r, false);
      }
      ellipse(c, cx, cy - 5 * k, 19 * k, 9 * k, css(shade(rock, 0.14)));
      ellipse(c, cx, cy - 4.5 * k, 13.5 * k, 6 * k, css(0x10161c));
      ellipse(c, cx - 2 * k, cy - 3 * k, 9 * k, 3 * k, css(0x2b4a5c, 0.8));
      for (const s of [-1, 1]) {
        c.fillStyle = css(0x5a4028);
        c.fillRect(cx + s * 16 * k - 1.7 * k, cy - 30 * k, 3.4 * k, 27 * k);
      }
      line(c, cx - 17 * k, cy - 20 * k, cx + 17 * k, cy - 20 * k, css(0x6e5030), 3 * k);
      line(c, cx, cy - 20 * k, cx, cy - 7 * k, css(0xb8a27a), 1 * k);
      fillShape(c, [[cx - 22 * k, cy - 27 * k], [cx - 14 * k, cy - 39 * k], [cx + 14 * k, cy - 39 * k], [cx + 22 * k, cy - 27 * k]], css(0x7a4a30));
      for (let i = 0; i < 3; i++) line(c, cx - (15 + i * 2.6) * k, cy - (36 - i * 3.6) * k, cx + (15 + i * 2.6) * k, cy - (36 - i * 3.6) * k, css(0x54301e, 0.8), 1.1 * k);
      break;
    }
    case 'crates': {
      softSpot(c, cx + 6 * k, cy + 9 * k, 27 * k, 11 * k, 0x080604, 0.5);
      const wood = pick([0x8a6a42, 0x7d5e3a, 0x94744a], r);
      box(cx - 1 * k, cy + 3 * k, 21 * k, 14 * k, 10 * k, shade(wood, -0.08));
      box(cx - 22 * k, cy + 9 * k, 23 * k, 16 * k, 11 * k, wood);
      if (r() < 0.6) box(cx - 13 * k, cy - 16 * k, 17 * k, 12 * k, 8 * k, shade(wood, 0.08));
      else {
        // A barrel beside them.
        const bx = cx + 14 * k;
        const by = cy + 11 * k;
        ellipse(c, bx, by, 8 * k, 4 * k, css(0x3a2817));
        fillShape(c, [[bx - 7 * k, by], [bx - 9 * k, by - 9 * k], [bx - 7 * k, by - 18 * k], [bx + 7 * k, by - 18 * k], [bx + 9 * k, by - 9 * k], [bx + 7 * k, by]], css(0x7a5634));
        fillShape(c, [[bx - 7 * k, by], [bx - 9 * k, by - 9 * k], [bx - 7 * k, by - 18 * k], [bx - 2 * k, by - 18 * k], [bx - 3 * k, by]], css(0x96704a));
        ellipse(c, bx, by - 18 * k, 7 * k, 3.2 * k, css(0xa88458));
        for (const v of [4, 13]) line(c, bx - 8.4 * k, by - v * k, bx + 8.4 * k, by - v * k, css(0x3c3a38), 1.6 * k);
      }
      break;
    }
    case 'stump': {
      softSpot(c, cx + 5 * k, cy + 8 * k, 22 * k, 9 * k, 0x080604, 0.45);
      const bark = 0x5d452d;
      fillShape(c, [[cx - 21 * k, cy + 12 * k], [cx - 13 * k, cy + 3 * k], [cx - 14 * k, cy - 9 * k], [cx + 14 * k, cy - 9 * k], [cx + 13 * k, cy + 3 * k], [cx + 22 * k, cy + 10 * k], [cx + 6 * k, cy + 10 * k], [cx - 3 * k, cy + 15 * k], [cx - 9 * k, cy + 9 * k]], css(shade(bark, -0.2)));
      for (let i = 0; i < 7; i++) line(c, cx + (-12 + i * 4) * k, cy - 6 * k, cx + (-13 + i * 4.3) * k, cy + 7 * k, css(shade(bark, i < 3 ? 0.18 : -0.42), 0.8), 1.4 * k);
      ellipse(c, cx, cy - 9 * k, 14.5 * k, 7.5 * k, css(shade(bark, 0.05)));
      ellipse(c, cx, cy - 9.3 * k, 12.6 * k, 6.3 * k, css(0xc09a68));
      for (const t of [0.78, 0.55, 0.32]) {
        c.strokeStyle = css(0x8a6840, 0.8);
        c.lineWidth = 0.9 * k;
        c.beginPath();
        c.ellipse(cx - 1 * k, cy - 9.3 * k, 12.6 * k * t, 6.3 * k * t, 0, 0, Math.PI * 2);
        c.stroke();
      }
      for (let i = 0; i < 3; i++) ellipse(c, cx + between(-16, -10, r) * k, cy + between(-3, 8, r) * k, 3 * k, 1.6 * k, css(0xb5663a));
      break;
    }
    case 'charredTrunk': {
      softSpot(c, cx + 5 * k, cy + 9 * k, 19 * k, 8 * k, 0x050403, 0.55);
      const bark = 0x26201a;
      const lean = between(-3, 3, r) * k;
      const top = cy - between(27, 34, r) * k;
      fillShape(c, [[cx - 13 * k, cy + 12 * k], [cx - 8 * k, cy + 1 * k], [cx - 7 * k + lean, top + 7 * k], [cx - 3 * k + lean, top - 3 * k], [cx - 0.5 * k + lean, top + 5 * k], [cx + 3 * k + lean, top - 1 * k], [cx + 7 * k + lean, top + 9 * k], [cx + 8 * k, cy + 1 * k], [cx + 14 * k, cy + 11 * k], [cx + 4 * k, cy + 9 * k], [cx - 3 * k, cy + 13 * k]], css(bark));
      // A stub of a branch, the bark split by the heat, and embers in the cracks.
      line(c, cx + 5 * k + lean * 0.6, cy - 12 * k, cx + 15 * k + lean, cy - 21 * k, css(shade(bark, -0.2)), 3.6 * k);
      for (let i = 0; i < 6; i++) line(c, cx + (-6 + i * 2.4) * k + lean * 0.8, top + 9 * k, cx + (-7 + i * 2.9) * k, cy + 6 * k, css(i < 3 ? 0x5a5148 : 0x0c0a08, 0.75), between(0.9, 1.7, r) * k);
      for (let i = 0; i < 5; i++) ellipse(c, cx + between(-6, 6, r) * k, cy - between(-2, 22, r) * k, 1 * k, 1.7 * k, css(pick([0xd8641f, 0xa8431a], r), 0.8));
      for (let i = 0; i < 6; i++) ellipse(c, cx + between(-17, 17, r) * k, cy + between(5, 14, r) * k, between(1.5, 3.4, r) * k, between(1, 2, r) * k, css(pick([0x14100d, 0x7b7369], r), 0.8));
      break;
    }
    case 'boulder': {
      const col = look === 'mountains' || look === 'peaks' ? 0x7d776c : 0x7e7d78;
      crag(c, cx, cy - 2 * k, 42 * k, 32 * k, k, { color: col, tall: false, moss: look === 'peaks' || look === 'mountains' || look === 'cave' ? undefined : 0x5f7038, snow: look === 'peaks' }, r);
      stone(c, cx - 17 * k, cy + 11 * k, 13 * k, 10 * k, col, r);
      stone(c, cx + 16 * k, cy + 12 * k, 10 * k, 8 * k, col, r);
      break;
    }
    case 'stalagmites': {
      const col = 0x6d6154;
      softSpot(c, cx + 4 * k, cy + 9 * k, 26 * k, 10 * k, 0x050403, 0.6);
      const spikes = [[-13, 4, 9, 30], [12, 3, 9, 25], [0, 9, 11, 40], [-19, 11, 6, 15], [18, 12, 6, 14], [6, 13, 6, 14]].map(([dx, dy, w, h]) => [cx + dx * k, cy + dy * k, w * k, h * k * between(0.85, 1.15, r)] as const);
      for (const [sx, sy, w, h] of spikes) {
        const lean = between(-2, 2, r) * k;
        fillShape(c, [[sx - w, sy], [sx - w * 0.5, sy - h * 0.45], [sx + lean, sy - h], [sx + w * 0.5, sy - h * 0.4], [sx + w, sy], [sx, sy + w * 0.45]], css(shade(col, -0.42)));
        fillShape(c, [[sx - w, sy], [sx - w * 0.5, sy - h * 0.45], [sx + lean, sy - h], [sx, sy - h * 0.4], [sx - w * 0.1, sy + w * 0.35]], css(shade(col, 0.04)));
        fillShape(c, [[sx - w * 0.8, sy - h * 0.06], [sx - w * 0.45, sy - h * 0.45], [sx + lean, sy - h], [sx - w * 0.2, sy - h * 0.42], [sx - w * 0.5, sy]], css(shade(col, 0.26), 0.85));
        for (let i = 1; i < 4; i++) line(c, sx - w * (1 - i * 0.24), sy - h * i * 0.2, sx + w * (0.9 - i * 0.24), sy - h * i * 0.19, css(shade(col, -0.55), 0.4), 0.9 * k);
      }
      break;
    }
    case 'tomb': {
      const rock = pick([0x8b8a84, 0x7f7d78, 0x97938a], r);
      softSpot(c, cx + 5 * k, cy + 11 * k, 28 * k, 10 * k, 0x060605, 0.5);
      c.fillStyle = css(shade(rock, -0.5));
      c.fillRect(cx - 23 * k, cy + 9 * k, 46 * k, 4 * k);
      c.fillStyle = css(shade(rock, -0.3));
      c.fillRect(cx - 20 * k, cy - 6 * k, 40 * k, 16 * k);
      for (let i = 0; i < 4; i++) {
        c.fillStyle = css(shade(rock, -0.14));
        c.fillRect(cx + (-18 + i * 9.4) * k, cy - 3 * k, 7.4 * k, 11 * k);
        c.fillStyle = css(shade(rock, 0.1), 0.7);
        c.fillRect(cx + (-18 + i * 9.4) * k, cy - 3 * k, 1.2 * k, 11 * k);
      }
      fillShape(c, [[cx - 23 * k, cy - 5 * k], [cx - 20 * k, cy - 22 * k], [cx + 20 * k, cy - 22 * k], [cx + 23 * k, cy - 5 * k]], css(shade(rock, 0.12)));
      fillShape(c, [[cx - 17 * k, cy - 9 * k], [cx - 15 * k, cy - 19 * k], [cx + 15 * k, cy - 19 * k], [cx + 17 * k, cy - 9 * k]], css(shade(rock, -0.04)));
      c.fillStyle = css(shade(rock, 0.2));
      c.fillRect(cx - 1.4 * k, cy - 18.5 * k, 2.8 * k, 9 * k);
      c.fillRect(cx - 9 * k, cy - 15 * k, 18 * k, 2.2 * k);
      c.fillStyle = css(shade(rock, -0.45));
      c.fillRect(cx - 23 * k, cy - 5 * k, 46 * k, 2.4 * k);
      curve(c, cx + between(6, 16, r) * k, cy - 21 * k, cx + between(8, 18, r) * k, cy - 7 * k, 3 * k, css(0x24221f, 0.5), 1 * k);
      if (look === 'graveyard') tufts(c, cx, cy + 14 * k, 22 * k, k, 0x55683a, 9, r);
      break;
    }
    case 'column': {
      const rock = look === 'crypt' || look === 'keep' ? 0x86827a : 0xa39b8a;
      softSpot(c, cx + 7 * k, cy + 10 * k, 24 * k, 10 * k, 0x080706, 0.5);
      c.fillStyle = css(shade(rock, -0.35));
      c.fillRect(cx - 15 * k, cy + 4 * k, 30 * k, 9 * k);
      c.fillStyle = css(shade(rock, 0.08));
      c.fillRect(cx - 15 * k, cy + 2 * k, 30 * k, 4 * k);
      const top = cy - between(17, 25, r) * k;
      for (let i = 0; i < 6; i++) {
        c.fillStyle = css(shade(rock, 0.16 - i * 0.11));
        c.fillRect(cx + (-10 + i * 3.35) * k, top, 3.4 * k, cy + 3 * k - top);
        line(c, cx + (-10 + i * 3.35) * k, top, cx + (-10 + i * 3.35) * k, cy + 3 * k, css(shade(rock, -0.5), 0.5), 0.8 * k);
      }
      fillShape(c, [[cx - 11 * k, top + 2 * k], [cx - 8 * k, top - 5 * k], [cx - 1 * k, top - 1 * k], [cx + 4 * k, top - 7 * k], [cx + 11 * k, top + 2 * k], [cx + 5 * k, top + 5 * k], [cx - 5 * k, top + 5 * k]], css(shade(rock, 0.22)));
      // The drum that fell off it.
      const dx = cx + (r() < 0.5 ? -17 : 17) * k;
      ellipse(c, dx, cy + 11 * k, 9 * k, 7 * k, css(shade(rock, -0.35)));
      ellipse(c, dx - 1.5 * k, cy + 9.5 * k, 7 * k, 5.4 * k, css(shade(rock, 0.06)));
      stone(c, cx + between(-6, 6, r) * k, cy + 15 * k, 8 * k, 6 * k, rock, r);
      break;
    }
    case 'boat': {
      softSpot(c, cx + 4 * k, cy + 9 * k, 28 * k, 11 * k, 0x080604, 0.45);
      const wood = 0x7a5a3a;
      fillShape(c, [[cx - 27 * k, cy - 8 * k], [cx - 17 * k, cy + 11 * k], [cx + 15 * k, cy + 12 * k], [cx + 27 * k, cy - 10 * k], [cx + 12 * k, cy - 2 * k], [cx - 13 * k, cy - 1 * k]], css(shade(wood, -0.28)));
      for (let i = 1; i < 4; i++) curve(c, cx - (26 - i * 2.4) * k, cy + (-6 + i * 4) * k, cx + (26 - i * 2.6) * k, cy + (-8 + i * 4.4) * k, 11 * k, css(shade(wood, -0.55), 0.7), 1.1 * k);
      fillShape(c, [[cx - 27 * k, cy - 8 * k], [cx - 12 * k, cy - 14 * k], [cx + 11 * k, cy - 15 * k], [cx + 27 * k, cy - 10 * k], [cx + 13 * k, cy - 1 * k], [cx - 13 * k, cy]], css(shade(wood, -0.55)), true);
      trace(c, [[cx - 27 * k, cy - 8 * k], [cx - 12 * k, cy - 14 * k], [cx + 11 * k, cy - 15 * k], [cx + 27 * k, cy - 10 * k], [cx + 13 * k, cy - 1 * k], [cx - 13 * k, cy]], true);
      c.strokeStyle = css(shade(wood, 0.3));
      c.lineWidth = 2.4 * k;
      c.stroke();
      for (const u of [-8, 7]) line(c, cx + u * k, cy - 13 * k, cx + (u + 1) * k, cy - 2 * k, css(shade(wood, 0.15)), 4 * k);
      line(c, cx - 21 * k, cy - 14 * k, cx + 15 * k, cy + 3 * k, css(0xa58358), 2 * k);
      break;
    }
  }
}

// ---- cover between tiles ----------------------------------------------------------------------------------

/**
 * Cover on the line that runs from (x, y) `S` pixels to the right, or `down`ward. It stands on the line, so it reaches
 * a little into the tiles on both sides. `ends`: whether it goes on past each end (a fence keeps its corner posts).
 */
export function drawCover(c: Ctx, kind: CoverKind, x: number, y: number, S: number, down: boolean, look: Look, r: Rand): void {
  const k = S / 56;
  // A point `t` (0-1) along the line, `off` pixels (at 56 a tile) to its near side (below it, or right of it).
  const at = (t: number, off = 0): [number, number] => (down ? [x + off * k, y + t * S] : [x + t * S, y + off * k]);
  const snow = look === 'peaks';
  switch (kind) {
    case 'fence':
    case 'railing': {
      const wood = kind === 'railing' ? 0x8f6d45 : pick([0x86653f, 0x7a5c3a], r);
      const posts = down ? 4 : 3;
      const tall = (kind === 'railing' ? 11 : 13) * k;
      const list = Array.from({ length: posts }, (_, i) => at((i + 0.5) / posts, 1 + (r() - 0.5) * 1.5));
      if (down) softSpot(c, x + 5 * k, y + S / 2, 6 * k, S * 0.5, 0x060a04, 0.35);
      else softSpot(c, x + S / 2 + 2 * k, y + 4 * k, S * 0.5, 4.5 * k, 0x060a04, 0.4);
      const post = ([px, py]: [number, number]) => {
        const h = tall * between(0.92, 1.12, r);
        c.fillStyle = css(shade(wood, -0.38));
        c.fillRect(px - 2 * k, py - h, 4.2 * k, h);
        c.fillStyle = css(shade(wood, 0.08));
        c.fillRect(px - 2 * k, py - h, 2 * k, h);
        ellipse(c, px + 0.1 * k, py - h, 2.1 * k, 1.1 * k, css(shade(wood, 0.3)));
      };
      const rails = [0.42, 0.82];
      if (down) {
        // Seen end on: the rails run from post to post up the page.
        const [ax, ay] = at(0, 1);
        const [bx, by] = at(1, 1);
        for (const v of rails) {
          line(c, ax + 1 * k, ay - tall * v, bx + 1 * k, by - tall * v, css(shade(wood, -0.42)), 2.6 * k);
          line(c, ax, ay - tall * v, bx, by - tall * v, css(shade(wood, 0.12)), 1.6 * k);
        }
        list.forEach(post);
      } else {
        list.forEach(post);
        for (const v of rails) {
          const dy = (r() - 0.5) * 2 * k;
          const [ax, ay] = at(0, 1);
          const [bx, by] = at(1, 1);
          line(c, ax, ay - tall * v + dy + 1 * k, bx, by - tall * v - dy + 1 * k, css(shade(wood, -0.45)), 3.2 * k);
          line(c, ax, ay - tall * v + dy, bx, by - tall * v - dy, css(shade(wood, 0.16)), 2 * k);
        }
      }
      break;
    }
    case 'hedge': {
      const green = pick([0x39602c, 0x3f6830, 0x335728], r);
      if (down) softSpot(c, x + 6 * k, y + S / 2, 10 * k, S * 0.54, 0x060a04, 0.45);
      else softSpot(c, x + S / 2 + 2 * k, y + 5 * k, S * 0.54, 8 * k, 0x060a04, 0.45);
      for (const [n, size, lift, t] of [[7, 8.5, 2, -0.35], [8, 7, 5, -0.05], [6, 4.6, 8.5, 0.18]] as const) {
        for (let i = 0; i < n; i++) {
          const [px, py] = at((i + 0.5) / n + (r() - 0.5) * 0.06, between(-2, 2, r));
          fillShape(c, roughRing(px, py - lift * k, size * k * (down ? 0.92 : 1.05), size * k * 0.82, 0.28, r, 8), css(shade(green, t + (r() - 0.5) * 0.12)), true);
        }
      }
      for (let i = 0; i < 26; i++) {
        const [px, py] = at(r(), between(-6, 5, r));
        ellipse(c, px, py - between(2, 11, r) * k, 1.5 * k, 0.9 * k, css(shade(green, between(0.1, 0.45, r)), 0.85), r() * 3);
      }
      if (r() < 0.45) for (let i = 0; i < 5; i++) {
        const [px, py] = at(r(), between(-4, 3, r));
        ellipse(c, px, py - between(4, 10, r) * k, 1.2 * k, 1.2 * k, css(pick([0xf0e6ea, 0xd96a7a, 0xf2f0d8], r)));
      }
      break;
    }
    case 'log':
    case 'driftwood': {
      const bark = kind === 'log' ? pick([0x5f472f, 0x6a4f35], r) : 0xa59a87;
      const R = 5.6 * k;
      const [ax, ay] = at(0.03, 1);
      const [bx, by] = at(0.97, 1);
      if (down) softSpot(c, x + 7 * k, y + S / 2, 9 * k, S * 0.54, 0x060503, 0.45);
      else softSpot(c, x + S / 2 + 3 * k, y + 6 * k, S * 0.54, 7 * k, 0x060503, 0.45);
      c.lineCap = 'round';
      line(c, ax, ay - R * 0.5, bx, by - R * 0.5, css(shade(bark, -0.4)), R * 2);
      line(c, ax - (down ? R * 0.35 : 0), ay - R * 0.5 - (down ? 0 : R * 0.35), bx - (down ? R * 0.35 : 0), by - R * 0.5 - (down ? 0 : R * 0.35), css(bark), R * 1.2);
      line(c, ax - (down ? R * 0.6 : 0), ay - R * 0.5 - (down ? 0 : R * 0.65), bx - (down ? R * 0.6 : 0), by - R * 0.5 - (down ? 0 : R * 0.65), css(shade(bark, 0.24), 0.8), R * 0.4);
      c.lineCap = 'butt';
      for (let i = 0; i < 9; i++) {
        const t = between(0.06, 0.85, r);
        const o = between(-5, 3, r);
        const [px, py] = at(t, o);
        const [qx, qy] = at(t + between(0.05, 0.14, r), o);
        line(c, px, py - R * 0.4, qx, qy - R * 0.4, css(shade(bark, -0.5), 0.55), 0.9 * k);
      }
      // The sawn or broken end.
      const [ex, ey] = down ? at(0.985, 1) : at(0.02, 1);
      ellipse(c, ex, ey - R * 0.5, down ? R * 0.95 : R * 0.55, down ? R * 0.6 : R * 0.95, css(kind === 'log' ? 0xb48a58 : 0xc4baa6));
      ellipse(c, ex, ey - R * 0.5, down ? R * 0.5 : R * 0.3, down ? R * 0.3 : R * 0.5, css(kind === 'log' ? 0x8f6a40 : 0xa0957f));
      if (kind === 'log') for (let i = 0; i < 4; i++) {
        const [px, py] = at(between(0.15, 0.85, r), between(-4, 0, r));
        fillShape(c, roughRing(px, py - R * 0.7, between(3, 6, r) * k, between(1.6, 3, r) * k, 0.4, r, 8), css(shade(0x5f7a35, between(-0.1, 0.2, r)), 0.85), true);
      } else {
        const [px, py] = at(0.6, 0);
        curve(c, px, py - R, px + (down ? 11 : 6) * k, py - R - 9 * k, 3 * k, css(shade(bark, -0.1)), 2.6 * k);
      }
      break;
    }
    case 'graves': {
      const stones = down ? [0.28, 0.78] : r() < 0.35 ? [0.28, 0.74] : [0.5];
      for (const t of stones) {
        const [px, py] = at(t, 3);
        const rock = pick([0x92918b, 0x85847f, 0xa09c92, 0x7c8078], r);
        const h = between(18, 23, r) * k;
        const w = between(7.5, 9.5, r) * k;
        const tilt = between(-0.09, 0.09, r);
        softSpot(c, px + 5 * k, py + 1 * k, w * 1.6, 4 * k, 0x060605, 0.5);
        c.save();
        c.translate(px, py);
        c.rotate(tilt);
        const slab = (inset: number, dx: number) => {
          c.beginPath();
          c.moveTo(-w + inset + dx, 1 * k);
          if (stones.length === 1 && w > 8.8 * k) {
            c.lineTo(-w + inset + dx, -h + 4 * k + inset);
            c.lineTo(dx, -h - 1 * k + inset);
            c.lineTo(w - inset + dx, -h + 4 * k + inset);
          } else {
            c.lineTo(-w + inset + dx, -h + w);
            c.arc(dx, -h + w, w - inset, Math.PI, 0);
          }
          c.lineTo(w - inset + dx, 1 * k);
          c.closePath();
        };
        slab(0, 1.8 * k);
        c.fillStyle = css(shade(rock, -0.5));
        c.fill();
        slab(0, 0);
        c.fillStyle = css(shade(rock, 0.04));
        c.fill();
        slab(1.6 * k, 0);
        c.strokeStyle = css(shade(rock, 0.24), 0.8);
        c.lineWidth = 1 * k;
        c.stroke();
        for (let i = 0; i < 3; i++) line(c, -w * 0.5, -h * (0.62 - i * 0.16), w * between(0.2, 0.5, r), -h * (0.62 - i * 0.16), css(shade(rock, -0.45), 0.8), 1.1 * k);
        c.restore();
        for (let i = 0; i < 2; i++) ellipse(c, px + between(-0.8, 0.8, r) * w, py - h * between(0.05, 0.6, r), between(1.5, 3, r) * k, between(1, 2, r) * k, css(0x6f7d45, 0.6));
        tufts(c, px, py + 1.5 * k, w * 1.3, k, 0x55683a, 7, r);
      }
      break;
    }
    case 'stoneWall': {
      const rock = look === 'crypt' || look === 'keep' ? 0x79756d : look === 'farmland' || look === 'moor' || look === 'hills' ? 0x86847b : 0x97907f;
      if (down) softSpot(c, x + 7 * k, y + S / 2, 11 * k, S * 0.54, 0x060605, 0.5);
      else softSpot(c, x + S / 2 + 3 * k, y + 6 * k, S * 0.54, 9 * k, 0x060605, 0.5);
      const rows = down ? 2 : 3;
      const n = down ? 5 : 5;
      // Dry stones, course on course.
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5 + (row % 2 ? 0.32 : 0) - 0.1) / n;
          if (t > 1) continue;
          const [px, py] = at(t, down ? (row ? -2.2 : 2.4) : 3.5);
          const lift = down ? row * 4.4 + 1 : row * 5.6;
          stone(c, px + (r() - 0.5) * 1.5 * k, py - lift * k, (down ? 14 : 12.6) * k * between(0.85, 1.15, r), (down ? 13 : 8) * k * between(0.9, 1.15, r), shade(rock, (r() - 0.5) * 0.22 + row * 0.04), r, false);
        }
      }
      for (let i = 0; i < 2; i++) if (r() < 0.6) {
        const [px, py] = at(r(), 0);
        fillShape(c, roughRing(px, py - 6 * k, between(3, 6, r) * k, between(1.5, 3, r) * k, 0.4, r, 8), css(shade(snow ? 0xe6eef6 : 0x66763c, between(-0.1, 0.1, r)), 0.75), true);
      }
      break;
    }
    case 'boulders': {
      const col = look === 'cave' ? 0x6d6154 : look === 'coast' ? 0x7f7a70 : look === 'mountains' || look === 'peaks' ? 0x7d776c : 0x807e78;
      const spots = down ? [[0.18, 12, 13], [0.5, 15, 16], [0.83, 13, 13]] : [[0.17, 16, 14], [0.5, 20, 17], [0.84, 16, 13]];
      for (const [t, w, h] of spots) {
        const [px, py] = at(t + (r() - 0.5) * 0.06, 1);
        const s = between(0.9, 1.15, r);
        stone(c, px, py - 3.5 * k, w * k * s, h * k * s, shade(col, (r() - 0.5) * 0.14), r);
        if (snow) fillShape(c, roughRing(px - 1.5 * k, py - (h * 0.36 + 3) * k * s, w * 0.36 * k * s, h * 0.18 * k * s, 0.25, r, 8), css(0xeaf2f9, 0.95), true);
      }
      for (const t of [0.34, 0.67]) {
        const [px, py] = at(t, between(2, 5, r));
        stone(c, px, py, 7 * k, 6 * k, col, r);
      }
      break;
    }
    case 'barricade': {
      const wood = 0x7d5b38;
      if (down) softSpot(c, x + 7 * k, y + S / 2, 11 * k, S * 0.54, 0x060503, 0.5);
      else softSpot(c, x + S / 2 + 3 * k, y + 6 * k, S * 0.54, 9 * k, 0x060503, 0.5);
      // Crossed stakes with sharpened points, boards nailed over them.
      const n = down ? 4 : 5;
      for (let i = 0; i < n; i++) {
        const [px, py] = at((i + 0.5) / n, 3);
        const lean = (i % 2 ? 1 : -1) * between(3, 5.5, r) * k;
        const h = between(17, 21, r) * k;
        const tip: [number, number] = [px + lean, py - h];
        const w = 2.7 * k;
        fillShape(c, [[px - lean - w, py + 1 * k], [tip[0] - w, tip[1]], [tip[0] + lean * 0.35, tip[1] - 6 * k], [tip[0] + w, tip[1]], [px - lean + w, py + 1 * k]], css(shade(wood, -0.3)));
        fillShape(c, [[px - lean - w, py + 1 * k], [tip[0] - w, tip[1]], [tip[0] + lean * 0.35, tip[1] - 6 * k], [tip[0], tip[1]], [px - lean, py + 1 * k]], css(shade(wood, 0.08)));
        fillShape(c, [[tip[0] - w, tip[1]], [tip[0] + lean * 0.35, tip[1] - 6 * k], [tip[0] + w, tip[1]]], css(shade(wood, 0.36)));
      }
      for (const v of [6, 12.5]) {
        const [ax, ay] = at(0.01, 3);
        const [bx, by] = at(0.99, 3);
        const dy = between(-1.6, 1.6, r) * k;
        line(c, ax, ay - v * k + dy + 1.3 * k, bx, by - v * k - dy + 1.3 * k, css(shade(wood, -0.5)), 5 * k);
        line(c, ax, ay - v * k + dy, bx, by - v * k - dy, css(shade(wood, between(0.05, 0.16, r))), 3.8 * k);
        for (const t of [0.12, 0.5, 0.88]) {
          const [px, py] = at(t, 3);
          ellipse(c, px, py - v * k, 0.8 * k, 0.8 * k, css(0x2a2622));
        }
      }
      break;
    }
  }
}
