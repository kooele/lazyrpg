// Whole buildings on a battle map, painted on a 2D canvas: a village's houses, the slums' shanties, a graveyard's
// mausoleum. (The rest of the map: terrainArt.ts.)
import type { Look } from '../data/lands';
import { between, css, curve, ellipse, fillShape, line, pick, roughRing, shade, softSpot, tileRand, type Ctx, type Rand } from './paint';
import { tufts } from './terrainProps';

/** A building `w` x `h` tiles of `S` pixels, its top left at (x, y), casting its shadow to the lower right. `seed` picks the details. */
export function drawBuilding(c: Ctx, x: number, y: number, w: number, h: number, S: number, look: Look, seed: number): void {
  const r = tileRand(seed, w * 7 + h, 3);
  const k = S / 56;
  const W = w * S;
  const H = h * S;
  softSpot(c, x + W / 2 + 9 * k, y + H - 6 * k, W * 0.62, 22 * k, 0x080805, 0.6);
  c.fillStyle = css(0x080805, 0.32);
  c.fillRect(x + 12 * k, y + 14 * k, W - 5 * k, H - 12 * k);
  if (look === 'graveyard') mausoleum(c, x, y, W, H, k, r);
  else house(c, x, y, W, H, k, look === 'slums', w >= h, r);
}

/** A pitched roof (the ridge along the longer side) over a front wall facing south with a door and windows. */
function house(c: Ctx, x: number, y: number, W: number, H: number, k: number, poor: boolean, ridgeAcross: boolean, r: Rand): void {
  const x0 = x + 5 * k;
  const x1 = x + W - 5 * k;
  const wallH = Math.min(31 * k, H * 0.32);
  const wallTop = y + H - 5 * k - wallH;
  const roofTop = y + 2 * k;
  const thatch = poor ? r() < 0.35 : r() < 0.45;
  const roof = poor ? (thatch ? 0x7d6a48 : pick([0x6a5a48, 0x5f5a55, 0x74583c], r)) : thatch ? pick([0xb08f4f, 0xa38446], r) : pick([0x9c472e, 0x5d6676, 0x7e4a34, 0x86402c], r);
  const wall = poor ? pick([0x7a6246, 0x86694a, 0x6c5a48], r) : pick([0xd9caa3, 0xcdb994, 0xe0d3b4], r);
  const timber = poor ? 0x3f2f20 : 0x4a3322;
  // The front wall: plaster between timbers, or whatever boards there were.
  c.fillStyle = css(wall);
  c.fillRect(x0, wallTop, x1 - x0, wallH);
  if (poor) {
    const n = Math.round((x1 - x0) / (7 * k));
    for (let i = 0; i < n; i++) {
      const bx = x0 + ((x1 - x0) * i) / n;
      c.fillStyle = css(shade(wall, between(-0.25, 0.12, r)));
      c.fillRect(bx, wallTop + (r() < 0.12 ? 5 * k : 0), (x1 - x0) / n - 1 * k, wallH);
    }
  } else {
    for (let i = 0; i < 30; i++) ellipse(c, between(x0, x1, r), between(wallTop, wallTop + wallH, r), between(1.5, 5, r) * k, between(1, 3, r) * k, css(shade(wall, between(-0.14, 0.08, r)), 0.5));
  }
  const bays = Math.max(2, Math.round((x1 - x0) / (27 * k)));
  const bay = (x1 - x0) / bays;
  const beam = (bx: number, by: number, w: number, h: number) => {
    c.fillStyle = css(timber);
    c.fillRect(bx, by, w, h);
    c.fillStyle = css(shade(timber, 0.18), 0.8);
    c.fillRect(bx, by, w > h ? w : w * 0.35, w > h ? h * 0.35 : h);
  };
  beam(x0, wallTop + wallH - 3.4 * k, x1 - x0, 3.4 * k);
  for (let i = 0; i <= bays; i++) beam(x0 + ((x1 - x0 - 3.4 * k) * i) / bays, wallTop, 3.4 * k, wallH);
  const door = Math.floor(r() * bays);
  for (let i = 0; i < bays; i++) {
    const cx = x0 + bay * (i + 0.5);
    if (i === door) {
      const dw = 12 * k;
      const dh = Math.min(22 * k, wallH - 4 * k);
      const dy = wallTop + wallH - 1 * k - dh;
      c.fillStyle = css(shade(timber, -0.25));
      c.fillRect(cx - dw / 2 - 1.8 * k, dy - 1.8 * k, dw + 3.6 * k, dh + 1.8 * k);
      const wood = poor ? 0x5c4830 : pick([0x7a5030, 0x4f6a4a, 0x6a3f34], r);
      for (let j = 0; j < 3; j++) {
        c.fillStyle = css(shade(wood, (j - 1) * -0.1));
        c.fillRect(cx - dw / 2 + (j * dw) / 3, dy, dw / 3 - 0.6 * k, dh);
      }
      ellipse(c, cx + dw * 0.3, dy + dh * 0.55, 1.1 * k, 1.1 * k, css(0xe0c060));
      c.fillStyle = css(0x9a958a);
      c.fillRect(cx - dw * 0.7, wallTop + wallH - 1 * k, dw * 1.4, 3 * k);
    } else if (!poor || r() < 0.6) {
      const ws = 10 * k;
      const wy = wallTop + Math.max(7 * k, (wallH - ws) / 2);
      c.fillStyle = css(timber);
      c.fillRect(cx - ws / 2 - 1.8 * k, wy - 1.8 * k, ws + 3.6 * k, ws + 3.6 * k);
      const g = c.createLinearGradient(0, wy, 0, wy + ws);
      g.addColorStop(0, css(0x2e3d52));
      g.addColorStop(1, css(poor ? 0x4a4a44 : 0xc9a055));
      c.fillStyle = g;
      c.fillRect(cx - ws / 2, wy, ws, ws);
      line(c, cx, wy, cx, wy + ws, css(timber), 1.3 * k);
      line(c, cx - ws / 2, wy + ws / 2, cx + ws / 2, wy + ws / 2, css(timber), 1.3 * k);
      if (!poor && r() < 0.6) {
        // Flowers on the sill.
        c.fillStyle = css(0x6a4a2c);
        c.fillRect(cx - ws * 0.6, wy + ws + 1 * k, ws * 1.2, 2.6 * k);
        for (let j = 0; j < 7; j++) ellipse(c, cx + between(-0.55, 0.55, r) * ws, wy + ws + between(-0.5, 1, r) * k, 1.3 * k, 1.2 * k, css(pick([0xd9493f, 0xf0c83a, 0x5d8a3a, 0xe58aa0], r)));
      }
    }
  }
  // The roof, overhanging the walls, in rows of tiles or bundles of thatch.
  const rx0 = x0 - 3 * k;
  const rx1 = x1 + 3 * k;
  const ry1 = wallTop + 3 * k;
  c.fillStyle = css(shade(roof, -0.45));
  c.fillRect(rx0, roofTop, rx1 - rx0, ry1 - roofTop);
  const rows = Math.max(4, Math.round((ry1 - roofTop) / ((thatch ? 9 : 6.4) * k)));
  const rowH = (ry1 - roofTop) / rows;
  const ridgeY = roofTop + (ry1 - roofTop) * 0.42;
  const ridgeX = (rx0 + rx1) / 2;
  const light = (px: number, py: number) => (ridgeAcross ? (py < ridgeY ? 0.14 : -0.08) : px < ridgeX ? 0.13 : -0.12);
  for (let i = 0; i < rows; i++) {
    const ty = roofTop + i * rowH;
    if (thatch) {
      for (let j = 0; j < (rx1 - rx0) / (2.1 * k); j++) {
        const sx = rx0 + r() * (rx1 - rx0);
        const lean = ridgeAcross ? 0 : (sx < ridgeX ? -1 : 1) * between(2, 5, r) * k;
        curve(c, sx, ty, Math.max(rx0, Math.min(rx1, sx + lean)), ty + rowH * between(0.9, 1.5, r), between(-1, 1, r) * k, css(shade(roof, light(sx, ty) + between(-0.24, 0.22, r)), 0.9), 1.3 * k);
      }
      line(c, rx0, ty + rowH, rx1, ty + rowH, css(shade(roof, -0.45), 0.45), 1.3 * k);
      continue;
    }
    const tw = (poor ? 13 : 7.4) * k;
    for (let tx = rx0 + (i % 2 ? -tw / 2 : 0); tx < rx1; tx += tw) {
      const a = Math.max(rx0, tx);
      const b = Math.min(rx1, tx + tw);
      if (b - a < 1) continue;
      const col = shade(roof, light((a + b) / 2, ty + rowH / 2) + (r() - 0.5) * (poor ? 0.3 : 0.18));
      c.fillStyle = css(col);
      c.fillRect(a + 0.4 * k, ty + 0.4 * k, b - a - 0.8 * k, rowH - 0.9 * k);
      c.fillStyle = css(shade(col, 0.24), 0.65);
      c.fillRect(a + 0.4 * k, ty + 0.4 * k, b - a - 0.8 * k, 1 * k);
      if (r() < 0.06) ellipse(c, (a + b) / 2, ty + rowH / 2, 2.6 * k, 1.6 * k, css(0x66763c, 0.7));
    }
  }
  // Ridge, patches on a poor roof, the edge, and the eave's shadow on the wall.
  if (ridgeAcross) {
    line(c, rx0, ridgeY + 1.6 * k, rx1, ridgeY + 1.6 * k, css(shade(roof, -0.5)), 3 * k);
    line(c, rx0, ridgeY, rx1, ridgeY, css(shade(roof, 0.26)), 2.6 * k);
  } else {
    line(c, ridgeX + 1.6 * k, roofTop, ridgeX + 1.6 * k, ry1, css(shade(roof, -0.5)), 3 * k);
    line(c, ridgeX, roofTop, ridgeX, ry1, css(shade(roof, 0.26)), 2.6 * k);
    fillShape(c, [[x0 + 2 * k, ry1], [x1 - 2 * k, ry1], [ridgeX, ry1 - 13 * k]], css(shade(wall, -0.06)));
    for (const s of [x0 + 2 * k, x1 - 2 * k]) line(c, s, ry1, ridgeX, ry1 - 13 * k, css(timber), 3 * k);
  }
  if (poor) for (let i = 0; i < 3; i++) {
    const bx = between(rx0 + 8 * k, rx1 - 24 * k, r);
    const by = between(roofTop + 4 * k, ry1 - 16 * k, r);
    c.save();
    c.translate(bx, by);
    c.rotate(between(-0.2, 0.2, r));
    c.fillStyle = css(shade(pick([0x86765a, 0x6a5a48, 0x7a4a38], r), between(-0.1, 0.1, r)));
    c.fillRect(0, 0, between(13, 20, r) * k, between(8, 12, r) * k);
    c.strokeStyle = css(0x241c14, 0.7);
    c.lineWidth = 1 * k;
    c.strokeRect(0, 0, 16 * k, 10 * k);
    c.restore();
  }
  c.strokeStyle = css(shade(roof, -0.6), 0.9);
  c.lineWidth = 1.6 * k;
  c.strokeRect(rx0, roofTop, rx1 - rx0, ry1 - roofTop);
  const eave = c.createLinearGradient(0, ry1, 0, ry1 + 8 * k);
  eave.addColorStop(0, css(0x0c0a08, 0.5));
  eave.addColorStop(1, css(0x0c0a08, 0));
  c.fillStyle = eave;
  c.fillRect(x0, ry1, x1 - x0, 8 * k);
  // A chimney, smoking if the hearth is lit.
  if (!poor || r() < 0.4) {
    const chx = ridgeAcross ? between(rx0 + 10 * k, rx1 - 22 * k, r) : r() < 0.5 ? rx0 + 8 * k : rx1 - 19 * k;
    const chy = roofTop + between(5, 12, r) * k;
    c.fillStyle = css(0x0c0a08, 0.35);
    c.fillRect(chx + 4 * k, chy + 6 * k, 13 * k, 12 * k);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      c.fillStyle = css(shade(poor ? 0x5f574e : 0x7d7268, between(-0.2, 0.15, r) - j * 0.14));
      c.fillRect(chx + j * 5.5 * k, chy + i * 4 * k, 5 * k, 3.5 * k);
    }
    c.fillStyle = css(0x201c18);
    c.fillRect(chx + 1.5 * k, chy + 1 * k, 8 * k, 3 * k);
    if (r() < 0.6) for (let i = 0; i < 5; i++) softSpot(c, chx + (5 + i * 4 + between(-2, 2, r)) * k, chy - (3 + i * 7) * k, (5 + i * 2) * k, (4 + i * 1.8) * k, 0xe6e2da, 0.26 - i * 0.045);
  }
  for (let i = 0; i < 5; i++) tufts(c, between(x0, x1, r), wallTop + wallH + 2.5 * k, 5 * k, k, poor ? 0x5d6038 : 0x587a38, 4, r);
}

/** A stone tomb house: steps and columns in front, a low stone roof. */
function mausoleum(c: Ctx, x: number, y: number, W: number, H: number, k: number, r: Rand): void {
  const rock = pick([0x8d8a82, 0x7f7e79, 0x98938a], r);
  const x0 = x + 6 * k;
  const x1 = x + W - 6 * k;
  const wallH = Math.min(36 * k, H * 0.36);
  const wallTop = y + H - 9 * k - wallH;
  const roofTop = y + 5 * k;
  const mid = (x0 + x1) / 2;
  for (let i = 0; i < 2; i++) {
    c.fillStyle = css(shade(rock, -0.1 - i * 0.2));
    c.fillRect(x0 - 3 * k + i * 3 * k, y + H - (4 + i * 4) * k, x1 - x0 + 6 * k - i * 6 * k, 4 * k);
  }
  const g = c.createLinearGradient(0, wallTop, 0, wallTop + wallH);
  g.addColorStop(0, css(shade(rock, -0.42)));
  g.addColorStop(1, css(shade(rock, -0.22)));
  c.fillStyle = g;
  c.fillRect(x0, wallTop, x1 - x0, wallH);
  // An iron gate into the dark.
  c.fillStyle = css(0x0d0d10);
  c.beginPath();
  c.moveTo(mid - 9 * k, wallTop + wallH);
  c.lineTo(mid - 9 * k, wallTop + 15 * k);
  c.arc(mid, wallTop + 15 * k, 9 * k, Math.PI, 0);
  c.lineTo(mid + 9 * k, wallTop + wallH);
  c.fill();
  for (let i = -2; i <= 2; i++) line(c, mid + i * 3.4 * k, wallTop + 9 * k, mid + i * 3.4 * k, wallTop + wallH, css(0x5b5a58), 1.2 * k);
  line(c, mid - 9 * k, wallTop + 20 * k, mid + 9 * k, wallTop + 20 * k, css(0x5b5a58), 1.2 * k);
  const cols = Math.max(4, Math.round((x1 - x0) / (26 * k)));
  for (let i = 0; i < cols; i++) {
    const cx = x0 + 5 * k + ((x1 - x0 - 10 * k) * i) / (cols - 1);
    if (Math.abs(cx - mid) < 11 * k) continue;
    for (let j = 0; j < 4; j++) {
      c.fillStyle = css(shade(rock, 0.2 - j * 0.14));
      c.fillRect(cx - 4.4 * k + j * 2.2 * k, wallTop + 2 * k, 2.3 * k, wallH - 2 * k);
    }
    c.fillStyle = css(shade(rock, 0.18));
    c.fillRect(cx - 6 * k, wallTop, 12 * k, 3 * k);
    c.fillRect(cx - 6 * k, wallTop + wallH - 3 * k, 12 * k, 3 * k);
  }
  // The roof of slabs, with a pediment over the gate.
  const rows = Math.max(3, Math.round((wallTop - roofTop) / (13 * k)));
  for (let i = 0; i < rows; i++) {
    const n = Math.max(3, Math.round((x1 - x0) / (24 * k)));
    const rh = (wallTop - roofTop) / rows;
    for (let j = 0; j < n; j++) {
      const col = shade(rock, (i < rows * 0.45 ? 0.1 : -0.06) + (r() - 0.5) * 0.12);
      const w = (x1 - x0 + 8 * k) / n;
      c.fillStyle = css(shade(col, -0.4));
      c.fillRect(x0 - 4 * k + j * w, roofTop + i * rh, w, rh);
      c.fillStyle = css(col);
      c.fillRect(x0 - 4 * k + j * w + 0.8 * k, roofTop + i * rh + 0.8 * k, w - 1.6 * k, rh - 1.8 * k);
      if (r() < 0.3) fillShape(c, roughRing(x0 + j * w + r() * w, roofTop + i * rh + r() * rh, between(3, 8, r) * k, between(2, 4, r) * k, 0.4, r, 9), css(0x5f7038, 0.55), true);
    }
  }
  fillShape(c, [[x0 - 5 * k, wallTop + 3 * k], [mid, wallTop - 15 * k], [x1 + 5 * k, wallTop + 3 * k]], css(shade(rock, -0.35)));
  fillShape(c, [[x0 + 2 * k, wallTop + 1 * k], [mid, wallTop - 12 * k], [x1 - 2 * k, wallTop + 1 * k]], css(shade(rock, 0.1)));
  ellipse(c, mid, wallTop - 4 * k, 3.6 * k, 3.6 * k, css(shade(rock, -0.35)));
  ellipse(c, mid, wallTop - 4 * k, 2 * k, 2 * k, css(shade(rock, 0.24)));
  for (let i = 0; i < 6; i++) tufts(c, between(x0, x1, r), y + H - 1 * k, 5 * k, k, 0x55683a, 4, r);
}
