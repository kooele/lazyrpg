// What a battle can do to the ground: what breaks, what burns and what freezes, and what's left of it. Pure functions
// on a map (no Phaser, no units): Battle decides when they happen (see "the ground" there). What each thing is made of
// is in data/lands.ts, how long fire and ice last in stats.json (burning, freezing).
import { hasTag } from '../data/content';
import { COVERS, PROPS, type Look, type Toughness } from '../data/lands';
import { STAT_CONFIG, type StatConfig } from '../data/stats';
import type { SkillDef } from '../data/types';
import { DIRS, TERRAIN, coverBetween, inBounds, key, setCover, terrainName, type BattleMap, type Point, type Terrain } from './grid';
import { plainGround } from './maps';

/** Something on the map: what's on a tile, or the cover on the line between it and the tile `to` beside it. */
export interface Spot { at: Point; to?: Point }

/** A spot by name: the same line from either side. */
export function spotKey({ at, to }: Spot): string {
  if (!to) return key(at.x, at.y);
  const [a, b] = at.x < to.x || at.y < to.y ? [at, to] : [to, at];
  return `${key(a.x, a.y)}|${key(b.x, b.y)}`;
}

/** What a thrown body, or any charge, can break. */
export const BODY_FORCE: Toughness = 1;

/** The toughest thing a skill breaks (0: nothing). */
export const forceOf = (s: SkillDef): 0 | Toughness => (hasTag(s, 'shattering') ? 3 : hasTag(s, 'smashing') ? 2 : 0);

const tileAt = (map: BattleMap, p: Point): Terrain | undefined => map.tiles[p.y]?.[p.x];
const propAt = (map: BattleMap, p: Point) => (tileAt(map, p) === 'prop' ? PROPS[map.props?.[key(p.x, p.y)] ?? 'boulder'] : undefined);
const lineAt = (map: BattleMap, s: Spot) => {
  const kind = s.to && inBounds(map, s.at.x, s.at.y) && inBounds(map, s.to.x, s.to.y) ? coverBetween(map, s.at, s.to) : undefined;
  return kind && COVERS[kind];
};

/** Walls that can come down: what still stands of a ruin, and a camp's palisade. */
const LOOSE_WALLS: ReadonlySet<Look | undefined> = new Set<Look | undefined>(['ruins', 'camp']);

/** How hard what's at `s` is to break (undefined: there's nothing, or it can't be). */
export function toughness(map: BattleMap, s: Spot): Toughness | undefined {
  if (s.to) return lineAt(map, s)?.tough;
  switch (tileAt(map, s.at)) {
    case 'prop': return propAt(map, s.at)!.tough;
    case 'ice': return 2;
    case 'tree': case 'bridge': return 3;
    case 'wall': return LOOSE_WALLS.has(map.look) ? 3 : undefined;
    default: return undefined;
  }
}

/** Too damp to burn: the mushrooms of a cave, and trees under snow. */
const DAMP: Partial<Record<Terrain, ReadonlySet<Look | undefined>>> = {
  undergrowth: new Set<Look | undefined>(['cave', 'sewers', 'crypt']), tree: new Set<Look | undefined>(['peaks']),
};

/** The rounds what's at `s` burns for once it's on fire (undefined: it doesn't burn). */
export function burnsFor(map: BattleMap, s: Spot, rules: Pick<StatConfig, 'burning'> = STAT_CONFIG): number | undefined {
  const { burning } = rules;
  if (s.to) return lineAt(map, s)?.burns ? burning.wood : undefined;
  const t = tileAt(map, s.at);
  if (!t || DAMP[t]?.has(map.look)) return undefined;
  switch (t) {
    case 'undergrowth': return burning.undergrowth;
    case 'crops': return burning.crops;
    case 'tree': return burning.tree;
    case 'bridge': return burning.bridge;
    case 'prop': return propAt(map, s.at)!.burns ? burning.wood : undefined;
    default: return undefined;
  }
}

/** What's at `s` by its name on this map: "Fence", "Haystack", "Undergrowth". */
export const spotName = (map: BattleMap, s: Spot): string => (s.to ? lineAt(map, s)?.name ?? '' : terrainName(map, s.at));

/** Can fire cross from a tile to the one beside it? Stone between them stops it. */
export function firePasses(map: BattleMap, a: Point, b: Point): boolean {
  const kind = coverBetween(map, a, b);
  return !kind || !!COVERS[kind].burns;
}

/**
 * The cover something coming straight from `from` strikes over to get to `to`: on the side of its tile it comes in
 * over, or on both when it comes in exactly over the corner (as in coverAgainst).
 */
export function struckOver(map: BattleMap, from: Point, to: Point): Spot[] {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (!dx && !dy) return [];
  const sides = [
    ...(Math.abs(dx) >= Math.abs(dy) ? [{ x: to.x + Math.sign(dx), y: to.y }] : []),
    ...(Math.abs(dy) >= Math.abs(dx) ? [{ x: to.x, y: to.y + Math.sign(dy) }] : []),
  ];
  return sides.flatMap((n): Spot[] => (!inBounds(map, n.x, n.y) ? [] : coverBetween(map, to, n) ? [{ at: to, to: n }] : tileAt(map, n) === 'prop' ? [{ at: n }] : []));
}

/** Everything in an area: what's on its tiles, and the cover on the lines between them. */
export function spotsIn(map: BattleMap, area: readonly Point[]): Spot[] {
  const inside = new Set(area.map((p) => key(p.x, p.y)));
  const out: Spot[] = [];
  for (const p of area) {
    if (!inBounds(map, p.x, p.y)) continue;
    out.push({ at: p });
    for (const n of [{ x: p.x + 1, y: p.y }, { x: p.x, y: p.y + 1 }]) if (inside.has(key(n.x, n.y)) && coverBetween(map, p, n)) out.push({ at: p, to: n });
  }
  return out;
}

// ---- what's left --------------------------------------------------------------------------------

function put(map: BattleMap, p: Point, t: Terrain, prop?: 'stump' | 'charredTrunk'): void {
  map.tiles[p.y][p.x] = t;
  if (map.props) delete map.props[key(p.x, p.y)];
  if (prop) (map.props ??= {})[key(p.x, p.y)] = prop;
}

/** The open ground around a tile: what's under something that stood on it. */
function underneath(map: BattleMap, p: Point): Terrain {
  const count = new Map<Terrain, number>();
  for (const d of DIRS) {
    const t = tileAt(map, { x: p.x + d.x, y: p.y + d.y });
    if (t && TERRAIN[t].moveCost === TERRAIN.grass.moveCost && t !== 'ice' && t !== 'ash' && t !== 'frozenMud') count.set(t, (count.get(t) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? plainGround(map.look);
}

type Scar = 'wood' | 'stone' | 'ash';
function scar(map: BattleMap, s: Spot, kind: Scar): void {
  const to = s.to;
  const spot = !to ? { ...s.at, on: 'tile' as const } : { x: Math.max(s.at.x, to.x), y: Math.max(s.at.y, to.y), on: s.at.x === to.x ? 'north' as const : 'west' as const };
  (map.scars ??= []).push({ ...spot, kind });
}

/** A bridge is gone: what's left of it lies in shallow water, and its railings went with it. */
function dropBridge(map: BattleMap, p: Point): void {
  put(map, p, 'river');
  for (const d of DIRS) {
    const n = { x: p.x + d.x, y: p.y + d.y };
    if (inBounds(map, n.x, n.y) && coverBetween(map, p, n) === 'railing') setCover(map, p, n, undefined);
  }
}

/** Break what's at `s` (see toughness; ice is Battle's: it knows what's under it). */
export function breakSpot(map: BattleMap, s: Spot): void {
  if (s.to) {
    const kind = coverBetween(map, s.at, s.to);
    if (!kind) return;
    setCover(map, s.at, s.to, undefined);
    scar(map, s, COVERS[kind].burns ? 'wood' : 'stone');
    return;
  }
  switch (tileAt(map, s.at)) {
    case 'tree':
      put(map, s.at, 'prop', 'stump');
      scar(map, s, 'wood');
      break;
    case 'bridge':
      dropBridge(map, s.at);
      scar(map, s, 'wood');
      break;
    case 'wall':
      put(map, s.at, 'rubble');
      if (map.look === 'camp') scar(map, s, 'wood');
      break;
    case 'prop': {
      const kind = map.props?.[key(s.at.x, s.at.y)];
      const wood = propAt(map, s.at)!.burns;
      if (kind === 'charredTrunk') put(map, s.at, 'ash');
      else put(map, s.at, wood ? underneath(map, s.at) : 'rubble');
      if (wood) scar(map, s, 'wood');
      break;
    }
    default:
      break;
  }
}

/** What's at `s` has burnt: ash, a charred trunk, the wreck of a bridge. */
export function burnDown(map: BattleMap, s: Spot): void {
  if (s.to) {
    setCover(map, s.at, s.to, undefined);
    scar(map, s, 'ash');
    return;
  }
  const t = tileAt(map, s.at);
  if (t === 'tree') put(map, s.at, 'prop', 'charredTrunk');
  else if (t === 'bridge') dropBridge(map, s.at);
  else put(map, s.at, 'ash');
  scar(map, s, 'ash');
}

/** What freezes over, and into what. */
export const FREEZES: Partial<Record<Terrain, Terrain>> = { river: 'ice', mud: 'frozenMud' };

/** Set a tile's ground: freezing, thawing, melting. */
export const setGround = (map: BattleMap, p: Point, t: Terrain): void => put(map, p, t);
