// Tools for painting on a 2D canvas: seeded randomness, colors, noise and rough shapes. Used by the battle map's art
// (terrainArt.ts, terrainProps.ts). No Phaser.

export type Ctx = CanvasRenderingContext2D;
export type Rand = () => number;

/** Deterministic random numbers in [0, 1) for a tile: the same tile always looks the same. */
export function tileRand(x: number, y: number, salt = 0): Rand {
  let h = (Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)) >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One of a list. */
export const pick = <T>(list: readonly T[], r: Rand): T => list[Math.floor(r() * list.length)];
/** Somewhere from `a` to `b`. */
export const between = (a: number, b: number, r: Rand) => a + r() * (b - a);

/** Mix two 0xRRGGBB colors (t = 0: a, 1: b). */
export function mix(a: number, b: number, t: number): number {
  const m = (s: number) => Math.round(((a >> s) & 0xff) + (((b >> s) & 0xff) - ((a >> s) & 0xff)) * t) << s;
  return m(16) | m(8) | m(0);
}
/** A color darker (t < 0) or lighter (t > 0). */
export const shade = (c: number, t: number) => (t < 0 ? mix(c, 0x000000, -t) : mix(c, 0xffffff, t));

export const css = (c: number, alpha = 1) => (alpha >= 1 ? `#${c.toString(16).padStart(6, '0')}` : `rgba(${(c >> 16) & 0xff},${(c >> 8) & 0xff},${c & 0xff},${alpha.toFixed(3)})`);

// ---- noise ------------------------------------------------------------------------------------

const N = 512;
let field: Float32Array | null = null;

/** Smooth noise (0 to 1, four octaves) on a 512x512 field that repeats seamlessly, made once. */
export function noiseField(): Float32Array {
  if (field) return field;
  const out = new Float32Array(N * N);
  const r = tileRand(7, 11, 3);
  let amp = 0.5;
  for (let cells = 16; cells <= 128; cells *= 2) {
    const lattice = Float32Array.from({ length: cells * cells }, () => r());
    const step = N / cells;
    for (let y = 0; y < N; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const v = fy * fy * (3 - 2 * fy);
      const a = (y0 % cells) * cells;
      const b = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const u = fx * fx * (3 - 2 * fx);
        const x1 = (x0 + 1) % cells;
        const top = lattice[a + x0] + (lattice[a + x1] - lattice[a + x0]) * u;
        const low = lattice[b + x0] + (lattice[b + x1] - lattice[b + x0]) * u;
        out[y * N + x] += (top + (low - top) * v) * amp;
      }
    }
    amp *= 0.55;
  }
  // Spread over the whole of 0 to 1.
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  field = out;
  return out;
}

/** The noise field at any point (repeating every 512), smoothed between its samples. */
export function noiseAt(x: number, y: number): number {
  const f = noiseField();
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const u = x - x0;
  const v = y - y0;
  const a = ((y0 & 511) << 9);
  const b = (((y0 + 1) & 511) << 9);
  const l = x0 & 511;
  const m = (x0 + 1) & 511;
  const top = f[a + l] + (f[a + m] - f[a + l]) * u;
  const low = f[b + l] + (f[b + m] - f[b + l]) * u;
  return top + (low - top) * v;
}

// ---- shapes -------------------------------------------------------------------------------------

/** A rough closed outline round (cx, cy), `rough` (0-1) off an ellipse, as points. */
export function roughRing(cx: number, cy: number, rx: number, ry: number, rough: number, r: Rand, n = 10): [number, number][] {
  const turn = r() * Math.PI * 2;
  return Array.from({ length: n }, (_, i) => {
    const a = turn + ((i + (r() - 0.5) * 0.6) / n) * Math.PI * 2;
    const k = 1 - rough * r();
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
}

/** Trace a closed outline through points: straight between them, or `soft`, curving past them. */
export function trace(c: Ctx, pts: readonly (readonly [number, number])[], soft = false): void {
  c.beginPath();
  if (!soft) {
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  } else {
    const n = pts.length;
    const mid = (i: number): [number, number] => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    c.moveTo(...mid(0));
    for (let i = 1; i <= n; i++) c.quadraticCurveTo(pts[i % n][0], pts[i % n][1], ...mid(i));
  }
  c.closePath();
}

export function fillShape(c: Ctx, pts: readonly (readonly [number, number])[], fill: string | CanvasGradient, soft = false): void {
  trace(c, pts, soft);
  c.fillStyle = fill;
  c.fill();
}

export function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, turn = 0): void {
  c.beginPath();
  c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

export function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void {
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

/** A curved stroke from one point to another, bowed by `bow` pixels to its side. */
export function curve(c: Ctx, x0: number, y0: number, x1: number, y1: number, bow: number, color: string, width: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo((x0 + x1) / 2 - ((y1 - y0) / len) * bow, (y0 + y1) / 2 + ((x1 - x0) / len) * bow, x1, y1);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

/** A soft round shadow or light: `color` in the middle, fading to nothing. */
export function softSpot(c: Ctx, x: number, y: number, rx: number, ry: number, color: number, alpha: number): void {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
  g.addColorStop(0, css(color, Math.min(0.999, alpha)));
  g.addColorStop(1, css(color, 0));
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, rx, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * A stone lying on the ground: a rough shape in shadow, its lit upper-left face, a crease and a shadow under it.
 * (Light comes from the upper left everywhere on the map.)
 */
export function stone(c: Ctx, x: number, y: number, w: number, h: number, color: number, r: Rand, shadow = true): void {
  if (shadow) ellipse(c, x + w * 0.12, y + h * 0.28, w * 0.56, h * 0.42, css(0x0c0a08, 0.3));
  const n = w > 14 ? 9 : 7;
  const ring = roughRing(x, y, w / 2, h / 2, 0.24, r, n);
  fillShape(c, ring, css(shade(color, -0.32)));
  // The lit part: the same outline drawn in toward the light.
  const lit = ring.map(([px, py]) => [px * 0.8 + (x - w * 0.09) * 0.2 - w * 0.03, py * 0.78 + (y - h * 0.16) * 0.22 - h * 0.05] as [number, number]);
  fillShape(c, lit, css(shade(color, between(-0.04, 0.06, r))));
  const top = ring.map(([px, py]) => [px * 0.48 + (x - w * 0.12) * 0.52, py * 0.42 + (y - h * 0.22) * 0.58] as [number, number]);
  fillShape(c, top, css(shade(color, between(0.12, 0.22, r)), 0.9));
}
