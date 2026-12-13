// Parchment texture, drawn in the browser: tone mottling, fine grain, fibers and foxing spots. Every pattern repeats
// seamlessly with a given period, so panels can tile it (see panelTexture in widgets.ts) and the page backdrop can
// repeat it (see backdropUrl).

/** A small seeded random generator, so the paper looks the same every time. */
function makeRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Value noise on a `cells` x `cells` lattice that wraps around: sample with u, v in lattice units. */
function wrappingNoise(cells: number, random: () => number): (u: number, v: number) => number {
  const table = new Float32Array(cells * cells);
  for (let i = 0; i < table.length; i++) table[i] = random();
  const at = (x: number, y: number) => table[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = smooth(u - x0);
    const fy = smooth(v - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

export interface PaperOptions {
  /** The area to texture, in canvas pixels. */
  x: number; y: number; w: number; h: number;
  /** The pattern repeats every `period` canvas pixels, starting at (originX, originY). */
  period: number; originX: number; originY: number;
  /** Canvas pixels per layout pixel, so fibers and spots keep their size at every resolution. */
  scale: number;
  /** Strength: 0 leaves the area flat, 1 is full parchment. */
  amount: number;
  seed?: number;
}

/** Texture what is already painted in an area of the canvas (its fill color) as parchment. */
export function paintPaper(ctx: CanvasRenderingContext2D, o: PaperOptions): void {
  if (o.amount <= 0 || o.w <= 0 || o.h <= 0) return;
  const random = makeRandom(o.seed ?? 7);
  // Tone: broad mottling plus finer cloudiness, each octave wrapping on the period.
  const octaves = [
    { cells: 2, weight: 0.34 }, { cells: 4, weight: 0.28 }, { cells: 8, weight: 0.2 }, { cells: 16, weight: 0.12 }, { cells: 32, weight: 0.06 },
  ].map((oc) => ({ ...oc, noise: wrappingNoise(oc.cells, random) }));
  // Laid lines: faint streaks running across the sheet.
  const streaks = wrappingNoise(64, random);
  const img = ctx.getImageData(o.x, o.y, o.w, o.h);
  const d = img.data;
  const wrap = (n: number) => ((n % o.period) + o.period) % o.period / o.period;
  for (let j = 0; j < o.h; j++) {
    const v = wrap(o.y + j - o.originY);
    for (let i = 0; i < o.w; i++) {
      const u = wrap(o.x + i - o.originX);
      let n = 0;
      for (const oc of octaves) n += oc.noise(u * oc.cells, v * oc.cells) * oc.weight;
      n -= 0.5;
      const streak = streaks(u * 4, v * 64) - 0.5;
      const grain = random() - 0.5;
      const f = 1 + o.amount * (0.28 * n + 0.04 * streak + 0.05 * grain);
      // Darker patches turn browner, as old paper does.
      const brown = o.amount * Math.max(0, -n) * 0.12;
      const p = (j * o.w + i) * 4;
      d[p] = Math.min(255, d[p] * f);
      d[p + 1] = Math.min(255, d[p + 1] * (f - brown * 0.4));
      d[p + 2] = Math.min(255, d[p + 2] * (f - brown));
    }
  }
  ctx.putImageData(img, o.x, o.y);

  // Fibers and foxing spots, drawn wherever their copies (one per period) reach the area.
  ctx.save();
  ctx.beginPath();
  ctx.rect(o.x, o.y, o.w, o.h);
  ctx.clip();
  const copies = (ex: number, ey: number, reach: number, draw: (x: number, y: number) => void) => {
    const x0 = o.originX + ex;
    const y0 = o.originY + ey;
    const from = (start: number, at: number) => Math.floor((start - reach - at) / o.period);
    const to = (end: number, at: number) => Math.ceil((end + reach - at) / o.period);
    for (let a = from(o.x, x0); a <= to(o.x + o.w, x0); a++) {
      for (let b = from(o.y, y0); b <= to(o.y + o.h, y0); b++) draw(x0 + a * o.period, y0 + b * o.period);
    }
  };
  const k = o.scale;
  const area = (o.period / k) ** 2;
  const fibers = Math.round(area / 260);
  for (let f = 0; f < fibers; f++) {
    const ex = random() * o.period;
    const ey = random() * o.period;
    const len = (4 + random() * 14) * k;
    const angle = random() * Math.PI;
    const bend = (random() - 0.5) * len * 0.5;
    const dark = random() < 0.7;
    const alpha = o.amount * (dark ? 0.05 + random() * 0.07 : 0.08 + random() * 0.08);
    ctx.strokeStyle = dark ? `rgba(80, 50, 22, ${alpha})` : `rgba(255, 248, 228, ${alpha})`;
    ctx.lineWidth = Math.max(0.6, (0.4 + random() * 0.5) * k);
    const dx = Math.cos(angle) * len / 2;
    const dy = Math.sin(angle) * len / 2;
    copies(ex, ey, len, (x, y) => {
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.quadraticCurveTo(x - dy * bend / len, y + dx * bend / len, x + dx, y + dy);
      ctx.stroke();
    });
  }
  const spots = Math.max(1, Math.round(area / 6000));
  for (let s = 0; s < spots; s++) {
    const ex = random() * o.period;
    const ey = random() * o.period;
    const r = (2 + random() * 9) * k;
    const alpha = o.amount * (0.05 + random() * 0.06);
    copies(ex, ey, r, (x, y) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(130, 75, 25, ${alpha})`);
      g.addColorStop(0.6, `rgba(130, 75, 25, ${alpha * 0.5})`);
      g.addColorStop(1, 'rgba(130, 75, 25, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  ctx.restore();
}

/** The page backdrop for a theme: a tile of its background color as parchment, as a data URL for CSS. */
export function backdropUrl(bg: string, amount: number, tile = 640): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = tile;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, tile, tile);
  // The tile covers a third of the 960-wide window, so a layout pixel is tile / 320 canvas pixels.
  paintPaper(ctx, { x: 0, y: 0, w: tile, h: tile, period: tile, originX: 0, originY: 0, scale: tile / 320, amount: amount * 1.15, seed: 11 });
  return canvas.toDataURL('image/png');
}
