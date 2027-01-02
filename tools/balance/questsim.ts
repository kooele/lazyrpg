// Headless quest battles by type (Phase 5 of docs/plans/v0.3-quest-types.md): each quest type's own map, setup and
// enemy postures, as BattleScene builds them, with the party played by the battle AI plus an objective autopilot:
//   - Everywhere, the party fights together: focus fire, healers last, no way out for whoever could run (tactics.ts).
//   - Subjugation, Bounty Hunt and Assault: an escape earns less than a kill (half, or nothing), so anyone who can hit an enemy that's running hits it, and
//     a member not engaged goes to cut the nearest runner off from its way out (chaseRunners).
//   - Subjugation and Bounty Hunt: while it knows of no enemy, the party looks for them where it hasn't been yet (search).
//   - Explore: while no foe it knows of is within ENGAGE tiles, each member goes where there's most to map and maps it (chart);
//     otherwise it fights. Collect Resources: the same, but together: all go for one item after another, and a foe near
//     anyone is everyone's fight. Once every enemy is gone the rest is free (the game lets
//     the party stay and finish), so the quest counts as done.
//   - In both, the party pulls out when it's losing the fight (LOSING), or has all the quest pays for and isn't winning one
//     (withdraw): each member breaks away if it can, takes what's still easy to get on the way (an item within EASY_TURNS
//     turns, new ground to see from a tile in reach) as long as it won't be cut down for it, and leaves by the edge
//     furthest from trouble. Nobody left behind: out of the enemy's sight, they go on gathering.
//   - Defense: raiders can't plunder while anyone is in the village, so one member stays there (a plan that would leave it
//     empty moves to the village tile nearest it instead) and the others fight wherever it's best.
// The battle's score is the quest's payout share (completion against fullAt) less HEALTH_WEIGHT x the Health lost.
import type { QuestType } from '../../src/data/types';
import { aiActions, bestAction, bestActionOn, bestFreeAction, escapeField, planTurn, preferredMode, runAiTurn, shouldDisengage, takeStep, threatAt, wantsToFlee, watchesForOverwatch } from '../../src/game/ai';
import { Battle, deploymentTiles, generateMix, isCalm, makeUnit, type Unit } from '../../src/game/battle';
import { makeRng } from '../../src/game/character';
import { MOVEMENT_PER_TILE, SIDES, dist, key, passable, tileOf, walkField, type Point } from '../../src/game/grid';
import { OBJECTIVES, applyFoeTraits, payoutShare, questMap } from '../../src/game/objective';
import { actingOrder, partyTactics } from './tactics';
import { HEALTH_WEIGHT, buildParty, type PartySpec, type QuestSpec, type RunResult } from './sim';

/** Rounds after which a quest is called off (more than a plain battle's: the maps are big, and a raid comes in waves). */
const QUEST_ROUND_CAP = 80;

/** A member with a known foe this close (tiles) fights instead of going for the objective. */
const ENGAGE = 7;

/** Walking distance (tiles of grass, ignoring units) from every passable tile to the nearest goal. */
const fieldTo = (b: Battle, goals: Iterable<string>) => walkField(b.map, [...goals].map(tileOf));

/** Move toward the nearest goal as far as a move allows (the reachable tile nearest a goal), or a Dash once it has moved. */
function stepToward(b: Battle, u: Unit, field: Map<string, number>): void {
  if (!b.walkCost(u)) return;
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
  if (best) (b.canMove(u) ? b.move(u, best) : b.dash(u, best));
}

/** Act after an objective move: whatever is worth doing from there, else wait. */
function act(b: Battle, u: Unit): void {
  if (!u.alive || !b.canAct(u) || b.outcome()) return;
  for (const step of aiActions(b, u)) takeStep(b, u, step);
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

/** Is an enemy it knows of running? (Asked first: planning a whole turn to see who it goes for is slow, and mostly nobody is.) */
const someoneRuns = (b: Battle, u: Unit): boolean => b.knownFoes(u).some((f) => f.foe.alive && wantsToFlee(b, f.foe));

/** Does its own plan (with the party's tactics, which weigh closing in on it) already go for an enemy that's running? */
function goesForRunner(b: Battle, u: Unit): boolean {
  const plan = planTurn(b, u);
  return !!plan.action && b.knownFoes(u).some(({ foe }) => foe.alive && foe.x === plan.action!.target.x && foe.y === plan.action!.target.y && wantsToFlee(b, foe));
}

/** Losing: at the rate the fight has gone, the party would last less than this share of the time it needs to win. */
const LOSING = 0.75;
/** With all the quest pays for in hand, it only fights on this far ahead: for the loot. */
const WINNING = 1.2;
/** An item this many turns' walk away is still easy to get. */
const EASY_TURNS = 2;
/** New ground worth going a little out of the way for: this share of what pays in full. */
const NEW_GROUND = 0.03;

/**
 * How the fight is going: how long the party would last at the rate it has lost Health so far, over how long it needs to
 * put down the enemies on to it at the rate they have (Infinity with none on to it). A little is added to both sides'
 * losses, so that the first blow doesn't decide it.
 */
function odds(b: Battle): number {
  const party = b.living('player');
  const foes = party.length ? b.knownFoes(party[0]).map((f) => f.foe).filter((f) => f.alive && !isCalm(f)) : [];
  if (!foes.length) return Infinity;
  const left = (units: Unit[]) => units.reduce((s, u) => s + u.hp, 0);
  const lost = (team: Unit['team']) => {
    const all = b.units.filter((u) => u.team === team && !u.exited);
    const total = all.reduce((s, u) => s + u.stats.health, 0);
    return total * 0.1 + all.reduce((s, u) => s + u.stats.health - (u.alive ? u.hp : 0), 0);
  };
  return (left(party) / lost('player')) / (left(foes) / lost('enemy'));
}

/** Of `tiles`, the one Map Area would add most to the map from (of equals, the first), and how many tiles. */
function mostToMap(b: Battle, u: Unit, tiles: Point[]): { t: Point; n: number } | null {
  let best: { t: Point; n: number } | null = null;
  for (const t of tiles) {
    const n = b.asIfAt(u, t, () => b.newToMap(u).length);
    if (n && (!best || n > best.n)) best = { t, n };
  }
  return best;
}

/** As much as Map Area usually adds on new ground: worth a turn. */
const GOOD_MAP = 45;
/** With less than that in reach, it still maps this much rather than walk on. */
const SOME_MAP = 15;

/**
 * Explore, with nobody near: `u` moves where there's most to map and maps it. If that's little, it goes on (a Dash too) to
 * where there's more, if a double move gets it there, or else toward the nearest ground that isn't mapped.
 */
function chart(b: Battle, u: Unit): void {
  const free = (ks: Iterable<string>) => [...ks].map(tileOf).filter((p) => !b.unitAt(p.x, p.y) || (p.x === u.x && p.y === u.y));
  const reach = b.reachable(u);
  const here = b.canMove(u) ? free([...reach].filter(([, i]) => !i.hazards).map(([k]) => k)) : [{ x: u.x, y: u.y }];
  const needed = Math.ceil(b.mappable.size * OBJECTIVES.explore.fullAt) - b.mapped.size;
  const best = mostToMap(b, u, here);
  const use = () => {
    if (best!.t.x !== u.x || best!.t.y !== u.y) b.move(u, best!.t);
    if (u.alive && !b.outcome() && b.canUseSkill(u, 'map_area')) b.perform(u, 'map_area', u);
  };
  if (best && best.n >= Math.min(GOOD_MAP, needed)) return use();
  const far = b.dashReach(u, reach);
  const there = mostToMap(b, u, free(far.keys()));
  if (there && there.n > Math.max(GOOD_MAP / 2, 1.5 * (best?.n ?? 0))) {
    const { via } = far.get(key(there.t.x, there.t.y))!;
    if (via) b.move(u, via);
    if (u.alive && !b.outcome() && b.canDash(u) && b.reachable(u).has(key(there.t.x, there.t.y))) b.dash(u, there.t);
    return;
  }
  if (best && best.n >= SOME_MAP) return use();
  for (let i = 0; i < 2 && u.alive && !b.outcome() && b.walkCost(u); i++) {
    if (i && foeNear(b, u)) break;
    stepToward(b, u, fieldTo(b, [...b.mappable].filter((k) => !b.mapped.has(k))));
  }
  // (Right on it, and hardly anything left anywhere.)
  if (u.alive && !b.outcome() && b.canUseSkill(u, 'map_area')) b.perform(u, 'map_area', u);
}

/** Pulling out of a Collect, Treasure Hunt or Explore: does `u` take the turn for that? False if it has to fight on. */
function withdraw(b: Battle, u: Unit, type: QuestType, done: boolean): boolean {
  if (u.engagedWith) {
    // Break away, unless the free attack for it would be the end of them, or they can't walk off after.
    const opp = b.opponentOf(u);
    if (!opp || u.moved || u.ap < 1 || b.isFrozen(u) || b.previewHits(opp, b.basicAttack(opp), u).reduce((x, y) => x + y, 0) >= u.hp * 0.6) return false;
    b.disengage(u);
    if (!u.alive || b.outcome() || !b.canAct(u)) return true;
  }
  const leave = () => {
    if (!b.canExit(u)) return false;
    b.exit(u);
    return true;
  };
  if (!b.canMove(u)) {
    if (!leave()) act(b, u);
    return true;
  }
  const at = (k: string): Point => { const [x, y] = k.split(',').map(Number); return { x, y }; };
  const tiles = [...b.reachable(u)].filter(([k, info]) => !info.hazards && (!b.unitAt(at(k).x, at(k).y) || b.unitAt(at(k).x, at(k).y) === u)).map(([k]) => at(k));
  const danger = new Map(tiles.map((t) => [key(t.x, t.y), threatAt(b, u, t)]));
  const safe = tiles.filter((t) => danger.get(key(t.x, t.y))! < u.hp);
  const go = (t: Point) => {
    if (t.x !== u.x || t.y !== u.y) b.move(u, t, true);
    if (!u.alive || b.outcome() || (b.canExitAt(u) && !anythingEasy() && leave())) return true;
    // On its way out with nobody to strike from here: it runs.
    if (b.canDash(u) && !bestAction(b, u)) stepToward(b, u, escapeField(b, u));
    if (u.alive && !b.outcome()) act(b, u);
    return true;
  };
  const anythingEasy = () => !done && type !== 'explore' && easyItem(b, u) !== null;
  if (!done && type !== 'explore') {
    const here = safe.filter((t) => b.bundles.has(key(t.x, t.y)));
    if (here.length) return go(here.reduce((x, y) => (danger.get(key(y.x, y.y))! < danger.get(key(x.x, x.y))! ? y : x)));
    const field = easyItem(b, u);
    if (field) {
      const step = safe.reduce<Point | null>((x, y) => (!x || field.get(key(y.x, y.y))! < field.get(key(x.x, x.y))! ? y : x), null);
      if (step && (step.x !== u.x || step.y !== u.y)) return go(step);
    }
  } else if (!done) {
    // Ground it could still map on the way, from a tile it's safe on.
    const best = mostToMap(b, u, safe);
    if (best && best.n >= NEW_GROUND * b.mappable.size) {
      if (best.t.x !== u.x || best.t.y !== u.y) b.move(u, best.t, true);
      if (u.alive && !b.outcome() && b.canUseSkill(u, 'map_area')) b.perform(u, 'map_area', u);
      if (u.alive && !b.outcome()) act(b, u);
      return true;
    }
  }
  // Nothing easy left: out by the edge furthest from trouble, a hit worth 10% of its Health for a tile of walking.
  const out = escapeField(b, u);
  const rank = (t: Point) => (out.get(key(t.x, t.y)) ?? Infinity) + danger.get(key(t.x, t.y))! / (u.stats.health * 0.1);
  return go(tiles.reduce((x, y) => (rank(y) < rank(x) ? y : x)));
}

/** Walking distance to the item nearest `u`, if it's within EASY_TURNS of its turns (null if none is). */
function easyItem(b: Battle, u: Unit): Map<string, number> | null {
  const from = fieldTo(b, [key(u.x, u.y)]);
  const walk = (EASY_TURNS * b.stat(u, 'movement')) / MOVEMENT_PER_TILE;
  const near = [...b.bundles].filter((k) => (from.get(k) ?? Infinity) <= walk);
  return near.length ? fieldTo(b, [near.reduce((x, y) => (from.get(y)! < from.get(x)! ? y : x))]) : null;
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

/** The tiles the party has seen so far. */
const scouted = new WeakMap<Battle, Set<string>>();

/** With no enemy it knows of, a party hunting them (Subjugation, Bounty Hunt) looks where it hasn't been: does `u`? */
function search(b: Battle, u: Unit): boolean {
  const seen = scouted.get(b) ?? new Set<string>();
  scouted.set(b, seen);
  const look = () => b.visibleTiles('player').forEach((k) => seen.add(k));
  look();
  const go = () => {
    const rest: string[] = [];
    for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) if (passable(b.map, x, y) && !seen.has(key(x, y))) rest.push(key(x, y));
    // (All of it seen, and they've moved on since: round again.)
    if (!rest.length) seen.clear();
    else stepToward(b, u, fieldTo(b, rest));
    look();
  };
  if (b.knownFoes(u).length || u.engagedWith) return false;
  go();
  if (u.alive && !b.outcome() && !b.knownFoes(u).length && b.canDash(u)) go();
  act(b, u);
  return true;
}

/** One party member's turn on a quest of `type`. */
function partyTurn(b: Battle, u: Unit, type: QuestType): void {
  if (type === 'collect' || type === 'treasure' || type === 'explore') {
    const done = payoutShare(type, OBJECTIVES[type].completion(b)) >= 1 - 1e-9;
    const chances = odds(b);
    const pressed = b.living('player').some((m) => foeNear(b, m));
    if (done ? chances < WINNING || !pressed : chances < LOSING && pressed) {
      if (withdraw(b, u, type, done)) return;
      runAiTurn(b, u);
      return;
    }
    // Gathering, the party stays together: a foe near anyone is everyone's, and all make for the item nearest their middle.
    const gathers = type !== 'explore';
    if (gathers ? !b.living('player').some((m) => foeNear(b, m)) : !foeNear(b, u)) {
      if (!gathers) {
        chart(b, u);
        act(b, u);
        return;
      }
      const field = fieldTo(b, nearestItem(b));
      if (field.size) {
        stepToward(b, u, field);
        // Still nobody near: it keeps going (toward the next item, if it picked this one up).
        if (u.alive && !b.outcome() && b.canDash(u) && !b.living('player').some((m) => foeNear(b, m))) {
          const on = nearestItem(b);
          if (on.length) stepToward(b, u, fieldTo(b, on));
        }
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
  if ((type === 'subjugation' || type === 'bounty') && search(b, u)) return;
  // Whoever gets away is worth less than a kill in these.
  if ((type === 'subjugation' || type === 'assault' || type === 'bounty') && someoneRuns(b, u) && !goesForRunner(b, u) && chaseRunners(b, u)) return;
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
  const map = questMap(quest, rng, entry, quest.look ? [quest.look] : undefined);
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
  while (!b.outcome() && b.round <= QUEST_ROUND_CAP) {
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
  const theirs = [...b.units, ...b.waiting].filter((u) => u.team === 'enemy');
  const total = mine.reduce((s, u) => s + u.stats.health, 0);
  // Whoever left the map got away with what they had.
  const standing = (u: Unit) => u.alive || !!u.exited;
  const healthLoss = mine.reduce((s, u) => s + (standing(u) ? 1 - Math.min(1, Math.max(0, u.lowestHp / u.stats.health)) : 1), 0) / Math.max(1, mine.length);
  return {
    type: quest.type,
    completion,
    share,
    healthLoss,
    score: Math.max(0, Math.min(1, share - HEALTH_WEIGHT * healthLoss)),
    win: outcome === 'victory',
    rounds: b.round,
    hpLeft: mine.reduce((s, u) => s + (standing(u) ? u.hp : 0), 0) / Math.max(1, total),
    survivors: mine.filter(standing).length,
    enemies: theirs.length,
    defeated: theirs.filter((u) => !u.alive).length / Math.max(1, theirs.length),
    timeout: !b.outcome(),
  };
}
