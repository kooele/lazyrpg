// The landscapes battles are fought in: what each is called, and what its ground and obstacles are called there. How
// each is laid out is in src/game/maps.ts, how it's painted in src/art/terrainArt.ts, and which quest site has which in
// region.ts (landsOf). Pure data (no Phaser).
import type { CoverKind, PropKind, Terrain } from '../game/grid';

/** The landscapes of open maps. */
export type LandId =
  | 'meadow' | 'farmland' | 'forest' | 'river' | 'moor' | 'hills' | 'mountains' | 'peaks' | 'valley' | 'cave' | 'sewers' | 'slums' | 'ruins'
  | 'graveyard' | 'coast';

/** What a map looks like: a landscape, or a built place of its own (an Assault's hideout, a showmatch's ground). */
export type Look = LandId | 'crypt' | 'keep' | 'camp' | 'arena';

export interface Land {
  name: string;
  /** What to expect there, in a line (the Guide). */
  about: string;
  /** What its ground is called where that isn't the terrain's usual name ("Forest Floor" for grass). */
  ground?: Partial<Record<Terrain, string>>;
}

export const LANDS: Record<Look, Land> = {
  meadow: { name: 'Open Country', about: 'grass and scattered trees, often with a brook' },
  farmland: { name: 'Farmland', about: 'crops behind hedges, fences and walls, with gates', ground: { floor: 'Fallow Field' } },
  forest: { name: 'Forest', about: 'trees that block the view, undergrowth and fallen logs', ground: { grass: 'Forest Floor' } },
  river: { name: 'River Crossing', about: 'deep water with a bridge and shallow fords' },
  moor: { name: 'Moor', about: 'bogs, stone walls and standing stones', ground: { grass: 'Heath', undergrowth: 'Tall Heather', mud: 'Bog', rock: 'Standing Stone' } },
  hills: { name: 'Hills', about: 'knolls of high ground with slopes and steep sides', ground: { undergrowth: 'Gorse' } },
  mountains: { name: 'Mountains', about: 'rocky terraces, cliffs, scree and boulders', ground: { rubble: 'Scree', rock: 'Cliff' } },
  peaks: { name: 'Snowy Peaks', about: 'terraces and cliffs under snow, with deep drifts', ground: { rubble: 'Scree', rock: 'Cliff' } },
  valley: { name: 'Valley', about: 'a stream between high ground and cliffs', ground: { rock: 'Cliff' } },
  cave: { name: 'Cave', about: 'caverns with stalagmites, rubble and dark pools', ground: { floor: 'Cave Floor', wall: 'Cave Wall', undergrowth: 'Giant Mushrooms', water: 'Deep Pool' } },
  sewers: { name: 'Sewers', about: 'brick tunnels along channels of foul water', ground: { floor: 'Walkway', river: 'Sewage', bridge: 'Planks' } },
  slums: { name: 'Slums', about: 'muddy alleys between shanties, with crates and fences', ground: { floor: 'Alley', building: 'Shanty' } },
  ruins: { name: 'Ruins', about: 'broken walls, rubble and what still stands of old rooms', ground: { floor: 'Flagstones', wall: 'Ruined Wall' } },
  graveyard: { name: 'Graveyard', about: 'rows of gravestones, tombs and a mausoleum', ground: { road: 'Gravel Path', building: 'Mausoleum' } },
  coast: { name: 'Coast', about: 'a beach by the sea, with rocks, pools and driftwood', ground: { undergrowth: 'Beach Grass', river: 'Surf', water: 'Deep Sea' } },
  crypt: { name: 'Crypt', about: 'stone halls with tombs and pillars', ground: { floor: 'Flagstones' } },
  keep: { name: 'Old Keep', about: 'the halls of an old building, with crates and barricades', ground: { floor: 'Flagstones' } },
  camp: { name: 'Fortified Camp', about: 'yards behind palisades, with crates and barricades', ground: { floor: 'Trampled Ground', wall: 'Palisade' } },
  arena: { name: 'Tournament Ground', about: 'sand inside the stands, the same cover on both halves', ground: { wall: 'Stands', rock: 'Stone Pillar' } },
};

/**
 * How hard a thing is to break (see src/game/ground.ts): 1 frail (a unit thrown or charging into it is enough), 2 sturdy
 * (a Smashing skill), 3 stone and standing timber (a Shattering one). Things without a toughness don't break.
 */
export type Toughness = 1 | 2 | 3;

interface Made {
  name: string;
  tough?: Toughness;
  /** It burns (how long: burning.wood in stats.json). */
  burns?: boolean;
}

/** Cover between two tiles, by kind: its name, how much shelter it gives (cover in stats.json) and what it's made of. */
export const COVERS: Record<CoverKind, Made & { grade: 'light' | 'heavy' }> = {
  fence: { name: 'Fence', grade: 'light', tough: 1, burns: true },
  hedge: { name: 'Hedge', grade: 'light', tough: 1, burns: true },
  log: { name: 'Fallen Log', grade: 'light', tough: 2, burns: true },
  driftwood: { name: 'Driftwood', grade: 'light', tough: 2, burns: true },
  graves: { name: 'Gravestones', grade: 'light', tough: 2 },
  railing: { name: 'Railing', grade: 'light', tough: 1, burns: true },
  stoneWall: { name: 'Stone Wall', grade: 'heavy', tough: 3 },
  boulders: { name: 'Boulders', grade: 'heavy' },
  barricade: { name: 'Barricade', grade: 'heavy', tough: 2, burns: true },
};

/** Low obstacles that take up a tile: nobody can stand there, but it can be seen and shot over, and leaned on. */
export const PROPS: Record<PropKind, Made> = {
  haystack: { name: 'Haystack', tough: 1, burns: true },
  cart: { name: 'Cart', tough: 2, burns: true },
  well: { name: 'Well' },
  crates: { name: 'Crates', tough: 1, burns: true },
  stump: { name: 'Tree Stump' },
  charredTrunk: { name: 'Charred Trunk', tough: 2 },
  boulder: { name: 'Low Boulder' },
  stalagmites: { name: 'Stalagmites', tough: 2 },
  tomb: { name: 'Tomb', tough: 3 },
  column: { name: 'Broken Column', tough: 3 },
  boat: { name: 'Fishing Boat', tough: 2, burns: true },
};
