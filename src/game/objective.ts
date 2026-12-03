// What a quest asks of the party: how its battle is set up and how the result is scored. One Objective per quest
// type, so the battle, the scene and resolveQuest ask it instead of branching on the type everywhere.
// The plan for the other types: docs/plans/v0.3-quest-types.md.
import { GUILD, type ResourceDef } from '../data/guild';
import { LOOT } from '../data/enemies';
import type { LootItem, Quest, QuestType } from '../data/types';
import { bundleTiles, campTiles, deploymentTiles, groupTiles, wanderTiles, type Battle, type BattleOptions, type Unit } from './battle';
import type { Rng } from './character';
import { makeLoot } from './inventory';
import type { BattleMap, Point } from './grid';

/** Where everyone starts, and the battle's rules. */
export interface QuestSetup {
  party: Point[];
  foes: Point[];
  /** How the enemies start: idle (a camp) or wandering, waking when they're alerted (Battle.wakeEnemies). */
  posture: NonNullable<Unit['posture']>;
  /** Each enemy's wandering group (in the order of `foes`), if they roam in groups. */
  groups?: number[];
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
  setup(map: BattleMap, partyCount: number, foeCount: number, rng: Rng): QuestSetup;
  /** 0-1: how much of the quest is done now (scored this way when the battle ends, however it ends). */
  completion(b: Battle): number;
  /**
   * Is there nothing left to do on the map? With no enemy left the battle is won, but it only ends once this holds
   * (until then the party keeps going with no enemy turns, or leaves now).
   */
  done(b: Battle): boolean;
  /** The battle's objective tracker, e.g. "Defeated 6/10 · 80% needed". */
  status(b: Battle, q?: Quest): string;
  /** What the party brings home besides the reward (Collect Resources: the items past what the job needs). */
  haul?(q: Quest, completion: number, outcome: 'victory' | 'left' | 'defeat'): LootItem[];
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

const SUBJUGATION: Objective = {
  type: 'subjugation',
  name: 'Subjugation',
  get fullAt() {
    return GUILD.questTypes.fullAt.subjugation;
  },
  goal() {
    return `Kill or capture them: ${pct(this.fullAt)} of them earns the full reward, and any that escape count against it.`;
  },
  // The party comes in from its side of the map; the enemy is camped in the middle, idle until it's alerted, and
  // doesn't know where the party is. The party can leave by any edge (Exit), as the enemy can flee by one.
  setup(map, partyCount, foeCount) {
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: campTiles(map, foeCount),
      posture: 'idle',
      options: { partyCanExit: true, enemyKnowsDeployment: false },
    };
  },
  completion(b) {
    const t = enemyTally(b);
    return t.total > 0 ? t.defeated / t.total : 1;
  },
  // Once no enemy is left, there's nothing more to do.
  done: () => true,
  status(b) {
    const t = enemyTally(b);
    return `Defeated ${t.defeated}/${t.total} · ${pct(this.fullAt)} needed`;
  },
};

const COLLECT: Objective = {
  type: 'collect',
  name: 'Collect Resources',
  get fullAt() {
    return GUILD.questTypes.fullAt.collect;
  },
  goal(q) {
    const C = GUILD.questTypes.collect;
    const what = q ? itemsName(resourceOf(q), 2).toLowerCase() : 'items of the resource it asks for';
    return `${C.onMap} ${what} lie around the map: pick them up by walking over them, then leave by any edge. ${collectNeeded()} of them earn the full reward, and any more come home as junk to sell. Enemies roam the area; kills add nothing, but their loot comes home if you drive them all off.`;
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
  haul(q, completion, outcome) {
    if (outcome === 'defeat') return [];
    const C = GUILD.questTypes.collect;
    const extra = Math.round(completion * C.onMap) - collectNeeded();
    if (extra <= 0) return [];
    const r = resourceOf(q);
    const value = Math.max(LOOT.value.junkMin, Math.round((C.extraValue * q.reward) / collectNeeded()));
    return Array.from({ length: extra }, () => makeLoot('junk', r.item, value, `resource:${r.id}`));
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
    return `Map the area (${n}×${n} tiles): every tile the party sees counts, even while walking past. Seeing ${pct(this.fullAt)} of it earns the full reward; then leave by any edge. Enemies roam in groups; kills add nothing, but their loot comes home if you drive them all off.`;
  },
  // The party comes in from its side; the enemies roam the far two-thirds of the map in a few loose groups, unaware
  // of the party.
  setup(map, partyCount, foeCount, rng) {
    const { min, max } = GUILD.questTypes.explore.groups;
    const placed = groupTiles(map, foeCount, min + Math.floor(rng() * (max - min + 1)), rng);
    return {
      party: deploymentTiles(map, 'player', partyCount),
      foes: placed.map((p) => p.at),
      groups: placed.map((p) => p.group),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false, explore: true },
    };
  },
  completion: (b) => (b.explorable.size ? b.explored.size / b.explorable.size : 1),
  done: (b) => b.explored.size >= b.explorable.size,
  status(b) {
    return `Explored ${Math.floor(this.completion(b) * 100)}% · ${pct(this.fullAt)} needed`;
  },
};

export const OBJECTIVES: Record<QuestType, Objective> = { subjugation: SUBJUGATION, collect: COLLECT, explore: EXPLORE };

export const objectiveOf = (q: Pick<Quest, 'type'>): Objective => OBJECTIVES[q.type];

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
