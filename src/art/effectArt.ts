// The look of effects lying on battle tiles (Firestorm, Blizzard, Rain, Burning Ground, a Brutalize wind-up), drawn
// with Phaser Graphics from simple shapes and redrawn as they flicker. The map under them: terrainArt.ts.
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

/** What a tile effect looks like: fire, ice, water (Rain), a delayed strike's warning, or anything else (arcane). */
export type EffectLook = 'fire' | 'ice' | 'water' | 'delayed' | 'arcane';

/**
 * One tile of a tile effect. `phase` (0-1) animates it a little (flames flicker, rain falls) when redrawn; `edge`
 * says which sides border tiles outside the effect, to draw its rim there.
 */
export function drawEffectTile(g: G, look: EffectLook, px: number, py: number, size: number, x: number, y: number, edge: TileNeighbours, phase = 0): void {
  const r = tileRand(x, y, 7);
  const k = size / 56;
  const at = (u: number, v: number) => [px + u * k, py + v * k] as const;
  switch (look) {
    case 'fire':
      fire(g, px, py, size, k, r, at, phase);
      break;
    case 'ice':
      ice(g, px, py, size, k, r, at);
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
  const rim = { fire: 0xffa040, ice: 0xd8f1ff, water: 0x7fa8ff, delayed: 0xff4040, arcane: 0xd0a8ff }[look];
  g.lineStyle(Math.max(2, 2.5 * k), rim, 0.85);
  if (!edge.n) g.lineBetween(px + 1, py + 1, px + size - 1, py + 1);
  if (!edge.s) g.lineBetween(px + 1, py + size - 1, px + size - 1, py + size - 1);
  if (!edge.w) g.lineBetween(px + 1, py + 1, px + 1, py + size - 1);
  if (!edge.e) g.lineBetween(px + size - 1, py + 1, px + size - 1, py + size - 1);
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
  // Flames: layered teardrops (red, orange, yellow), each flickering with the phase.
  for (let i = 0; i < 4; i++) {
    const [fx, fy] = at(9 + i * 12 + (r() - 0.5) * 5, 44 + r() * 8);
    const flick = 0.85 + 0.25 * Math.sin((phase + r()) * Math.PI * 2);
    const h = (16 + r() * 10) * k * flick;
    const w = (5 + r() * 2.5) * k;
    for (const [c, s, a] of [[0xd8321a, 1, 0.85], [0xff8a1e, 0.7, 0.9], [0xffe066, 0.38, 0.95]] as const) {
      g.fillStyle(c, a);
      g.fillTriangle(fx - w * s, fy, fx, fy - h * s, fx + w * s, fy);
      g.fillCircle(fx, fy - w * s * 0.2, w * s);
    }
  }
  // Embers drifting up.
  for (let i = 0; i < 5; i++) {
    const [ex, ey] = at(4 + r() * 48, 4 + ((r() * 40 + 40 - phase * 40) % 40));
    g.fillStyle(r() < 0.5 ? 0xffd166 : 0xff7a2e, 0.9).fillCircle(ex, ey, (0.8 + r() * 0.8) * k);
  }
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
