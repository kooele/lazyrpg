// Headless quest battles by type (Phase 5 of docs/plans/v0.3-quest-types.md): each quest type's own map, setup and
// enemy postures, as BattleScene builds them, with the party played by the battle AI plus an objective autopilot:
//   - Subjugation and Assault: the battle AI as it is (it heads for the enemy's side, so it finds the camp, or goes
//     deeper into the hideout).
//   - Collect Resources and Explore: while no foe it knows of is within ENGAGE tiles, each member walks toward the
//     nearest item or unexplored tile; otherwise it fights. Once every enemy is gone the rest is free (the game lets
//     the party stay and finish), so the quest counts as done.
//   - Defense: the battle AI's plan, but kept in the village: a member whose plan leaves it moves to the village
//     tile nearest the plan instead, so raiders find the party in the village and can't plunder.
// The battle's score is the quest's payout share (completion against fullAt) less HEALTH_WEIGHT x the Health lost.
import type { QuestType } from '../../src/data/types';
import { bestAction, bestFreeAction, planTurn, preferredMode, preferredSwap, runAiTurn, shouldDisengage, watchesForOverwatch } from '../../src/game/ai';
import { Battle, deploymentTiles, generateEnemies, makeUnit, type Unit } from '../../src/game/battle';
import { makeRng } from '../../src/game/character';
import { DIRS, SIDES, dist, generateMap, key, passable, type Point } from '../../src/game/grid';
import { OBJECTIVES, payoutShare } from '../../src/game/objective';
import { HEALTH_WEIGHT, ROUND_CAP, buildParty, type PartySpec, type QuestSpec, type RunResult } from './sim';

/** A member with a known foe this close (tiles) fights instead of going for the objective. */
const ENGAGE = 7;

/** Walking distance (tiles, ignoring units) from every passable tile to the nearest goal. */
function fieldTo(b: Battle, goals: Iterable<string>): Map<string, number> {
  const d = new Map<string, number>();
  const queue: Point[] = [];
  for (const g of goals) {
    const [x, y] = g.split(',').map(Number);
    if (d.has(g) || !passable(b.map, x, y)) continue;
    d.set(g, 0);
    queue.push({ x, y });
  }
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    const c = d.get(key(p.x, p.y))!;
    for (const dir of DIRS) {
      const nx = p.x + dir.x;
      const ny = p.y + dir.y;
      if (passable(b.map, nx, ny) && !d.has(key(nx, ny))) {
        d.set(key(nx, ny), c + 1);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return d;
}

/** Move toward the nearest goal as far as this turn allows (the reachable tile nearest a goal). */
function stepToward(b: Battle, u: Unit, field: Map<string, number>): void {
  if (!b.canMove(u)) return;
  let best: Point | null = null;
  let bd = field.get(key(u.x, u.y)) ?? Infinity;
  for (const [k, info] of b.reachable(u)) {
    if (info.hazards) continue;
    const [x, y] = k.split(',').map(Number);
    if (b.unitAt(x, y)) continue;
    const d = field.get(k) ?? Infinity;
    if (d < bd) {
      bd = d;
      best = { x, y };
    }
  }
  if (best) b.move(u, best);
}

/** Act after an objective move: the best action if there is one, else wait. */
function act(b: Battle, u: Unit): void {
  if (!u.alive || !b.canAct(u) || b.outcome()) return;
  const free = bestFreeAction(b, u);
  if (free) b.perform(u, free.id, free.target);
  if (!b.canAct(u) || b.outcome()) return;
  const action = bestAction(b, u);
  if (action) b.perform(u, action.id, action.target);
  else b.wait(u);
}

const foeNear = (b: Battle, u: Unit) => !!u.engagedWith || b.knownFoes(u).some((f) => dist(f.at, u) <= ENGAGE);

/** One party member's turn on a quest of `type`. */
function partyTurn(b: Battle, u: Unit, type: QuestType): void {
  if (type === 'collect' || type === 'explore') {
    if (!foeNear(b, u)) {
      const goals = type === 'collect' ? b.bundles : [...b.explorable].filter((k) => !b.explored.has(k));
      const field = fieldTo(b, goals);
      if (field.size) {
        stepToward(b, u, field);
        act(b, u);
        return;
      }
    }
    runAiTurn(b, u);
    return;
  }
  if (type === 'defense' && b.village.size) {
    // The battle AI's turn, kept in the village.
    if (shouldDisengage(b, u) && !b.village.has(key(u.x, u.y))) b.disengage(u);
    if (!u.alive) return;
    const mode = preferredMode(b, u);
    if (mode !== null) b.setWeaponMode(u, mode);
    const swap = preferredSwap(b, u);
    if (swap) b.perform(u, swap, u);
    const plan = planTurn(b, u);
    if (b.canMove(u)) {
      let to: Point = plan.moveTo;
      if (!b.village.has(key(to.x, to.y))) {
        // The village tile this turn can reach nearest the plan; if none, toward the village.
        let best: Point | null = null;
        let bd = Infinity;
        for (const [k, info] of b.reachable(u)) {
          if (info.hazards || !b.village.has(k)) continue;
          const [x, y] = k.split(',').map(Number);
          if (b.unitAt(x, y) && (x !== u.x || y !== u.y)) continue;
          const d = dist({ x, y }, plan.moveTo);
          if (d < bd) {
            bd = d;
            best = { x, y };
          }
        }
        if (best) to = best;
        else {
          stepToward(b, u, fieldTo(b, b.village));
          to = { x: u.x, y: u.y };
        }
      }
      if (to.x !== u.x || to.y !== u.y) b.move(u, to, watchesForOverwatch(u));
    }
    act(b, u);
    return;
  }
  runAiTurn(b, u);
}

/** Extra per-run numbers for quest battles. */
export interface QuestRunResult extends RunResult {
  type: QuestType;
  /** The objective's completion (0-1), as the quest is scored. */
  completion: number;
  /** The payout share (completion / fullAt, at most 1). */
  share: number;
}

/** One quest battle of `quest.type`, AI on both sides (the party with the objective autopilot). */
export function runQuestBattle(party: PartySpec, quest: QuestSpec & { type: QuestType }, seed: number): QuestRunResult {
  const rng = makeRng(seed);
  const obj = OBJECTIVES[quest.type];
  const entry = SIDES[Math.floor(rng() * SIDES.length)];
  const map = obj.makeMap ? obj.makeMap(rng, entry) : generateMap(rng, obj.mapSize, obj.mapSize, entry);
  const members = buildParty(party, rng);
  const generated = generateEnemies(quest.stage, rng, quest.count, quest.foes);
  const setup = obj.setup(map, members.length, generated.length, rng, generated);
  const pSpots = setup.party ?? deploymentTiles(map, 'player', members.length);
  const eSpots = setup.foes;
  const foes = generated.slice(0, eSpots.length);
  const units = [
    ...members.map((c, i) => makeUnit(c, 'player', pSpots[i])),
    ...foes.map((c, i) => makeUnit(c, 'enemy', eSpots[i])),
  ];
  units.filter((u) => u.team === 'enemy').forEach((u, i) => {
    u.posture = setup.posture;
    Object.assign(u, setup.traits?.[i] ?? {});
  });
  const b = new Battle(map, units, rng, undefined, setup.options);
  while (!b.outcome() && b.round <= ROUND_CAP) {
    for (const u of [...b.readyUnits()]) {
      if (!u.alive || b.outcome()) continue;
      if (u.team === 'player') partyTurn(b, u, quest.type);
      else runAiTurn(b, u);
    }
    if (b.outcome()) break;
    b.endPhase();
  }
  const outcome = b.outcome() ?? 'left';
  // Collect and Explore with every enemy gone: the party finishes in peace.
  const finishes = outcome === 'victory' && (quest.type === 'collect' || quest.type === 'explore');
  const completion = finishes ? 1 : obj.finalCompletion?.(b, outcome) ?? obj.completion(b);
  const share = payoutShare(quest.type, completion);
  const mine = b.units.filter((u) => u.team === 'player');
  const theirs = b.units.filter((u) => u.team === 'enemy');
  const total = mine.reduce((s, u) => s + u.stats.health, 0);
  const healthLoss = mine.reduce((s, u) => s + (u.alive ? 1 - Math.min(1, Math.max(0, u.lowestHp / u.stats.health)) : 1), 0) / Math.max(1, mine.length);
  return {
    type: quest.type,
    completion,
    share,
    healthLoss,
    score: Math.max(0, Math.min(1, share - HEALTH_WEIGHT * healthLoss)),
    win: outcome === 'victory',
    rounds: b.round,
    hpLeft: mine.reduce((s, u) => s + (u.alive ? u.hp : 0), 0) / Math.max(1, total),
    survivors: mine.filter((u) => u.alive).length,
    enemies: theirs.length,
    defeated: theirs.filter((u) => !u.alive).length / Math.max(1, theirs.length),
    timeout: !b.outcome(),
  };
}
