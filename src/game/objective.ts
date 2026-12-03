// What a quest asks of the party: how its battle is set up and how the result is scored. One Objective per quest
// type, so the battle, the scene and resolveQuest ask it instead of branching on the type everywhere.
// The plan for the other types: docs/plans/v0.3-quest-types.md.
import { GUILD } from '../data/guild';
import type { Quest, QuestType } from '../data/types';
import { bundleTiles, campTiles, deploymentTiles, wanderTiles, type Battle, type BattleOptions, type Unit } from './battle';
import type { Rng } from './character';
import type { BattleMap, Point } from './grid';

/** Where everyone starts, and the battle's rules. */
export interface QuestSetup {
  party: Point[];
  foes: Point[];
  /** How the enemies start: idle (a camp) or wandering, waking when they're alerted (Battle.wakeEnemies). */
  posture: NonNullable<Unit['posture']>;
  options: BattleOptions;
}

export interface Objective {
  type: QuestType;
  /** Its name on quest cards and the report ("Subjugation"). */
  name: string;
  /** What it asks, one sentence for the quest card. */
  goal: string;
  /** Completion (0-1) that pays the whole reward (questTypes.fullAt in guild.json). */
  fullAt: number;
  setup(map: BattleMap, partyCount: number, foeCount: number, rng: Rng): QuestSetup;
  /** 0-1: how much of the quest is done now (scored this way when the battle ends, however it ends). */
  completion(b: Battle): number;
  /**
   * Is there nothing left to do on the map? With no enemy left the battle is won, but it only ends once this holds
   * (until then the party keeps going with no enemy turns, or leaves now).
   */
  done(b: Battle): boolean;
  /** The battle's objective tracker, e.g. "Defeated 6/10 · 80% needed". */
  status(b: Battle): string;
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
  get goal() {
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
  get goal() {
    return `Pick up the ${GUILD.questTypes.bundles} bundles on the map by walking over them, then leave by any edge: each one is ${pct(1 / GUILD.questTypes.bundles)} of the quest. Enemies roam the area; kills add nothing, but their loot comes home if you drive them all off.`;
  },
  // The party comes in from its side; the bundles lie all over the map, away from the party; the enemies roam the far
  // two-thirds of it, unaware of the party.
  setup(map, partyCount, foeCount, rng) {
    const party = deploymentTiles(map, 'player', partyCount);
    const bundles = bundleTiles(map, GUILD.questTypes.bundles, deploymentTiles(map, 'player', 12), rng);
    return {
      party,
      foes: wanderTiles(map, foeCount, rng, bundles),
      posture: 'wander',
      options: { partyCanExit: true, enemyKnowsDeployment: false, bundles },
    };
  },
  completion: (b) => (b.bundleCount ? b.collected / b.bundleCount : 1),
  done: (b) => b.bundles.size === 0,
  status: (b) => `Bundles ${b.collected}/${b.bundleCount}`,
};

export const OBJECTIVES: Record<QuestType, Objective> = { subjugation: SUBJUGATION, collect: COLLECT };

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
