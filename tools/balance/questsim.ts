// Headless quest battles by type (Phase 5 of docs/plans/v0.3-quest-types.md): each quest type's own map, setup and
// enemy postures, as BattleScene builds them, with the party played by the battle AI plus an objective autopilot:
//   - Everywhere, the party fights together: focus fire, healers last, no way out for whoever could run (tactics.ts).
//   - Subjugation and Assault: an escape earns less than a kill (half, or nothing), so anyone who can hit an enemy that's running hits it, and
//     a member not engaged goes to cut the nearest runner off from its way out (chaseRunners).
//   - Explore: while no foe it knows of is within ENGAGE tiles, each member walks toward the nearest unexplored tile;
//     otherwise it fights. Collect Resources: the same, but together: all go for one item after another, and a foe near
//     anyone is everyone's fight. Once every enemy is gone the rest is free (the game lets
//     the party stay and finish), so the quest counts as done.
//   - Defense: raiders can't plunder while anyone is in the village, so one member stays there (a plan that would leave it
//     empty moves to the village tile nearest it instead) and the others fight wherever it's best.
// The battle's score is the quest's payout share (completion against fullAt) less HEALTH_WEIGHT x the Health lost.
import type { QuestType } from '../../src/data/types';
import { bestAction, bestActionOn, bestFreeAction, planTurn, preferredMode, preferredSwap, runAiTurn, shouldDisengage, wantsToFlee, watchesForOverwatch } from '../../src/game/ai';
import { Battle, deploymentTiles, generateMix, makeUnit, type Unit } from '../../src/game/battle';
import { makeRng } from '../../src/game/character';
import { DIRS, SIDES, dist, generateMap, key, passable, type Point } from '../../src/game/grid';
import { OBJECTIVES, applyFoeTraits, payoutShare } from '../../src/game/objective';
import { actingOrder, partyTactics } from './tactics';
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

/** Tiles from `p` to the nearest map edge (where a runner gets away). */
const edgeDist = (b: Battle, p: Point) => Math.min(p.x, p.y, b.map.width - 1 - p.x, b.map.height - 1 - p.y);

/**
 * A turn against runaways, or false when no enemy it knows of is running. It hits a runner if it can
 * (from where it stands, or from a tile it can reach); otherwise, unless engaged, it heads to cut off the runner
 * nearest it: the tile two steps from it toward its nearest edge.
 */
function chaseRunners(b: Battle, u: Unit): boolean {
  const runners = b.knownFoes(u).filter((f) => f.foe.alive && wantsToFlee(b, f.foe));
  if (!runners.length) return false;
  const aims = new Set(runners.map((r) => key(r.at.x, r.at.y)));
  const free = bestFreeAction(b, u);
  if (free) b.perform(u, free.id, free.target);
  if (!u.alive || !b.canAct(u) || b.outcome()) return true;
  const strike = (from: Point) => bestActionOn(b, u, from, aims);
  let action = strike(u);
  if (!action && b.canMove(u) && !u.engagedWith) {
    // A reachable tile to hit a runner from: the one nearest the runners' way out.
    let best: Point | null = null;
    let bs = Infinity;
    for (const [k, info] of b.reachable(u)) {
      if (info.hazards) continue;
      const [x, y] = k.split(',').map(Number);
      if (b.unitAt(x, y) && (x !== u.x || y !== u.y)) continue;
      const t = { x, y };
      if (!strike(t)) continue;
      const sc = edgeDist(b, t) + info.cost * 0.01;
      if (sc < bs) {
        bs = sc;
        best = t;
      }
    }
    if (best) {
      b.move(u, best, watchesForOverwatch(u));
      if (!u.alive || b.outcome()) return true;
      action = strike(u);
    } else {
      // None in reach: get between the nearest runner and its nearest edge.
      const r = runners.reduce((a, c) => (dist(c.at, u) < dist(a.at, u) ? c : a)).at;
      const e = edgeDist(b, r);
      const out = [{ x: r.x - e, y: r.y }, { x: r.x + e, y: r.y }, { x: r.x, y: r.y - e }, { x: r.x, y: r.y + e }]
        .filter((p) => p.x >= 0 && p.y >= 0 && p.x < b.map.width && p.y < b.map.height && edgeDist(b, p) === 0)[0] ?? r;
      const step = Math.min(2, e);
      const cut = { x: r.x + Math.sign(out.x - r.x) * step, y: r.y + Math.sign(out.y - r.y) * step };
      stepToward(b, u, fieldTo(b, [passable(b.map, cut.x, cut.y) ? key(cut.x, cut.y) : key(r.x, r.y)]));
      if (!u.alive || b.outcome()) return true;
    }
  }
  if (!b.canAct(u) || b.outcome()) return true;
  if (!action) action = bestAction(b, u);
  if (action) b.perform(u, action.id, action.target);
  else b.wait(u);
  return true;
}

/** Does its own plan (with the party's tactics, which weigh closing in on it) already go for an enemy that's running? */
function goesForRunner(b: Battle, u: Unit): boolean {
  const plan = planTurn(b, u);
  return !!plan.action && b.knownFoes(u).some(({ foe }) => foe.alive && foe.x === plan.action!.target.x && foe.y === plan.action!.target.y && wantsToFlee(b, foe));
}

/** The item (or chest) nearest the middle of the party. */
function nearestItem(b: Battle): string[] {
  const party = b.living('player');
  const mid = { x: party.reduce((s, m) => s + m.x, 0) / party.length, y: party.reduce((s, m) => s + m.y, 0) / party.length };
  const far = (k: string) => {
    const [x, y] = k.split(',').map(Number);
    return dist({ x, y }, mid);
  };
  const items = [...b.bundles];
  return items.length ? [items.reduce((p, q) => (far(q) < far(p) ? q : p))] : [];
}

/** One party member's turn on a quest of `type`. */
function partyTurn(b: Battle, u: Unit, type: QuestType): void {
  if (type === 'collect' || type === 'treasure' || type === 'explore') {
    // Gathering, the party stays together: a foe near anyone is everyone's, and all make for the item nearest their middle.
    const gathers = type !== 'explore';
    if (gathers ? !b.living('player').some((m) => foeNear(b, m)) : !foeNear(b, u)) {
      const goals = gathers ? nearestItem(b) : [...b.explorable].filter((k) => !b.explored.has(k));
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
  // One member in the village is enough to keep it from being plundered: the others fight wherever it's best.
  const guarded = b.living('player').some((m) => m !== u && b.village.has(key(m.x, m.y)));
  if (type === 'defense' && b.village.size && !guarded) {
    // The battle AI's turn, kept in the village: no one else is there.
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
  // Whoever gets away is worth less than a kill in these.
  if ((type === 'subjugation' || type === 'assault') && !goesForRunner(b, u) && chaseRunners(b, u)) return;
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
  const generated = generateMix(quest.mix, rng);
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
    applyFoeTraits(u, setup.traits?.[i]);
  });
  const b = new Battle(map, units, rng, undefined, setup.options);
  const tactics = partyTactics(b);
  while (!b.outcome() && b.round <= ROUND_CAP) {
    for (const u of actingOrder(b, b.readyUnits())) {
      if (!u.alive || b.outcome()) continue;
      if (u.team === 'player') {
        tactics.turn(u);
        partyTurn(b, u, quest.type);
      }
      else runAiTurn(b, u);
    }
    if (b.outcome()) break;
    b.endPhase();
  }
  const outcome = b.outcome() ?? 'left';
  // Collect, Treasure Hunt and Explore with every enemy gone: the party finishes in peace.
  const finishes = outcome === 'victory' && (quest.type === 'collect' || quest.type === 'treasure' || quest.type === 'explore');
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
