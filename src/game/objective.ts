// What a quest asks of the party: how its battle is set up and how the result is scored. One Objective per quest
// type, so the battle, the scene and resolveQuest ask it instead of branching on the type everywhere.
// The plan for the other types: docs/plans/v0.3-quest-types.md.
import { GUILD, type ResourceDef, type ResourceLook } from '../data/guild';
import { SKILLS, hasTag } from '../data/content';
import { lairOf } from '../data/enemies';
import { LANDS, type LandId, type Look } from '../data/lands';
import { isRegionNode, landsAround, regionNode } from '../data/region';
import type { Character, Item, Quest, QuestType } from '../data/types';
import { bundleTiles, deploymentTiles, groupTiles, wanderTiles, type Battle, type BattleOptions, type Unit } from './battle';
import { allSkills, type Rng } from './character';
import { makeLoot } from './inventory';
import { OPPOSITE, SIDES, depthFrom, depthOf, dist, fromSide, key, passable, type BattleMap, type Point, type Side } from './grid';
import { generateHideoutMap, generateMap, generateVillageMap, type HideoutLook } from './maps';
import { wantsToFlee } from './ai';
import { questSkulls } from './power';

/** What an enemy starts with besides its posture: a wandering group, a post to defend, the wave of a raid it comes in, being a Bounty Hunt's target. */
export type FoeTraits = Partial<Pick<Unit, 'group' | 'post' | 'fallbackPosts' | 'wave'>> & {
  /** A Bounty Hunt's ringleader: it goes by the name on the quest. */
  ringleader?: boolean;
};

/** Where everyone starts, and the battle's rules. */
export interface QuestSetup {
  party: Point[];
  foes: Point[];
  /** How the enemies start: idle (a camp) or wandering, waking when they're alerted (Battle.wakeEnemies). */
  posture: NonNullable<Unit['posture']>;
  /** What each enemy starts with besides its posture (in the order of `foes`): a wandering group, a post to defend. */
  traits?: FoeTraits[];
  options: BattleOptions;
}

export interface Objective {
  type: QuestType;
  /** Its name on quest cards and the report ("Subjugation"). */
  name: string;
  /** What it asks, for the quest card's tooltip and the Guide (without a quest: in general). */
  goal(q?: Quest): string;
  /** Completion (0-1) that pays the whole reward (questTypes.fullAt in guild.json). */
  fullAt: number;
  /** A square map of this many tiles a side instead of the usual size (stats.json map). */
  mapSize?: number;
  /** Its own kind of map instead of an open one (Assault: a hideout), at one of the quest's `looks`, with the party coming in from `entry`. */
  makeMap?(rng: Rng, entry: Side, look?: Look): BattleMap;
  /** Where everyone starts. `foes` (the enemies, as many as foeCount) lets it place them by what they are. */
  setup(map: BattleMap, partyCount: number, foeCount: number, rng: Rng, foes?: Character[]): QuestSetup;
  /** 0-1: how much of the quest is done now (scored this way when the battle ends, unless finalCompletion says else). */
  completion(b: Battle): number;
  /** How the quest is scored when the battle ends this way, if not by completion (Defense: a lost village). */
  finalCompletion?(b: Battle, outcome: 'victory' | 'left' | 'defeat'): number;
  /**
   * Is there nothing left to do on the map? With no enemy left the battle is won, but it only ends once this holds
   * (until then the party keeps going with no enemy turns, or leaves now).
   */
  done(b: Battle): boolean;
  /** Has the party done enough for the full reward (completion reached fullAt)? Defense: never (it has no goal to reach). */
  met?(b: Battle): boolean;
  /** The battle's objective tracker, e.g. "Defeated 6/10 · 80% needed". */
  status(b: Battle, q?: Quest): string;
  /** What's coming, for beside the round number ("Next Wave in 5": rounds), if anything is (Defense). */
  coming?(b: Battle): string | null;
  /**
   * What the party brings home besides the reward (Collect Resources: the items past what the job needs; Treasure Hunt:
   * what the chests held).
   */
  haul?(q: Quest, completion: number, outcome: 'victory' | 'left' | 'defeat', rng?: Rng): Item[];
  /** Items to pick up on the map (Collect Resources' bundles, Treasure Hunt's chests): how they look and are named. */
  pickups?(q?: Quest): Pickups;
}

/** A quest's items to pick up on the map, as the battle shows them. */
export interface Pickups {
  look: ResourceLook;
  /** One of them ("Herb Bundle", "Treasure Chest"), and several ("Herb Bundles"). */
  item: string;
  items: string;
  /** The verb for picking one up: "picks up", "opens". */
  verb: string;
  /** How many of `onMap` pay the full reward. */
  needed(onMap: number): number;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Enemies killed or captured (not escaped), out of all of them. Enemies still on the map count as not defeated. */
export function enemyTally(b: Battle): { defeated: number; escaped: number; total: number } {
  const enemies = b.units.filter((u) => u.team === 'enemy');
  return {
    defeated: enemies.filter((u) => !u.alive && !u.escaped).length,
    escaped: enemies.filter((u) => u.escaped).length,
    total: enemies.length,
  };
}

/** The tracker's line for quests that count enemies: "Defeated 3/9, 1 Escaped · 80% needed". */
function tallyText(b: Battle, fullAt: number): string {
  const t = enemyTally(b);
  return `Defeated ${t.defeated}/${t.total}${t.escaped ? `, ${t.escaped} Escaped` : ''} · ${pct(fullAt)} needed`;
}

const SUBJUGATION: Objective = {
  type: 'subjugation',
  name: 'Subjugation',
  get fullAt() {
    return GUILD.questTypes.fullAt.subjugation;
  },
  get mapSize() {
    return GUILD.questTypes.subjugation.mapSize;
  },
  goal() {
    const half = GUILD.questTypes.subjugation.escapedShare;
    return `Kill or capture them: ${pct(this.fullAt)} of them earns the full reward, and one that escapes counts as ${half === 0.5 ? 'half' : pct(half)}. They patrol the area in groups.`;
  },
  // The party comes in from its side of the map; the enemies patrol the far two-thirds of it in a few loose groups,
  // unaware of the party until alerted. The party can leave by any edge (Exit), as the enemy can flee by one.
  setup(map, partyCount, foeCount, rng) {
    const { min, max } = GUILD.questTypes.subjugation.groups;
    const placed = groupTiles(map, foeCount, min + Math.floor(rng() * (max - min + 1)), rng);
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: placed.map((p) => p.at),
      traits: placed.map((p) => ({ group: p.group })),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false },
    };
  },
  completion(b) {
    // Driving one off is worth something; one still on the map when the party leaves or falls isn't.
    const t = enemyTally(b);
    return t.total > 0 ? (t.defeated + t.escaped * GUILD.questTypes.subjugation.escapedShare) / t.total : 1;
  },
  // Once no enemy is left, there's nothing more to do.
  done: () => true,
  status(b) {
    return tallyText(b, this.fullAt);
  },
};

const COLLECT: Objective = {
  type: 'collect',
  name: 'Collect Resources',
  get fullAt() {
    return GUILD.questTypes.fullAt.collect;
  },
  get mapSize() {
    return GUILD.questTypes.collect.mapSize;
  },
  goal(q) {
    const C = GUILD.questTypes.collect;
    const what = q ? itemsName(resourceOf(q), 2).toLowerCase() : 'items of the resource it asks for';
    return `${C.onMap} ${what} lie around the map: pick them up by walking over them, then leave by any edge. ${collectNeeded()} of them earn the full reward, and any more come home as materials to sell. Enemies roam the area; kills add nothing, but their loot comes home if you drive them all off.`;
  },
  // The party comes in from its side; the bundles lie all over the map, away from the party; the enemies roam the far
  // two-thirds of it, unaware of the party.
  setup(map, partyCount, foeCount, rng) {
    const party = deploymentTiles(map, 'player', partyCount);
    const bundles = bundleTiles(map, GUILD.questTypes.collect.onMap, deploymentTiles(map, 'player', 12), rng);
    return {
      party,
      foes: wanderTiles(map, foeCount, rng, bundles),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false, bundles },
    };
  },
  completion: (b) => (b.bundleCount ? b.collected / b.bundleCount : 1),
  done: (b) => b.bundles.size === 0,
  status(b, q) {
    const need = collectNeeded(b.bundleCount);
    const extra = Math.max(0, b.collected - need);
    return `${itemsName(resourceOf(q), 2)} ${b.collected - extra}/${need}${extra ? ` +${extra}` : ''}`;
  },
  pickups(q) {
    const r = resourceOf(q);
    return { look: r.look, item: r.item, items: itemsName(r, 2), verb: 'picks up', needed: collectNeeded };
  },
  haul(q, completion, outcome) {
    if (outcome === 'defeat') return [];
    const C = GUILD.questTypes.collect;
    const extra = Math.round(completion * C.onMap) - collectNeeded();
    if (extra <= 0) return [];
    const r = resourceOf(q);
    return Array.from({ length: extra }, () => makeLoot('material', r.item, r.value, `resource:${r.id}`));
  },
};

/** The resource a Collect Resources quest asks for (the first one listed for a quest that has none). */
export function resourceOf(q?: Pick<Quest, 'resource'>): ResourceDef {
  const all = GUILD.questTypes.collect.resources;
  return (q?.resource && all[q.resource]) || Object.values(all)[0];
}

/** Items that pay a Collect Resources quest in full: fullAt.collect of those on the map (8 of 10). */
export const collectNeeded = (onMap = GUILD.questTypes.collect.onMap) =>
  Math.max(1, Math.min(onMap, Math.round(onMap * GUILD.questTypes.fullAt.collect - 1e-9)));

/** "Herb Bundle", or "Herb Bundles" / "Sacks of Salt" for more than one. */
export function itemsName(r: ResourceDef, n: number): string {
  if (n === 1) return r.item;
  const words = r.item.split(' ');
  const i = words.indexOf('of') > 0 ? words.indexOf('of') - 1 : words.length - 1;
  words[i] = /(s|x|ch|sh)$/.test(words[i]) ? `${words[i]}es` : `${words[i]}s`;
  return words.join(' ');
}

const EXPLORE: Objective = {
  type: 'explore',
  name: 'Explore',
  get fullAt() {
    return GUILD.questTypes.fullAt.explore;
  },
  get mapSize() {
    return GUILD.questTypes.explore.mapSize;
  },
  goal() {
    const n = GUILD.questTypes.explore.mapSize;
    return `Map the area (${n}×${n} tiles): Map Area (${SKILLS.map_area.ap} AP) puts every tile a member can see on the map. Mapping ${pct(this.fullAt)} of it earns the full reward; then leave by any edge. Enemies roam in groups; kills add nothing, but their loot comes home if you drive them all off.`;
  },
  // The party comes in from its side; the enemies roam the far two-thirds of the map in a few loose groups, unaware
  // of the party.
  setup(map, partyCount, foeCount, rng) {
    const { min, max } = GUILD.questTypes.explore.groups;
    const placed = groupTiles(map, foeCount, min + Math.floor(rng() * (max - min + 1)), rng);
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: placed.map((p) => p.at),
      traits: placed.map((p) => ({ group: p.group })),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false, explore: true },
    };
  },
  completion: (b) => (b.mappable.size ? b.mapped.size / b.mappable.size : 1),
  done: (b) => b.mapped.size >= b.mappable.size,
  status(b) {
    return `Mapped ${Math.floor(this.completion(b) * 100)}% · ${pct(this.fullAt)} needed`;
  },
};

/** Fights at range (a bow's modes, or a basic attack that isn't melee): such enemies hold the back of a hideout. */
export function fightsAtRange(c: Character): boolean {
  const basic = SKILLS[allSkills(c)[0] ?? 'basic_attack'];
  return !!basic && (!!basic.modes?.some((m) => SKILLS[m] && !hasTag(SKILLS[m], 'melee')) || !hasTag(basic, 'melee'));
}

/** Shares of a hideout's enemies at its first post (sentries) and its last (the back); the main group gets the rest. */
const SENTRY_SHARE = 0.25;
const BACK_SHARE = 0.3;
/** How deep into the hideout (as a share of its length) each post is: sentries, the main group, the back. */
const POST_DEPTHS = [0.42, 0.66, 0.9];

/**
 * A hideout's posts and who holds them: the archers (and other ranged fighters), then the highest levels, at the
 * back; the lowest levels as sentries; the rest in the middle. Each enemy stands on a free floor tile near its post,
 * a little apart from the others while there's room. Returns each enemy's tile, post and the posts behind it, in
 * the order of `foes`.
 */
export function hideoutPosts(map: BattleMap, foes: Pick<Character, 'level'>[], ranged: boolean[]): { at: Point; post: Point; fallbackPosts: Point[] }[] {
  const side = map.entry ?? 'W';
  const length = depthFrom(map, side);
  const across = side === 'W' || side === 'E' ? map.height : map.width;
  const floor: Point[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (passable(map, x, y)) floor.push({ x, y });
  const posts = POST_DEPTHS.map((f) => {
    const want = fromSide(map, side, Math.round(f * (length - 1)), Math.floor(across / 2));
    return floor.reduce((a, b) => (dist(b, want) < dist(a, want) ? b : a));
  });
  const n = foes.length;
  const order = foes.map((_, i) => i);
  // Who goes to the back first: ranged fighters, then the highest levels.
  const backFirst = [...order].sort((a, b) => Number(ranged[b]) - Number(ranged[a]) || foes[b].level - foes[a].level || a - b);
  const backCount = n >= 3 ? Math.max(1, Math.round(n * BACK_SHARE)) : n === 2 ? 1 : 0;
  const back = new Set(backFirst.slice(0, backCount));
  const rest = order.filter((i) => !back.has(i)).sort((a, b) => foes[a].level - foes[b].level || Number(ranged[a]) - Number(ranged[b]) || a - b);
  const sentries = new Set(rest.slice(0, n >= 3 ? Math.max(1, Math.round(n * SENTRY_SHARE)) : 0));
  const postOf = (i: number) => (back.has(i) ? 2 : sentries.has(i) ? 0 : 1);
  const taken = new Set<string>();
  const out: { at: Point; post: Point; fallbackPosts: Point[] }[] = [];
  for (let i = 0; i < n; i++) {
    const p = postOf(i);
    const post = posts[p];
    const free = floor.filter((t) => !taken.has(key(t.x, t.y)) && depthOf(map, side, t) >= 3);
    free.sort((a, b) => dist(a, post) - dist(b, post) || a.y - b.y || a.x - b.x);
    const at = free.find((t) => out.every((o) => dist(o.at, t) > 1.5)) ?? free[0] ?? post;
    taken.add(key(at.x, at.y));
    out.push({ at, post, fallbackPosts: posts.slice(p + 1) });
  }
  return out;
}

const ASSAULT: Objective = {
  type: 'assault',
  name: 'Assault',
  get fullAt() {
    return GUILD.questTypes.fullAt.assault;
  },
  goal() {
    return `Clear out the hideout: kill or capture them all for the full reward (each one is its share of it). The entrance is the only way in or out, for you and for them. They hold their posts, sentries first and archers at the back, and fall back when hurt.`;
  },
  makeMap(rng, entry, look = 'cave') {
    const { length, width } = GUILD.questTypes.assault;
    return generateHideoutMap(rng, length, width, entry, look as HideoutLook).map;
  },
  // The party comes in at the entrance, the only exit; the enemies hold three posts deeper in. They don't know the
  // party is coming.
  setup(map, partyCount, foeCount, _rng, foes) {
    const side = map.entry ?? 'W';
    const exits = new Set<string>();
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      if (passable(map, x, y) && depthOf(map, side, { x, y }) === 0) exits.add(key(x, y));
    }
    const who = foes ?? Array.from({ length: foeCount }, () => ({ level: 1 }) as Character);
    const placed = hideoutPosts(map, who.slice(0, foeCount), who.slice(0, foeCount).map((c) => (foes ? fightsAtRange(c) : false)));
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: placed.map((p) => p.at),
      traits: placed.map((p) => ({ post: p.post, fallbackPosts: p.fallbackPosts })),
      posture: 'defend',
      options: { partyCanExit: true, enemyKnowsDeployment: false, exits },
    };
  },
  completion(b) {
    const t = enemyTally(b);
    return t.total > 0 ? t.defeated / t.total : 1;
  },
  done: () => true,
  status(b) {
    const t = enemyTally(b);
    return `Cleared ${t.defeated}/${t.total} · ${pct(this.fullAt)} needed`;
  },
};

/**
 * The sides a Defense raid comes from: the road's side first (down the road), then the two sides next to it, in random
 * order; never the far side. A map with no road (the fallback) picks a random side for it.
 */
export function raidSides(map: BattleMap, rng: Rng): Side[] {
  const road = map.road ?? SIDES[Math.floor(rng() * 4)];
  const flanks = SIDES.filter((s) => s !== road && s !== OPPOSITE[road]);
  if (rng() < 0.5) flanks.reverse();
  return [road, ...flanks];
}

/**
 * Which wave each raider comes in (0 first), for raiders of these levels: the waves are as even as they can be, and the
 * strongest come last. At least two raiders a wave: a small raid comes in fewer of them.
 */
export function raidWaves(levels: number[], count: number): number[] {
  const waves = Math.max(1, Math.min(count, Math.floor(levels.length / 2)));
  const out = Array<number>(levels.length).fill(0);
  levels.map((_, i) => i).sort((a, b) => levels[b] - levels[a] || a - b).forEach((i, n) => (out[i] = waves - 1 - (n % waves)));
  return out;
}

const DEFENSE: Objective = {
  type: 'defense',
  name: 'Defense',
  get fullAt() {
    return GUILD.questTypes.fullAt.defense;
  },
  goal() {
    return `Hold the village against a raid that comes in up to ${GUILD.questTypes.defense.waves.count} waves, down the road and from the two sides next to it. At the end of each round, while none of you stands in the village, every raider in it carries off ${pct(GUILD.questTypes.defense.plunderPerRaider)} of it; what's left is your share of the reward. Leaving early, or falling, loses the village, unless every raider left is already running.`;
  },
  get mapSize() {
    return GUILD.questTypes.defense.mapSize;
  },
  makeMap(rng, _entry, look = 'meadow') {
    const d = GUILD.questTypes.defense;
    return generateVillageMap(rng, d.mapSize, d.villageSize, undefined, d.villageShift, look as LandId);
  },
  // The party starts in the village; the raiders come in waves, each split across the road's side and the two next to it.
  setup(map, partyCount, foeCount, rng, foes) {
    const village = map.village ?? [];
    // The middle of the village (it sits off the map's middle, away from the road).
    const mid = village.length
      ? { x: village.reduce((a, p) => a + p.x, 0) / village.length, y: village.reduce((a, p) => a + p.y, 0) / village.length }
      : { x: (map.width - 1) / 2, y: (map.height - 1) / 2 };
    const party = [...village].sort((a, b) => dist(a, mid) - dist(b, mid) || a.y - b.y || a.x - b.x).slice(0, partyCount);
    const from = raidSides(map, rng);
    const { count, every, rest } = GUILD.questTypes.defense.waves;
    const waves = raidWaves(foes?.map((c) => c.level) ?? Array<number>(foeCount).fill(1), count);
    const at: Point[] = [];
    const sent = Array<number>(count).fill(0); // how many of each wave have their place
    const spots = Array.from({ length: count }, (_, w) => {
      const n = waves.filter((x) => x === w).length;
      return from.map((side, i) => deploymentTiles(map, side, Math.floor(n / 3) + (i < n % 3 ? 1 : 0)));
    });
    for (let i = 0; i < foeCount; i++) {
      const p = spots[waves[i]][sent[waves[i]]++ % 3].shift();
      if (!p) break;
      at.push(p);
    }
    return {
      party,
      foes: at,
      traits: at.map((_, i) => ({ wave: waves[i] })),
      posture: 'raid',
      options: { partyCanExit: true, enemyKnowsDeployment: true, village, plunderPerRaider: GUILD.questTypes.defense.plunderPerRaider, waves: { every, rest } },
    };
  },
  completion: (b) => Math.max(0, 1 - b.plundered),
  // Leaving the village to the raiders (or falling) loses it, unless they were all running already.
  finalCompletion(b, outcome) {
    const left = Math.max(0, 1 - b.plundered);
    if (outcome === 'victory') return left;
    return !b.waiting.length && b.living('enemy').every((u) => wantsToFlee(b, u)) ? left : 0;
  },
  done: () => true,
  met: () => false,
  status(b) {
    return `Village ${Math.round(this.completion(b) * 100)}%${!b.villageHeld() ? ' · undefended' : b.waveCount > 1 ? ` · Wave ${b.wavesCome}/${b.waveCount}` : ''}`;
  },
  coming(b) {
    return b.waiting.length ? `Next Wave in ${b.nextWaveAt - b.round}` : null;
  },
};

// A Bounty Hunt is on a whole band of outlaws (or a single one): all of them are wanted, and it's scored like a Subjugation.
const BOUNTY: Objective = {
  type: 'bounty',
  name: 'Bounty Hunt',
  get fullAt() {
    return GUILD.questTypes.fullAt.bounty;
  },
  get mapSize() {
    return GUILD.questTypes.bounty.mapSize;
  },
  goal(q) {
    const W = GUILD.questTypes.bounty.wanted;
    const half = GUILD.questTypes.subjugation.escapedShare;
    return `Kill or capture the outlaws, every one of them wanted: ${pct(this.fullAt)} of them completes the hunt, and one that escapes counts as ${half === 0.5 ? 'half' : pct(half)}. There's no gold for the quest itself, only the bounties of the prisoners you bring back: ${q?.target ?? 'the ringleader'} is wanted at level ${W.leader}, the rest of the band at level ${W.band}. Only humans surrender, and the dead pay nothing. They patrol the area in groups.`;
  },
  // Patrols like a Subjugation's; the ringleader is the strongest of the band (the highest level, the first of them).
  setup(map, partyCount, foeCount, rng, foes) {
    const { min, max } = GUILD.questTypes.bounty.groups;
    const placed = groupTiles(map, foeCount, min + Math.floor(rng() * (max - min + 1)), rng);
    const who = (foes ?? []).slice(0, placed.length);
    const leader = who.length ? who.reduce((best, c, i) => (c.level > who[best].level ? i : best), 0) : 0;
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: placed.map((p) => p.at),
      traits: placed.map((p, i) => ({ group: p.group, ...(i === leader ? { ringleader: true } : {}) })),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false },
    };
  },
  completion: (b) => SUBJUGATION.completion(b),
  done: () => true,
  status(b) {
    return tallyText(b, this.fullAt);
  },
};

/** Chests that pay a Treasure Hunt in full: fullAt.treasure of those on the map (4 of 5). */
export const treasureNeeded = (onMap = GUILD.questTypes.treasure.chests) =>
  Math.max(1, Math.min(onMap, Math.round(onMap * GUILD.questTypes.fullAt.treasure - 1e-9)));

/** What a Treasure Hunt's relic is worth: questTypes.treasure.relicShare of all the hunt is (its gold, for one posted while they still paid some). */
export const relicValue = (q: Pick<Quest, 'reward' | 'worth'>) => Math.max(1, Math.round((q.worth ?? q.reward) * GUILD.questTypes.treasure.relicShare));

/** What each chest's valuable is worth: the rest, split evenly over the chests. */
export const chestValue = (q: Pick<Quest, 'reward' | 'worth'>) =>
  Math.max(1, Math.round(((q.worth ?? q.reward) * (1 - GUILD.questTypes.treasure.relicShare)) / GUILD.questTypes.treasure.chests));

const TREASURE: Objective = {
  type: 'treasure',
  name: 'Treasure Hunt',
  get fullAt() {
    return GUILD.questTypes.fullAt.treasure;
  },
  get mapSize() {
    return GUILD.questTypes.treasure.mapSize;
  },
  goal(q) {
    const T = GUILD.questTypes.treasure;
    return `${T.chests} treasure chests lie around the map: open one by walking onto it, then leave by any edge. There's no gold for the quest itself, but the treasure is yours. Every chest holds a valuable to sell${q ? ` (worth ${chestValue(q)} gold each)` : ''}, and opening ${treasureNeeded()} completes the quest and brings the hunt's relic, which holds magical power: use it for XP or sell it (${q ? `worth ${relicValue(q)} gold` : `worth ${pct(T.relicShare)} of all the treasure`}). Enemies roam the area in groups; kills add nothing, but their loot comes home if you drive them all off.`;
  },
  // The party comes in from its side; the chests lie all over the map, away from it; the enemies roam the far
  // two-thirds of it in groups, off the chests, unaware of the party.
  setup(map, partyCount, foeCount, rng) {
    const T = GUILD.questTypes.treasure;
    const party = deploymentTiles(map, 'player', partyCount);
    const bundles = bundleTiles(map, T.chests, deploymentTiles(map, 'player', 12), rng);
    const placed = groupTiles(map, foeCount, T.groups.min + Math.floor(rng() * (T.groups.max - T.groups.min + 1)), rng, bundles);
    return {
      party,
      foes: placed.map((p) => p.at),
      traits: placed.map((p) => ({ group: p.group })),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false, bundles },
    };
  },
  completion: (b) => (b.bundleCount ? b.collected / b.bundleCount : 1),
  done: (b) => b.bundles.size === 0,
  status(b) {
    const need = treasureNeeded(b.bundleCount);
    const extra = Math.max(0, b.collected - need);
    return `Chests ${b.collected - extra}/${need}${extra ? ` +${extra}` : ''}`;
  },
  pickups() {
    return { look: 'chest', item: 'Treasure Chest', items: 'Treasure Chests', verb: 'opens', needed: treasureNeeded };
  },
  // Every chest opened holds a valuable to sell; enough of them bring the prize too, a relic (an essence). Nothing if
  // the whole party fell.
  haul(q, completion, outcome, rng = Math.random) {
    if (outcome === 'defeat') return [];
    const T = GUILD.questTypes.treasure;
    const opened = Math.round(completion * T.chests);
    const out: Item[] = Array.from({ length: opened }, () => makeLoot('valuable', T.valuables[Math.floor(rng() * T.valuables.length)].name, chestValue(q), 'treasure'));
    if (completion >= this.fullAt - 1e-9) {
      // A grander one from a more dangerous hunt.
      const skulls = questSkulls(q);
      const { names } = [...T.relics].reverse().find((r) => r.skulls <= skulls) ?? T.relics[0];
      out.push(makeLoot('essence', names[Math.floor(rng() * names.length)].name, relicValue(q), 'treasure'));
    }
    return out;
  },
};

export const OBJECTIVES: Record<QuestType, Objective> = {
  subjugation: SUBJUGATION, collect: COLLECT, explore: EXPLORE, assault: ASSAULT, defense: DEFENSE, bounty: BOUNTY, treasure: TREASURE,
};

/**
 * Put a quest's setup traits on an enemy unit as the battle starts: its group, post and so on, and a Bounty Hunt's
 * ringleader the name on the quest.
 */
export function applyFoeTraits(u: Unit, traits: FoeTraits | undefined, quest?: Pick<Quest, 'target'> | null): void {
  const { ringleader, ...own } = traits ?? {};
  Object.assign(u, own);
  if (ringleader && quest?.target) u.character.name = quest.target;
}

export const objectiveOf = (q: Pick<Quest, 'type'>): Objective => OBJECTIVES[q.type];

/** What a quest's battlefield goes by: its type, where it is (a quest site) and who's there. */
export type QuestPlace = Pick<Quest, 'type' | 'mix'> & { place?: string };

/**
 * What a quest's battlefield can be (one of these at random): the landscapes of the place itself, those of the country
 * around it for a village (Defense), and for an Assault the kind of hideout its foes keep there: a crypt for the dead, a
 * cave for beasts, and for everyone else the sewers, an old building, a cave or a camp, whichever the place has.
 */
export function questLooks(q: QuestPlace): readonly Look[] {
  const site = q.place && isRegionNode(q.place) ? regionNode(q.place) : undefined;
  if (q.type === 'defense') return site ? landsAround(site.id) : ['meadow'];
  const lands: readonly LandId[] = site?.lands ?? ['meadow'];
  if (q.type !== 'assault') return lands;
  const lair = lairOf(q.mix);
  if (lands[0] === 'sewers') return ['sewers'];
  if (lair === 'Crypt') return ['crypt'];
  if (lair !== 'Hideout') return ['cave'];
  return [HIDEOUT_IN[lands[0]] ?? 'camp'];
}

/** Where people and tribes hole up in each landscape (elsewhere: a camp). */
const HIDEOUT_IN: Partial<Record<LandId, HideoutLook>> = {
  hills: 'cave', mountains: 'cave', peaks: 'cave', valley: 'cave', cave: 'cave', coast: 'cave', ruins: 'keep', slums: 'keep', graveyard: 'crypt',
};

/** A quest's terrain for show: "Forest", "Farmland or River Crossing". */
export const terrainText = (q: QuestPlace) => questLooks(q).map((l) => LANDS[l].name).join(' or ');

/** The battlefield of a quest, the party coming in from `entry`: at one of its `looks` (by default those of its place). */
export function questMap(q: QuestPlace, rng: Rng, entry: Side, looks = questLooks(q)): BattleMap {
  const o = objectiveOf(q);
  const look = looks[Math.floor(rng() * looks.length)];
  return o.makeMap ? o.makeMap(rng, entry, look) : generateMap(rng, o.mapSize, o.mapSize, entry, look as LandId);
}

/** Is `o`'s goal met in `b` (the full reward reached)? The battle tracker shows it in green then. */
export function objectiveMet(o: Objective, b: Battle): boolean {
  return o.met ? o.met(b) : o.completion(b) >= o.fullAt - 1e-9;
}

/** The share of the reward a completion earns: completion / the type's fullAt, at most 1. */
export function payoutShare(type: QuestType, completion: number): number {
  return Math.max(0, Math.min(1, completion / GUILD.questTypes.fullAt[type]));
}

/**
 * How far a quest fell short of passing (0 = it passed, 1 = nothing done): 1 - share / failBelow below the fail line,
 * 0 from it up. Every failure penalty (renown, Morale, relationship) is scaled by it.
 */
export function failShortfall(share: number): number {
  const line = GUILD.questTypes.failBelow;
  return share >= line ? 0 : 1 - share / line;
}
