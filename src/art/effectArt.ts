// The look of effects lying on battle tiles (Firestorm, Blizzard, Rain, Burning Ground, a Brutalize wind-up), drawn
// with Phaser Graphics from simple shapes. ui/effectTiles.ts makes textures of them; the map under them: terrainArt.ts.
import type Phaser from 'phaser';
import { tileRand } from './paint';

type G = Phaser.GameObjects.Graphics;
type At = (u: number, v: number) => readonly [number, number];

/** Which neighbours of a tile share its effect. */
export interface TileNeighbours {
  n: boolean;
  s: boolean;
  e: boolean;
  w: boolean;
}

/**
 * What a tile effect looks like: fire (Burning Ground), something burning where it stands (wildfire: it shows through the flames; blaze: it's
 * as tall as a tree), ice (Frozen Ground), what a storm brings down over either (cinders: Firestorm; snow: Blizzard), water (Rain), a delayed strike's warning, or anything else (arcane).
 */
export type EffectLook = 'fire' | 'wildfire' | 'blaze' | 'ice' | 'cinders' | 'snow' | 'water' | 'delayed' | 'arcane';

/** How far an effect may reach past its tile, as a share of the tile (flames up a tree). */
export const EFFECT_HEADROOM = 0.35;

/**
 * One tile of a tile effect. `phase` (0-1) animates it a little: flames flicker, rain falls. `x` and `y` say which of its
 * versions it is.
 */
export function drawEffectTile(g: G, look: EffectLook, px: number, py: number, size: number, x: number, y: number, phase = 0): void {
  const r = tileRand(x, y, 7);
  const k = size / 56;
  const at = (u: number, v: number) => [px + u * k, py + v * k] as const;
  switch (look) {
    case 'fire':
      fire(g, px, py, size, k, r, at, phase);
      break;
    case 'wildfire':
    case 'blaze':
      wildfire(g, px, py, size, k, r, at, phase, look === 'blaze');
      break;
    case 'ice':
      ice(g, px, py, size, k, r, at);
      break;
    case 'cinders':
    case 'snow':
      storm(g, px, py, size, k, r, phase, look);
      break;
    case 'water':
      rain(g, px, py, size, k, r, at, phase);
      break;
    case 'delayed':
      warning(g, px, py, size, k, phase);
      break;
    default:
      arcane(g, px, py, size, k, r, at, phase);
  }
}

/** The rim of a tile effect, on the sides where `edge` says it ends. */
export function drawEffectRim(g: G, look: EffectLook, px: number, py: number, size: number, edge: TileNeighbours): void {
  const k = size / 56;
  const rim = { fire: 0xffa040, wildfire: 0xffa040, blaze: 0xffa040, ice: 0xd8f1ff, cinders: 0xffe08a, snow: 0xffffff, water: 0x7fa8ff, delayed: 0xff4040, arcane: 0xd0a8ff }[look];
  g.lineStyle(Math.max(2, 2.5 * k), rim, 0.85);
  if (!edge.n) g.lineBetween(px + 1, py + 1, px + size - 1, py + 1);
  if (!edge.s) g.lineBetween(px + 1, py + size - 1, px + size - 1, py + size - 1);
  if (!edge.w) g.lineBetween(px + 1, py + 1, px + 1, py + size - 1);
  if (!edge.e) g.lineBetween(px + size - 1, py + 1, px + size - 1, py + size - 1);
}

/** Cover on fire: a row of flames along the line it stands on, from (x0, y0) to (x1, y1). */
export function drawBurningLine(g: G, x0: number, y0: number, x1: number, y1: number, size: number, salt: number, phase = 0): void {
  const k = size / 56;
  const r = tileRand(salt, 3, 9);
  g.lineStyle(9 * k, 0xff5a1a, 0.28).lineBetween(x0, y0, x1, y1);
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.3 + r() * 0.4) / 6;
    flame(g, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 3 * k, k * 0.85, r, phase);
  }
}

/** One tongue of flame: layered teardrops (red, orange, yellow), flickering with the phase. */
function flame(g: G, x: number, y: number, k: number, r: () => number, phase: number): void {
  const flick = 0.85 + 0.25 * Math.sin((phase + r()) * Math.PI * 2);
  const h = (16 + r() * 10) * k * flick;
  const w = (5 + r() * 2.5) * k;
  for (const [c, s, a] of [[0xd8321a, 1, 0.85], [0xff8a1e, 0.7, 0.9], [0xffe066, 0.38, 0.95]] as const) {
    g.fillStyle(c, a);
    g.fillPoints(drop(x, y, w * s, h * s), true);
  }
}

/** A teardrop: round below, drawn up to a point. */
const drop = (x: number, y: number, w: number, h: number) => [
  { x, y: y - h }, { x: x + w * 0.72, y: y - w * 0.9 }, { x: x + w, y: y - w * 0.2 }, { x: x + w * 0.7, y: y + w * 0.55 }, { x, y: y + w * 0.8 },
  { x: x - w * 0.7, y: y + w * 0.55 }, { x: x - w, y: y - w * 0.2 }, { x: x - w * 0.72, y: y - w * 0.9 },
] as Phaser.Math.Vector2[];

/** Something on the ground on fire: flames through it that leave it to be seen, up it if it's a tree. */
function wildfire(g: G, px: number, py: number, size: number, k: number, r: () => number, at: At, phase: number, tall: boolean): void {
  g.fillStyle(0xff5a1a, tall ? 0.16 : 0.24).fillRect(px, py, size, size);
  const flames: [number, number, number][] = tall
    ? [[28, 4, 0.8], [18, 17, 0.95], [38, 19, 0.95], [28, 30, 1.1], [15, 44, 1], [41, 45, 1], [28, 52, 1.05]]
    : [[14, 22, 0.8], [40, 24, 0.8], [27, 36, 0.95], [11, 48, 1], [45, 49, 1], [29, 53, 0.95]];
  for (const [u, v, s] of flames) flame(g, ...at(u + (r() - 0.5) * 6, v + (r() - 0.5) * 4), k * s, r, phase);
  embers(g, k, r, at, phase, tall ? -14 : 0);
}

/** Embers drifting up. */
function embers(g: G, k: number, r: () => number, at: At, phase: number, from: number): void {
  for (let i = 0; i < 5; i++) {
    const [ex, ey] = at(4 + r() * 48, from + 4 + ((r() * 40 + 40 - phase * 40) % 40));
    const s = (0.8 + r() * 0.8) * k;
    g.fillStyle(r() < 0.5 ? 0xffd166 : 0xff7a2e, 0.9).fillRect(ex - s, ey - s, s * 2, s * 2);
  }
}

/** Fire: scorched, glowing ground under tongues of flame, with embers. */
function fire(g: G, px: number, py: number, size: number, k: number, r: () => number, at: At, phase: number): void {
  g.fillStyle(0x3a1408, 0.45).fillRect(px, py, size, size);
  g.fillStyle(0xff5a1a, 0.22).fillRect(px, py, size, size);
  // Glowing cracks in the ground.
  g.lineStyle(Math.max(1, 1.3 * k), 0xffb347, 0.7);
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = at(6 + r() * 44, 8 + r() * 40);
    const [bx, by] = at(6 + r() * 44, 8 + r() * 40);
    g.lineBetween(ax, ay, (ax + bx) / 2 + (r() - 0.5) * 6 * k, (ay + by) / 2);
    g.lineBetween((ax + bx) / 2 + (r() - 0.5) * 6 * k, (ay + by) / 2, bx, by);
  }
  for (let i = 0; i < 4; i++) {
    const [fx, fy] = at(9 + i * 12 + (r() - 0.5) * 5, 44 + r() * 8);
    flame(g, fx, fy, k, r, phase);
  }
  embers(g, k, r, at, phase, 0);
}

/** Ice: a pale frost sheet with crystal shards and snowflakes. */
function ice(g: G, px: number, py: number, size: number, k: number, r: () => number, at: At): void {
  g.fillStyle(0xdff3ff, 0.42).fillRect(px, py, size, size);
  // Frost cracks.
  g.lineStyle(Math.max(1, k), 0xffffff, 0.65);
  for (let i = 0; i < 4; i++) {
    // Kept inside the tile, so the frost ends where the effect does.
    const [ax, ay] = at(14 + r() * 28, 14 + r() * 28);
    const a = r() * Math.PI * 2;
    g.lineBetween(ax, ay, ax + Math.cos(a) * 12 * k, ay + Math.sin(a) * 12 * k);
  }
  // Crystal shards: thin upright diamonds with a lit face.
  for (let i = 0; i < 3; i++) {
    const [cx, cy] = at(10 + r() * 36, 26 + r() * 22);
    const h = (8 + r() * 8) * k;
    const w = (2.5 + r() * 1.5) * k;
    g.fillStyle(0x8fd0ff, 0.9).fillTriangle(cx - w, cy, cx, cy - h, cx + w, cy);
    g.fillStyle(0xe9f8ff, 0.95).fillTriangle(cx - w, cy, cx, cy - h, cx, cy);
    g.fillStyle(0x5aa8e0, 0.8).fillTriangle(cx - w, cy, cx + w, cy, cx, cy + h * 0.25);
  }
  // Snowflakes: six-armed stars.
  g.lineStyle(Math.max(1, 1.1 * k), 0xffffff, 0.95);
  for (let i = 0; i < 3; i++) {
    const [sx, sy] = at(6 + r() * 44, 6 + r() * 20);
    const s = (2.5 + r() * 1.5) * k;
    for (let a = 0; a < 3; a++) {
      const ang = (a / 3) * Math.PI + 0.3;
      g.lineBetween(sx - Math.cos(ang) * s, sy - Math.sin(ang) * s, sx + Math.cos(ang) * s, sy + Math.sin(ang) * s);
    }
  }
}

/** A storm over the ground: burning cinders with fiery tails, or snow and hail, driven down across the tile. */
function storm(g: G, px: number, py: number, size: number, k: number, r: () => number, phase: number, look: 'cinders' | 'snow'): void {
  const hot = look === 'cinders';
  g.fillStyle(hot ? 0xff7a1e : 0xcfeaff, hot ? 0.16 : 0.2).fillRect(px, py, size, size);
  // Each falls through the tile once a round of the flicker, blown to the left, and fades in and out at its edges.
  for (let i = 0; i < (hot ? 6 : 11); i++) {
    const t = (r() + phase) % 1;
    const len = (hot ? 13 + r() * 7 : 6 + r() * 6) * k;
    const x = px + (0.16 + r() * 0.8) * size - (t - 0.5) * 12 * k;
    const y = py - 4 * k + t * (size + 2 * k);
    const a = Math.min(1, Math.min(t, 1 - t) * 6);
    if (hot) {
      g.lineStyle(3.4 * k, 0xff6a1e, 0.55 * a).lineBetween(x + len * 0.34, y - len, x, y);
      g.lineStyle(1.7 * k, 0xffd76a, 0.95 * a).lineBetween(x + len * 0.2, y - len * 0.6, x, y);
      g.fillStyle(0xfff3c4, a).fillRect(x - 1.7 * k, y - 1.7 * k, 3.4 * k, 3.4 * k);
    } else {
      g.lineStyle(1.5 * k, 0xffffff, 0.75 * a).lineBetween(x + len * 0.5, y - len, x, y);
      g.fillStyle(0xffffff, a).fillRect(x - 1.3 * k, y - 1.3 * k, 2.6 * k, 2.6 * k);
    }
  }
}

/** Rain: a wet sheen with puddles, ripple rings and falling streaks. */
function rain(g: G, px: number, py: number, size: number, k: number, r: () => number, at: At, phase: number): void {
  g.fillStyle(0x1d3f8a, 0.3).fillRect(px, py, size, size);
  for (let i = 0; i < 2; i++) {
    const [cx, cy] = at(12 + r() * 32, 18 + r() * 28);
    const w = (12 + r() * 10) * k;
    g.fillStyle(0x4f7fd8, 0.45).fillEllipse(cx, cy, w, w * 0.45);
    g.lineStyle(Math.max(1, k), 0xbcd4ff, 0.75).strokeEllipse(cx, cy, w * 0.5, w * 0.22);
  }
  g.lineStyle(Math.max(1, 1.1 * k), 0xcfe0ff, 0.7);
  for (let i = 0; i < 7; i++) {
    const [dx, dy] = at(2 + r() * 50, (r() * 56 + phase * 56) % 50);
    g.lineBetween(dx, dy, dx - 2 * k, dy + 7 * k);
  }
}

/** A delayed strike's warning (Brutalize wind-up): a red target mark, pulsing with the phase. */
function warning(g: G, px: number, py: number, size: number, k: number, phase: number): void {
  const cx = px + size / 2;
  const cy = py + size / 2;
  const pulse = 0.75 + 0.25 * Math.sin(phase * Math.PI * 2);
  g.fillStyle(0xff2a2a, 0.18 * pulse + 0.1).fillRect(px, py, size, size);
  g.lineStyle(Math.max(2, 2.5 * k), 0xff4d4d, 0.9);
  g.strokeCircle(cx, cy, 17 * k);
  g.lineStyle(Math.max(1, 1.5 * k), 0xffb0b0, 0.8);
  g.strokeCircle(cx, cy, 9 * k * pulse);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.lineBetween(cx + dx * 12 * k, cy + dy * 12 * k, cx + dx * 23 * k, cy + dy * 23 * k);
  // Cracks spreading from the middle.
  g.lineStyle(Math.max(1, k), 0x5a0a0a, 0.8);
  g.lineBetween(cx, cy, cx + 8 * k, cy + 5 * k);
  g.lineBetween(cx, cy, cx - 6 * k, cy + 7 * k);
  g.lineBetween(cx, cy, cx - 3 * k, cy - 8 * k);
}

/** Anything else: a violet arcane circle with motes. */
function arcane(g: G, px: number, py: number, size: number, k: number, r: () => number, at: At, phase: number): void {
  g.fillStyle(0x8a4dff, 0.22).fillRect(px, py, size, size);
  const cx = px + size / 2;
  const cy = py + size / 2;
  g.lineStyle(Math.max(1, 1.4 * k), 0xd0a8ff, 0.8).strokeCircle(cx, cy, 16 * k);
  g.lineStyle(Math.max(1, k), 0xe8d6ff, 0.6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + phase * Math.PI;
    const b = a + (Math.PI * 2) / 3;
    g.lineBetween(cx + Math.cos(a) * 16 * k, cy + Math.sin(a) * 16 * k, cx + Math.cos(b) * 16 * k, cy + Math.sin(b) * 16 * k);
  }
  for (let i = 0; i < 4; i++) {
    const [mx, my] = at(6 + r() * 44, 6 + r() * 44);
    g.fillStyle(0xf2e6ff, 0.85).fillCircle(mx, my, (0.8 + r()) * k);
  }
}
