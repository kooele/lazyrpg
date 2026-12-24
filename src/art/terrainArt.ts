// The battle map's picture, painted once per battle on a 2D canvas (BattleScene shows it as a texture). First the
// ground, pixel by pixel, each tile's material running into its neighbours' along ragged edges; then what lies on it
// (grass, pebbles, ripples), ledges, and what stands on it, from the back to the front. Everything varies by seeded
// noise and randomness, so no two tiles look alike and a map always looks the same. When something on it breaks, burns
// or freezes, just the part around it is painted again (repaintMap).
//
// Colors and shapes only: what a tile does is in game/grid.ts, what stands where in game/maps.ts.
import type { Look } from '../data/lands';
import { TERRAIN, coverBetween, heightAt, key, passable, type BattleMap, type Point, type Terrain } from '../game/grid';
import { drawBuilding } from './buildings';
import { between, css, curve, ellipse, fillShape, line, mix, noiseAt, noiseField, pick, roughRing, shade, softSpot, stone, tileRand, type Ctx, type Rand } from './paint';
import {
  FRONT, drawCover, drawProp, drawRock, drawTree, drawWallFront, drawWallTop, tufts, wallBase, wallSkirt, type RockStyle, type TreeKind, type WallNear, type WallPaint, type WallStyle,
} from './terrainProps';

// ---- materials ------------------------------------------------------------------------------------

/** The ground's materials: each a run of colors from its darkest patches to its lightest, and how grainy it is. */
const MATERIALS = {
  meadow: { ramp: [0x3f6b2e, 0x4c7a34, 0x5a893c, 0x6c9746, 0x7da150], grain: 0.09 },
  pasture: { ramp: [0x557835, 0x66873c, 0x789645, 0x8ba250, 0x9caa5c], grain: 0.09 },
  forest: { ramp: [0x2f3a1f, 0x3d4526, 0x4a4f2a, 0x55602f, 0x647036], grain: 0.13 },
  heath: { ramp: [0x464f30, 0x565b38, 0x676340, 0x75694a, 0x80705a], grain: 0.12 },
  hill: { ramp: [0x4f6e34, 0x5f7e3a, 0x708c42, 0x839a4c, 0x95a45a], grain: 0.1 },
  churchyard: { ramp: [0x3a5030, 0x475d36, 0x55693d, 0x647446, 0x747e50], grain: 0.11 },
  soil: { ramp: [0x4f3d26, 0x5e4a2f, 0x6c5637, 0x7a6340, 0x866e48], grain: 0.12 },
  dirt: { ramp: [0x5d4a32, 0x6d583b, 0x7c6546, 0x8b7352, 0x99815e], grain: 0.12 },
  road: { ramp: [0x7a6547, 0x877050, 0x947c5a, 0xa28a66, 0xae9672], grain: 0.11 },
  gravel: { ramp: [0x7c776b, 0x8a8478, 0x979185, 0xa49e91, 0xb0aa9c], grain: 0.2 },
  mud: { ramp: [0x35291b, 0x413323, 0x4d3d2a, 0x594832, 0x66533a], grain: 0.07 },
  rock: { ramp: [0x4c4a46, 0x625e57, 0x787064, 0x8b7f68, 0x97906a], grain: 0.16 },
  snow: { ramp: [0xaebfd1, 0xc3d1df, 0xd6e0ea, 0xe5edf4, 0xf2f6fa], grain: 0.03 },
  sand: { ramp: [0xb08f5b, 0xbd9c66, 0xcaaa73, 0xd6b983, 0xe0c794], grain: 0.08 },
  arena: { ramp: [0xb0905a, 0xbc9b64, 0xc7a76f, 0xd1b37c, 0xdabf8b], grain: 0.09 },
  cave: { ramp: [0x37312a, 0x443c33, 0x51483d, 0x5e5447, 0x6b6052], grain: 0.13 },
  slab: { ramp: [0x46423a, 0x504b42, 0x5a554b, 0x645e54, 0x6e685d], grain: 0.1 },
  walkway: { ramp: [0x40443c, 0x4b4f46, 0x565a50, 0x61655a, 0x6c7064], grain: 0.1 },
  alley: { ramp: [0x4a3f32, 0x574a3a, 0x635543, 0x6f604d, 0x7b6b57], grain: 0.13 },
  ash: { ramp: [0x1f1c18, 0x2a2621, 0x36312a, 0x443d34, 0x554c41], grain: 0.14 },
  ice: { ramp: [0x86b4c8, 0x9cc6d6, 0xb2d6e2, 0xc9e4ec, 0xdff1f6], grain: 0.02 },
  frost: { ramp: [0x5f5a50, 0x716d64, 0x86847c, 0x9d9d98, 0xb7bab8], grain: 0.08 },
  shallows: { ramp: [0x35697f, 0x417a90, 0x4e8a9e, 0x5f9bab, 0x74adb8], grain: 0.03 },
  sewage: { ramp: [0x16211f, 0x1d2c29, 0x263933, 0x31473e, 0x3e574a], grain: 0.02 },
  deep: { ramp: [0x15354b, 0x1a4059, 0x204c67, 0x275974, 0x306781], grain: 0.02 },
  bogWater: { ramp: [0x1d2a26, 0x24342d, 0x2c3f35, 0x354a3d, 0x3f5646], grain: 0.02 },
} as const;
type Material = keyof typeof MATERIALS;
const NAMES = Object.keys(MATERIALS) as Material[];
/** Water, and ice on it: it ends in a bank. */
const WET: ReadonlySet<Material> = new Set<Material>(['shallows', 'sewage', 'deep', 'bogWater', 'ice']);
/** Materials with edges made by people (they end in straighter lines). */
const LAID: ReadonlySet<Material> = new Set<Material>(['slab', 'walkway', 'arena', 'sewage']);

/** How each landscape is painted. */
interface Style {
  grass: Material;
  floor: Material;
  road?: Material;
  river?: Material;
  water?: Material;
  rock: RockStyle;
  wall?: WallStyle;
  trees: readonly TreeKind[];
  /** What undergrowth is here. */
  scrub: 'bushes' | 'ferns' | 'heather' | 'gorse' | 'reeds' | 'dunes' | 'mushrooms' | 'brambles';
  /** Flowers in the grass (their colors). */
  flowers: readonly number[];
}

const GREY = 0x7b7a76;
const BROWN = 0x857b6c;
const meadowFlowers = [0xf4efe2, 0xf0d24a, 0xd9637a, 0xb48ad8] as const;
const STYLES: Record<Look, Style> = {
  meadow: { grass: 'meadow', floor: 'dirt', rock: { color: GREY, tall: false, moss: 0x5f7038 }, trees: ['oak', 'oak', 'birch'], scrub: 'bushes', flowers: meadowFlowers },
  farmland: { grass: 'pasture', floor: 'soil', rock: { color: GREY, tall: false, moss: 0x66763c }, trees: ['oak'], scrub: 'brambles', flowers: [0xf4efe2, 0xe0443a, 0x6a86d8] },
  forest: { grass: 'forest', floor: 'dirt', rock: { color: 0x6c6d66, tall: false, moss: 0x56702f }, trees: ['oak', 'oak', 'pine', 'birch'], scrub: 'ferns', flowers: [0xe9e4f2, 0xc8b8ea] },
  river: { grass: 'meadow', floor: 'dirt', rock: { color: GREY, tall: false, moss: 0x5f7038 }, trees: ['willow', 'willow', 'oak', 'birch'], scrub: 'reeds', flowers: [0xf0d24a, 0xf4efe2] },
  moor: { grass: 'heath', floor: 'dirt', water: 'bogWater', rock: { color: 0x74746e, tall: true, standing: true }, trees: ['dead'], scrub: 'heather', flowers: [0xb48ac0] },
  hills: { grass: 'hill', floor: 'dirt', rock: { color: 0x85827a, tall: true, moss: 0x66763c }, trees: ['oak', 'pine', 'birch'], scrub: 'gorse', flowers: [0xf4efe2, 0xf0d24a] },
  mountains: { grass: 'rock', floor: 'rock', rock: { color: BROWN, tall: true }, trees: ['pine'], scrub: 'gorse', flowers: [] },
  peaks: { grass: 'snow', floor: 'rock', rock: { color: 0x7f7c78, tall: true, snow: true }, trees: ['snowPine'], scrub: 'gorse', flowers: [] },
  valley: { grass: 'hill', floor: 'dirt', rock: { color: BROWN, tall: true, moss: 0x5f7038 }, trees: ['pine', 'oak', 'birch'], scrub: 'bushes', flowers: [0xf4efe2, 0xb48ad8] },
  cave: { grass: 'cave', floor: 'cave', water: 'deep', rock: { color: 0x6d6154, tall: true }, wall: 'cave', trees: ['dead'], scrub: 'mushrooms', flowers: [] },
  sewers: { grass: 'walkway', floor: 'walkway', river: 'sewage', rock: { color: 0x6d6154, tall: false }, wall: 'brick', trees: ['dead'], scrub: 'mushrooms', flowers: [] },
  slums: { grass: 'alley', floor: 'alley', rock: { color: GREY, tall: false }, wall: 'masonry', trees: ['dead'], scrub: 'brambles', flowers: [] },
  ruins: { grass: 'pasture', floor: 'slab', rock: { color: 0x8f887a, tall: false, moss: 0x66763c }, wall: 'ruin', trees: ['oak', 'birch', 'dead'], scrub: 'brambles', flowers: [0xf4efe2, 0xd9637a] },
  graveyard: { grass: 'churchyard', floor: 'dirt', road: 'gravel', rock: { color: GREY, tall: false, moss: 0x5f7038 }, wall: 'masonry', trees: ['dead', 'dead', 'willow'], scrub: 'brambles', flowers: [0xe9e4f2] },
  coast: { grass: 'pasture', floor: 'dirt', rock: { color: 0x7d786e, tall: false }, trees: ['pine', 'birch'], scrub: 'dunes', flowers: [0xe7a6b8] },
  crypt: { grass: 'slab', floor: 'slab', rock: { color: GREY, tall: false }, wall: 'masonry', trees: ['dead'], scrub: 'mushrooms', flowers: [] },
  keep: { grass: 'slab', floor: 'slab', rock: { color: GREY, tall: false }, wall: 'masonry', trees: ['dead'], scrub: 'brambles', flowers: [] },
  camp: { grass: 'dirt', floor: 'dirt', rock: { color: GREY, tall: false }, wall: 'palisade', trees: ['oak'], scrub: 'brambles', flowers: [] },
  arena: { grass: 'arena', floor: 'arena', rock: { color: GREY, tall: false }, wall: 'stands', trees: ['oak'], scrub: 'bushes', flowers: [] },
};

function materialOf(map: BattleMap, st: Style, x: number, y: number): Material {
  const t = map.tiles[y][x];
  switch (t) {
    case 'grass': case 'undergrowth': case 'tree': return map.look === 'coast' && t !== 'grass' ? nearby(map, x, y, 'sand') ? 'sand' : st.grass : map.look === 'cave' ? 'cave' : st.grass;
    case 'floor': return st.floor;
    case 'crops': return 'soil';
    case 'stone': return 'rock';
    case 'snow': case 'snowdrift': return 'snow';
    case 'sand': return map.look === 'arena' ? 'arena' : 'sand';
    case 'road': return st.road ?? 'road';
    case 'mud': return 'mud';
    case 'ash': return 'ash';
    case 'ice': return 'ice';
    case 'frozenMud': return 'frost';
    case 'river': return st.river ?? 'shallows';
    case 'water': return st.water ?? 'deep';
    case 'bridge': return st.river ?? (nearby(map, x, y, 'water') ? st.water ?? 'deep' : 'shallows');
    default: break;
  }
  if (t === 'prop' && map.props?.[key(x, y)] === 'charredTrunk') return 'ash';
  // Under what stands on it: whatever ground is most common beside it.
  const count = new Map<Material, number>();
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const n = map.tiles[y + dy]?.[x + dx];
    if (n === undefined || !TERRAIN[n].moveCost || n === 'bridge' || n === 'river' || n === 'ice' || n === 'ash' || n === 'rubble') continue;
    const m = materialOf(map, st, x + dx, y + dy);
    count.set(m, (count.get(m) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return best ?? (map.look === 'mountains' ? 'rock' : map.look === 'coast' ? 'sand' : t === 'wall' || t === 'rubble' ? st.floor : st.grass);
}

const nearby = (map: BattleMap, x: number, y: number, t: Terrain) => [[0, 1], [1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => map.tiles[y + dy]?.[x + dx] === t);

// ---- the ground, pixel by pixel ----------------------------------------------------------------------

/** Pixels a tile's ground is worked out at (it's drawn up to size, with sharper grain and detail over it). */
const GROUND = 36;
const SHADES = 64;

/** Each material's colors as a table: SHADES steps from its darkest to its lightest. */
let tables: Record<Material, Float32Array> | null = null;
function colorTables(): Record<Material, Float32Array> {
  if (tables) return tables;
  const out = {} as Record<Material, Float32Array>;
  for (const m of NAMES) {
    const { ramp } = MATERIALS[m];
    const t = new Float32Array(SHADES * 3);
    for (let i = 0; i < SHADES; i++) {
      const at = (i / (SHADES - 1)) * (ramp.length - 1);
      const j = Math.min(ramp.length - 2, Math.floor(at));
      const c = mix(ramp[j], ramp[j + 1], at - j);
      t.set([(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff], i * 3);
    }
    out[m] = t;
  }
  tables = out;
  return out;
}

/** A number given for each tile (`of`, W by H), smoothly in between: `u` and `v` count from the middle of the first tile. */
function between4(of: readonly number[], W: number, H: number, u: number, v: number): number {
  const x = Math.max(0, Math.min(W - 1, u));
  const y = Math.max(0, Math.min(H - 1, v));
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [x1, y1] = [Math.min(W - 1, x0 + 1), Math.min(H - 1, y0 + 1) * W];
  const [fx, fy] = [x - x0, y - y0];
  const [a, b, c, d] = [of[y0 * W + x0], of[y0 * W + x1], of[y1 + x0], of[y1 + x1]];
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** The ground of the tiles in `area`. */
function paintGround(map: BattleMap, st: Style, seed: number, area: Area): HTMLCanvasElement {
  const { width: W, height: H } = map;
  const canvas = document.createElement('canvas');
  canvas.width = (area.x1 - area.x0 + 1) * GROUND;
  canvas.height = (area.y1 - area.y0 + 1) * GROUND;
  const c = canvas.getContext('2d')!;
  const img = c.createImageData(canvas.width, canvas.height);
  const data = img.data;
  const table = colorTables();
  const field = noiseField();
  const kinds: Material[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) kinds.push(materialOf(map, st, x, y));
  const tab = kinds.map((m) => table[m]);
  const wet = kinds.map((m) => (WET.has(m) ? 1 : 0));
  const laid = kinds.map((m) => (LAID.has(m) ? 1 : 0));
  const grains = kinds.map((m) => MATERIALS[m].grain * 255);
  // How far the lines between tiles wander: in nature a good way, but little along water. What's water, and how deep, has
  // to be plain at a glance: it costs Movement, or can't be crossed at all.
  const sways = kinds.map((_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    let [water, other] = [false, false];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H) continue;
      const j = i + dy * W + dx;
      water ||= !!wet[j];
      other ||= kinds[j] !== kinds[i];
    }
    return water && other ? 0.42 : 0.95;
  });
  const bank = table[map.look === 'peaks' ? 'rock' : map.look === 'coast' ? 'dirt' : 'mud'];
  // Where this map's noise starts, so maps differ.
  const ox = (seed % 97) * 5.3;
  const oy = (seed % 89) * 7.7;
  let i = 0;
  for (let py = 0; py < canvas.height; py++) {
    const ty = area.y0 + (py + 0.5) / GROUND;
    const row = Math.min(H - 1, Math.floor(ty));
    for (let px = 0; px < canvas.width; px++, i += 4) {
      const tx = area.x0 + (px + 0.5) / GROUND;
      // Bend the lines between tiles, more in nature than where someone laid the ground.
      const here = row * W + Math.min(W - 1, Math.floor(tx));
      const sway = laid[here] ? 0.16 : between4(sways, W, H, tx - 0.5, ty - 0.5);
      const u = tx - 0.5 + (noiseAt(tx * 44 + ox, ty * 44 + oy) - 0.5) * sway;
      const v = ty - 0.5 + (noiseAt(tx * 44 + ox + 211, ty * 44 + oy + 97) - 0.5) * sway;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      const xa = x0 < 0 ? 0 : x0 >= W ? W - 1 : x0;
      const xb = x0 + 1 < 0 ? 0 : x0 + 1 >= W ? W - 1 : x0 + 1;
      const ya = (y0 < 0 ? 0 : y0 >= H ? H - 1 : y0) * W;
      const yb = (y0 + 1 < 0 ? 0 : y0 + 1 >= H ? H - 1 : y0 + 1) * W;
      const q = [ya + xa, ya + xb, yb + xa, yb + xb];
      // Patches light and dark, a few tiles across with smaller ones in them.
      const n = 0.6 * noiseAt(tx * 9 + ox, ty * 9 + oy + 31) + 0.4 * noiseAt(tx * 34 + ox + 77, ty * 34 + oy);
      const s = Math.max(0, Math.min(SHADES - 1, Math.floor(((n - 0.5) * 1.5 + 0.5) * SHADES))) * 3;
      const g = field[((Math.floor(ty * 173) & 511) << 9) + (Math.floor(tx * 173) & 511)] - 0.5;
      let R: number;
      let G: number;
      let B: number;
      let grain: number;
      if (tab[q[0]] === tab[q[1]] && tab[q[0]] === tab[q[2]] && tab[q[0]] === tab[q[3]]) {
        const t = tab[q[0]];
        R = t[s];
        G = t[s + 1];
        B = t[s + 2];
        grain = grains[q[0]];
      } else {
        const straight = laid[q[0]] || laid[q[3]] || laid[q[1]] || laid[q[2]];
        const wets = wet[q[0]] + wet[q[1]] + wet[q[2]] + wet[q[3]];
        const k = straight ? 6 : wets ? 1.7 : 2.7;
        const sx = Math.max(0, Math.min(1, (fx - 0.5) * k + 0.5));
        const sy = Math.max(0, Math.min(1, (fy - 0.5) * k + 0.5));
        const w = [(1 - sx) * (1 - sy), sx * (1 - sy), (1 - sx) * sy, sx * sy];
        R = G = B = grain = 0;
        if (!wets) {
          for (let j = 0; j < 4; j++) {
            const t = tab[q[j]];
            R += t[s] * w[j];
            G += t[s + 1] * w[j];
            B += t[s + 2] * w[j];
            grain += grains[q[j]] * w[j];
          }
        } else {
          // Water and land each by themselves first: they meet in a line, not a haze, and so do deep and shallow water.
          let water = 0;
          let [lr, lg, lb, sum] = [0, 0, 0, 0];
          for (let j = 0; j < 4; j++) {
            const t = tab[q[j]];
            grain += grains[q[j]] * w[j];
            if (!wet[q[j]]) {
              lr += t[s] * w[j];
              lg += t[s + 1] * w[j];
              lb += t[s + 2] * w[j];
              continue;
            }
            water += w[j];
            // (Each kind of water once, with all the weight it has here.)
            let same = w[j];
            let first = true;
            for (let i = 0; i < 4; i++) if (i !== j && tab[q[i]] === t) {
              same += w[i];
              first &&= i > j;
            }
            if (!first) continue;
            const m = same ** 6;
            sum += m;
            R += t[s] * m;
            G += t[s + 1] * m;
            B += t[s + 2] * m;
          }
          if (sum) [R, G, B] = [R / sum, G / sum, B / sum];
          if (water < 1) {
            const land = 1 - water;
            [lr, lg, lb] = [lr / land, lg / land, lb / land];
            // How far out from the bank this is, in tiles, and whether the bank is on its upper side (it's seen from the
            // front there, and shades the water).
            const out = (water - 0.5) / k;
            const under = straight ? 0 : Math.max(0, (wet[q[2]] - wet[q[0]]) * (1 - sx) + (wet[q[3]] - wet[q[1]]) * sx);
            if (!straight) {
              const damp = Math.max(0, Math.min(1, (out + 0.1 + 0.05 * under) / 0.07)) * 0.8;
              const dark = 1 - 0.3 * under * damp;
              lr += (bank[s] * dark - lr) * damp;
              lg += (bank[s + 1] * dark - lg) * damp;
              lb += (bank[s + 2] * dark - lb) * damp;
              const shade = 1 - 0.42 * under * Math.max(0, 1 - out / 0.24);
              const foam = Math.max(0, 1 - Math.abs(out - 0.035) / 0.04) * (0.3 + n * 0.4) * (1 - 0.7 * under);
              R = (R + (206 - R) * foam) * shade;
              G = (G + (226 - G) * foam) * shade;
              B = (B + (226 - B) * foam) * shade;
            }
            const over = Math.max(0, Math.min(1, out / 0.03 + 0.5));
            R = lr + (R - lr) * over;
            G = lg + (G - lg) * over;
            B = lb + (B - lb) * over;
          }
        }
      }
      // Broad light and shade over the whole map, and lighter ground the higher it is.
      const lift = 1 + (noiseAt(tx * 3.3 + oy, ty * 3.3 + ox) - 0.5) * 0.2 + levelAt(map, tx, ty) * 0.1;
      const d = g * grain * 1.5;
      data[i] = R * lift + d;
      data[i + 1] = G * lift + d;
      data[i + 2] = B * lift + d * 0.85;
      data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return canvas;
}

/** How high the ground is at a point of the map (in tiles): even on a tile, rising along a slope. */
function levelAt(map: BattleMap, tx: number, ty: number): number {
  if (!map.heights) return 0;
  const x = Math.min(map.width - 1, Math.floor(tx));
  const y = Math.min(map.height - 1, Math.floor(ty));
  const h = map.heights[y][x];
  if (h % 1 === 0) return h;
  const d = slopeUp(map, { x, y });
  if (!d) return h;
  return h - 0.5 + (d.x ? (d.x > 0 ? tx - x : 1 - (tx - x)) : d.y > 0 ? ty - y : 1 - (ty - y));
}

/** The way up a slope: toward the neighbour half a level higher whose opposite is half a level lower. */
function slopeUp(map: BattleMap, p: Point): Point | null {
  const h = heightAt(map, p);
  const dirs = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }];
  const rise = (d: Point) => (map.heights![p.y + d.y]?.[p.x + d.x] ?? h) - h;
  return dirs.find((d) => rise(d) === 0.5 && rise({ x: -d.x, y: -d.y }) === -0.5) ?? dirs.find((d) => rise(d) === 0.5) ?? null;
}

/** A fine grain laid over everything on the ground, at full sharpness. */
function grainPattern(c: Ctx): CanvasPattern {
  const size = 160;
  const t = document.createElement('canvas');
  t.width = t.height = size;
  const g = t.getContext('2d')!;
  const img = g.createImageData(size, size);
  const r = tileRand(3, 5, 9);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r();
    const lit = v > 0.5 ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = lit;
    img.data[i + 3] = Math.abs(v - 0.5) * 34;
  }
  g.putImageData(img, 0, 0);
  return c.createPattern(t, 'repeat')!;
}

// ---- the whole map ----------------------------------------------------------------------------------------

export interface MapPainting {
  /** Pixels a tile. */
  tile: number;
  /** Tiles the party can leave the map from: a faint light rim on their outer side. */
  exit?: (x: number, y: number) => boolean;
}

/** Something that stands on the map, drawn from the back (small `y`) to the front. */
interface Standing { y: number; draw: () => void }

/** Tiles from (x0, y0) to (x1, y1), both included. */
interface Area { x0: number; y0: number; x1: number; y1: number }

const grown = (map: BattleMap, a: Area, by: number): Area => ({ x0: Math.max(0, a.x0 - by), y0: Math.max(0, a.y0 - by), x1: Math.min(map.width - 1, a.x1 + by), y1: Math.min(map.height - 1, a.y1 + by) });

/**
 * What a map's picture goes by for as long as it's shown, from the way it was when it was first painted: its seed (maps of
 * the same landscape differ from each other, by where things stand on them), the corner of the field each tile of crops
 * belongs to (it decides what grows there) and which way its bridges run (one that's half broken still does).
 */
interface Plan { seed: number; fields: Map<string, Point>; across: Map<string, boolean> }
const plans = new WeakMap<BattleMap, Plan>();
function planOf(map: BattleMap): Plan {
  let plan = plans.get(map);
  if (plan) return plan;
  const seed = map.tiles.reduce((n, row, y) => row.reduce((m, t, x) => (m * 31 + t.length * (x + 3) + t.charCodeAt(0) * (y + 7)) >>> 0, n), 17) % 9973;
  const fields = new Map<string, Point>();
  const across = new Map<string, boolean>();
  map.tiles.forEach((row, y) => row.forEach((t, x) => {
    if (t === 'bridge') across.set(key(x, y), bridgeRunsAcross(map, x, y));
    if (t !== 'crops') return;
    const corner = { x, y };
    while (row[corner.x - 1] === 'crops') corner.x--;
    while (map.tiles[corner.y - 1]?.[x] === 'crops') corner.y--;
    fields.set(key(x, y), corner);
  }));
  plan = { seed, fields, across };
  plans.set(map, plan);
  return plan;
}

/** Paint a battle map. */
export function paintMap(map: BattleMap, how: MapPainting): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(map.width * how.tile);
  canvas.height = Math.ceil(map.height * how.tile);
  paintArea(canvas, map, how, { x0: 0, y0: 0, x1: map.width - 1, y1: map.height - 1 });
  return canvas;
}

/** How far around a changed tile its picture reaches: the ground runs on into its neighbours, trees stand over them. */
const REACH = 2;

/** Paint the parts of a painted map again where `changed` tiles look different now. */
export function repaintMap(canvas: HTMLCanvasElement, map: BattleMap, how: MapPainting, changed: Point[]): void {
  const areas = changed.map((p) => grown(map, { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, REACH));
  // Areas that overlap are painted as one.
  for (let i = 0; i < areas.length; i++) {
    for (let j = i + 1; j < areas.length; j++) {
      const [a, b] = [areas[i], areas[j]];
      if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      areas[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
      areas.splice(j, 1);
      j = i; // (it may reach others now)
    }
  }
  for (const a of areas) paintArea(canvas, map, how, a);
}

/** Paint the tiles in `area` of the map, with whatever stands around and reaches into it. */
function paintArea(canvas: HTMLCanvasElement, map: BattleMap, { tile: S, exit }: MapPainting, area: Area): void {
  const look = map.look ?? 'meadow';
  const st = STYLES[look];
  const k = S / 56;
  const c = canvas.getContext('2d')!;
  const { seed, fields, across } = planOf(map);
  c.save();
  c.beginPath();
  c.rect(area.x0 * S, area.y0 * S, (area.x1 - area.x0 + 1) * S, (area.y1 - area.y0 + 1) * S);
  c.clip();
  c.imageSmoothingQuality = 'high';
  const under = grown(map, area, 1);
  c.drawImage(paintGround(map, st, seed, under), under.x0 * S, under.y0 * S, (under.x1 - under.x0 + 1) * S, (under.y1 - under.y0 + 1) * S);
  c.fillStyle = grainPattern(c);
  c.fillRect(0, 0, canvas.width, canvas.height);

  const at = (x: number, y: number): Terrain | undefined => map.tiles[y]?.[x];
  const near = grown(map, area, REACH);
  const each = (fn: (t: Terrain, x: number, y: number, r: Rand) => void, salt: number) => {
    for (let y = near.y0; y <= near.y1; y++) for (let x = near.x0; x <= near.x1; x++) fn(map.tiles[y][x], x, y, tileRand(x + seed, y, salt));
  };
  const standing: Standing[] = [];
  const stand = (y: number, draw: () => void) => standing.push({ y, draw });

  if (st.floor === 'slab' || st.floor === 'walkway') paving(c, map, S, st.floor, seed, near);
  each((t, x, y, r) => lying(c, map, st, look, t, x, y, S, seed, r), 1);
  each((t, x, y, r) => {
    if (t === 'bridge') planks(c, map, across.get(key(x, y)) ?? true, x, y, S, r);
  }, 2);
  if (map.heights) ledges(c, map, look, S, seed, near);
  for (const s of map.scars ?? []) if (s.x >= near.x0 && s.x <= near.x1 && s.y >= near.y0 && s.y <= near.y1) scar(c, s, S, tileRand(s.x + seed, s.y, s.on === 'tile' ? 61 : s.on === 'north' ? 62 : 63));

  // Village ground, faintly gilded.
  c.fillStyle = 'rgba(255,209,102,0.09)';
  for (const p of map.village ?? []) c.fillRect(p.x * S, p.y * S, S, S);
  grid(c, map, S, exit);

  // Walls and cliffs, each as one mass. (Rocks on their own, or two together, are boulders.)
  const cliffs = st.rock.tall && !st.rock.standing ? clusters(map, 'rock', 3) : new Set<string>();
  if (st.wall) mass(c, map, S, seed, (x, y) => at(x, y) === 'wall', { style: st.wall }, near);
  if (cliffs.size) mass(c, map, S, seed, (x, y) => cliffs.has(key(x, y)), { style: 'cliff', color: st.rock.color, moss: st.rock.moss, snow: st.rock.snow }, near);
  if (look === 'arena') mass(c, map, S, seed, (x, y) => at(x, y) === 'rock', { style: 'masonry', color: 0x9a9080 }, near);
  each((t, x, y, r) => {
    const px = x * S;
    const py = y * S;
    switch (t) {
      case 'rock':
        if (look === 'arena' || cliffs.has(key(x, y))) break;
        stand(py + S * 0.92, () => drawRock(c, px, py, S, st.rock, { e: at(x + 1, y) === 'rock', s: at(x, y + 1) === 'rock' }, r));
        break;
      case 'tree':
        stand(py + S * 0.86, () => drawTree(c, px + S * between(0.44, 0.56, r), py + S * between(0.82, 0.88, r), k, pick(st.trees, r), r));
        break;
      case 'prop':
        stand(py + S * 0.8, () => drawProp(c, map.props?.[key(x, y)] ?? 'boulder', px, py, S, look, r));
        break;
      case 'crops':
        crops(c, fields.get(key(x, y)) ?? { x, y }, x, y, S, seed, stand);
        break;
      case 'undergrowth':
        scrub(c, map, st, x, y, S, stand, r);
        break;
      case 'snowdrift':
        drift(c, px, py, S, r);
        break;
      default:
        break;
    }
    const north = coverBetween(map, { x, y }, { x, y: y - 1 });
    if (y && north) stand(py + 4 * k, () => drawCover(c, north, px, py, S, false, look, r));
    const west = coverBetween(map, { x, y }, { x: x - 1, y });
    if (x && west) stand(py + S * 0.96, () => drawCover(c, west, px, py, S, true, look, r));
  }, 3);
  for (const b of map.buildings ?? []) stand((b.y + b.h) * S - 2 * k, () => drawBuilding(c, b.x * S, b.y * S, b.w, b.h, S, look, seed + b.x * 31 + b.y));
  standing.sort((a, b) => a.y - b.y);
  for (const s of standing) s.draw();
  // Dusk under the ground, a little haze high up.
  if (look === 'cave' || look === 'sewers' || look === 'crypt') gloom(c, map, S, seed);
  c.restore();
}

/** The tiles of a terrain that lie together in groups of `least` or more. */
function clusters(map: BattleMap, t: Terrain, least: number): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y][x] !== t || seen.has(key(x, y))) continue;
      const group: Point[] = [{ x, y }];
      seen.add(key(x, y));
      for (let i = 0; i < group.length; i++) {
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
          const n = { x: group[i].x + dx, y: group[i].y + dy };
          if (map.tiles[n.y]?.[n.x] !== t || seen.has(key(n.x, n.y))) continue;
          seen.add(key(n.x, n.y));
          group.push(n);
        }
      }
      if (group.length >= least) for (const p of group) out.add(key(p.x, p.y));
    }
  }
  return out;
}

/** Solid ground taller than anyone (walls, cliffs): shadows round it, its tops as one surface, darker further in, and its fronts. */
function mass(c: Ctx, map: BattleMap, S: number, seed: number, is: (x: number, y: number) => boolean, paint: WallPaint, area: Area): void {
  const k = S / 56;
  const { width: W, height: H } = map;
  const inside = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || is(x, y);
  const cells: { x: number; y: number; near: WallNear }[] = [];
  for (let y = area.y0; y <= area.y1; y++) for (let x = area.x0; x <= area.x1; x++) if (is(x, y)) cells.push({ x, y, near: { n: inside(x, y - 1), s: inside(x, y + 1), e: inside(x + 1, y), w: inside(x - 1, y) } });
  if (!cells.length) return;
  for (const { x, y, near } of cells) {
    if (!near.s) shadowBand(c, x * S, (y + 1) * S, S, 15 * k, 'down');
    if (!near.e) shadowBand(c, (x + 1) * S, y * S, S, 14 * k, 'right');
  }
  for (const { x, y, near } of cells) wallSkirt(c, x * S, y * S, S, paint, near, tileRand(x + seed, y, 31));
  c.save();
  c.beginPath();
  for (const { x, y, near } of cells) c.rect(x * S - 0.5, y * S - 0.5, S + 1, (near.s ? S : S * (1 - FRONT)) + 1);
  c.clip();
  c.fillStyle = wallBase(paint);
  c.fillRect(0, 0, W * S, H * S);
  for (const { x, y, near } of cells) drawWallTop(c, x * S, y * S, S, paint, near, y, tileRand(x + seed, y, 32));
  // Darker the further from open ground: a small picture of how deep each tile lies, drawn up soft.
  if (paint.style !== 'cliff' && paint.style !== 'stands') {
    const deep = document.createElement('canvas');
    deep.width = W;
    deep.height = H;
    const g = deep.getContext('2d')!;
    for (const { x, y } of cells) {
      let d = 3;
      for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) if (!inside(x + xx, y + yy)) d = Math.min(d, Math.max(Math.abs(xx), Math.abs(yy)));
      g.fillStyle = `rgba(6,5,6,${[0, 0.12, 0.62, 0.85][d]})`;
      g.fillRect(x, y, 1, 1);
    }
    c.imageSmoothingEnabled = true;
    c.drawImage(deep, 0, 0, W * S, H * S);
  }
  c.restore();
  for (const { x, y, near } of cells) drawWallFront(c, x * S, y * S, S, paint, near, x, tileRand(x + seed, y, 33));
}

/** Thin lines between the tiles, and the rim where the party can leave the map. */
function grid(c: Ctx, map: BattleMap, S: number, exit?: (x: number, y: number) => boolean): void {
  const { width: W, height: H } = map;
  const w = Math.max(1, S / 56);
  c.fillStyle = 'rgba(12,10,6,0.17)';
  for (let x = 1; x < W; x++) c.fillRect(x * S - w / 2, 0, w, H * S);
  for (let y = 1; y < H; y++) c.fillRect(0, y * S - w / 2, W * S, w);
  if (!exit) return;
  const rim = Math.max(2, 3.5 * (S / 56));
  c.fillStyle = 'rgba(244,236,216,0.3)';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!exit(x, y) || !passable(map, x, y)) continue;
      if (x === 0) c.fillRect(0, y * S, rim, S);
      if (y === 0) c.fillRect(x * S, 0, S, rim);
      if (x === W - 1) c.fillRect(W * S - rim, y * S, rim, S);
      if (y === H - 1) c.fillRect(x * S, H * S - rim, S, rim);
    }
  }
}

function shadowBand(c: Ctx, x: number, y: number, along: number, deep: number, way: 'down' | 'right'): void {
  const g = way === 'down' ? c.createLinearGradient(0, y, 0, y + deep) : c.createLinearGradient(x, 0, x + deep, 0);
  g.addColorStop(0, 'rgba(6,5,4,0.5)');
  g.addColorStop(1, 'rgba(6,5,4,0)');
  c.fillStyle = g;
  if (way === 'down') c.fillRect(x, y, along, deep);
  else c.fillRect(x, y, deep, along);
}

/** Underground: darker toward the walls, with pools of torchlight. */
function gloom(c: Ctx, map: BattleMap, S: number, seed: number): void {
  const r = tileRand(seed, 1, 77);
  c.save();
  c.fillStyle = 'rgba(8,9,16,0.16)';
  c.fillRect(0, 0, map.width * S, map.height * S);
  c.globalCompositeOperation = 'soft-light';
  for (let i = 0; i < (map.width * map.height) / 40; i++) softSpot(c, r() * map.width * S, r() * map.height * S, between(2, 3.6, r) * S, between(1.6, 2.8, r) * S, 0xffd9a0, 0.3);
  c.restore();
}

// ---- what lies on the ground -----------------------------------------------------------------------------------

/** Details on a tile's ground: they lie flat and may run over its edges. */
function lying(c: Ctx, map: BattleMap, st: Style, look: Look, t: Terrain, x: number, y: number, S: number, seed: number, r: Rand): void {
  const k = S / 56;
  const px = x * S;
  const py = y * S;
  const spot = (): [number, number] => [px + between(-0.04, 1.04, r) * S, py + between(-0.02, 1.02, r) * S];
  // How lush the ground is here: it changes over a few tiles, so growth comes and goes across the map.
  const lush = noiseAt(x * 8 + seed, y * 8 + seed * 0.7);
  const ground = t === 'prop' && map.props?.[key(x, y)] === 'charredTrunk' ? 'ash' : t === 'tree' || t === 'undergrowth' || t === 'prop' || t === 'rock' || t === 'building' ? (map.look === 'coast' ? 'sand' : look === 'mountains' ? 'stone' : look === 'peaks' ? 'snow' : look === 'cave' || look === 'slums' || look === 'crypt' || look === 'keep' || look === 'camp' || look === 'sewers' ? 'floor' : 'grass') : t;
  switch (ground) {
    case 'grass': {
      const mat = MATERIALS[st.grass].ramp;
      const n = Math.round((look === 'forest' ? 7 : 11) * (0.45 + lush * 1.2));
      for (let i = 0; i < n; i++) {
        const [gx, gy] = spot();
        const col = shade(pick(mat, r), between(-0.22, 0.3, r));
        const h = between(3, 6.5, r) * k * (0.7 + lush * 0.6);
        for (let b = -1; b <= 1; b++) curve(c, gx + b * 0.8 * k, gy, gx + b * between(1.4, 3, r) * k, gy - h * between(0.75, 1.1, r), b * 0.8 * k, css(shade(col, b * -0.08), 0.85), 0.95 * k);
      }
      if (look === 'forest' || look === 'graveyard' || look === 'moor') leaves(c, spot, look === 'forest' ? 15 : 5, k, r, look === 'forest' ? [0x7a5a2c, 0x8f6a30, 0x5d4522, 0xa06a2e, 0x6b6a2c] : [0x6e6440, 0x7d7048, 0x54503a]);
      if (look === 'forest' && r() < 0.16) toadstools(c, ...spot(), k, r);
      if (st.flowers.length && lush > 0.56 && r() < 0.6) {
        const col = pick(st.flowers, r);
        const [fx, fy] = spot();
        for (let i = 0; i < 3 + Math.floor(r() * 5); i++) {
          const qx = fx + between(-12, 12, r) * k;
          const qy = fy + between(-8, 8, r) * k;
          for (let j = 0; j < 4; j++) ellipse(c, qx + Math.cos(j * 1.57) * 1.3 * k, qy + Math.sin(j * 1.57) * 1.1 * k, 1.05 * k, 0.9 * k, css(col));
          ellipse(c, qx, qy, 0.75 * k, 0.7 * k, css(mix(col, 0xb8902c, 0.8)));
        }
      }
      if (r() < 0.3) stone(c, ...spot(), between(4, 8, r) * k, between(3, 6, r) * k, st.rock.color, r);
      if (lush < 0.32) for (let i = 0; i < 3; i++) fillShape(c, roughRing(...spot(), between(4, 9, r) * k, between(2.5, 5, r) * k, 0.4, r, 9), css(shade(0x7a6343, between(-0.15, 0.1, r)), 0.3), true);
      break;
    }
    case 'floor': {
      if (st.floor === 'slab' || st.floor === 'walkway') break; // paved (see paving)
      if (st.floor === 'soil') {
        // Furrows, all one way over a field.
        for (let i = 0; i < 4; i++) {
          const fy = py + ((i + 0.5) / 4) * S;
          curve(c, px - 1, fy, px + S + 1, fy, between(-1.5, 1.5, r) * k, css(0x35281a, 0.42), 3.4 * k);
          curve(c, px - 1, fy - 3.4 * k, px + S + 1, fy - 3.4 * k, between(-1.5, 1.5, r) * k, css(0xa08860, 0.32), 1.8 * k);
        }
        for (let i = 0; i < 4; i++) if (r() < 0.5) tufts(c, ...spot(), 3 * k, k, 0x77803f, 2, r);
        break;
      }
      pebbles(c, spot, st.floor === 'cave' ? 8 : 6, k, st.floor === 'cave' ? 0x6d6154 : 0x8d8270, r);
      if (st.floor === 'cave') {
        if (r() < 0.45) crack(c, ...spot(), k, 0x15110d, r);
        if (r() < 0.035) puddle(c, ...spot(), k * 1.5, 0x24333b, r);
        if (r() < 0.025) bones(c, ...spot(), k, r);
      } else {
        if (st.floor === 'alley' && r() < 0.4) for (let i = 0; i < 6; i++) stone(c, ...spot(), between(6, 9, r) * k, between(4.5, 6.5, r) * k, 0x6e675c, r, false);
        if (r() < 0.04) puddle(c, ...spot(), k * 1.4, 0x3b3a35, r);
        for (let i = 0; i < 2; i++) if (r() < 0.4) curve(c, ...spot(), px + r() * S, py + r() * S, between(-6, 6, r) * k, css(0x3a2e20, 0.22), 1.6 * k);
        if (r() < 0.22) tufts(c, ...spot(), 4 * k, k, 0x6a7038, 4, r);
        if (look === 'camp' || look === 'slums') if (r() < 0.25) straw(c, ...spot(), k, r);
      }
      break;
    }
    case 'stone': {
      pebbles(c, spot, 7, k, 0x8d8474, r);
      for (let i = 0; i < 2; i++) if (r() < 0.55) crack(c, ...spot(), k, 0x2f2a22, r);
      if (r() < 0.55) {
        // A flat outcrop, lit along its upper edge.
        const [ox, oy] = spot();
        const ring = roughRing(ox, oy, between(8, 15, r) * k, between(5, 9, r) * k, 0.3, r, 9);
        fillShape(c, ring.map(([a, b]) => [a + 1 * k, b + 1.8 * k] as [number, number]), css(0x2b2620, 0.45));
        fillShape(c, ring, css(shade(0x857c6d, between(-0.08, 0.12, r)), 0.85));
      }
      if (lush > 0.5) for (let i = 0; i < 3; i++) if (r() < 0.6) tufts(c, ...spot(), 6 * k, k, 0x7c8848, 7, r);
      for (let i = 0; i < 2; i++) if (r() < 0.4) ellipse(c, ...spot(), between(2, 4.5, r) * k, between(1.4, 3, r) * k, css(pick([0x9aa05a, 0xa89a58, 0x8a9a78], r), 0.35));
      break;
    }
    case 'snow': {
      for (let i = 0; i < 2; i++) {
        const [sx, sy] = spot();
        curve(c, sx - 13 * k, sy, sx + 13 * k, sy + between(-3, 3, r) * k, between(-5, -2, r) * k, css(0x8fa6bf, 0.34), 2.6 * k);
        curve(c, sx - 12 * k, sy - 2 * k, sx + 12 * k, sy - 2 * k + between(-3, 3, r) * k, between(-5, -2, r) * k, css(0xffffff, 0.55), 1.6 * k);
      }
      for (let i = 0; i < 7; i++) ellipse(c, ...spot(), 0.7 * k, 0.7 * k, css(0xffffff, 0.9));
      if (r() < 0.2) stone(c, ...spot(), between(6, 12, r) * k, between(4, 8, r) * k, 0x77736c, r);
      if (r() < 0.24) tufts(c, ...spot(), 4 * k, k, 0x9a8f68, 4, r);
      if (r() < 0.07) tracks(c, ...spot(), k, r);
      break;
    }
    case 'sand': {
      // Ripples left by wind and water, or the marks of a rake.
      for (let i = 0; i < 3; i++) {
        const [sx, sy] = spot();
        const w = between(10, 20, r) * k;
        curve(c, sx - w, sy, sx + w, sy + between(-2, 2, r) * k, between(-4, 4, r) * k, css(0x8e6f40, 0.24), 1.6 * k);
        curve(c, sx - w, sy - 1.8 * k, sx + w, sy - 1.8 * k + between(-2, 2, r) * k, between(-4, 4, r) * k, css(0xf5e3b8, 0.32), 1.1 * k);
      }
      pebbles(c, spot, 4, k, 0x9a8a6a, r);
      if (look === 'coast') {
        if (r() < 0.24) {
          const [sx, sy] = spot();
          ellipse(c, sx, sy, 2.4 * k, 1.8 * k, css(pick([0xf3e6d8, 0xe9c9b8, 0xd8c0a8], r)));
          for (let i = -1; i <= 1; i++) line(c, sx, sy + 1.4 * k, sx + i * 1.7 * k, sy - 1.4 * k, css(0x9a7a66, 0.7), 0.5 * k);
        }
        if (nearby(map, x, y, 'river') && r() < 0.6) for (let i = 0; i < 4; i++) {
          const [sx, sy] = spot();
          curve(c, sx, sy, sx + between(-9, 9, r) * k, sy + between(-4, 4, r) * k, between(-5, 5, r) * k, css(pick([0x4a5a2c, 0x5c4a28, 0x3f4f30], r), 0.75), 1.6 * k);
        }
      } else if (r() < 0.2) tracks(c, ...spot(), k, r);
      break;
    }
    case 'road': {
      const road = (dx: number, dy: number) => ['road', 'bridge'].includes(map.tiles[y + dy]?.[x + dx] ?? 'road');
      const across = road(-1, 0) || road(1, 0);
      const wide = across ? road(0, -1) || road(0, 1) : road(-1, 0) || road(1, 0);
      if (st.road === 'gravel') {
        pebbles(c, spot, 20, k, 0xa8a294, r);
        break;
      }
      // Ruts along the way it runs.
      if (!wide || across !== (road(0, -1) && road(0, 1))) for (const off of [0.3, 0.7]) {
        const o = off * S + between(-1.5, 1.5, r) * k;
        const args: [number, number, number, number] = across ? [px - 1, py + o, px + S + 1, py + o] : [px + o, py - 1, px + o, py + S + 1];
        curve(c, ...args, between(-2.5, 2.5, r) * k, css(0x4a3a26, 0.34), 4 * k);
        curve(c, args[0] + (across ? 0 : 2.4 * k), args[1] + (across ? 2.4 * k : 0), args[2] + (across ? 0 : 2.4 * k), args[3] + (across ? 2.4 * k : 0), between(-2, 2, r) * k, css(0xd8c49a, 0.25), 1.4 * k);
      }
      pebbles(c, spot, 8, k, 0xa39478, r);
      if (r() < 0.3) tufts(c, px + S * 0.5, py + r() * S, 5 * k, k, 0x75803f, 4, r);
      break;
    }
    case 'rubble': {
      const col = look === 'mountains' || look === 'peaks' ? 0x9b907c : look === 'cave' ? 0x6d6154 : look === 'slums' ? 0x7a6f62 : look === 'sewers' ? 0x6b5a4c : 0x938b7c;
      for (let i = 0; i < 24; i++) {
        const big = i > 17;
        const s = (big ? between(10, 16, r) : between(4, 9, r)) * k;
        stone(c, px + between(0.02, 0.98, r) * S, py + (i / 24) * S * 0.98 + 2 * k, s, s * between(0.62, 0.85, r), shade(col, (r() - 0.5) * 0.24), r);
      }
      break;
    }
    case 'mud': {
      for (let i = 0; i < 4; i++) {
        const [mx, my] = spot();
        const w = between(7, 14, r) * k;
        fillShape(c, roughRing(mx, my, w, w * 0.5, 0.3, r, 10), css(look === 'moor' ? 0x20281f : 0x2a2118, 0.55), true);
        fillShape(c, roughRing(mx - w * 0.1, my - w * 0.06, w * 0.8, w * 0.36, 0.3, r, 10), css(look === 'moor' ? 0x3c4a40 : 0x57503f, 0.55), true);
        curve(c, mx - w * 0.55, my - w * 0.12, mx + w * 0.2, my - w * 0.2, -2 * k, css(0xcfd6cc, 0.42), 1.1 * k);
      }
      for (let i = 0; i < 3; i++) if (look === 'moor' || r() < 0.3) tufts(c, ...spot(), 5 * k, k * 1.35, 0x6d7440, 6, r);
      break;
    }
    case 'ash': {
      // Black stubble and soot, with a grey dusting of ash.
      for (let i = 0; i < 4; i++) fillShape(c, roughRing(...spot(), between(7, 15, r) * k, between(4, 8, r) * k, 0.45, r, 10), css(pick([0x120f0c, 0x1a1612, 0x6f675c], r), between(0.22, 0.42, r)), true);
      for (let i = 0; i < 13; i++) {
        const [gx, gy] = spot();
        for (let b = -1; b <= 1; b++) line(c, gx + b * 1.2 * k, gy, gx + b * between(1.4, 3, r) * k, gy - between(2, 5.5, r) * k, css(shade(0x17130f, between(0, 0.14, r)), 0.9), 0.9 * k);
      }
      for (let i = 0; i < 12; i++) ellipse(c, ...spot(), between(0.7, 2.2, r) * k, between(0.5, 1.4, r) * k, css(pick([0x9a9186, 0x7d756a, 0x0f0c0a], r), 0.6));
      for (let i = 0; i < 3; i++) if (r() < 0.4) ellipse(c, ...spot(), 1.1 * k, 0.8 * k, css(0xc8561f, 0.75));
      break;
    }
    case 'ice': {
      // A sheet with cracks through it and light sliding over it.
      for (let i = 0; i < 3; i++) {
        const [sx, sy] = spot();
        fillShape(c, roughRing(sx, sy, between(10, 19, r) * k, between(4, 8, r) * k, 0.3, r, 10), css(pick([0xf4fbfd, 0x7faabd], r), 0.26), true);
      }
      for (let i = 0; i < 3; i++) if (r() < 0.8) {
        const [cx, cy] = spot();
        crack(c, cx, cy, k * 1.25, 0xffffff, r);
        crack(c, cx, cy, k, 0x4f7f96, r);
      }
      for (let i = 0; i < 3; i++) {
        const [sx, sy] = spot();
        line(c, sx, sy, sx + between(6, 14, r) * k, sy - between(3, 7, r) * k, css(0xffffff, 0.5), between(1, 2.2, r) * k);
      }
      break;
    }
    case 'frozenMud': {
      for (let i = 0; i < 4; i++) crack(c, ...spot(), k * 1.1, 0x2a241d, r);
      for (let i = 0; i < 5; i++) fillShape(c, roughRing(...spot(), between(5, 12, r) * k, between(2.5, 5, r) * k, 0.4, r, 9), css(0xe9f2f6, 0.34), true);
      for (let i = 0; i < 9; i++) ellipse(c, ...spot(), 0.8 * k, 0.7 * k, css(0xffffff, 0.8));
      break;
    }
    case 'river':
    case 'water': {
      const sewage = st.river === 'sewage';
      const deep = t === 'water';
      const lit = sewage ? 0x9fc4a4 : look === 'moor' ? 0x9fb3a0 : 0xd6eef0;
      const dry = (dx: number, dy: number) => !['river', 'water', 'bridge', 'ice'].includes(at2(map, x + dx, y + dy));
      if (sewage) {
        // A channel: its brick side below the walkway, and the lip of the other three.
        if (dry(0, -1)) {
          c.fillStyle = css(0x2a2722);
          c.fillRect(px, py - 1, S, 12 * k);
          for (let i = 0; i < 4; i++) for (const row of [0, 1]) stone(c, px + ((i + (row ? 0.5 : 0) + 0.25) / 4) * S, py + (2.5 + row * 5.4) * k, 12.5 * k, 4.6 * k, shade(0x5a5347, between(-0.16, 0.08, r)), r, false);
          shadowBand(c, px, py + 11 * k, S, 16 * k, 'down');
        }
        c.fillStyle = css(0x0d1110, 0.6);
        if (dry(-1, 0)) c.fillRect(px - 0.5, py, 3.5 * k, S);
        if (dry(1, 0)) c.fillRect(px + S - 3 * k, py, 3.5 * k, S);
        if (dry(0, 1)) c.fillRect(px, py + S - 2.5 * k, S, 3 * k);
      }
      const flowDown = [0, 1, 2].filter((i) => ['river', 'water', 'bridge'].includes(at2(map, x, y - 1 + i))).length;
      const flowOver = [0, 1, 2].filter((i) => ['river', 'water', 'bridge'].includes(at2(map, x - 1 + i, y))).length;
      for (let i = 0; i < (deep ? 4 : 6); i++) {
        const [wx, wy] = spot();
        const len = between(5, 13, r) * k;
        const vertical = flowDown > flowOver;
        const [ex, ey] = vertical ? [wx + between(-2, 2, r) * k, wy + len] : [wx + len, wy + between(-1.5, 1.5, r) * k];
        curve(c, wx, wy, ex, ey, between(-3, 3, r) * k, css(lit, deep ? 0.2 : 0.36), between(0.8, 1.6, r) * k);
        curve(c, wx + 1.4 * k, wy + 1.8 * k, ex + 1.4 * k, ey + 1.8 * k, between(-3, 3, r) * k, css(0x0e2a36, 0.26), 1.4 * k);
      }
      if (!deep) for (let i = 0; i < 3; i++) if (r() < 0.5) {
        const [wx, wy] = spot();
        const s = between(5, 10, r) * k;
        ellipse(c, wx, wy + s * 0.2, s * 0.62, s * 0.36, css(lit, 0.35));
        stone(c, wx, wy, s, s * 0.62, sewage ? 0x5b5a44 : 0x6f7a78, r, false);
      }
      if (sewage) {
        // Scum and bubbles.
        if (r() < 0.55) fillShape(c, roughRing(...spot(), between(6, 13, r) * k, between(2.5, 5, r) * k, 0.45, r, 10), css(0x7f9a55, 0.42), true);
        if (r() < 0.5) for (let i = 0; i < 4; i++) ellipse(c, ...spot(), between(1, 2.2, r) * k, between(0.8, 1.7, r) * k, css(0xc9d6a0, 0.5));
      }
      if ((look === 'moor' || look === 'forest' || look === 'river') && r() < (deep ? 0.28 : 0.1)) lily(c, ...spot(), k, r);
      if (look === 'coast' && !deep) {
        const [wx, wy] = spot();
        curve(c, wx - 18 * k, wy, wx + 18 * k, wy + between(-3, 3, r) * k, between(-6, 6, r) * k, css(0xffffff, 0.4), 2.2 * k);
      }
      break;
    }
    default:
      break;
  }
}

/** What's left where something broke or burnt down, on a tile or along the line it stood on. */
function scar(c: Ctx, s: NonNullable<BattleMap['scars']>[number], S: number, r: Rand): void {
  const k = S / 56;
  const [px, py] = [s.x * S, s.y * S];
  const spot: Spot = () => (s.on === 'tile' ? [px + between(0.14, 0.86, r) * S, py + between(0.2, 0.9, r) * S]
    : s.on === 'north' ? [px + between(0.04, 0.96, r) * S, py + between(-8, 8, r) * k] : [px + between(-8, 8, r) * k, py + between(0.04, 0.96, r) * S]);
  if (s.kind === 'stone') {
    for (let i = 0; i < 9; i++) stone(c, ...spot(), between(4, 10, r) * k, between(3, 7, r) * k, shade(0x8b867a, (r() - 0.5) * 0.24), r);
    return;
  }
  const burnt = s.kind === 'ash';
  if (burnt) for (let i = 0; i < 6; i++) fillShape(c, roughRing(...spot(), between(5, 11, r) * k, between(3, 6, r) * k, 0.4, r, 9), css(pick([0x15110e, 0x221d18, 0x6b6359], r), 0.4), true);
  // Splinters and bits of plank, or what the fire left of them.
  for (let i = 0; i < (burnt ? 5 : 11); i++) {
    const [x, y] = spot();
    const a = r() * Math.PI;
    const len = between(3, 9, r) * k;
    const w = between(1.2, 3, r) * k;
    const wood = burnt ? 0x211a14 : pick([0x8a6a44, 0x74583a, 0x9c7a50], r);
    line(c, x + 1 * k, y + 1.4 * k, x + Math.cos(a) * len + 1 * k, y + Math.sin(a) * len * 0.7 + 1.4 * k, css(0x0d0a07, 0.35), w);
    line(c, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len * 0.7, css(shade(wood, between(-0.15, 0.15, r))), w);
  }
}

const at2 = (map: BattleMap, x: number, y: number): string => map.tiles[y]?.[x] ?? 'river';

type Spot = () => [number, number];

function pebbles(c: Ctx, spot: Spot, n: number, k: number, color: number, r: Rand): void {
  for (let i = 0; i < n; i++) {
    const [x, y] = spot();
    const s = between(1.4, 3.6, r) * k;
    ellipse(c, x + 0.5 * k, y + 0.7 * k, s, s * 0.7, css(0x0d0a07, 0.28));
    ellipse(c, x, y, s, s * 0.7, css(shade(color, between(-0.24, 0.16, r))));
    ellipse(c, x - s * 0.25, y - s * 0.22, s * 0.5, s * 0.3, css(shade(color, 0.32), 0.65));
  }
}

function leaves(c: Ctx, spot: Spot, n: number, k: number, r: Rand, colors: readonly number[]): void {
  for (let i = 0; i < n; i++) ellipse(c, ...spot(), between(1.3, 2.7, r) * k, between(0.7, 1.3, r) * k, css(shade(pick(colors, r), between(-0.2, 0.25, r)), 0.8), r() * 3.1);
}

function crack(c: Ctx, x: number, y: number, k: number, color: number, r: Rand): void {
  let a = r() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const nx = x + Math.cos(a) * between(5, 11, r) * k;
    const ny = y + Math.sin(a) * between(3, 7, r) * k;
    line(c, x, y, nx, ny, css(color, 0.55), between(0.7, 1.4, r) * k);
    line(c, x + 0.8 * k, y + 0.9 * k, nx + 0.8 * k, ny + 0.9 * k, css(0xffffff, 0.07), 0.8 * k);
    [x, y] = [nx, ny];
    a += between(-0.8, 0.8, r);
  }
}

function puddle(c: Ctx, x: number, y: number, k: number, color: number, r: Rand): void {
  const w = between(8, 14, r) * k;
  fillShape(c, roughRing(x, y, w * 1.12, w * 0.6, 0.25, r, 11), css(0x14110d, 0.35), true);
  fillShape(c, roughRing(x, y, w, w * 0.5, 0.25, r, 11), css(color, 0.8), true);
  curve(c, x - w * 0.5, y - w * 0.12, x + w * 0.25, y - w * 0.2, -1.5 * k, css(0xd9e6ea, 0.4), 1.1 * k);
}

function toadstools(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  const cap = pick([0xb5402e, 0xb98a52, 0xc9b08a], r);
  for (let i = 0; i < 3; i++) {
    const mx = x + between(-6, 6, r) * k;
    const my = y + between(-3, 4, r) * k;
    const s = between(1.8, 3, r) * k;
    line(c, mx, my, mx, my - s * 1.3, css(0xe6dcc4), s * 0.6);
    ellipse(c, mx, my - s * 1.4, s, s * 0.7, css(cap));
    if (cap === 0xb5402e) for (let j = 0; j < 3; j++) ellipse(c, mx + between(-0.6, 0.6, r) * s, my - s * 1.5 + between(-0.3, 0.2, r) * s, 0.4 * k, 0.35 * k, css(0xfaf3e6));
  }
}

function bones(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  c.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI;
    const bx = x + between(-7, 7, r) * k;
    const by = y + between(-4, 4, r) * k;
    line(c, bx, by, bx + Math.cos(a) * 7 * k, by + Math.sin(a) * 4 * k, css(0xcfc5ac), 1.6 * k);
  }
  c.lineCap = 'butt';
  ellipse(c, x, y - 2 * k, 3 * k, 2.6 * k, css(0xd8cfb6));
  for (const s of [-1, 1]) ellipse(c, x + s * 1.1 * k, y - 2 * k, 0.7 * k, 0.7 * k, css(0x2a241c));
}

function straw(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    const sx = x + between(-8, 8, r) * k;
    const sy = y + between(-5, 5, r) * k;
    line(c, sx, sy, sx + Math.cos(a) * 5 * k, sy + Math.sin(a) * 3 * k, css(shade(0xc2a052, between(-0.25, 0.2, r)), 0.8), 0.8 * k);
  }
}

function tracks(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  const a = r() * Math.PI * 2;
  for (let i = 0; i < 5; i++) {
    const s = i % 2 ? 1 : -1;
    const fx = x + Math.cos(a) * i * 8 * k - Math.sin(a) * s * 2.4 * k;
    const fy = y + Math.sin(a) * i * 6 * k + Math.cos(a) * s * 1.8 * k;
    ellipse(c, fx, fy, 2.4 * k, 1.5 * k, css(0x5a5f70, 0.3), a);
  }
}

function lily(c: Ctx, x: number, y: number, k: number, r: Rand): void {
  for (let i = 0; i < 3; i++) {
    const lx = x + between(-8, 8, r) * k;
    const ly = y + between(-5, 5, r) * k;
    const s = between(2.6, 4.4, r) * k;
    ellipse(c, lx, ly, s, s * 0.68, css(shade(0x4a7a3c, between(-0.15, 0.2, r))));
    line(c, lx, ly, lx + s, ly - s * 0.3, css(0x2b4a30), 0.9 * k);
  }
  if (r() < 0.4) ellipse(c, x, y, 1.7 * k, 1.4 * k, css(0xf4dfe8));
}

/** Slabs or bricks laid in courses that run on from tile to tile, some worn away or overgrown. */
function paving(c: Ctx, map: BattleMap, S: number, kind: 'slab' | 'walkway', seed: number, area: Area): void {
  const k = S / 56;
  const rowH = (kind === 'slab' ? 0.44 : 0.27) * S;
  const rows = Math.ceil((map.height * S) / rowH);
  const paved = (px: number, py: number) => {
    const t = map.tiles[Math.floor(py / S)]?.[Math.floor(px / S)];
    return t === 'floor' || t === 'rubble' || (t === 'prop' && map.props?.[key(Math.floor(px / S), Math.floor(py / S))] !== 'charredTrunk') || t === 'wall';
  };
  const base = kind === 'slab' ? (map.look === 'ruins' ? 0x9a927f : 0x7d776b) : 0x666b5e;
  const old = map.look === 'ruins' ? 0.3 : 0.04;
  for (let row = 0; row < rows; row++) {
    const course = tileRand(seed, row, 41);
    let next = -course() * S * 0.5;
    const y = row * rowH;
    if (y + rowH < area.y0 * S || y > (area.y1 + 1) * S) continue;
    for (let i = 0; next < map.width * S; i++) {
      const x = next;
      const w = (kind === 'slab' ? between(0.42, 0.86, course) : between(0.42, 0.6, course)) * S;
      next += w;
      if (next < area.x0 * S || x > (area.x1 + 1) * S) continue;
      const r = tileRand(i + seed, row, 42);
      const [mx, my] = [x + w / 2, y + rowH / 2];
      const inside = paved(mx, my) && paved(x + 3 * k, my) && paved(x + w - 3 * k, my) && paved(mx, y + 2 * k) && paved(mx, y + rowH - 2 * k);
      const worn = noiseAt(mx / S * 22 + seed, my / S * 22);
      if (inside && worn > old * 1.15) {
        const g = 1.3 * k;
        const col = shade(base, (r() - 0.5) * 0.2 + (noiseAt(mx / S * 11, my / S * 11 + seed) - 0.5) * 0.22);
        const j = () => (r() - 0.5) * (map.look === 'ruins' ? 3 : 1.4) * k;
        const pts: [number, number][] = [[x + g + j(), y + g + j()], [x + w - g + j(), y + g + j()], [x + w - g + j(), y + rowH - g + j()], [x + g + j(), y + rowH - g + j()]];
        fillShape(c, pts.map(([a, b]) => [a + 0.8 * k, b + 1.2 * k] as [number, number]), css(0x14110d, 0.5));
        fillShape(c, pts, css(col));
        line(c, pts[0][0], pts[0][1], pts[1][0], pts[1][1], css(shade(col, 0.3), 0.6), 1.2 * k);
        line(c, pts[0][0], pts[0][1], pts[3][0], pts[3][1], css(shade(col, 0.2), 0.45), 1 * k);
        for (let i = 0; i < 5; i++) ellipse(c, x + r() * w, y + r() * rowH, between(0.6, 1.8, r) * k, between(0.5, 1.3, r) * k, css(shade(col, r() < 0.6 ? -0.25 : 0.2), 0.4));
        if (r() < 0.2) crack(c, mx, my, k * 0.8, 0x1d1914, r);
        if ((map.look === 'ruins' || kind === 'walkway') && r() < 0.35) fillShape(c, roughRing(x + r() * w, y + (r() < 0.5 ? 0 : rowH), between(3, 9, r) * k, between(1.5, 3.4, r) * k, 0.4, r, 9), css(shade(kind === 'walkway' ? 0x4a5a30 : 0x66763c, between(-0.15, 0.1, r)), 0.6), true);
      } else if (inside) {
        pebbles(c, () => [x + r() * w, y + r() * rowH], 3, k, base, r);
        if (map.look === 'ruins') tufts(c, mx, my + 3 * k, w * 0.3, k, 0x6d7a3c, 6, r);
      }
    }
  }
}

/** Does the bridge this tile is part of run from left to right? The water beside it says so: it lies along the bridge's sides. */
function bridgeRunsAcross(map: BattleMap, x: number, y: number): boolean {
  const seen = new Set([key(x, y)]);
  const queue: Point[] = [{ x, y }];
  let sides = 0;
  for (let i = 0; i < queue.length; i++) {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const n = { x: queue[i].x + dx, y: queue[i].y + dy };
      const t = map.tiles[n.y]?.[n.x];
      if (t === 'bridge' && !seen.has(key(n.x, n.y))) {
        seen.add(key(n.x, n.y));
        queue.push(n);
      } else if (t === 'water' || t === 'river') sides += dy ? 1 : -1;
    }
  }
  return sides >= 0;
}

/** A tile of bridge: planks laid across the way over it, on beams. */
function planks(c: Ctx, map: BattleMap, across: boolean, x: number, y: number, S: number, r: Rand): void {
  const k = S / 56;
  const px = x * S;
  const py = y * S;
  const n = 7;
  const wood = 0x8a6a44;
  const side = (dx: number, dy: number) => (map.tiles[y + dy]?.[x + dx] ?? 'water') !== 'bridge';
  // Where it meets the bank it lies on it, a little way in. (Its ends at the map's edge, or where it broke off, don't.)
  const lands = (dx: number, dy: number) => !['bridge', 'river', 'water', 'ice'].includes(map.tiles[y + dy]?.[x + dx] ?? 'bridge');
  const REST = 0.15 * S;
  const wet = (dx: number, dy: number) => ['river', 'water', 'ice'].includes(map.tiles[y + dy]?.[x + dx] ?? '');
  const broken = [wet(across ? -1 : 0, across ? 0 : -1), wet(across ? 1 : 0, across ? 0 : 1)];
  const ends = [lands(across ? -1 : 0, across ? 0 : -1), lands(across ? 1 : 0, across ? 0 : 1)];
  for (const e of [0, 1]) if (ends[e]) {
    // Trodden earth under its end, running out into the ground.
    const at = e ? S : 0;
    if (across) softSpot(c, px + at + (e ? 1 : -1) * 0.1 * S, py + S * 0.5, S * 0.34, S * 0.56, 0x6d583b, 0.75);
    else softSpot(c, px + S * 0.5, py + at + (e ? 1 : -1) * 0.1 * S, S * 0.56, S * 0.34, 0x6d583b, 0.75);
  }
  c.fillStyle = css(0x0a1014, 0.42);
  if (across) c.fillRect(px, py + 5 * k, S, S);
  else c.fillRect(px + 4 * k, py, S, S);
  for (let i = ends[0] ? -1 : 0; i < (ends[1] ? n + 1 : n); i++) {
    const w = S / n;
    const col = shade(wood, (r() - 0.5) * 0.26);
    // Where the rest of it broke off, the last boards are splintered.
    const torn = (broken[0] && i < 2) || (broken[1] && i > n - 3) ? between(0.05, i === 0 || i === n - 1 ? 0.6 : 0.3, r) * S : 0;
    const low = r() < 0.5;
    const a = (side(across ? 0 : -1, across ? -1 : 0) ? between(1, 4, r) : -0.5) * k + (low ? torn : 0);
    const b = (side(across ? 0 : 1, across ? 1 : 0) ? between(1, 4, r) : -0.5) * k + (low ? 0 : torn);
    const box: [number, number, number, number] = across ? [px + i * w, py + a, w, S - a - b] : [px + a, py + i * w, S - a - b, w];
    c.fillStyle = css(shade(col, -0.5));
    c.fillRect(...box);
    c.fillStyle = css(col);
    if (across) c.fillRect(box[0] + 0.6 * k, box[1], w - 1.4 * k, box[3]);
    else c.fillRect(box[0], box[1] + 0.6 * k, box[2], w - 1.4 * k);
    c.fillStyle = css(shade(col, 0.22), 0.7);
    if (across) c.fillRect(box[0] + 0.6 * k, box[1], 1.2 * k, box[3]);
    else c.fillRect(box[0], box[1] + 0.6 * k, box[2], 1.2 * k);
    for (let j = 0; j < 2; j++) {
      const t = r();
      if (across) line(c, box[0] + w * between(0.25, 0.8, r), py + t * S * 0.7, box[0] + w * between(0.25, 0.8, r), py + (t * 0.7 + 0.25) * S, css(shade(col, -0.4), 0.5), 0.8 * k);
      else line(c, px + t * S * 0.7, box[1] + w * between(0.25, 0.8, r), px + (t * 0.7 + 0.25) * S, box[1] + w * between(0.25, 0.8, r), css(shade(col, -0.4), 0.5), 0.8 * k);
    }
    for (const t of [0.14, 0.86]) ellipse(c, across ? box[0] + w / 2 : px + t * S, across ? py + t * S : box[1] + w / 2, 0.9 * k, 0.9 * k, css(0x2b2620, 0.9));
  }
  for (const e of [0, 1]) if (ends[e]) {
    // The sill it rests on, pegged down, and stones packed against it.
    const out = e ? 1 : -1;
    const edge = (across ? px : py) + (e ? S : 0) + out * REST;
    const [from, to] = [(across ? py : px) + 1.5 * k, (across ? py : px) + S - 1.5 * k];
    const beam = (o: number, wide: number, color: string) => (across ? line(c, edge + o, from, edge + o, to, color, wide) : line(c, from, edge + o, to, edge + o, color, wide));
    beam(1.6 * k * out, 6 * k, css(0x0a0805, 0.4));
    beam(0, 4.6 * k, css(shade(wood, -0.42)));
    beam(-1.1 * k, 1.5 * k, css(shade(wood, 0.12)));
    for (let i = 0; i < 6; i++) {
      const along = from + ((i + r()) / 6) * (to - from);
      const off = edge + out * between(4, 8, r) * k;
      stone(c, across ? off : along, across ? along : off, between(4, 8, r) * k, between(3.5, 6, r) * k, shade(0x8d8270, between(-0.14, 0.1, r)), r);
    }
    for (let i = 0; i < 5; i++) {
      // Earth trodden onto the boards.
      const along = between(from, to, r);
      const off = edge - out * between(1, 9, r) * k;
      ellipse(c, across ? off : along, across ? along : off, between(1.5, 4, r) * k, between(1, 2.4, r) * k, css(0x8b7352, 0.45));
    }
  }
}

// ---- ledges and slopes ------------------------------------------------------------------------------------------

/** The sides of high ground: a face of earth or rock below its edge, and the way its slopes run up. */
function ledges(c: Ctx, map: BattleMap, look: Look, S: number, seed: number, area: Area): void {
  const k = S / 56;
  const rocky = look === 'mountains' || look === 'peaks' || look === 'valley';
  const face = rocky ? 0x7c7264 : look === 'coast' ? 0x9a8058 : 0x7a6346;
  const h = (x: number, y: number) => map.heights![Math.max(0, Math.min(map.height - 1, y))][Math.max(0, Math.min(map.width - 1, x))];
  for (let y = area.y0; y <= area.y1; y++) {
    for (let x = area.x0; x <= area.x1; x++) {
      const r = tileRand(x + seed, y, 23);
      const here = h(x, y);
      const px = x * S;
      const py = y * S;
      if (here % 1) slope(c, map, x, y, S, look, r);
      // Lower ground north of a ledge shows only its lip; the shadow of high ground falls to the east and south.
      const west = h(x - 1, y) - here;
      const east = h(x + 1, y) - here;
      const north = h(x, y - 1) - here;
      const south = h(x, y + 1) - here;
      const rim = (x0: number, y0: number, x1: number, y1: number) => {
        // The lit edge of the higher ground: not quite straight.
        const n = 6;
        const pts = Array.from({ length: n + 1 }, (_, i) => {
          const t = i / n;
          const off = i % n ? between(-2.2, 2.2, r) * k : 0;
          return [x0 + (x1 - x0) * t + (x0 === x1 ? off : 0), y0 + (y1 - y0) * t + (x0 === x1 ? 0 : off)] as const;
        });
        for (let i = 1; i <= n; i++) line(c, ...pts[i - 1], ...pts[i], css(look === 'peaks' ? 0xffffff : 0xf0e8c0, between(0.35, 0.65, r)), between(1.2, 2.4, r) * k);
      };
      const side = (sx: number, dir: 1 | -1, rise: number) => {
        // Seen from the side: a narrow strip of the face on the lower tile, `dir` away from the ledge.
        const w = 12 * k * Math.min(1.5, rise);
        if (dir > 0) shadowBand(c, sx + w * 0.7, py, S, 24 * k, 'right');
        const pts: [number, number][] = [[sx - dir * 1.5 * k, py - 1]];
        for (let i = 0; i <= 7; i++) pts.push([sx + dir * w * between(0.6, 1.2, r), py + (i / 7) * (S + 1)]);
        pts.push([sx - dir * 1.5 * k, py + S + 1]);
        fillShape(c, pts, css(shade(face, dir > 0 ? -0.55 : -0.25)));
        for (let i = 0; i < 9; i++) stone(c, sx + dir * w * between(0.1, 0.85, r), py + ((i + r()) / 9) * S, between(5, 10, r) * k, between(5, 9, r) * k, shade(rocky ? face : mix(face, 0x86806f, r() * 0.6), (dir > 0 ? -0.3 : 0) + (r() - 0.5) * 0.16), r, false);
        rim(sx, py, sx, py + S);
      };
      if (west >= 1) side(px, 1, west);
      if (east >= 1) side(px + S, -1, east);
      if (north >= 1) {
        // Seen from the front: the face itself, on the top of the lower tile.
        const deep = (15 + 8 * Math.min(2, north)) * k;
        shadowBand(c, px, py + deep * 0.8, S, 16 * k, 'down');
        const low = Array.from({ length: 8 }, (_, i) => [px + (i / 7) * S, py + deep * between(0.84, 1.12, r)] as [number, number]);
        const g = c.createLinearGradient(0, py, 0, py + deep);
        g.addColorStop(0, css(shade(face, 0.12)));
        g.addColorStop(1, css(shade(face, -0.5)));
        fillShape(c, [[px - 0.5, py], [px + S + 0.5, py], ...low.slice().reverse()], g);
        if (rocky) {
          for (let i = 0; i < 6; i++) {
            const cx = px + ((i + r()) / 6) * S;
            const w = between(3.5, 7, r) * k;
            fillShape(c, [[cx - w, py + deep * between(0.7, 1, r)], [cx - w * 0.7, py + 1 * k], [cx + w * 0.4, py + 1 * k], [cx + w * 0.8, py + deep * between(0.6, 0.95, r)]], css(shade(face, between(-0.25, 0.2, r)), 0.85));
            line(c, cx + w * 0.6, py + 2 * k, cx + w * 0.8, py + deep * 0.85, css(shade(face, -0.6), 0.6), 1.1 * k);
          }
        } else {
          for (let i = 0; i < 3; i++) curve(c, px, py + deep * (0.3 + i * 0.22), px + S, py + deep * (0.3 + i * 0.22) + between(-2, 2, r) * k, between(-3, 3, r) * k, css(shade(face, i % 2 ? 0.14 : -0.35), 0.45), 1.5 * k);
          for (let i = 0; i < 4; i++) stone(c, px + r() * S, py + deep * between(0.35, 0.9, r), between(5, 9, r) * k, between(4, 7, r) * k, 0x86806f, r, false);
        }
        // What grows, or lies, over the edge.
        if (look === 'peaks') {
          const lip = Array.from({ length: 9 }, (_, i) => [px + (i / 8) * S, py + between(1, 7, r) * k] as [number, number]);
          fillShape(c, [[px, py - 3 * k], [px + S, py - 3 * k], ...lip.reverse()], css(0xf2f7fb), false);
        } else if (look !== 'mountains') for (let i = 0; i < 16; i++) {
          const gx = px + ((i + r()) / 16) * S;
          curve(c, gx, py - 2 * k, gx + between(-2, 2, r) * k, py + between(3, 8, r) * k, between(-2, 2, r) * k, css(shade(0x6f8a40, between(-0.3, 0.25, r))), 1.5 * k);
        }
        rim(px, py, px + S, py);
      }
      if (south >= 1) {
        // The far edge of high ground to the south: a bank falling away behind it.
        const g = c.createLinearGradient(0, py + S - 11 * k, 0, py + S);
        g.addColorStop(0, css(0x120f0a, 0));
        g.addColorStop(1, css(0x120f0a, 0.5));
        c.fillStyle = g;
        c.fillRect(px, py + S - 11 * k, S, 11 * k);
        for (let i = 0; i < 4; i++) stone(c, px + ((i + r()) / 4) * S, py + S - between(0, 3, r) * k, between(5, 11, r) * k, between(4, 7, r) * k, rocky ? face : 0x86806f, r);
        rim(px, py + S, px + S, py + S);
      }
    }
  }
}

/** A slope: worn steps up it, lighter toward the top, its open sides banked. */
function slope(c: Ctx, map: BattleMap, x: number, y: number, S: number, look: Look, r: Rand): void {
  const d = slopeUp(map, { x, y });
  if (!d) return;
  const k = S / 56;
  const px = x * S;
  const py = y * S;
  const [lo, hi] = [0x1b160e, look === 'peaks' ? 0xffffff : 0xf2e9c4];
  const g = d.x ? c.createLinearGradient(px + (d.x > 0 ? 0 : S), 0, px + (d.x > 0 ? S : 0), 0) : c.createLinearGradient(0, py + (d.y > 0 ? 0 : S), 0, py + (d.y > 0 ? S : 0));
  g.addColorStop(0, css(lo, 0.26));
  g.addColorStop(0.45, css(lo, 0.02));
  g.addColorStop(1, css(hi, 0.24));
  c.fillStyle = g;
  c.fillRect(px, py, S, S);
  // Bare earth worn into it by feet, in low steps that don't quite reach across.
  const earth = look === 'peaks' ? 0xb7c6d6 : look === 'mountains' ? 0x90867a : 0x9a8560;
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const along = d.x > 0 || d.y > 0 ? t : 1 - t;
    const off = between(0.36, 0.64, r);
    fillShape(c, roughRing(px + (d.x ? along : off) * S, py + (d.x ? off : along) * S, (d.x ? 7 : 17) * k, (d.x ? 15 : 6) * k, 0.35, r, 10), css(shade(earth, between(-0.12, 0.08, r)), 0.42), true);
  }
  // Flat stones set into it as steps.
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const along = d.x > 0 || d.y > 0 ? t : 1 - t;
    for (let j = 0; j < 3; j++) {
      const off = 0.27 + j * 0.23 + between(-0.05, 0.05, r);
      const a = along + between(-0.03, 0.03, r);
      stone(c, px + (d.x ? a : off) * S, py + (d.x ? off : a) * S, (d.x ? between(8, 11, r) : between(11, 15, r)) * k, (d.x ? between(11, 14, r) : between(6, 8, r)) * k, shade(look === 'peaks' ? 0xa9b4c0 : look === 'mountains' ? 0x8f8676 : 0x918b7c, between(-0.1, 0.06, r) + t * 0.08), r);
    }
  }
  for (const edge of [0.03, 0.97]) for (let i = 0; i < 4; i++) {
    const along = (i + r()) / 4;
    const e = edge + between(-0.03, 0.03, r);
    const [sx, sy] = d.x ? [px + along * S, py + e * S] : [px + e * S, py + along * S];
    stone(c, sx, sy, between(6, 11, r) * k, between(5, 8, r) * k, look === 'hills' || look === 'coast' ? 0x86806f : 0x7c7264, r);
  }
}

// ---- what grows ----------------------------------------------------------------------------------------------------

/** A tile of tall crops: rows of wheat, barley or maize, the same over a whole field. */
function crops(c: Ctx, field: Point, x: number, y: number, S: number, seed: number, stand: (y: number, draw: () => void) => void): void {
  const k = S / 56;
  const { x: fx, y: fy } = field;
  const maize = tileRand(Math.floor(fx / 3) + seed, Math.floor(fy / 3), 88)() < 0.28;
  const base = maize ? 0x5d7a30 : noiseAt(fx * 13 + seed, fy * 13) > 0.5 ? 0xc79f45 : 0xb89a50;
  softSpot(c, (x + 0.5) * S, (y + 0.6) * S, S * 0.6, S * 0.5, 0x1a1408, 0.35);
  const rows = 5;
  for (let row = 0; row < rows; row++) {
    const by = (y + (row + 0.75) / rows) * S;
    const q = tileRand(x + seed, y * rows + row, 51);
    stand(by, () => {
      const n = maize ? 7 : 19;
      for (let i = 0; i < n; i++) {
        const sx = (x + (i + q()) / n) * S;
        const sway = (noiseAt(sx / S * 13, by / S * 13 + seed) - 0.5) * 11 * k;
        const h = (maize ? between(17, 23, q) : between(12, 17, q)) * k;
        const col = shade(base, between(-0.3, 0.2, q));
        curve(c, sx, by, sx + sway, by - h, sway * 0.25, css(shade(col, -0.22)), (maize ? 1.7 : 1) * k);
        if (maize) {
          for (const s of [-1, 1]) curve(c, sx + sway * 0.4, by - h * 0.45, sx + s * between(4, 7, q) * k, by - h * between(0.45, 0.8, q), s * 2.6 * k, css(shade(col, s < 0 ? 0.14 : -0.12)), 1.7 * k);
          if (q() < 0.6) ellipse(c, sx + sway * 0.7 + 1.4 * k, by - h * 0.68, 1.5 * k, 3.4 * k, css(0xdcb648), 0.25);
        } else ellipse(c, sx + sway, by - h, 1.25 * k, 3.3 * k, css(shade(col, between(0.05, 0.32, q))), sway * 0.03);
      }
    });
  }
}

/** A tile of undergrowth, as it grows in each landscape. */
function scrub(c: Ctx, map: BattleMap, st: Style, x: number, y: number, S: number, stand: (y: number, draw: () => void) => void, r: Rand): void {
  const k = S / 56;
  softSpot(c, (x + 0.52) * S, (y + 0.6) * S, S * 0.62, S * 0.52, 0x0a0f06, 0.42);
  const reeds = st.scrub === 'reeds' && (nearby(map, x, y, 'river') || nearby(map, x, y, 'water') || r() < 0.3);
  const kind = st.scrub === 'reeds' && !reeds ? 'bushes' : st.scrub;
  const n = kind === 'mushrooms' ? 5 : 7;
  for (let i = 0; i < n; i++) {
    // Clumps spread over the tile, further back first.
    const cx = (x + ((i * 0.618 + r() * 0.3) % 1) * 0.94 + 0.03) * S;
    const cy = (y + 0.2 + (i / n) * 0.78) * S;
    const q = tileRand(x * 13 + i, y * 7, 61);
    stand(cy, () => clump(c, kind, cx, cy, k, q));
  }
}

function clump(c: Ctx, kind: Style['scrub'], x: number, y: number, k: number, r: Rand): void {
  switch (kind) {
    case 'ferns': {
      const green = pick([0x3f6a2c, 0x4a7630, 0x365f2c, 0x5a7a34], r);
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + ((i - 3.5) / 3.5) * 1.35 + between(-0.12, 0.12, r);
        const len = between(9, 15, r) * k;
        const ex = x + Math.cos(a) * len;
        const ey = y + Math.sin(a) * len * 0.72;
        const col = shade(green, Math.cos(a) < 0 ? between(0, 0.22, r) : between(-0.28, 0, r));
        curve(c, x, y, ex, ey, Math.cos(a) * -3 * k, css(shade(col, -0.3)), 1.1 * k);
        for (let j = 2; j < 7; j++) {
          const t = j / 7;
          const fx = x + (ex - x) * t;
          const fy = y + (ey - y) * t - Math.sin(t * Math.PI) * 1.6 * k;
          const s = (1 - t) * 4.6 * k + 1 * k;
          line(c, fx, fy, fx - Math.sin(a) * s, fy + Math.cos(a) * s * 0.6 + 0.6 * k, css(col), 1.1 * k);
          line(c, fx, fy, fx + Math.sin(a) * s, fy - Math.cos(a) * s * 0.6 + 0.6 * k, css(col), 1.1 * k);
        }
      }
      break;
    }
    case 'heather': {
      const purple = pick([0x8a5a86, 0x7a4f78, 0x9a6a8e, 0x865c6a], r);
      for (let i = 0; i < 16; i++) {
        const dx = between(-9, 9, r) * k;
        const h = between(5, 11, r) * k;
        curve(c, x + dx * 0.5, y, x + dx, y - h, dx * 0.12, css(shade(0x4c4a30, between(-0.2, 0.2, r))), 1.1 * k);
        for (let j = 0; j < 3; j++) ellipse(c, x + dx * (0.8 + j * 0.1) + between(-1, 1, r) * k, y - h * (0.6 + j * 0.2), 1.35 * k, 1.1 * k, css(shade(purple, between(-0.2, 0.35, r))));
      }
      break;
    }
    case 'reeds': {
      for (let i = 0; i < 11; i++) {
        const dx = between(-9, 9, r) * k;
        const h = between(11, 21, r) * k;
        const col = shade(pick([0x6d8038, 0x7f8a42, 0x5c7034], r), between(-0.2, 0.2, r));
        curve(c, x + dx * 0.7, y, x + dx * 1.2, y - h, dx * 0.12, css(col), 1.35 * k);
        if (r() < 0.32) ellipse(c, x + dx * 1.2, y - h, 1.4 * k, 3.6 * k, css(0x5a3c22));
      }
      break;
    }
    case 'dunes': {
      for (let i = 0; i < 15; i++) {
        const dx = between(-10, 10, r) * k;
        const h = between(8, 15, r) * k;
        curve(c, x + dx * 0.4, y, x + dx * 1.25, y - h, dx * 0.3, css(shade(pick([0x9aa05c, 0xb0a867, 0x83904e], r), between(-0.2, 0.2, r))), 1.2 * k);
      }
      break;
    }
    case 'mushrooms': {
      const cap = pick([0x9a6f8c, 0x8a7a58, 0x6d86a0, 0xb08a5a], r);
      const s = between(6, 10.5, r) * k;
      const h = between(9, 17, r) * k;
      ellipse(c, x + 2 * k, y + 1 * k, s * 0.9, s * 0.35, css(0x060504, 0.4));
      fillShape(c, [[x - 2.2 * k, y + 1 * k], [x - 1.6 * k, y - h], [x + 1.6 * k, y - h], [x + 2.6 * k, y + 1 * k]], css(0xcabda0));
      line(c, x + 1.2 * k, y, x + 0.9 * k, y - h, css(0x8d8168), 1.3 * k);
      ellipse(c, x, y - h + 1.2 * k, s, s * 0.42, css(shade(cap, -0.5)));
      fillShape(c, [[x - s, y - h + 1 * k], [x - s * 0.8, y - h - s * 0.5], [x, y - h - s * 0.95], [x + s * 0.8, y - h - s * 0.5], [x + s, y - h + 1 * k], [x, y - h + 2.4 * k]], css(shade(cap, -0.06)), true);
      fillShape(c, [[x - s * 0.8, y - h - s * 0.1], [x - s * 0.6, y - h - s * 0.5], [x - s * 0.1, y - h - s * 0.75], [x - s * 0.2, y - h - s * 0.2]], css(shade(cap, 0.28), 0.8), true);
      for (let i = 0; i < 4; i++) ellipse(c, x + between(-0.6, 0.6, r) * s, y - h - s * between(0.1, 0.55, r), between(0.7, 1.5, r) * k, between(0.6, 1.1, r) * k, css(0xece2cc, 0.85));
      break;
    }
    default: {
      const green = kind === 'gorse' ? pick([0x46602c, 0x3d5628], r) : kind === 'brambles' ? pick([0x3c5230, 0x485c34, 0x56603a], r) : pick([0x3f6a2e, 0x4b7734, 0x376029], r);
      const w = between(9, 13, r) * k;
      ellipse(c, x + 2 * k, y + 1 * k, w * 0.95, w * 0.4, css(0x060a04, 0.4));
      for (const [m, spread, size, up, t] of [[6, 0.7, 0.48, 0.35, -0.34], [6, 0.55, 0.4, 0.55, -0.06], [4, 0.36, 0.28, 0.78, 0.16]] as const) {
        for (let i = 0; i < m; i++) fillShape(c, roughRing(x + between(-1, 1, r) * w * spread, y - w * up + between(-2, 2, r) * k, w * size, w * size * 0.8, 0.34, r, 8), css(shade(green, t + (r() - 0.5) * 0.14)), true);
      }
      for (let i = 0; i < 12; i++) ellipse(c, x + between(-0.95, 0.95, r) * w, y - w * between(0.1, 1.05, r), 1.4 * k, 0.85 * k, css(shade(green, between(0.08, 0.42, r)), 0.85), r() * 3);
      if (kind === 'gorse') for (let i = 0; i < 12; i++) ellipse(c, x + between(-0.9, 0.7, r) * w, y - w * between(0.3, 1.1, r), 1.25 * k, 1.1 * k, css(shade(0xf0c83a, between(-0.1, 0.25, r))));
      else if (kind === 'brambles') {
        for (let i = 0; i < 3; i++) curve(c, x + between(-1, 1, r) * w, y, x + between(-1.2, 1.2, r) * w, y - w * between(0.3, 0.9, r), between(-7, 7, r) * k, css(0x5a4034, 0.85), 1.1 * k);
        for (let i = 0; i < 5; i++) if (r() < 0.6) ellipse(c, x + between(-0.8, 0.8, r) * w, y - w * between(0.2, 0.9, r), 1.2 * k, 1.2 * k, css(pick([0x4a1f3a, 0x7a2434], r)));
      } else if (r() < 0.4) for (let i = 0; i < 6; i++) ellipse(c, x + between(-0.8, 0.8, r) * w, y - w * between(0.3, 1, r), 1.2 * k, 1.1 * k, css(pick([0xc23b34, 0xf0e8e0], r)));
    }
  }
}

/** Snow blown into a deep drift: low ridges, one behind another, all leaning the way the wind blows. */
function drift(c: Ctx, px: number, py: number, S: number, r: Rand): void {
  const k = S / 56;
  softSpot(c, px + S * 0.54, py + S * 0.58, S * 0.66, S * 0.56, 0x6f8cab, 0.42);
  softSpot(c, px + S * 0.48, py + S * 0.46, S * 0.6, S * 0.46, 0xffffff, 0.9);
  for (let i = 0; i < 3; i++) {
    const y = py + (0.26 + i * 0.27 + between(-0.05, 0.05, r)) * S;
    const x = px + between(0.4, 0.6, r) * S;
    const w = between(24, 33, r) * k;
    const h = between(7, 10, r) * k;
    const ridge: [number, number][] = [[x - w, y + h * 0.35], [x - w * 0.45, y - h * 0.55], [x + w * 0.1, y - h], [x + w * 0.55, y - h * 0.45], [x + w, y + h * 0.3]];
    const g = c.createLinearGradient(0, y - h, 0, y + h * 0.9);
    g.addColorStop(0, css(0xffffff));
    g.addColorStop(0.4, css(0xeaf1f8, 0.95));
    g.addColorStop(1, css(0xb9cbdd, 0));
    c.beginPath();
    c.moveTo(...ridge[0]);
    c.bezierCurveTo(...ridge[1], ...ridge[2], ridge[2][0] + w * 0.12, ridge[2][1] + h * 0.1);
    c.bezierCurveTo(...ridge[3], x + w * 0.8, y, ...ridge[4]);
    c.lineTo(x + w * 0.7, y + h);
    c.lineTo(x - w * 0.7, y + h);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // The lee side, in blue shade just past the crest.
    curve(c, x + w * 0.14, y - h * 0.72, x + w * 0.92, y + h * 0.22, -3 * k, css(0x86a2bf, 0.55), 2.2 * k);
  }
}
